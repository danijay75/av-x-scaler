import type { MediaItem } from '../../shared/types';

export interface BatchProgressInfo {
  percent: number;
  completedCount: number;
  finishedCount: number;
  totalCount: number;
  activeItem: MediaItem | null;
}

export interface MediaStatusSummary {
  total: number;
  done: number;
  active: number;
  queued: number;
  cancelled: number;
  cancelledInterrupted: number;
  cancelledUnstarted: number;
  idle: number;
  error: number;
  pendingCount: number;
  selectableUnprocessedCount: number;
}

export function clampProgress(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  return Math.min(100, Math.max(0, Math.round(progress)));
}

export function computeBatchProgress(
  items: MediaItem[],
  batchIds: string[],
): BatchProgressInfo {
  if (batchIds.length === 0) {
    return {
      percent: 0,
      completedCount: 0,
      finishedCount: 0,
      totalCount: 0,
      activeItem: null,
    };
  }

  const batchSet = new Set(batchIds);
  const batchItems = items.filter((item) => batchSet.has(item.id));
  if (batchItems.length === 0) {
    return {
      percent: 0,
      completedCount: 0,
      finishedCount: 0,
      totalCount: 0,
      activeItem: null,
    };
  }

  let progressSum = 0;
  let completedCount = 0;
  let finishedCount = 0;
  let activeItem: MediaItem | null = null;

  for (const item of batchItems) {
    if (item.status === 'done') {
      progressSum += 100;
      completedCount += 1;
      finishedCount += 1;
    } else if (item.status === 'error') {
      progressSum += 100;
      finishedCount += 1;
    } else if (item.status === 'upscaling' || item.status === 'encoding') {
      progressSum += clampProgress(item.progress);
      if (!activeItem) {
        activeItem = item;
      }
    }
  }

  return {
    percent: Math.round(progressSum / batchItems.length),
    completedCount,
    finishedCount,
    totalCount: batchItems.length,
    activeItem,
  };
}

export function summarizeMediaStatuses(items: MediaItem[]): MediaStatusSummary {
  let done = 0;
  let active = 0;
  let queued = 0;
  let cancelled = 0;
  let cancelledInterrupted = 0;
  let cancelledUnstarted = 0;
  let idle = 0;
  let error = 0;
  let selectableUnprocessedCount = 0;

  for (const item of items) {
    switch (item.status) {
      case 'done':
        done += 1;
        break;
      case 'upscaling':
      case 'encoding':
        active += 1;
        break;
      case 'queued':
        queued += 1;
        break;
      case 'cancelled':
        cancelled += 1;
        if (clampProgress(item.progress) > 0) {
          cancelledInterrupted += 1;
        } else {
          cancelledUnstarted += 1;
        }
        break;
      case 'error':
        error += 1;
        break;
      case 'idle':
      default:
        idle += 1;
        break;
    }

    if (item.status !== 'done' && !item.sourceTrashed) {
      selectableUnprocessedCount += 1;
    }
  }

  return {
    total: items.length,
    done,
    active,
    queued,
    cancelled,
    cancelledInterrupted,
    cancelledUnstarted,
    idle,
    error,
    pendingCount: idle + queued,
    selectableUnprocessedCount,
  };
}
