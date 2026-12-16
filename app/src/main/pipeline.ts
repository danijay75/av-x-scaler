import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type {
  BinaryStatus,
  ExportConfig,
  JobDoneEvent,
  JobProgressEvent,
  MediaItem,
  QueueFinishedEvent,
} from '../shared/types';
import { downloadAiModel, resolveAiModelSpec } from './aiModels';
import { runOnnxVideoPass } from './onnxEngine';
import {
  HARDWARE_ACCEL_LABELS,
  buildFfmpegArgs,
  buildOutputPath,
  buildVideo2xArgs,
  resolveEffectiveHardwareAccel,
  resolveTargetGpu,
} from './presets';

export interface PipelineCallbacks {
  onProgress: (event: JobProgressEvent) => void;
  onJobDone: (event: JobDoneEvent) => void;
  onQueueFinished: (event: QueueFinishedEvent) => void;
}

export class ExportQueueManager {
  private activeChildren = new Set<ChildProcess>();
  private activeCancelHooks = new Set<() => void>();
  private cancelled = false;
  private running = false;

  public isRunning(): boolean {
    return this.running;
  }

  public cancel(): void {
    this.cancelled = true;
    for (const hook of this.activeCancelHooks) {
      try {
        hook();
      } catch {
        // Ignorer les erreurs d'un hook d'annulation.
      }
    }
    for (const child of this.activeChildren) {
      if (!child.killed) {
        child.kill();
      }
    }
  }

  public async start(
    items: MediaItem[],
    config: ExportConfig,
    binaries: BinaryStatus,
    callbacks: PipelineCallbacks,
  ): Promise<void> {
    if (this.running) {
      throw new Error('Une file d’export est déjà en cours d’exécution.');
    }
    if (!binaries.ffmpeg.found || !binaries.ffmpeg.path) {
      throw new Error('FFmpeg est introuvable. Configurez son chemin dans les paramètres.');
    }

    this.running = true;
    this.cancelled = false;
    let completed = 0;
    let failed = 0;
    let cancelledCount = 0;

    try {
      for (const item of items) {
        if (this.cancelled) {
          cancelledCount += 1;
          callbacks.onJobDone({ mediaId: item.id, status: 'cancelled' });
          continue;
        }

        const result = await this.processItem(item, config, binaries, callbacks);
        if (result === 'done') completed += 1;
        else if (result === 'cancelled') cancelledCount += 1;
        else failed += 1;
      }
    } finally {
      this.running = false;
      this.activeChildren.clear();
      this.activeCancelHooks.clear();
      callbacks.onQueueFinished({
        completed,
        failed,
        cancelled: cancelledCount,
      });
    }
  }

