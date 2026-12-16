import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type * as OrtTypes from 'onnxruntime-node';
import type {
  BinaryStatus,
  ExportConfig,
  GpuDevice,
  MediaItem,
} from '../shared/types';
import {
  buildFfmpegArgs,
  buildPreCleanFilterChain,
  computeTargetDimensions,
  resolveEffectiveHardwareAccel,
  resolveTargetGpu,
} from './presets';

export interface TileSpec {
  x: number;
  y: number;
  validW: number;
  validH: number;
  paddedW: number;
  paddedH: number;
}

export function computeTileGrid(
  width: number,
  height: number,
  tileSize: number,
  overlap: number,
  fixedShape: boolean,
): TileSpec[] {
  const safeTile = Math.max(32, tileSize);
  const safeOverlap = Math.min(Math.floor(safeTile / 3), Math.max(0, overlap));
  const step = Math.max(16, safeTile - safeOverlap);

  const xs: number[] = [];
  for (let x = 0; x < width; x += step) {
    xs.push(x);
    if (x + safeTile >= width) break;
  }
  if (xs.length === 0) xs.push(0);

  const ys: number[] = [];
  for (let y = 0; y < height; y += step) {
    ys.push(y);
    if (y + safeTile >= height) break;
  }
  if (ys.length === 0) ys.push(0);

  const tiles: TileSpec[] = [];
  for (const y of ys) {
    for (const x of xs) {
      const validW = Math.min(safeTile, width - x);
      const validH = Math.min(safeTile, height - y);
      const paddedW = fixedShape ? safeTile : validW;
      const paddedH = fixedShape ? safeTile : validH;
      tiles.push({ x, y, validW, validH, paddedW, paddedH });
    }
  }
  return tiles;
}

export function rgb24TileToNchwFloat32(
  frameRgb: Uint8Array,
  frameW: number,
  frameH: number,
  tile: TileSpec,
): Float32Array {
  const planeSize = tile.paddedW * tile.paddedH;
  const tensorData = new Float32Array(3 * planeSize);
  const inv255 = 1 / 255;

  for (let ty = 0; ty < tile.paddedH; ty += 1) {
    const srcY = Math.min(frameH - 1, tile.y + Math.min(ty, tile.validH - 1));
    const rowOffset = srcY * frameW;
    const dstRowOffset = ty * tile.paddedW;

    for (let tx = 0; tx < tile.paddedW; tx += 1) {
      const srcX = Math.min(frameW - 1, tile.x + Math.min(tx, tile.validW - 1));
      const rgbIdx = (rowOffset + srcX) * 3;
      const dstIdx = dstRowOffset + tx;

      tensorData[dstIdx] = frameRgb[rgbIdx] * inv255;
      tensorData[planeSize + dstIdx] = frameRgb[rgbIdx + 1] * inv255;
      tensorData[planeSize * 2 + dstIdx] = frameRgb[rgbIdx + 2] * inv255;
    }
  }

  return tensorData;
}

export function blendNchwTileIntoOutput(
  tileOut: Float32Array,
  tileOutW: number,
  tileOutH: number,
  outAccum: Float32Array,
  outWeight: Float32Array,
  outW: number,
  outH: number,
  tile: TileSpec,
  scale: number,
  overlapOut: number,
): void {
  const planeIn = tileOutW * tileOutH;
  const validOutW = Math.min(tile.validW * scale, outW - tile.x * scale);
  const validOutH = Math.min(tile.validH * scale, outH - tile.y * scale);
  const dstBaseX = tile.x * scale;
  const dstBaseY = tile.y * scale;
  const ramp = Math.max(1, overlapOut);

  const hasLeft = tile.x > 0;
  const hasTop = tile.y > 0;
  const hasRight = tile.x + tile.validW < Math.ceil(outW / scale);
  const hasBottom = tile.y + tile.validH < Math.ceil(outH / scale);

  for (let ly = 0; ly < validOutH; ly += 1) {
    let wy = 1;
    if (hasTop && ly < ramp) {
      wy = Math.min(wy, (ly + 0.5) / ramp);
    }
    if (hasBottom && ly >= validOutH - ramp) {
      wy = Math.min(wy, (validOutH - ly - 0.5) / ramp);
    }
    wy = Math.max(0.05, wy);

    const gy = dstBaseY + ly;
    const srcRow = ly * tileOutW;
    const dstRow = gy * outW;

    for (let lx = 0; lx < validOutW; lx += 1) {
      let wx = 1;
      if (hasLeft && lx < ramp) {
        wx = Math.min(wx, (lx + 0.5) / ramp);
      }
      if (hasRight && lx >= validOutW - ramp) {
        wx = Math.min(wx, (validOutW - lx - 0.5) / ramp);
      }
      const w = wy * Math.max(0.05, wx);

      const srcIdx = srcRow + lx;
      const dstPx = dstRow + dstBaseX + lx;
      const dstRgb = dstPx * 3;

      outAccum[dstRgb] += tileOut[srcIdx] * w;
      outAccum[dstRgb + 1] += tileOut[planeIn + srcIdx] * w;
      outAccum[dstRgb + 2] += tileOut[planeIn * 2 + srcIdx] * w;
      outWeight[dstPx] += w;
    }
  }
}

