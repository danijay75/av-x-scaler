import type { MediaItem } from '../../shared/types';

export type SortColumn =
  | 'fileName'
  | 'dimensions'
  | 'fileSizeBytes'
  | 'durationSec'
  | 'videoCodec'
  | 'hasAlpha'
  | 'hasAudio'
  | 'audioCodec'
  | 'audioBitrateKbps';

export type SortDirection = 'asc' | 'desc';

export type AudioFilter = 'all' | 'with_audio' | 'without_audio';
export type AlphaFilter = 'all' | 'with_alpha' | 'without_alpha';
export type ResolutionBucket = 'all' | 'sd' | 'hd' | 'fhd' | 'uhd';
export type StatusFilter = 'all' | 'done' | 'unprocessed' | 'cancelled' | 'error';

export interface TableFilters {
  search: string;
  audio: AudioFilter;
  alpha: AlphaFilter;
  videoCodec: string;
  audioCodec: string;
  resolution: ResolutionBucket;
  status: StatusFilter;
}

export interface TableSortState {
  column: SortColumn;
  direction: SortDirection;
}

export const DEFAULT_FILTERS: TableFilters = {
  search: '',
  audio: 'all',
  alpha: 'all',
  videoCodec: 'all',
  audioCodec: 'all',
  resolution: 'all',
  status: 'all',
};

function matchesResolution(item: MediaItem, bucket: ResolutionBucket): boolean {
  if (bucket === 'all') return true;
  const maxDim = Math.max(item.width, item.height);
  switch (bucket) {
    case 'sd':
      return maxDim < 1260;
    case 'hd':
      return maxDim >= 1260 && maxDim < 1900;
    case 'fhd':
      return maxDim >= 1900 && maxDim < 3800;
    case 'uhd':
      return maxDim >= 3800;
  }
}

export function filterAndSortMediaItems(
  items: MediaItem[],
  filters: TableFilters,
  sort: TableSortState,
): MediaItem[] {
  const query = filters.search.trim().toLowerCase();

  const filtered = items.filter((item) => {
    if (query) {
      const hay = `${item.fileName} ${item.videoCodec} ${item.audioCodec} ${item.width}x${item.height}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    if (filters.audio === 'with_audio' && !item.hasAudio) return false;
    if (filters.audio === 'without_audio' && item.hasAudio) return false;
    if (filters.alpha === 'with_alpha' && !item.hasAlpha) return false;
    if (filters.alpha === 'without_alpha' && item.hasAlpha) return false;
    if (filters.videoCodec !== 'all' && item.videoCodec !== filters.videoCodec) return false;
    if (filters.audioCodec !== 'all' && item.audioCodec !== filters.audioCodec) return false;
    if (!matchesResolution(item, filters.resolution)) return false;
    if (filters.status === 'done' && item.status !== 'done') return false;
    if (filters.status === 'unprocessed' && item.status === 'done') return false;
    if (filters.status === 'cancelled' && item.status !== 'cancelled') return false;
    if (filters.status === 'error' && item.status !== 'error') return false;
    return true;
  });

  const factor = sort.direction === 'asc' ? 1 : -1;

  return [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (sort.column) {
      case 'fileName':
        cmp = a.fileName.localeCompare(b.fileName, 'fr', { sensitivity: 'base' });
        break;
      case 'dimensions':
        cmp = a.width * a.height - b.width * b.height;
        break;
      case 'fileSizeBytes':
        cmp = a.fileSizeBytes - b.fileSizeBytes;
        break;
      case 'durationSec':
        cmp = a.durationSec - b.durationSec;
        break;
      case 'videoCodec':
        cmp = a.videoCodec.localeCompare(b.videoCodec, 'fr', { sensitivity: 'base' });
        break;
      case 'hasAlpha':
        cmp = Number(a.hasAlpha) - Number(b.hasAlpha);
        break;
      case 'hasAudio':
        cmp = Number(a.hasAudio) - Number(b.hasAudio);
        break;
      case 'audioCodec':
        cmp = a.audioCodec.localeCompare(b.audioCodec, 'fr', { sensitivity: 'base' });
        break;
      case 'audioBitrateKbps':
        cmp = (a.audioBitrateKbps ?? -1) - (b.audioBitrateKbps ?? -1);
        break;
    }
    if (cmp !== 0) return cmp * factor;
    return a.fileName.localeCompare(b.fileName, 'fr', { sensitivity: 'base' });
  });
}
