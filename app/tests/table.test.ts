import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FILTERS,
  filterAndSortMediaItems,
} from '../src/renderer/utils/tableFilterSort';
import type { MediaItem } from '../src/shared/types';

function makeItem(id: string, partial: Partial<MediaItem>): MediaItem {
  return {
    id,
    filePath: `C:\\video\\${id}.mov`,
    fileName: `${id}.mov`,
    extension: '.mov',
    fileSizeBytes: 1000,
    durationSec: 10,
    width: 1920,
    height: 1080,
    fps: 25,
    aspectRatio: '16:9',
    videoCodec: 'H.264',
    videoCodecRaw: 'h264',
    videoProfile: 'High',
    pixFmt: 'yuv420p',
    bitDepth: 8,
    hasAlpha: false,
    videoBitrateKbps: 5000,
    hasAudio: true,
    audioCodec: 'AAC',
    audioCodecRaw: 'aac',
    audioBitrateKbps: 192,
    audioSampleRateHz: 48000,
    audioChannels: 2,
    audioChannelLayout: 'stereo',
    selected: true,
    status: 'idle',
    progress: 0,
    ...partial,
  };
}

describe('filterAndSortMediaItems', () => {
  const sample: MediaItem[] = [
    makeItem('alpha', {
      width: 1280,
      height: 720,
      fileSizeBytes: 50_000_000,
      videoCodec: 'H.264',
      hasAudio: true,
      audioCodec: 'AAC',
      audioBitrateKbps: 192,
    }),
    makeItem('beta', {
      width: 3840,
      height: 2160,
      fileSizeBytes: 250_000_000,
      videoCodec: 'ProRes (HQ)',
      pixFmt: 'yuva444p10le',
      hasAlpha: true,
      hasAudio: true,
      audioCodec: 'PCM / WAV',
      audioBitrateKbps: 2304,
    }),
    makeItem('gamma', {
      width: 1920,
      height: 1080,
      fileSizeBytes: 12_000_000,
      videoCodec: 'H.265 / HEVC',
      hasAudio: false,
      audioCodec: 'Aucun',
      audioBitrateKbps: null,
    }),
  ];

  it('trie numériquement par taille et dimensions croissant/décroissant', () => {
    const bySizeDesc = filterAndSortMediaItems(sample, DEFAULT_FILTERS, {
      column: 'fileSizeBytes',
      direction: 'desc',
    });
    expect(bySizeDesc.map((i) => i.id)).toEqual(['beta', 'alpha', 'gamma']);

    const byDimAsc = filterAndSortMediaItems(sample, DEFAULT_FILTERS, {
      column: 'dimensions',
      direction: 'asc',
    });
    expect(byDimAsc.map((i) => i.id)).toEqual(['alpha', 'gamma', 'beta']);
  });

  it('filtre par présence de son, codec audio et résolution', () => {
    const muteOnly = filterAndSortMediaItems(
      sample,
      { ...DEFAULT_FILTERS, audio: 'without_audio' },
      { column: 'fileName', direction: 'asc' },
    );
    expect(muteOnly.map((i) => i.id)).toEqual(['gamma']);

    const wavOnly = filterAndSortMediaItems(
      sample,
      { ...DEFAULT_FILTERS, audioCodec: 'PCM / WAV' },
      { column: 'fileName', direction: 'asc' },
    );
    expect(wavOnly.map((i) => i.id)).toEqual(['beta']);

    const fhdOnly = filterAndSortMediaItems(
      sample,
      { ...DEFAULT_FILTERS, resolution: 'fhd' },
      { column: 'fileName', direction: 'asc' },
    );
    expect(fhdOnly.map((i) => i.id)).toEqual(['gamma']);
  });

  it('filtre et trie selon la présence d’une couche alpha', () => {
    const withAlpha = filterAndSortMediaItems(
      sample,
      { ...DEFAULT_FILTERS, alpha: 'with_alpha' },
      { column: 'fileName', direction: 'asc' },
    );
    expect(withAlpha.map((i) => i.id)).toEqual(['beta']);

    const withoutAlpha = filterAndSortMediaItems(
      sample,
      { ...DEFAULT_FILTERS, alpha: 'without_alpha' },
      { column: 'fileName', direction: 'asc' },
    );
    expect(withoutAlpha.map((i) => i.id)).toEqual(['alpha', 'gamma']);

    const sortedAlphaDesc = filterAndSortMediaItems(sample, DEFAULT_FILTERS, {
      column: 'hasAlpha',
      direction: 'desc',
    });
    expect(sortedAlphaDesc[0].id).toBe('beta');
  });
});
