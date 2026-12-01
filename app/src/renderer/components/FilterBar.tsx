import { RotateCcw } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import {
  DEFAULT_FILTERS,
  type AlphaFilter,
  type AudioFilter,
  type ResolutionBucket,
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
}

export function FilterBar({
  filters,
  onChange,
  availableVideoCodecs,
  availableAudioCodecs,
  totalCount,
  filteredCount,
  selectedCount,
}: FilterBarProps) {
  const { t } = useI18n();
  const hasActiveFilter =
    filters.audio !== 'all' ||
    filters.alpha !== 'all' ||
    filters.videoCodec !== 'all' ||
    filters.audioCodec !== 'all' ||
    filters.resolution !== 'all' ||
    filters.search.trim() !== '';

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
    </div>
  );
}