export function finalizeBlendedFrame(
  outAccum: Float32Array,
  outWeight: Float32Array,
  outRgb: Uint8Array,
): void {
  const pixelCount = outWeight.length;
  for (let i = 0; i < pixelCount; i += 1) {
    const w = outWeight[i] > 0 ? outWeight[i] : 1;
    const rgbIdx = i * 3;
    const r = Math.round((outAccum[rgbIdx] / w) * 255);
    const g = Math.round((outAccum[rgbIdx + 1] / w) * 255);
    const b = Math.round((outAccum[rgbIdx + 2] / w) * 255);
    outRgb[rgbIdx] = r < 0 ? 0 : r > 255 ? 255 : r;
    outRgb[rgbIdx + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
    outRgb[rgbIdx + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
  }
}

function writeBufferWithBackpressure(
  stream: NodeJS.WritableStream,
  buf: Uint8Array,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      stream.removeListener('error', onError);
      stream.removeListener('drain', onDrain);
      stream.removeListener('close', onClose);
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const onClose = () => {
      cleanup();
      reject(new Error('Flux d’encodage fermé de manière inattendue.'));
    };
    const onDrain = () => {
      cleanup();
      resolve();
    };
    stream.once('error', onError);
    stream.once('close', onClose);
    const ok = stream.write(buf);
    if (ok) {
      cleanup();
      resolve();
    } else {
      stream.once('drain', onDrain);
    }
  });
}

export function resolveDirectMlDevice(
  config: Pick<ExportConfig, 'hardwareAccel' | 'gpuIndex'>,
  gpus: GpuDevice[],
): { deviceId: number; gpu: GpuDevice | null } {
  const targetGpu = resolveTargetGpu(config, gpus);
  if (targetGpu) {
    const deviceId = targetGpu.dxgiIndex ?? targetGpu.index;
    return { deviceId, gpu: targetGpu };
  }
  const fallbackId = config.gpuIndex !== 'auto' ? config.gpuIndex : 0;
  return { deviceId: fallbackId, gpu: null };
}