  private async processItem(
    item: MediaItem,
    config: ExportConfig,
    binaries: BinaryStatus,
    callbacks: PipelineCallbacks,
  ): Promise<'done' | 'error' | 'cancelled'> {
    const ffmpegPath = binaries.ffmpeg.path!;
    const outputPath = buildOutputPath(item, config);
    try {
      await fs.mkdir(path.dirname(outputPath), { recursive: true });
    } catch (err) {
      const message = `Impossible de créer le dossier de destination : ${
        err instanceof Error ? err.message : String(err)
      }`;
      callbacks.onJobDone({
        mediaId: item.id,
        status: 'error',
        errorMessage: message,
      });
      return 'error';
    }

    const aiSpec = resolveAiModelSpec(config);

    // Mode ONNX Super-Résolution neuronale natif (DirectML / CoreML / CPU)
    if (aiSpec) {
      try {
        let resolvedModelPath = aiSpec.modelPath;
        if (!resolvedModelPath) {
          if (aiSpec.catalogEntry) {
            callbacks.onProgress({
              mediaId: item.id,
              status: 'upscaling',
              progress: 1,
              stageLabel: `Téléchargement ${aiSpec.catalogEntry.label}…`,
              etaSeconds: null,
            });
            const downloaded = await downloadAiModel(
              aiSpec.catalogEntry.id,
              (dl) => {
                callbacks.onProgress({
                  mediaId: item.id,
                  status: 'upscaling',
                  progress: Math.max(1, Math.min(10, Math.round(dl.percent * 0.1))),
                  stageLabel: `Téléchargement modèle IA (${dl.percent}%)…`,
                  etaSeconds: null,
                });
              },
            );
            resolvedModelPath = downloaded.localPath;
          } else {
            throw new Error('Modèle ONNX personnalisé introuvable.');
          }
        }

        if (!resolvedModelPath) {
          throw new Error('Impossible de résoudre le fichier modèle ONNX.');
        }

        let cancelHookRef: (() => void) | null = null;
        try {
          await runOnnxVideoPass({
            item,
            config,
            binaries,
            modelPath: resolvedModelPath,
            hintScale: aiSpec.catalogEntry?.scale,
            tileSize: aiSpec.tileSize,
            outputPath,
            onProgress: (ratio, stageLabel, etaSeconds) => {
              callbacks.onProgress({
                mediaId: item.id,
                status: 'upscaling',
                progress: Math.min(99, Math.max(1, Math.round(ratio * 100))),
                stageLabel,
                etaSeconds,
              });
            },
            registerChildren: (children) => {
              this.activeChildren = new Set(children);
            },
            registerCancelHook: (fn) => {
              cancelHookRef = fn;
              this.activeCancelHooks.add(fn);
            },
            isCancelled: () => this.cancelled,
          });
        } finally {
          if (cancelHookRef) {
            this.activeCancelHooks.delete(cancelHookRef);
          }
        }

        callbacks.onProgress({
          mediaId: item.id,
          status: 'done',
          progress: 100,
          stageLabel: 'Terminé',
          etaSeconds: 0,
        });
        callbacks.onJobDone({
          mediaId: item.id,
          status: 'done',
          outputPath,
        });
        return 'done';
      } catch (err) {
        if (
          this.cancelled ||
          err instanceof CancelledError ||
          (err instanceof Error && err.message === 'CANCELLED')
        ) {
          await fs.rm(outputPath, { force: true }).catch(() => {});
          callbacks.onJobDone({ mediaId: item.id, status: 'cancelled' });
          return 'cancelled';
        }
        await fs.rm(outputPath, { force: true }).catch(() => {});
        const message = err instanceof Error ? err.message : String(err);
        callbacks.onJobDone({
          mediaId: item.id,
          status: 'error',
          errorMessage: message,
        });
        return 'error';
      }
    }

    const useVideo2x =
      config.upscaleEngine === 'video2x' &&
      config.scaleFactor > 1 &&
      binaries.video2x.found &&
      Boolean(binaries.video2x.path);

    let tempDir: string | null = null;
    let tempVideoPath: string | null = null;

    try {
      if (useVideo2x) {
        tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'av-xscaler-'));
        tempVideoPath = path.join(tempDir, 'upscaled_stage.mkv');

        callbacks.onProgress({
          mediaId: item.id,
          status: 'upscaling',
          progress: 2,
          stageLabel: `Upscale IA (${config.video2xProcessor})…`,
          etaSeconds: null,
        });

        const v2xArgs = buildVideo2xArgs(
          item.filePath,
          tempVideoPath,
          item,
          config,
          binaries.gpus,
        );
        await this.runProcess(binaries.video2x.path!, v2xArgs, (line) => {
          const pctMatch = line.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
          if (pctMatch) {
            const pct = Math.min(99, Math.max(0, Number(pctMatch[1])));
            callbacks.onProgress({
              mediaId: item.id,
              status: 'upscaling',
              progress: Math.round(pct * 0.65),
              stageLabel: `Upscale IA (${Math.round(pct)}%)`,
              etaSeconds: null,
            });
          }
        });

        if (this.cancelled) {
          throw new CancelledError();
        }
      }

      const needsPostScale =
        config.scaleFactor > 1 &&
        (!useVideo2x ||
          (config.video2xProcessor !== 'libplacebo' && config.scaleFactor === 3));

