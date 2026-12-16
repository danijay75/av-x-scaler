import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { detectBinaries } from '../src/main/binaries';
import { ExportQueueManager } from '../src/main/pipeline';
import { cleanupPreviewCache, preparePreviewMedia } from '../src/main/preview';
import { probeMediaFile } from '../src/main/probe';
import { DEFAULT_EXPORT_CONFIG, type BinaryStatus, type ExportConfig } from '../src/shared/types';

const execFileAsync = promisify(execFile);

describe('Pipeline réel FFmpeg / FFprobe', () => {
  let tmpDir: string;
  let sampleVideo: string;
  let binaries: BinaryStatus;

  beforeAll(async () => {
    binaries = await detectBinaries({
      ffmpegPath: '',
      ffprobePath: '',
      video2xPath: '',
      hardwareAccel: 'none',
      gpuIndex: 'auto',
    });
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'av-xscaler-e2e-'));
    sampleVideo = path.join(tmpDir, 'source_sample.mp4');

    if (binaries.ffmpeg.found && binaries.ffmpeg.path) {
      await execFileAsync(
        binaries.ffmpeg.path,
        [
          '-y',
          '-f',
          'lavfi',
          '-i',
          'testsrc=duration=1:size=640x360:rate=25',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:duration=1:sample_rate=48000',
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          sampleVideo,
        ],
        { windowsHide: true },
      );
    }
  });

  afterAll(async () => {
    await cleanupPreviewCache();
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('analyse puis exporte en x2 ProRes .mov + WAV, x3 DNxHR sans son, x2 H.264 .mp4 + AAC, x1 H.265 + MP3', async () => {
    if (!binaries.ffmpeg.found || !binaries.ffprobe.found || !binaries.ffprobe.path) {
      throw new Error('FFmpeg / FFprobe requis pour le test E2E');
    }

    const sourceItem = await probeMediaFile(
      binaries.ffprobe.path,
      sampleVideo,
      binaries.ffmpeg.path,
    );
    expect(sourceItem.width).toBe(640);
    expect(sourceItem.height).toBe(360);
    expect(sourceItem.hasAudio).toBe(true);
    expect(sourceItem.audioCodec).toBe('AAC');
    expect(sourceItem.thumbnailDataUrl).toMatch(/^data:image\/jpeg;base64,/);
    expect((sourceItem.thumbnailDataUrl ?? '').length).toBeGreaterThan(500);

    const runCase = async (cfg: ExportConfig) => {
      const queue = new ExportQueueManager();
      let doneOutput: string | undefined;
      let doneError: string | undefined;
      let doneStatus = '';

      await queue.start([sourceItem], cfg, binaries, {
        onProgress: () => {},
        onJobDone: (ev) => {
          doneStatus = ev.status;
          doneOutput = ev.outputPath;
          doneError = ev.errorMessage;
        },
        onQueueFinished: () => {},
      });

      expect(doneError).toBeUndefined();
      expect(doneStatus).toBe('done');
      expect(doneOutput).toBeDefined();
      return probeMediaFile(binaries.ffprobe.path!, doneOutput!);
    };

    // 1) x2 ProRes 422 HQ .mov + WAV PCM 24-bit (mode standard sans réseau neuronal)
    const out1 = await runCase({
      ...DEFAULT_EXPORT_CONFIG,
      aiModelPreset: 'none',
      scaleFactor: 2,
      container: 'mov',
      videoCodec: 'prores',
      videoProfile: 'hq',
      audioMode: 'transcode',
      audioCodec: 'pcm_s24le',
      outputMode: 'custom_dir',
      customOutputDir: tmpDir,
    });
    expect(out1.width).toBe(1280);
    expect(out1.height).toBe(720);
    expect(out1.videoCodecRaw).toBe('prores');
    expect(out1.pixFmt).toBe('yuv422p10le');
    expect(out1.audioCodecRaw).toBe('pcm_s24le');

    // Vérification prévisualisation : direct pour source H.264, proxy pour ProRes .mov
    const directRes = await preparePreviewMedia(
      sampleVideo,
      binaries.ffmpeg.path,
      binaries.ffprobe.path,
      false,
      {
        extension: sourceItem.extension,
        videoCodecRaw: sourceItem.videoCodecRaw,
        bitDepth: sourceItem.bitDepth,
        hasAudio: sourceItem.hasAudio,
        audioCodecRaw: sourceItem.audioCodecRaw,
      },
    );
    expect(directRes.mode).toBe('direct');

    const proxyRes = await preparePreviewMedia(
      out1.filePath,
      binaries.ffmpeg.path,
      binaries.ffprobe.path,
      false,
    );
    expect(proxyRes.mode).toBe('proxy');
    expect(proxyRes.url).toMatch(/^avx-media:\/\/stream\?path=/);

    // 2) x3 DNxHR HQ .mov + son supprimé
    const out2 = await runCase({
      ...DEFAULT_EXPORT_CONFIG,
      aiModelPreset: 'none',
      scaleFactor: 3,
      container: 'mov',
      videoCodec: 'dnxhr',
      videoProfile: 'dnxhr_hq',
      audioMode: 'remove',
      outputMode: 'custom_dir',
      customOutputDir: tmpDir,
    });
    expect(out2.width).toBe(1920);
    expect(out2.height).toBe(1080);
    expect(out2.videoCodecRaw).toBe('dnxhd');
    expect(out2.hasAudio).toBe(false);

    // 3) x2 H.264 8-bit .mp4 + curseurs netteté/bruit + AAC 256k
    const out3 = await runCase({
      ...DEFAULT_EXPORT_CONFIG,
      aiModelPreset: 'none',
      scaleFactor: 2,
      aiSharpness: 0.4,
      aiNoiseReduction: 0.3,
      container: 'mp4',
      videoCodec: 'h264',
      videoBitDepth: 8,
      hardwareAccel: 'none',
      audioMode: 'transcode',
      audioCodec: 'aac',
      audioBitrateKbps: 256,
      outputMode: 'custom_dir',
      customOutputDir: tmpDir,
    });
    expect(out3.width).toBe(1280);
    expect(out3.height).toBe(720);
    expect(out3.videoCodecRaw).toBe('h264');
    expect(out3.bitDepth).toBe(8);
    expect(out3.audioCodecRaw).toBe('aac');

    // 4) x1 H.265 10-bit .mp4 + MP3 192k
    const out4 = await runCase({
      ...DEFAULT_EXPORT_CONFIG,
      aiModelPreset: 'none',
      scaleFactor: 1,
      aiSharpness: 0.2,
      aiNoiseReduction: 0.1,
      container: 'mp4',
      videoCodec: 'h265',
      videoBitDepth: 10,
      hardwareAccel: 'none',
      audioMode: 'transcode',
      audioCodec: 'mp3',
      audioBitrateKbps: 192,
      outputMode: 'custom_dir',
      customOutputDir: tmpDir,
    });
    expect(out4.width).toBe(640);
    expect(out4.height).toBe(360);
    expect(out4.videoCodecRaw).toBe('hevc');
    expect(out4.pixFmt).toBe('yuv420p10le');
    expect(out4.bitDepth).toBe(10);
    expect(out4.audioCodecRaw).toBe('mp3');

    // 5) x1 AV1 8-bit .mp4 + changement FPS 25 -> 50 + son supprimé
    const out5 = await runCase({
      ...DEFAULT_EXPORT_CONFIG,
      aiModelPreset: 'none',
      scaleFactor: 1,
      targetFps: '50',
      fpsMode: 'standard',
      container: 'mp4',
      videoCodec: 'av1',
      videoBitDepth: 8,
      hardwareAccel: 'none',
      audioMode: 'remove',
      outputMode: 'custom_dir',
      customOutputDir: tmpDir,
    });
    expect(out5.width).toBe(640);
    expect(out5.height).toBe(360);
    expect(out5.videoCodecRaw).toBe('av1');
    expect(out5.bitDepth).toBe(8);
    expect(out5.fps).toBe(50);
    expect(out5.hasAudio).toBe(false);

    // 6) x2 H.265 10-bit .mov en mode GPU auto (vpp_amf/scale_cuda/scale_qsv ou repli)
    const out6 = await runCase({
      ...DEFAULT_EXPORT_CONFIG,
      aiModelPreset: 'none',
      scaleFactor: 2,
      container: 'mov',
      videoCodec: 'h265',
      videoBitDepth: 10,
      hardwareAccel: 'auto',
      useHardwareAccel: true,
      audioMode: 'remove',
      outputMode: 'custom_dir',
      customOutputDir: tmpDir,
    });
    expect(out6.width).toBe(1280);
    expect(out6.height).toBe(720);
    expect(out6.videoCodecRaw).toBe('hevc');
    expect(out6.bitDepth).toBe(10);
  }, 60000);
});
