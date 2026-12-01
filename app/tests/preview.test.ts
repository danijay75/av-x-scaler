import { describe, expect, it } from 'vitest';
import { canDirectPlayInChromium } from '../src/main/preview';

describe('canDirectPlayInChromium', () => {
  it('autorise la lecture directe pour MP4 H.264 8-bit AAC', () => {
    expect(
      canDirectPlayInChromium({
        extension: '.mp4',
        videoCodecRaw: 'h264',
        bitDepth: 8,
        hasAudio: true,
        audioCodecRaw: 'aac',
      }),
    ).toBe(true);
  });

  it('demande un proxy pour ProRes .mov, DNxHR, 10-bit et audio PCM', () => {
    expect(
      canDirectPlayInChromium({
        extension: '.mov',
        videoCodecRaw: 'prores',
        bitDepth: 10,
        hasAudio: true,
        audioCodecRaw: 'pcm_s24le',
      }),
    ).toBe(false);

    expect(
      canDirectPlayInChromium({
        extension: '.mp4',
        videoCodecRaw: 'hevc',
        bitDepth: 10,
        hasAudio: false,
        audioCodecRaw: '',
      }),
    ).toBe(false);

    expect(
      canDirectPlayInChromium({
        extension: '.mp4',
        videoCodecRaw: 'h264',
        bitDepth: 8,
        hasAudio: true,
        audioCodecRaw: 'pcm_s16le',
      }),
    ).toBe(false);
  });
});
