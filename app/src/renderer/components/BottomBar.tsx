import { Play, Square } from 'lucide-react';
import { computeTargetDimensions } from '../../shared/exportLogic';
import type { AiModelPresetId, ExportConfig, MediaItem } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/translations';
import { formatDuration } from '../utils/formatters';

interface BottomBarProps {
  config: ExportConfig;
  selectedItems: MediaItem[];
  isExporting: boolean;
  canStart: boolean;
  activeStageLabel: string;
  globalProgress: number;
  etaSeconds: number | null;
  onStartExport: () => void;
  onCancelExport: () => void;
}

const AI_SHORT_KEYS: Record<AiModelPresetId, TranslationKey> = {
  none: 'export.aiPreset.none.short',
  fast: 'export.aiPreset.fast.short',
  balanced: 'export.aiPreset.balanced.short',
  high: 'export.aiPreset.high.short',
  custom: 'export.aiPreset.custom.short',
};

function describeAudio(
  config: ExportConfig,
  t: (k: TranslationKey, vars?: Record<string, string | number>) => string,
): string {
  if (config.audioMode === 'remove') return t('bottom.audioRemoved');
  if (config.audioMode === 'keep') return t('bottom.audioKept');
  switch (config.audioCodec) {
    case 'pcm_s24le':
      return 'WAV PCM 24-bit';
    case 'pcm_s16le':
      return 'WAV PCM 16-bit';
    case 'aac':
      return `AAC ${config.audioBitrateKbps}k`;
    case 'mp3':
      return `MP3 ${config.audioBitrateKbps}k`;
    case 'alac':
      return 'ALAC Lossless';
  }
}

export function BottomBar({
  config,
  selectedItems,
  isExporting,
  canStart,
  activeStageLabel,
  globalProgress,
  etaSeconds,
  onStartExport,
  onCancelExport,
}: BottomBarProps) {
  const { t } = useI18n();
  const first = selectedItems[0];
  const targetPreview = first
    ? computeTargetDimensions(first.width, first.height, config.scaleFactor)
    : null;

  const selectedCountLabel = t(
    selectedItems.length > 1 ? 'filter.mediaPlural' : 'filter.mediaSingular',
    { count: selectedItems.length },
  );

  return (
    <footer className="h-16 shrink-0 bg-[#181A1E] border-t border-[#262930] px-4 flex items-center justify-between gap-6">
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex items-center justify-between gap-4 text-[12px]">
          <div className="truncate text-[#9BA1AE]">
            {isExporting ? (
              <span className="text-[#ECEEF2] font-medium">{activeStageLabel}</span>
            ) : selectedItems.length === 0 ? (
              <span>{t('bottom.selectHint')}</span>
            ) : (
              <span>
                <strong className="text-[#ECEEF2] font-medium">
                  {selectedCountLabel}
                </strong>
                {' · '}
                {targetPreview
                  ? `${first.width}×${first.height} → ${targetPreview.width}×${targetPreview.height} (x${config.scaleFactor})`
                  : `Upscale x${config.scaleFactor}`}
                {' · '}
                <span className="uppercase">{config.videoCodec}</span> {config.videoBitDepth}-bit (.{config.container})
                {config.targetFps !== 'source' && ` · ${config.targetFps} fps`}
                {config.aiModelPreset !== 'none' && (
                  <>
                    {' · '}
                    {t('bottom.aiPrefix')} {t(AI_SHORT_KEYS[config.aiModelPreset])}
                  </>
                )}
                {' · '}
                {describeAudio(config, t)}
              </span>
            )}
          </div>

          {isExporting && (
            <span className="font-mono-nums text-[11px] text-[#9BA1AE] shrink-0">
              {globalProgress}%
              {etaSeconds !== null && etaSeconds > 0
                ? ` · ~${formatDuration(etaSeconds)} ${t('bottom.etaRemaining')}`
                : ''}
            </span>
          )}
        </div>

        {/* Barre de progression */}
        <div className="h-1.5 w-full rounded-full bg-[#111214] overflow-hidden border border-[#262930]/60">
          <div
            className={`h-full transition-all duration-200 ${
              isExporting ? 'bg-[#4F7CAC]' : 'bg-[#2C313A]'
            }`}
            style={{ width: `${isExporting ? globalProgress : 0}%` }}
          />
        </div>
      </div>

      <div className="shrink-0">
        {isExporting ? (
          <button
            type="button"
            onClick={onCancelExport}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#C45C5C]/20 hover:bg-[#C45C5C]/30 border border-[#C45C5C]/50 text-[#ECEEF2] font-medium text-[13px] transition-colors cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            {t('bottom.cancel')}
          </button>
        ) : (
          <button
            type="button"
            disabled={!canStart}
            onClick={onStartExport}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-md bg-[#4F7CAC] hover:bg-[#5D8BBA] disabled:bg-[#262930] disabled:text-[#636A78] disabled:cursor-not-allowed text-[#ECEEF2] font-semibold text-[13px] transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {t('bottom.start', { count: selectedItems.length })}
          </button>
        )}
      </div>
    </footer>
  );
}
