import { CheckSquare, RotateCcw } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import type { MediaStatusSummary } from '../utils/exportStatus';
import {
  DEFAULT_FILTERS,
  type AlphaFilter,
  type AudioFilter,
  type ResolutionBucket,
  type StatusFilter,
  type TableFilters,
} from '../utils/tableFilterSort';

interface FilterBarProps {
  filters: TableFilters;
  onChange: (next: TableFilters) => void;
  availableVideoCodecs: string[];
  availableAudioCodecs: string[];
  totalCount: number;
  filteredCount: number;
  selectedCount: number;
  statusSummary: MediaStatusSummary;
  isExporting: boolean;
  onSelectUnprocessed: () => void;
}

export function FilterBar({
  filters,
  onChange,
  availableVideoCodecs,
  availableAudioCodecs,
  totalCount,
  filteredCount,
  selectedCount,
  statusSummary,
  isExporting,
  onSelectUnprocessed,
}: FilterBarProps) {
  const { t } = useI18n();
  const hasActiveFilter =
    filters.audio !== 'all' ||
    filters.alpha !== 'all' ||
    filters.videoCodec !== 'all' ||
    filters.audioCodec !== 'all' ||
    filters.resolution !== 'all' ||
    filters.status !== 'all' ||
    filters.search.trim() !== '';

  const showStatusLegend =
    totalCount > 0 &&
    (isExporting ||
      statusSummary.done > 0 ||
      statusSummary.cancelled > 0 ||
      statusSummary.error > 0 ||
      statusSummary.queued > 0);

  const toggleStatusFilter = (target: StatusFilter) => {
    onChange({
      ...filters,
      status: filters.status === target ? 'all' : target,
    });
  };

  const setAudio = (audio: AudioFilter) => onChange({ ...filters, audio });

  const mediaCountLabel =
    filteredCount === totalCount
      ? t(totalCount > 1 ? 'filter.mediaPlural' : 'filter.mediaSingular', { count: totalCount })
      : t(filteredCount > 1 ? 'filter.shownPlural' : 'filter.shownSingular', {
          filtered: filteredCount,
          total: totalCount,
        });

  const selectedLabel = t(
    selectedCount > 1 ? 'filter.selectedPlural' : 'filter.selectedSingular',
    { count: selectedCount },
  );

  return (
    <div className="px-4 py-2.5 bg-[#181A1E]/70 border-b border-[#262930] flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {/* Filtre présence son */}
        <div className="inline-flex rounded-md bg-[#111214] border border-[#262930] p-0.5">
          {(
            [
              { id: 'all', labelKey: 'filter.all' },
              { id: 'with_audio', labelKey: 'filter.withAudio' },
              { id: 'without_audio', labelKey: 'filter.withoutAudio' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setAudio(opt.id)}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                filters.audio === opt.id
                  ? 'bg-[#262930] text-[#ECEEF2]'
                  : 'text-[#9BA1AE] hover:text-[#ECEEF2]'
              }`}
            >
              {t(opt.labelKey)}
            </button>
          ))}
        </div>

        {/* Filtre Résolution */}
        <select
          value={filters.resolution}
          onChange={(e) =>
            onChange({ ...filters, resolution: e.target.value as ResolutionBucket })
          }
          aria-label={t('filter.dimensionsAria')}
          className="h-7 px-2.5 rounded-md bg-[#111214] border border-[#262930] text-[11px] text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none cursor-pointer"
        >
          <option value="all">{t('filter.dimAll')}</option>
          <option value="sd">{t('filter.dimSd')}</option>
          <option value="hd">{t('filter.dimHd')}</option>
          <option value="fhd">{t('filter.dimFhd')}</option>
          <option value="uhd">{t('filter.dimUhd')}</option>
        </select>

        {/* Filtre Codec vidéo */}
        <select
          value={filters.videoCodec}
          onChange={(e) => onChange({ ...filters, videoCodec: e.target.value })}
          aria-label={t('filter.videoCodecAria')}
          className="h-7 px-2.5 rounded-md bg-[#111214] border border-[#262930] text-[11px] text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none cursor-pointer"
        >
          <option value="all">{t('filter.videoCodecAll')}</option>
          {availableVideoCodecs.map((codec) => (
            <option key={codec} value={codec}>
              {codec}
            </option>
          ))}
        </select>

        {/* Filtre Couche alpha */}
        <select
          value={filters.alpha}
          onChange={(e) =>
            onChange({ ...filters, alpha: e.target.value as AlphaFilter })
          }
          aria-label={t('filter.alphaAria')}
          className="h-7 px-2.5 rounded-md bg-[#111214] border border-[#262930] text-[11px] text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none cursor-pointer"
        >
          <option value="all">{t('filter.alphaAll')}</option>
          <option value="with_alpha">{t('filter.alphaYes')}</option>
          <option value="without_alpha">{t('filter.alphaNo')}</option>
        </select>

        {/* Filtre Codec audio */}
        <select
          value={filters.audioCodec}
          onChange={(e) => onChange({ ...filters, audioCodec: e.target.value })}
          aria-label={t('filter.audioCodecAria')}
          className="h-7 px-2.5 rounded-md bg-[#111214] border border-[#262930] text-[11px] text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none cursor-pointer"
        >
          <option value="all">{t('filter.audioCodecAll')}</option>
          {availableAudioCodecs.map((codec) => (
            <option key={codec} value={codec}>
              {codec}
            </option>
          ))}
        </select>

        {/* Filtre État de conversion */}
        <select
          value={filters.status}
          onChange={(e) =>
            onChange({ ...filters, status: e.target.value as StatusFilter })
          }
          aria-label={t('filter.statusAria')}
          className="h-7 px-2.5 rounded-md bg-[#111214] border border-[#262930] text-[11px] text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none cursor-pointer"
        >
          <option value="all">{t('filter.statusAll')}</option>
          <option value="done">{t('filter.statusDone')}</option>
          <option value="unprocessed">{t('filter.statusPending')}</option>
          <option value="cancelled">{t('filter.statusCancelled')}</option>
          <option value="error">{t('filter.statusError')}</option>
        </select>

        {hasActiveFilter && (
          <button
            type="button"
            onClick={() => onChange(DEFAULT_FILTERS)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[#9BA1AE] hover:text-[#ECEEF2] hover:bg-[#1F2228] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            {t('filter.reset')}
          </button>
        )}
      </div>

      <div className="text-[11px] text-[#9BA1AE] tabular-nums">
        {mediaCountLabel}
        {' · '}
        <span className="text-[#ECEEF2] font-medium">{selectedLabel}</span>
      </div>

      {showStatusLegend && (
        <div className="w-full pt-2 border-t border-[#262930]/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {statusSummary.done > 0 && (
              <button
                type="button"
                onClick={() => toggleStatusFilter('done')}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-medium transition-colors cursor-pointer ${
                  filters.status === 'done'
                    ? 'bg-[#4D9A70]/30 border-[#4D9A70] text-[#9BE2BA]'
                    : 'bg-[#4D9A70]/15 border-[#4D9A70]/40 text-[#6FD09C] hover:bg-[#4D9A70]/25'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#4D9A70]" />
                {t('statusLegend.done', { count: statusSummary.done })}
              </button>
            )}
            {statusSummary.active > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border bg-[#4F7CAC]/15 border-[#4F7CAC]/40 text-[11px] font-medium text-[#8AB8E6]">
                <span className="w-2 h-2 rounded-full bg-[#4F7CAC] animate-pulse" />
                {t('statusLegend.active', { count: statusSummary.active })}
              </span>
            )}
            {statusSummary.cancelled > 0 && (
              <button
                type="button"
                onClick={() => toggleStatusFilter('cancelled')}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-medium transition-colors cursor-pointer ${
                  filters.status === 'cancelled'
                    ? 'bg-[#C49A45]/30 border-[#C49A45] text-[#F1D08D]'
                    : 'bg-[#C49A45]/15 border-[#C49A45]/40 text-[#E3BA68] hover:bg-[#C49A45]/25'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#C49A45]" />
                {t('statusLegend.cancelled', { count: statusSummary.cancelled })}
              </button>
            )}
            {statusSummary.pendingCount > 0 && (
              <button
                type="button"
                onClick={() => toggleStatusFilter('unprocessed')}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-medium transition-colors cursor-pointer ${
                  filters.status === 'unprocessed'
                    ? 'bg-[#636A78]/35 border-[#8A919E] text-[#ECEEF2]'
                    : 'bg-[#1F2228] border-[#383E4A] text-[#B0B7C4] hover:bg-[#262930]'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#636A78]" />
                {t('statusLegend.pending', { count: statusSummary.pendingCount })}
              </button>
            )}
            {statusSummary.error > 0 && (
              <button
                type="button"
                onClick={() => toggleStatusFilter('error')}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-medium transition-colors cursor-pointer ${
                  filters.status === 'error'
                    ? 'bg-[#C45C5C]/30 border-[#C45C5C] text-[#F2B3B3]'
                    : 'bg-[#C45C5C]/15 border-[#C45C5C]/40 text-[#E58A8A] hover:bg-[#C45C5C]/25'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#C45C5C]" />
                {t('statusLegend.error', { count: statusSummary.error })}
              </button>
            )}
          </div>

          {!isExporting &&
            statusSummary.done > 0 &&
            statusSummary.selectableUnprocessedCount > 0 && (
              <button
                type="button"
                onClick={onSelectUnprocessed}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#4F7CAC]/15 hover:bg-[#4F7CAC]/25 border border-[#4F7CAC]/45 text-[11px] font-medium text-[#8AB8E6] transition-colors cursor-pointer"
              >
                <CheckSquare className="w-3 h-3" />
                {t('statusLegend.selectRemaining', {
                  count: statusSummary.selectableUnprocessedCount,
                })}
              </button>
            )}
        </div>
      )}
    </div>
  );
}
