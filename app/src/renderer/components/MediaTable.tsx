import { Fragment, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Ban,
  CheckCircle2,
  Clock,
  FileX2,
  Film,
  FolderOpen,
  Loader2,
  Play,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { computeTargetDimensions } from '../../shared/exportLogic';
import type { MediaItem, MediaStatus, ScaleFactor } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/translations';
import { clampProgress } from '../utils/exportStatus';
import {
  formatBitrate,
  formatBytes,
  formatChannelLabel,
  formatDuration,
  formatSampleRate,
  getResolutionTag,
} from '../utils/formatters';
import type { SortColumn, TableSortState } from '../utils/tableFilterSort';

interface MediaTableProps {
  items: MediaItem[];
  totalItemsCount: number;
  scaleFactor: ScaleFactor;
  sort: TableSortState;
  isExporting: boolean;
  onSortChange: (column: SortColumn) => void;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: (checked: boolean) => void;
  onRemoveItem: (id: string) => void;
  onDropFiles: (paths: string[]) => void;
  onImportClick: () => void;
  onRevealOutput: (outputPath: string) => void;
  onCleanupSingleItem: (item: MediaItem) => void;
  onPreviewItem: (item: MediaItem) => void;
  onInspectError: (item: MediaItem) => void;
}

interface ColumnDef {
  id: SortColumn;
  labelKey: TranslationKey;
  align?: 'left' | 'right';
}

const COLUMNS: ColumnDef[] = [
  { id: 'fileName', labelKey: 'table.col.fileName' },
  { id: 'dimensions', labelKey: 'table.col.dimensions' },
  { id: 'fileSizeBytes', labelKey: 'table.col.fileSize', align: 'right' },
  { id: 'durationSec', labelKey: 'table.col.durationFps' },
  { id: 'videoCodec', labelKey: 'table.col.videoCodec' },
  { id: 'hasAlpha', labelKey: 'table.col.alpha' },
  { id: 'hasAudio', labelKey: 'table.col.audio' },
  { id: 'audioCodec', labelKey: 'table.col.audioCodec' },
  { id: 'audioBitrateKbps', labelKey: 'table.col.audioBitrate', align: 'right' },
];

const TOTAL_COLUMNS = COLUMNS.length + 3;

function getRowVisualTheme(
  status: MediaStatus,
  selected: boolean,
): { rowClass: string; borderLeftClass: string } {
  switch (status) {
    case 'done':
      return {
        rowClass: 'bg-[#4D9A70]/[0.11] hover:bg-[#4D9A70]/[0.17]',
        borderLeftClass: 'border-l-[3px] border-l-[#4D9A70]',
      };
    case 'upscaling':
    case 'encoding':
      return {
        rowClass: 'bg-[#4F7CAC]/[0.13] hover:bg-[#4F7CAC]/[0.18]',
        borderLeftClass: 'border-l-[3px] border-l-[#4F7CAC]',
      };
    case 'queued':
      return {
        rowClass: 'bg-[#1B1E24] hover:bg-[#22262E]',
        borderLeftClass: 'border-l-[3px] border-l-[#636A78]',
      };
    case 'cancelled':
      return {
        rowClass: 'bg-[#C49A45]/[0.10] hover:bg-[#C49A45]/[0.16]',
        borderLeftClass: 'border-l-[3px] border-l-[#C49A45]',
      };
    case 'error':
      return {
        rowClass: 'bg-[#C45C5C]/[0.11] hover:bg-[#C45C5C]/[0.17]',
        borderLeftClass: 'border-l-[3px] border-l-[#C45C5C]',
      };
    case 'idle':
    default:
      return {
        rowClass: selected
          ? 'bg-[#181A1E]/55 hover:bg-[#1F2228]'
          : 'bg-[#111214] hover:bg-[#181A1E]/40 opacity-70',
        borderLeftClass: 'border-l-[3px] border-l-[#2F3440]',
      };
  }
}

export function MediaTable({
  items,
  totalItemsCount,
  scaleFactor,
  sort,
  isExporting,
  onSortChange,
  onToggleSelect,
  onToggleSelectAll,
  onRemoveItem,
  onDropFiles,
  onImportClick,
  onRevealOutput,
  onCleanupSingleItem,
  onPreviewItem,
  onInspectError,
}: MediaTableProps) {
  const { t } = useI18n();
  const [isDragging, setIsDragging] = useState(false);

  const allSelected = items.length > 0 && items.every((item) => item.selected);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isExporting) return;

    const files = Array.from(e.dataTransfer.files);
    const paths = files
      .map((file) => window.avXscaler.getPathForFile(file))
      .filter((p) => Boolean(p));
    if (paths.length > 0) {
      onDropFiles(paths);
    }
  };

  const renderSortIcon = (column: SortColumn) => {
    if (sort.column !== column) {
      return <ArrowUpDown className="w-3 h-3 text-[#636A78] opacity-60 group-hover:opacity-100" />;
    }
    return sort.direction === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#4F7CAC]" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#4F7CAC]" />
    );
  };

  return (
    <div
      className="relative flex-1 min-h-0 flex flex-col bg-[#111214]"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Overlay glisser-déposer */}
      {isDragging && (
        <div className="absolute inset-3 z-20 rounded-xl border-2 border-dashed border-[#4F7CAC] bg-[#181A1E]/90 backdrop-blur-xs flex flex-col items-center justify-center gap-2 pointer-events-none">
          <Upload className="w-8 h-8 text-[#4F7CAC]" />
          <p className="text-[14px] font-medium text-[#ECEEF2]">
            {t('table.dropTitle')}
          </p>
          <p className="text-[12px] text-[#9BA1AE]">
            {t('table.dropSubtitle')}
          </p>
        </div>
      )}

      {/* État vide */}
      {totalItemsCount === 0 ? (
        <div className="flex-1 flex items-center justify-center p-8">
          <button
            type="button"
            onClick={onImportClick}
            className="w-full max-w-lg rounded-xl border border-dashed border-[#2C313A] hover:border-[#4F7CAC] bg-[#181A1E]/60 hover:bg-[#181A1E] p-10 flex flex-col items-center text-center gap-3.5 transition-colors cursor-pointer group"
          >
            <div className="w-12 h-12 rounded-xl bg-[#111214] border border-[#262930] group-hover:border-[#4F7CAC]/60 flex items-center justify-center transition-colors">
              <Film className="w-6 h-6 text-[#9BA1AE] group-hover:text-[#4F7CAC] transition-colors" />
            </div>
            <div className="space-y-1">
              <p className="text-[15px] font-medium text-[#ECEEF2]">
                {t('table.emptyTitle')}
              </p>
              <p className="text-[12px] text-[#9BA1AE]">
                {t('table.emptyDesc')}
              </p>
            </div>
            <span className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1F2228] border border-[#2C313A] text-[12px] font-medium text-[#ECEEF2]">
              <Upload className="w-3.5 h-3.5 text-[#4F7CAC]" />
              {t('table.chooseFiles')}
            </span>
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-2">
          <p className="text-[14px] font-medium text-[#ECEEF2]">
            {t('table.noMatchTitle')}
          </p>
          <p className="text-[12px] text-[#9BA1AE]">
            {t('table.noMatchDesc')}
          </p>
        </div>
      ) : (
        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-[#181A1E] border-b border-[#262930]">
              <tr>
                <th className="w-10 px-3 py-2.5 text-center">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    disabled={isExporting}
                    onChange={(e) => onToggleSelectAll(e.target.checked)}
                    aria-label={t('table.selectAll')}
                    className="w-3.5 h-3.5 accent-[#4F7CAC] rounded cursor-pointer"
                  />
                </th>
                <th className="w-[76px] px-2 py-2.5 text-[11px] font-medium uppercase tracking-wider text-[#9BA1AE]">
                  {t('table.col.preview')}
                </th>
                {COLUMNS.map((col) => (
                  <th
                    key={col.id}
                    className={`px-3 py-2.5 text-[11px] font-medium uppercase tracking-wider text-[#9BA1AE] select-none ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSortChange(col.id)}
                      className={`group inline-flex items-center gap-1.5 hover:text-[#ECEEF2] transition-colors cursor-pointer ${
                        col.align === 'right' ? 'flex-row-reverse' : ''
                      }`}
                    >
                      <span>{t(col.labelKey)}</span>
                      {renderSortIcon(col.id)}
                    </button>
                  </th>
                ))}
                <th className="min-w-[148px] px-3 py-2.5 text-right text-[11px] font-medium uppercase tracking-wider text-[#9BA1AE]">
                  {t('table.col.status')}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const target = computeTargetDimensions(item.width, item.height, scaleFactor);
                const resTag = getResolutionTag(item.width, item.height);
                const isConverting =
                  item.status === 'upscaling' || item.status === 'encoding';
                const clampedProgress = clampProgress(item.progress);
                const { rowClass, borderLeftClass } = getRowVisualTheme(
                  item.status,
                  item.selected,
                );

                return (
                  <Fragment key={item.id}>
                    <tr
                      className={`group transition-colors ${rowClass} ${
                        isConverting ? '' : 'border-b border-[#1E2127]'
                      }`}
                    >
                      {/* Sélection */}
                      <td className={`px-3 py-2.5 text-center ${borderLeftClass}`}>
                      <input
                        type="checkbox"
                        checked={item.selected}
                        disabled={isExporting || Boolean(item.sourceTrashed)}
                        onChange={() => onToggleSelect(item.id)}
                        aria-label={t('table.selectOne', { name: item.fileName })}
                        className="w-3.5 h-3.5 accent-[#4F7CAC] rounded cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      />
                    </td>

                    {/* Vignette cliquable */}
                    <td className="px-2 py-2">
                      <button
                        type="button"
                        onClick={() => onPreviewItem(item)}
                        title={t('table.previewTitle', { name: item.fileName })}
                        aria-label={t('table.previewTitle', { name: item.fileName })}
                        className="relative w-16 h-9 rounded-md overflow-hidden bg-[#111214] border border-[#262930] hover:border-[#4F7CAC] flex items-center justify-center group/thumb cursor-pointer transition-colors shrink-0"
                      >
                        {item.thumbnailDataUrl ? (
                          <img
                            src={item.thumbnailDataUrl}
                            alt={item.fileName}
                            className="w-full h-full object-cover"
                            draggable={false}
                          />
                        ) : (
                          <Film className="w-4 h-4 text-[#636A78]" />
                        )}
                        <span className="absolute inset-0 bg-black/45 opacity-0 group-hover/thumb:opacity-100 flex items-center justify-center transition-opacity">
                          <Play className="w-3.5 h-3.5 text-[#ECEEF2] fill-current" />
                        </span>
                      </button>
                    </td>

                    {/* Fichier */}
                    <td className="px-3 py-2.5 max-w-[260px]">
                      <div className="flex flex-col min-w-0">
                        <span
                          className="text-[13px] font-medium text-[#ECEEF2] truncate"
                          title={item.filePath}
                        >
                          {item.fileName}
                        </span>
                        <span className="text-[11px] text-[#636A78] uppercase tracking-wide">
                          {item.extension.replace('.', '') || '—'}
                          {item.aspectRatio !== '—' ? ` · ${item.aspectRatio}` : ''}
                        </span>
                      </div>
                    </td>

                    {/* Dimensions + aperçu cible */}
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex flex-col">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-nums text-[12px] text-[#ECEEF2]">
                            {item.width}×{item.height}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[#1F2228] border border-[#2C313A] text-[10px] font-medium text-[#9BA1AE]">
                            {resTag}
                          </span>
                        </div>
                        {scaleFactor > 1 && (
                          <span className="font-mono-nums text-[11px] text-[#4F7CAC]">
                            → {target.width}×{target.height} (x{scaleFactor})
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Taille */}
                    <td className="px-3 py-2.5 text-right whitespace-nowrap font-mono-nums text-[12px] text-[#ECEEF2]">
                      {formatBytes(item.fileSizeBytes)}
                    </td>

                    {/* Durée / FPS */}
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex flex-col font-mono-nums text-[12px]">
                        <span className="text-[#ECEEF2]">
                          {formatDuration(item.durationSec)}
                        </span>
                        <span className="text-[11px] text-[#9BA1AE]">
                          {item.fps > 0 ? `${item.fps} fps` : '—'}
                        </span>
                      </div>
                    </td>

                    {/* Codec vidéo */}
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex flex-col">
                        <span className="text-[12px] font-medium text-[#ECEEF2]">
                          {item.videoCodec}
                        </span>
                        <span className="text-[11px] text-[#9BA1AE]">
                          {item.bitDepth ? `${item.bitDepth}-bit` : '—'}
                          {item.pixFmt ? ` · ${item.pixFmt}` : ''}
                        </span>
                      </div>
                    </td>

                    {/* Couche alpha */}
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {item.hasAlpha ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-[#4F7CAC]/15 border border-[#4F7CAC]/40 text-[#ECEEF2]">
                          {t('table.alphaYes')}
                        </span>
                      ) : (
                        <span className="text-[12px] text-[#636A78]">{t('table.alphaNo')}</span>
                      )}
                    </td>

                    {/* Source son */}
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {item.hasAudio ? (
                        <div className="flex items-center gap-1.5">
                          <Volume2 className="w-3.5 h-3.5 text-[#4D9A70] shrink-0" />
                          <div className="flex flex-col">
                            <span className="text-[12px] text-[#ECEEF2]">{t('table.audioYes')}</span>
                            <span className="text-[11px] text-[#9BA1AE]">
                              {[
                                formatChannelLabel(item.audioChannels),
                                formatSampleRate(item.audioSampleRateHz),
                              ]
                                .filter(Boolean)
                                .join(' · ') || t('table.audioTrackDetected')}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-[#636A78]">
                          <VolumeX className="w-3.5 h-3.5 shrink-0" />
                          <span className="text-[12px]">{t('table.audioNo')}</span>
                        </div>
                      )}
                    </td>

                    {/* Codec audio */}
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium border ${
                          item.hasAudio
                            ? 'bg-[#181A1E] border-[#2C313A] text-[#ECEEF2]'
                            : 'bg-transparent border-transparent text-[#636A78]'
                        }`}
                      >
                        {item.audioCodec}
                      </span>
                    </td>

                    {/* Bitrate audio */}
                    <td className="px-3 py-2.5 text-right whitespace-nowrap font-mono-nums text-[12px] text-[#9BA1AE]">
                      {item.hasAudio ? formatBitrate(item.audioBitrateKbps) : '—'}
                    </td>

                    {/* État / Actions */}
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {item.status === 'idle' && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded border bg-[#1F2228] border-[#2C313A] text-[11px] font-medium text-[#8A919E]">
                            {t('table.status.idle')}
                          </span>
                        )}
                        {isConverting && (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border bg-[#4F7CAC]/20 border-[#4F7CAC]/45 text-[11px] font-medium font-mono-nums text-[#8AB8E6]">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            {clampedProgress}%
                          </span>
                        )}
                        {item.status === 'queued' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border bg-[#262930] border-[#383E4A] text-[11px] font-medium text-[#B0B7C4]">
                            <Clock className="w-3 h-3" />
                            {t('table.status.queued')}
                          </span>
                        )}
                        {item.status === 'done' && (
                          <>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border bg-[#4D9A70]/20 border-[#4D9A70]/45 text-[11px] font-medium text-[#6FD09C]">
                              <CheckCircle2 className="w-3 h-3" />
                              {t('table.status.done')}
                            </span>
                            {item.sourceTrashed && (
                              <span className="px-1.5 py-0.5 rounded bg-[#C49A45]/15 border border-[#C49A45]/35 text-[10px] font-medium text-[#D7B267]">
                                {t('table.status.cleaned')}
                              </span>
                            )}
                            {item.outputPath && (
                              <button
                                type="button"
                                onClick={() => onRevealOutput(item.outputPath!)}
                                className="p-1 rounded hover:bg-[#262930] text-[#9BA1AE] hover:text-[#ECEEF2] cursor-pointer"
                                title={t('table.revealOutput')}
                              >
                                <FolderOpen className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {item.outputPath && !item.sourceTrashed && !isExporting && (
                              <button
                                type="button"
                                onClick={() => onCleanupSingleItem(item)}
                                className="p-1 rounded hover:bg-[#2A2018] text-[#9BA1AE] hover:text-[#D7B267] cursor-pointer"
                                title={t('table.trashSource')}
                              >
                                <FileX2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                        {item.status === 'error' && (
                          <button
                            type="button"
                            onClick={() => onInspectError(item)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border bg-[#C45C5C]/20 border-[#C45C5C]/45 text-[11px] font-medium text-[#E58A8A] hover:bg-[#C45C5C]/30 cursor-pointer"
                            title={item.errorMessage || t('table.status.errorTitle')}
                          >
                            <AlertCircle className="w-3 h-3" />
                            {t('table.status.error')}
                          </button>
                        )}
                        {item.status === 'cancelled' && (
                          clampedProgress > 0 ? (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border bg-[#C49A45]/20 border-[#C49A45]/45 text-[11px] font-medium text-[#E3BA68]"
                              title={t('table.status.cancelledPartialTitle', {
                                percent: clampedProgress,
                              })}
                            >
                              <Ban className="w-3 h-3" />
                              {t('table.status.cancelledAt', {
                                percent: clampedProgress,
                              })}
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border bg-[#C49A45]/20 border-[#C49A45]/45 text-[11px] font-medium text-[#E3BA68]"
                              title={t('table.status.notProcessedCancelledTitle')}
                            >
                              <Clock className="w-3 h-3" />
                              {t('table.status.notProcessedCancelled')}
                            </span>
                          )
                        )}
                        {!isExporting && (
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.id)}
                            className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-[#262930] text-[#636A78] hover:text-[#C45C5C] transition-all cursor-pointer"
                            title={t('table.removeItem')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                    </tr>
                    {isConverting && (
                      <tr className="bg-[#4F7CAC]/[0.09] border-b border-[#1E2127]">
                        <td
                          colSpan={TOTAL_COLUMNS}
                          className="border-l-[3px] border-l-[#4F7CAC] px-4 pt-0.5 pb-2.5"
                        >
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between gap-4 text-[11px]">
                              <div className="flex items-center gap-2 min-w-0 text-[#8AB8E6] font-medium">
                                <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                                <span className="truncate">
                                  {item.stageLabel || t('table.progress.converting')}
                                </span>
                              </div>
                              <div className="font-mono-nums text-[#ECEEF2] shrink-0">
                                <span>{clampedProgress}%</span>
                                {item.etaSeconds != null && item.etaSeconds > 0 && (
                                  <span className="text-[#9BA1AE]">
                                    {` · ~${formatDuration(item.etaSeconds)} ${t('bottom.etaRemaining')}`}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div
                              role="progressbar"
                              aria-valuenow={clampedProgress}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={t('table.progress.aria', { name: item.fileName })}
                              className="h-2 w-full rounded-full bg-[#111214] border border-[#262930] overflow-hidden"
                            >
                              <div
                                className={`h-full rounded-full bg-gradient-to-r from-[#4F7CAC] to-[#6DA0D6] transition-all duration-200 ${
                                  clampedProgress === 0 ? 'animate-pulse' : ''
                                }`}
                                style={{
                                  width: `${clampedProgress === 0 ? 2 : clampedProgress}%`,
                                }}
                              />
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