      const ffmpegOptions = {
        applyScale: needsPostScale,
        hasSeparateAudioInput: Boolean(tempVideoPath),
        encoders: binaries.encoders,
        platform: binaries.platform,
        gpus: binaries.gpus,
      };

      const ffmpegArgs = buildFfmpegArgs(
        tempVideoPath ?? item.filePath,
        tempVideoPath ? item.filePath : null,
        outputPath,
        item,
        config,
        ffmpegOptions,
      );

      const effectiveHw = resolveEffectiveHardwareAccel(
        config,
        binaries.encoders,
        binaries.platform,
        binaries.gpus,
      );
      const isHwEligibleCodec =
        config.videoCodec === 'h264' ||
        config.videoCodec === 'h265' ||
        config.videoCodec === 'av1' ||
        (config.videoCodec === 'prores' && binaries.platform === 'darwin');
      const attemptedHwEncoder = effectiveHw !== 'none' && isHwEligibleCodec;
      const usedGpuFilters = ffmpegArgs.includes('-filter_hw_device');
      const targetGpu =
        attemptedHwEncoder || usedGpuFilters
          ? resolveTargetGpu(config, binaries.gpus, binaries.encoders, binaries.platform)
          : null;
      const hwStageSuffix =
        attemptedHwEncoder || usedGpuFilters
          ? ` · ${HARDWARE_ACCEL_LABELS[effectiveHw]}${
              targetGpu ? ` (GPU ${targetGpu.index})` : ''
            }`
          : '';

      const startedAt = Date.now();
      const baseProgress = useVideo2x ? 65 : 0;
      const progressSpan = useVideo2x ? 35 : 100;

      callbacks.onProgress({
        mediaId: item.id,
        status: 'encoding',
        progress: baseProgress,
        stageLabel: `Encodage ${config.videoCodec.toUpperCase()}${hwStageSuffix}…`,
        etaSeconds: null,
      });

      const emitProgress = (ratio: number, customLabel?: string) => {
        const pct = Math.min(99, Math.round(baseProgress + ratio * progressSpan));
        const elapsedSec = (Date.now() - startedAt) / 1000;
        const eta =
          ratio > 0.03 && elapsedSec > 1
            ? Math.max(0, Math.round((elapsedSec / ratio) * (1 - ratio)))
            : null;
        callbacks.onProgress({
          mediaId: item.id,
          status: 'encoding',
          progress: pct,
          stageLabel:
            customLabel ??
            `Encodage ${config.videoCodec.toUpperCase()}${hwStageSuffix} (${pct}%)`,
          etaSeconds: eta,
        });
      };

      const runSoftwareFallback = async () => {
        await fs.rm(outputPath, { force: true }).catch(() => {});
        const fallbackArgs = buildFfmpegArgs(
          tempVideoPath ?? item.filePath,
          tempVideoPath ? item.filePath : null,
          outputPath,
          item,
          config,
          { ...ffmpegOptions, forceSoftware: true, disableGpuFilters: true },
        );
        emitProgress(0, `Repli encodage logiciel ${config.videoCodec.toUpperCase()}…`);
        await this.runFfmpegWithProgress(
          ffmpegPath,
          fallbackArgs,
          item.durationSec,
          (ratio) =>
            emitProgress(
              ratio,
              `Encodage CPU ${config.videoCodec.toUpperCase()}…`,
            ),
        );
      };

      try {
        await this.runFfmpegWithProgress(
          ffmpegPath,
          ffmpegArgs,
          item.durationSec,
          (ratio) => emitProgress(ratio),
        );
      } catch (hwErr) {
        if (
          this.cancelled ||
          hwErr instanceof CancelledError ||
          (!attemptedHwEncoder && !usedGpuFilters)
        ) {
          throw hwErr;
        }
        if (usedGpuFilters) {
          await fs.rm(outputPath, { force: true }).catch(() => {});
          const noGpuFilterArgs = buildFfmpegArgs(
            tempVideoPath ?? item.filePath,
            tempVideoPath ? item.filePath : null,
            outputPath,
            item,
            config,
            { ...ffmpegOptions, disableGpuFilters: true },
          );
          try {
            await this.runFfmpegWithProgress(
              ffmpegPath,
              noGpuFilterArgs,
              item.durationSec,
              (ratio) => emitProgress(ratio),
            );
          } catch (encErr) {
            if (this.cancelled || encErr instanceof CancelledError || !attemptedHwEncoder) {
              throw encErr;
            }
            await runSoftwareFallback();
          }
        } else {
          await runSoftwareFallback();
        }
      }

