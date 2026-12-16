import { describe, expect, it } from 'vitest';
import {
  clampProgress,
  computeBatchProgress,
  summarizeMediaStatuses,
} from '../src/renderer/utils/exportStatus';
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

  it('filtre par état de conversion (done, unprocessed, cancelled, error)', () => {
    const itemsWithStatus: MediaItem[] = [
      makeItem('done1', { status: 'done', progress: 100 }),
      makeItem('idle1', { status: 'idle', progress: 0 }),
      makeItem('cancel1', { status: 'cancelled', progress: 42 }),
      makeItem('cancel2', { status: 'cancelled', progress: 0 }),
      makeItem('err1', { status: 'error', progress: 18 }),
    ];

    const byStatus = (status: typeof DEFAULT_FILTERS.status) =>
      filterAndSortMediaItems(
        itemsWithStatus,
        { ...DEFAULT_FILTERS, status },
        { column: 'fileName', direction: 'asc' },
      ).map((i) => i.id);

    expect(byStatus('done')).toEqual(['done1']);
    expect(byStatus('unprocessed')).toEqual(['cancel1', 'cancel2', 'err1', 'idle1']);
    expect(byStatus('cancelled')).toEqual(['cancel1', 'cancel2']);
    expect(byStatus('error')).toEqual(['err1']);
  });
});

describe('exportStatus (progression de lot et résumé des statuts)', () => {
  it('calcule clampProgress et computeBatchProgress sur un lot mixte et un lot vide', () => {
    expect(clampProgress(-5)).toBe(0);
    expect(clampProgress(120.4)).toBe(100);
    expect(clampProgress(Number.NaN)).toBe(0);

    const items: MediaItem[] = [
      makeItem('a', { status: 'done', progress: 100 }),
      makeItem('b', { status: 'error', progress: 30 }),
      makeItem('c', { status: 'encoding', progress: 50 }),
      makeItem('d', { status: 'queued', progress: 0 }),
      makeItem('outside', { status: 'done', progress: 100 }),
    ];

    expect(computeBatchProgress(items, [])).toEqual({
      percent: 0,
      completedCount: 0,
      finishedCount: 0,
      totalCount: 0,
      activeItem: null,
    });

    const batch = computeBatchProgress(items, ['a', 'b', 'c', 'd']);
    // (100 + 100 + 50 + 0) / 4 = 62.5 -> 63
    expect(batch.percent).toBe(63);
    expect(batch.completedCount).toBe(1);
    expect(batch.finishedCount).toBe(2);
    expect(batch.totalCount).toBe(4);
    expect(batch.activeItem?.id).toBe('c');
  });

  it('distingue dans summarizeMediaStatuses les convertis, annulés en cours, annulés non démarrés et non traités', () => {
    const items: MediaItem[] = [
      makeItem('done_clean', { status: 'done', progress: 100 }),
      makeItem('done_trashed', { status: 'done', progress: 100, sourceTrashed: true }),
      makeItem('active1', { status: 'upscaling', progress: 60 }),
      makeItem('queued1', { status: 'queued', progress: 0 }),
      makeItem('idle1', { status: 'idle', progress: 0 }),
      makeItem('cancel_mid', { status: 'cancelled', progress: 45 }),
      makeItem('cancel_zero', { status: 'cancelled', progress: 0 }),
      makeItem('err1', { status: 'error', progress: 12 }),
    ];

    expect(summarizeMediaStatuses(items)).toEqual({
      total: 8,
      done: 2,
      active: 1,
      queued: 1,
      cancelled: 2,
      cancelledInterrupted: 1,
      cancelledUnstarted: 1,
      idle: 1,
      error: 1,
      pendingCount: 2,
      selectableUnprocessedCount: 6,
    });
  });
});
