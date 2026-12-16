import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectAlphaChannel, generateThumbnailDataUrl, parseFfprobeOutput } from '../src/main/probe';

describe('parseFfprobeOutput', () => {
  it('extrait correctement les métadonnées vidéo et audio PCM/WAV', () => {
    const sample = JSON.stringify({
      format: { duration: '12.500', size: '52428800' },
      streams: [
        {
          codec_type: 'video',
          codec_name: 'prores',
          profile: 'HQ',
          width: 1920,
          height: 1080,
          pix_fmt: 'yuv422p10le',
          bits_per_raw_sample: '10',
          avg_frame_rate: '25/1',
          bit_rate: '184000000',
        },
        {
          codec_type: 'audio',
          codec_name: 'pcm_s24le',
          sample_rate: '48000',
          channels: 2,
          channel_layout: 'stereo',
          bits_per_sample: 24,
        },
      ],
    });

    const item = parseFfprobeOutput(path.join('/medias', 'clip_master.mov'), 52428800, sample);
    expect(item.fileName).toBe('clip_master.mov');
    expect(item.extension).toBe('.mov');
    expect(item.width).toBe(1920);
    expect(item.height).toBe(1080);
    expect(item.fps).toBe(25);
    expect(item.aspectRatio).toBe('16:9');
    expect(item.videoCodec).toBe('ProRes (HQ)');
    expect(item.bitDepth).toBe(10);
    expect(item.hasAudio).toBe(true);
    expect(item.audioCodec).toBe('PCM / WAV');
    expect(item.audioBitrateKbps).toBe(2304);
    expect(item.audioSampleRateHz).toBe(48000);
    expect(item.audioChannels).toBe(2);
    expect(item.hasAlpha).toBe(false);
  });

  it('détecte la couche alpha via pix_fmt ou alpha_mode au chargement', () => {
    expect(detectAlphaChannel({ pix_fmt: 'yuva444p10le' })).toBe(true);
    expect(detectAlphaChannel({ pix_fmt: 'rgba' })).toBe(true);
    expect(detectAlphaChannel({ pix_fmt: 'yuv420p', tags: { alpha_mode: '1' } })).toBe(true);
    expect(detectAlphaChannel({ pix_fmt: 'yuv422p10le' })).toBe(false);

    const alphaJson = JSON.stringify({
      format: { duration: '4.0' },
      streams: [
        {
          codec_type: 'video',
          codec_name: 'prores',
          profile: '4444',
          width: 1920,
          height: 1080,
          pix_fmt: 'yuva444p10le',
          avg_frame_rate: '25/1',
        },
      ],
    });
    const item = parseFfprobeOutput('C:\\medias\\overlay_4444.mov', 2048, alphaJson);
    expect(item.hasAlpha).toBe(true);
  });

  it('gère proprement un fichier sans piste audio', () => {
    const sample = JSON.stringify({
      format: { duration: '8.0' },
      streams: [
        {
          codec_type: 'video',
          codec_name: 'h264',
          profile: 'High',
          width: 1280,
          height: 720,
          pix_fmt: 'yuv420p',
          r_frame_rate: '30000/1001',
        },
      ],
    });

    const item = parseFfprobeOutput('/tmp/mute_clip.mp4', 1048576, sample);
    expect(item.hasAudio).toBe(false);
    expect(item.audioCodec).toBe('Aucun');
    expect(item.audioBitrateKbps).toBeNull();
    expect(item.fps).toBe(29.97);
    expect(item.videoCodec).toBe('H.264');
    expect(item.bitDepth).toBe(8);
  });

  it('génère une vignette JPEG valide même sur une vidéo RGBA courte (< 12 images)', async () => {
    const tmpFile = path.join(os.tmpdir(), `avx_thumb_rgba_${Date.now()}.mov`);
    try {
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-hide_banner',
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'testsrc=size=320x240:rate=30:duration=0.2',
          '-pix_fmt',
          'rgba',
          '-c:v',
          'png',
          tmpFile,
        ],
        { windowsHide: true },
      );
      const dataUrl = await generateThumbnailDataUrl('ffmpeg', tmpFile);
      expect(dataUrl).toBeDefined();
      expect(dataUrl?.startsWith('data:image/jpeg;base64,')).toBe(true);
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  });
});
