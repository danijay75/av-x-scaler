import { useState, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Film,
  FolderOpen,
  Loader2,
  Play,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  AlertCircle,
} from 'lucide-react';
import { computeTargetDimensions } from '../../shared/exportLogic';
import type { MediaItem, ScaleFactor } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/translations';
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
                <th className="w-24 px-3 py-2.5 text-right text-[11px] font-medium uppercase tracking-wider text-[#9BA1AE]">
                  {t('table.col.status')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2127]">
              {items.map((item) => {
                const target = computeTargetDimensions(item.width, item.height, scaleFactor);
                const resTag = getResolutionTag(item.width, item.height);

                return (
                  <tr
                    key={item.id}
                    className={`group transition-colors ${
                      item.selected
                        ? 'bg-[#181A1E]/55 hover:bg-[#1F2228]'
                        : 'bg-[#111214] hover:bg-[#181A1E]/40 opacity-70'
                    }`}
                  >
                    {/* Sélection */}
                    <td className="px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        disabled={isExporting}
                        onChange={() => onToggleSelect(item.id)}
                        aria-label={t('table.selectOne', { name: item.fileName })}
                        className="w-3.5 h-3.5 accent-[#4F7CAC] rounded cursor-pointer"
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
                        {(item.status === 'upscaling' || item.status === 'encoding') && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono-nums text-[#4F7CAC]">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            {item.progress}%
                          </span>
                        )}
                        {item.status === 'queued' && (
                          <span className="text-[11px] text-[#9BA1AE]">{t('table.status.queued')}</span>
                        )}
                        {item.status === 'done' && (
                          <>
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#4D9A70]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {t('table.status.done')}
                            </span>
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
                          </>
                        )}
                        {item.status === 'error' && (
                          <button
                            type="button"
                            onClick={() => onInspectError(item)}
                            className="inline-flex items-center gap-1 text-[11px] text-[#C45C5C] hover:text-[#E07A7A] hover:underline cursor-pointer"
                            title={item.errorMessage || t('table.status.errorTitle')}
                          >
                            <AlertCircle className="w-3.5 h-3.5" />
                            {t('table.status.error')}
                          </button>
                        )}
                        {item.status === 'cancelled' && (
                          <span className="text-[11px] text-[#C49A45]">{t('table.status.cancelled')}</span>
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
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