async function createOrtSessionWithFallback(
  ort: typeof OrtTypes,
  modelPath: string,
  config: ExportConfig,
  platform: NodeJS.Platform,
  gpus: GpuDevice[],
): Promise<{ session: OrtTypes.InferenceSession; provider: string }> {
  const candidates: Array<{
    label: string;
    providers: OrtTypes.InferenceSession.ExecutionProviderConfig[];
    isDml?: boolean;
  }> = [];

  if (config.hardwareAccel !== 'none' && config.useHardwareAccel) {
    if (platform === 'win32') {
      const { deviceId, gpu } = resolveDirectMlDevice(config, gpus);
      const label = gpu
        ? `DirectML · GPU ${deviceId} (${gpu.name})`
        : `DirectML · GPU ${deviceId}`;
      candidates.push({
        label,
        providers: [{ name: 'dml', deviceId }, 'cpu'],
        isDml: true,
      });
    } else if (platform === 'darwin') {
      candidates.push({
        label: 'CoreML GPU',
        providers: ['coreml', 'cpu'],
      });
    }
  }
  candidates.push({ label: 'CPU', providers: ['cpu'] });

  let lastErr: unknown;
  for (const candidate of candidates) {
    try {
      const session = await ort.InferenceSession.create(modelPath, {
        executionProviders: candidate.providers,
        graphOptimizationLevel: 'all',
        ...(candidate.isDml
          ? { executionMode: 'sequential' as const, enableMemPattern: false }
          : {}),
      });
      return { session, provider: candidate.label };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error('Impossible de charger le modèle IA ONNX.');
}

async function probeModelGeometry(
  ort: typeof OrtTypes,
  session: OrtTypes.InferenceSession,
  defaultTileSize: number,
  hintScale?: number,
): Promise<{
  inputName: string;
  outputName: string;
  fixedShape: boolean;
  tileH: number;
  tileW: number;
  scale: number;
}> {
  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];
  const meta = session.inputMetadata[0];
  let fixedShape = false;
  let tileH = defaultTileSize;
  let tileW = defaultTileSize;

  if (meta && 'shape' in meta && Array.isArray(meta.shape) && meta.shape.length === 4) {
    const hDim = meta.shape[2];
    const wDim = meta.shape[3];
    if (typeof hDim === 'number' && hDim > 0 && typeof wDim === 'number' && wDim > 0) {
      fixedShape = true;
      tileH = hDim;
      tileW = wDim;
    }
  }

  let scale = hintScale ?? 0;
  if (!scale) {
    const testW = fixedShape ? tileW : 32;
    const testH = fixedShape ? tileH : 32;
    const probeTensor = new ort.Tensor(
      'float32',
      new Float32Array(3 * testW * testH),
      [1, 3, testH, testW],
    );
    const out = await session.run({ [inputName]: probeTensor });
    const outTensor = out[outputName];
    const dims = outTensor.dims;
    scale = Math.max(1, Math.round(Number(dims[2]) / testH));
  }

  return { inputName, outputName, fixedShape, tileH, tileW, scale };
}

export interface RunOnnxPassOptions {
  item: MediaItem;
  config: ExportConfig;
  binaries: BinaryStatus;
  modelPath: string;
  hintScale?: number;
  tileSize: number;
  outputPath: string;
  onProgress: (progressRatio: number, stageLabel: string, etaSeconds: number | null) => void;
  registerChildren: (children: ChildProcess[]) => void;
  registerCancelHook?: (cancelFn: () => void) => void;
  isCancelled: () => boolean;
}

export async function runOnnxVideoPassDirect(opts: RunOnnxPassOptions): Promise<void> {
  const { item, config, binaries, modelPath, hintScale, tileSize, outputPath } = opts;
  const ffmpegPath = binaries.ffmpeg.path;
  if (!ffmpegPath) {
    throw new Error('Moteur FFmpeg introuvable.');
  }

  let lastProgressEmitAt = 0;
  const emitProgressThrottled = (
    ratio: number,
    stageLabel: string,
    etaSeconds: number | null,
    force = false,
  ) => {
    const now = Date.now();
    if (!force && now - lastProgressEmitAt < 120) return;
    lastProgressEmitAt = now;
    opts.onProgress(ratio, stageLabel, etaSeconds);
  };

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ort = require('onnxruntime-node') as typeof OrtTypes;
  let { session, provider } = await createOrtSessionWithFallback(
    ort,
    modelPath,
    config,
    binaries.platform,
    binaries.gpus,
  );

  const fallbackToCpuSession = async (): Promise<void> => {
    await session.release().catch(() => {});
    session = await ort.InferenceSession.create(modelPath, {
      executionProviders: ['cpu'],
      graphOptimizationLevel: 'all',
    });
    provider = 'CPU';
  };

  try {
    emitProgressThrottled(0.01, `Initialisation du moteur IA (${provider})…`, null, true);

    let geom: Awaited<ReturnType<typeof probeModelGeometry>>;
    try {
      geom = await probeModelGeometry(ort, session, tileSize, hintScale);
    } catch (probeErr) {
      if (provider === 'CPU') throw probeErr;
      await fallbackToCpuSession();
      geom = await probeModelGeometry(ort, session, tileSize, hintScale);
    }

    const srcW = item.width;
    const srcH = item.height;
    const aiW = srcW * geom.scale;
    const aiH = srcH * geom.scale;
    const srcFps = item.fps > 0 ? item.fps : 25;
    const totalFramesEstimate =
      item.durationSec > 0 ? Math.max(1, Math.round(item.durationSec * srcFps)) : 0;

    const overlap = Math.min(16, Math.floor(Math.min(geom.tileW, geom.tileH) / 8));
    const tiles = computeTileGrid(
      srcW,
      srcH,
      Math.min(geom.tileW, geom.tileH),
      overlap,
      geom.fixedShape,
    );

    const targetDims = computeTargetDimensions(srcW, srcH, config.scaleFactor);
    const needsEncoderScale = targetDims.width !== aiW || targetDims.height !== aiH;

    const decoderArgs = ['-hide_banner', '-v', 'error', '-i', item.filePath];
    const preClean = buildPreCleanFilterChain(config.aiNoiseReduction);
    if (preClean) {
      decoderArgs.push('-vf', preClean);
    }
    decoderArgs.push('-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1');

    const runTileWithFallback = async (
      inputTensor: OrtTypes.Tensor,
    ): Promise<OrtTypes.InferenceSession.OnnxValueMapType> => {
      try {
        return await session.run({ [geom.inputName]: inputTensor });
      } catch (runErr) {
        if (provider === 'CPU') throw runErr;
        await fallbackToCpuSession();
        return await session.run({ [geom.inputName]: inputTensor });
      }
    };

    const runEncodePass = async (forceSoftware: boolean) => {
      const encoderArgs = buildFfmpegArgs(
        'pipe:0',
        item.filePath,
        outputPath,
        item,
        config,
        {
          applyScale: needsEncoderScale,
          hasSeparateAudioInput: true,
          rawInputVideo: {
            width: aiW,
            height: aiH,
            fps: srcFps,
            pixFmt: 'rgb24',
          },
          encoders: binaries.encoders,
          platform: binaries.platform,
          gpus: binaries.gpus,
          forceSoftware,
        },
      );

      const decoder = spawn(ffmpegPath, decoderArgs, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const encoder = spawn(ffmpegPath, encoderArgs, {
        windowsHide: true,
        // stdout -> 'ignore' (NUL / /dev/null) pour éviter tout blocage du buffer OS
        // sur les exports longs où FFmpeg émet `-progress pipe:1`.
        stdio: ['pipe', 'ignore', 'pipe'],
      });
      opts.registerChildren([decoder, encoder]);

      let decoderStderr = '';
      let encoderStderr = '';
      let encoderFailure: Error | null = null;

      decoder.stderr.on('data', (d: Buffer) => {
        decoderStderr = (decoderStderr + d.toString('utf-8')).slice(-2000);
      });
      encoder.stderr.on('data', (d: Buffer) => {
        encoderStderr = (encoderStderr + d.toString('utf-8')).slice(-3000);
      });

      const decoderDone = new Promise<number | null>((resolve, reject) => {
        decoder.on('error', reject);
        decoder.on('close', (code) => resolve(code));
      });
      decoderDone.catch(() => {});

      const encoderDone = new Promise<void>((resolve, reject) => {
        encoder.on('error', (err) => {
          encoderFailure = err;
          reject(err);
        });
        encoder.on('close', (code) => {
          if (opts.isCancelled()) {
            const err = new Error('CANCELLED');
            encoderFailure = err;
            reject(err);
          } else if (code === 0) {
            resolve();
          } else {
            const err = new Error(
              `Encodage vidéo échoué (code ${code}) : ${encoderStderr.trim().split(/\r?\n/).slice(-3).join(' | ') || 'erreur inconnue'}`,
            );
            encoderFailure = err;
            reject(err);
          }
        });
      });
      encoderDone.catch(() => {});

      const frameBytes = srcW * srcH * 3;
      const outAccum = new Float32Array(aiW * aiH * 3);
      const outWeight = new Float32Array(aiW * aiH);
      const outRgb = new Uint8Array(aiW * aiH * 3);

      let carry: Buffer = Buffer.alloc(0);
      let frameIndex = 0;
      const startedAt = Date.now();

      try {
        for await (const chunk of decoder.stdout) {
          if (opts.isCancelled()) {
            decoder.kill();
            encoder.kill();
            throw new Error('CANCELLED');
          }
          if (encoderFailure) {
            throw encoderFailure;
          }

          const buf = chunk as Buffer;
          carry = carry.length > 0 ? Buffer.concat([carry, buf]) : buf;

          while (carry.length >= frameBytes) {
            if (opts.isCancelled()) {
              decoder.kill();
              encoder.kill();
              throw new Error('CANCELLED');
            }
            if (encoderFailure) {
              throw encoderFailure;
            }

            const frameSlice = carry.subarray(0, frameBytes);
            carry = carry.subarray(frameBytes);

            outAccum.fill(0);
            outWeight.fill(0);

            for (let tileIdx = 0; tileIdx < tiles.length; tileIdx += 1) {
              if (opts.isCancelled()) {
                decoder.kill();
                encoder.kill();
                throw new Error('CANCELLED');
              }
              const tile = tiles[tileIdx];
              const inputData = rgb24TileToNchwFloat32(frameSlice, srcW, srcH, tile);
              const inputTensor = new ort.Tensor('float32', inputData, [
                1,
                3,
                tile.paddedH,
                tile.paddedW,
              ]);
              const results = await runTileWithFallback(inputTensor);
              const outTensor = results[geom.outputName];
              const outData = outTensor.data as Float32Array;
              const tileOutH = Number(outTensor.dims[2]);
              const tileOutW = Number(outTensor.dims[3]);

              blendNchwTileIntoOutput(
                outData,
                tileOutW,
                tileOutH,
                outAccum,
                outWeight,
                aiW,
                aiH,
                tile,
                geom.scale,
                overlap * geom.scale,
              );

              if (tiles.length > 1) {
                const tileFraction = (tileIdx + 1) / tiles.length;
                const partialFrames = frameIndex + tileFraction;
                const ratio =
                  totalFramesEstimate > 0
                    ? Math.min(0.99, partialFrames / totalFramesEstimate)
                    : Math.min(0.95, tileFraction * 0.5);
                const elapsedSec = (Date.now() - startedAt) / 1000;
                const eta =
                  totalFramesEstimate > 0 && partialFrames >= 0.5 && elapsedSec > 1.5
                    ? Math.max(
                        0,
                        Math.round(
                          (elapsedSec / partialFrames) *
                            Math.max(0, totalFramesEstimate - partialFrames),
                        ),
                      )
                    : null;
                emitProgressThrottled(
                  ratio,
                  `Traitement IA (${provider}) · image ${frameIndex + 1}${
                    totalFramesEstimate > 0 ? `/${totalFramesEstimate}` : ''
                  } · zone ${tileIdx + 1}/${tiles.length}`,
                  eta,
                  tileIdx === 0 || tileIdx === tiles.length - 1,
                );
              }
              await new Promise<void>((r) => setImmediate(r));
            }

            finalizeBlendedFrame(outAccum, outWeight, outRgb);
            if (encoderFailure) {
              throw encoderFailure;
            }
            try {
              await writeBufferWithBackpressure(encoder.stdin, outRgb);
            } catch (writeErr) {
              if (encoderFailure) throw encoderFailure;
              throw writeErr;
            }

            frameIndex += 1;
            const ratio =
              totalFramesEstimate > 0
                ? Math.min(0.99, frameIndex / totalFramesEstimate)
                : 0.5;
            const elapsedSec = (Date.now() - startedAt) / 1000;
            const eta =
              totalFramesEstimate > 0 && frameIndex >= 2 && elapsedSec > 0.5
                ? Math.max(
                    0,
                    Math.round(
                      (elapsedSec / frameIndex) *
                        Math.max(0, totalFramesEstimate - frameIndex),
                    ),
                  )
                : null;
            const pct = Math.min(99, Math.round(ratio * 100));
            emitProgressThrottled(
              ratio,
              `Traitement IA (${provider}) · image ${frameIndex}${
                totalFramesEstimate > 0 ? `/${totalFramesEstimate}` : ''
              } (${pct}%)`,
              eta,
              frameIndex === 1,
            );
          }
        }

        const decoderCode = await decoderDone;
        if (frameIndex === 0 || (decoderCode !== null && decoderCode !== 0)) {
          const detail = decoderStderr.trim().split(/\r?\n/).slice(-3).join(' | ');
          throw new Error(
            `Décodage de la vidéo source impossible (code ${decoderCode ?? '?'}) : ${
              detail || 'aucune image décodée (format source non pris en charge)'
            }`,
          );
        }

        emitProgressThrottled(0.99, 'Finalisation de l’encodage vidéo…', 0, true);
        encoder.stdin.end();
        await encoderDone;
      } catch (err) {
        if (!decoder.killed) decoder.kill();
        if (!encoder.killed) encoder.kill();
        if (encoderFailure && err !== encoderFailure) {
          throw encoderFailure;
        }
        throw err;
      } finally {
        opts.registerChildren([]);
      }
    };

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
    const attemptedHw = effectiveHw !== 'none' && isHwEligibleCodec;

    try {
      await runEncodePass(false);
    } catch (err) {
      if (
        opts.isCancelled() ||
        (err instanceof Error && err.message === 'CANCELLED') ||
        !attemptedHw
      ) {
        throw err;
      }
      await fsp.rm(outputPath, { force: true }).catch(() => {});
      await runEncodePass(true);
    }
  } finally {
    await session.release().catch(() => {});
  }
}

export interface OnnxWorkerStartMessage {
  type: 'start';
  payload: {
    item: MediaItem;
    config: ExportConfig;
    binaries: BinaryStatus;
    modelPath: string;
    hintScale?: number;
    tileSize: number;
    outputPath: string;
  };
}

export type OnnxWorkerInboundMessage = OnnxWorkerStartMessage | { type: 'cancel' };

export type OnnxWorkerOutboundMessage =
  | {
      type: 'progress';
      progressRatio: number;
      stageLabel: string;
      etaSeconds: number | null;
    }
  | { type: 'done' }
  | { type: 'error'; message: string; cancelled: boolean };

export async function runOnnxVideoPass(opts: RunOnnxPassOptions): Promise<void> {
  const workerPath = path.join(__dirname, 'onnxWorker.js');
  let utilityProcessApi: typeof import('electron').utilityProcess | undefined;

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as typeof import('electron');
    if (electron?.app?.isReady?.() && typeof electron?.utilityProcess?.fork === 'function') {
      utilityProcessApi = electron.utilityProcess;
    }
  } catch {
    // Hors Electron (tests unitaires)
  }

  if (!utilityProcessApi || !fs.existsSync(workerPath)) {
    return runOnnxVideoPassDirect(opts);
  }

  return new Promise<void>((resolve, reject) => {
    const child = utilityProcessApi!.fork(workerPath, [], {
      serviceName: 'AV X-Scaler AI Engine',
    });

    let settled = false;
    let killTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (killTimer) {
        clearTimeout(killTimer);
        killTimer = null;
      }
      opts.registerChildren([]);
    };

    const finishResolve = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    opts.registerCancelHook?.(() => {
      if (settled) return;
      try {
        child.postMessage({ type: 'cancel' } satisfies OnnxWorkerInboundMessage);
      } catch {
        // Ignorer si déjà fermé.
      }
      if (!killTimer) {
        killTimer = setTimeout(() => {
          try {
            child.kill();
          } catch {
            // Ignorer.
          }
        }, 1500);
      }
    });

    child.on('message', (raw: unknown) => {
      const msg = raw as OnnxWorkerOutboundMessage;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'progress') {
        opts.onProgress(msg.progressRatio, msg.stageLabel, msg.etaSeconds);
      } else if (msg.type === 'done') {
        finishResolve();
      } else if (msg.type === 'error') {
        finishReject(new Error(msg.cancelled ? 'CANCELLED' : msg.message));
      }
    });

    child.on('error', (type, location, report) => {
      finishReject(
        new Error(`Erreur du moteur IA isolé (${type}) : ${location} ${report ?? ''}`.trim()),
      );
    });

    child.on('exit', (code) => {
      if (settled) return;
      if (opts.isCancelled()) {
        finishReject(new Error('CANCELLED'));
      } else if (code === 0) {
        finishResolve();
      } else {
        finishReject(
          new Error(`Le processus moteur IA s’est arrêté de façon inattendue (code ${code}).`),
        );
      }
    });

    const startMsg: OnnxWorkerStartMessage = {
      type: 'start',
      payload: {
        item: opts.item,
        config: opts.config,
        binaries: opts.binaries,
        modelPath: opts.modelPath,
        hintScale: opts.hintScale,
        tileSize: opts.tileSize,
        outputPath: opts.outputPath,
      },
    };
    child.postMessage(startMsg);
  });
}