      callbacks.onProgress({
        mediaId: item.id,
        status: 'done',
        progress: 100,
        stageLabel: 'Terminé',
        etaSeconds: 0,
      });
      callbacks.onJobDone({
        mediaId: item.id,
        status: 'done',
        outputPath,
      });
      return 'done';
    } catch (err) {
      if (this.cancelled || err instanceof CancelledError) {
        await fs.rm(outputPath, { force: true }).catch(() => {});
        callbacks.onJobDone({ mediaId: item.id, status: 'cancelled' });
        return 'cancelled';
      }
      await fs.rm(outputPath, { force: true }).catch(() => {});
      const message = err instanceof Error ? err.message : String(err);
      callbacks.onJobDone({
        mediaId: item.id,
        status: 'error',
        errorMessage: message,
      });
      return 'error';
    } finally {
      if (tempDir) {
        await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  }

  private runProcess(
    executable: string,
    args: string[],
    onLine: (line: string) => void,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(executable, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.activeChildren.add(child);
      let stderrTail = '';

      const handleChunk = (chunk: Buffer) => {
        const text = chunk.toString('utf-8');
        stderrTail = (stderrTail + text).slice(-4000);
        for (const line of text.split(/[\r\n]+/)) {
          if (line.trim()) onLine(line);
        }
      };

      child.stdout?.on('data', handleChunk);
      child.stderr?.on('data', handleChunk);
      child.on('error', (err) => {
        this.activeChildren.delete(child);
        reject(err);
      });
      child.on('close', (code) => {
        this.activeChildren.delete(child);
        if (this.cancelled) {
          reject(new CancelledError());
          return;
        }
        if (code === 0) {
          resolve();
        } else {
          reject(
            new Error(
              `Processus arrêté (code ${code}) : ${stderrTail.trim().split(/\r?\n/).slice(-3).join(' | ')}`,
            ),
          );
        }
      });
    });
  }

  private runFfmpegWithProgress(
    ffmpegPath: string,
    args: string[],
    durationSec: number,
    onRatio: (ratio: number) => void,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(ffmpegPath, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.activeChildren.add(child);

      let stdoutBuffer = '';
      let stderrTail = '';
      const totalUs = durationSec > 0 ? durationSec * 1_000_000 : 0;

      child.stdout?.on('data', (chunk: Buffer) => {
        stdoutBuffer += chunk.toString('utf-8');
        const lines = stdoutBuffer.split(/\r?\n/);
        stdoutBuffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('out_time_us=') && totalUs > 0) {
            const us = Number(trimmed.slice('out_time_us='.length));
            if (Number.isFinite(us) && us >= 0) {
              onRatio(Math.min(1, us / totalUs));
            }
          } else if (trimmed === 'progress=end') {
            onRatio(1);
          }
        }
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString('utf-8')).slice(-4000);
      });

      child.on('error', (err) => {
        this.activeChildren.delete(child);
        reject(err);
      });
      child.on('close', (code) => {
        this.activeChildren.delete(child);
        if (this.cancelled) {
          reject(new CancelledError());
          return;
        }
        if (code === 0) {
          resolve();
        } else {
          reject(
            new Error(
              `FFmpeg a échoué (code ${code}) : ${stderrTail.trim().split(/\r?\n/).slice(-4).join(' | ')}`,
            ),
          );
        }
      });
    });
  }
}

class CancelledError extends Error {
  constructor() {
    super('Export annulé par l’utilisateur.');
  }
}
