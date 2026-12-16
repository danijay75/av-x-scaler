import { Play, Square } from 'lucide-react';
import { computeTargetDimensions } from '../../shared/exportLogic';
import type {
  AiModelPresetId,
  ExportConfig,
  GpuDevice,
  MediaItem,
  SystemMetricsSnapshot,
} from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/translations';
import { formatDuration } from '../utils/formatters';

interface BottomBarProps {
  config: ExportConfig;
  selectedItems: MediaItem[];
  isExporting: boolean;
  canStart: boolean;
  activeStageLabel: string;
  activeFileName: string | null;
  batchCompletedCount: number;
  batchTotalCount: number;
  globalProgress: number;
  etaSeconds: number | null;
  systemMetrics: SystemMetricsSnapshot | null;
  targetGpu: GpuDevice | null;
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

function metricBarColor(percent: number | null): string {
  if (percent === null) return 'bg-[#2C313A]';
  if (percent >= 95) return 'bg-[#C45C5C]';
  if (percent >= 80) return 'bg-[#C49A45]';
  return 'bg-[#4F7CAC]';
}

function MetricGauge({
  label,
  percent,
  tooltip,
}: {
  label: string;
  percent: number | null;
  tooltip: string;
}) {
  const safePercent =
    percent !== null && Number.isFinite(percent)
      ? Math.min(100, Math.max(0, Math.round(percent)))
      : null;

  return (
    <div className="flex flex-col gap-1 w-[54px]" title={tooltip}>
      <div className="flex items-center justify-between gap-1 text-[10px] leading-none">
        <span className="text-[#9BA1AE] font-medium truncate">{label}</span>
        <span className="font-mono-nums text-[#ECEEF2] font-semibold">
          {safePercent !== null ? `${safePercent}%` : '--%'}
        </span>
      </div>
      <div className="h-[3px] w-full rounded-full bg-[#181A1E] overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${metricBarColor(safePercent)}`}
          style={{ width: `${safePercent ?? 0}%` }}
        />
      </div>
    </div>
  );
}

export function BottomBar({
  config,
  selectedItems,
  isExporting,
  canStart,
  activeStageLabel,
  activeFileName,
  batchCompletedCount,
  batchTotalCount,
  globalProgress,
  etaSeconds,
  systemMetrics,
  targetGpu,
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

  const matchedGpuSample = systemMetrics?.gpus.find((g) => {
    if (!targetGpu) return false;
    if (g.index === targetGpu.index) return true;
    if (targetGpu.luid && g.luid) {
      return targetGpu.luid.toUpperCase() === g.luid.toUpperCase();
    }
    return false;
  });

  const gpuPercent = matchedGpuSample
    ? matchedGpuSample.utilizationPercent
    : (systemMetrics?.gpuPercent ?? null);
  const displayGpuIdx = targetGpu?.index ?? systemMetrics?.gpuIndex ?? null;
  const gpuLabel = displayGpuIdx !== null ? `${t('monitor.gpu')} ${displayGpuIdx}` : t('monitor.gpu');

  const gpuTooltipLines =
    systemMetrics && systemMetrics.gpus.length > 0
      ? [
          t('monitor.gpuTooltipHeader'),
          ...systemMetrics.gpus.map(
            (g) =>
              `GPU ${g.index} · ${g.name} : ${
                g.utilizationPercent !== null ? `${g.utilizationPercent}%` : t('monitor.unavailable')
              }`,
          ),
        ].join('\n')
      : `${t('monitor.gpu')} : ${t('monitor.unavailable')}`;

  const cpuPercent = systemMetrics ? systemMetrics.cpuPercent : null;
  const cpuTooltip =
    cpuPercent !== null
      ? t('monitor.cpuTooltip', { percent: cpuPercent })
      : `${t('monitor.cpu')} : ${t('monitor.unavailable')}`;

  const ramPercent = systemMetrics ? systemMetrics.ramPercent : null;
  const ramTooltip = systemMetrics
    ? t('monitor.ramTooltip', {
        percent: systemMetrics.ramPercent,
        used: systemMetrics.ramUsedGb.toFixed(1),
        total: systemMetrics.ramTotalGb.toFixed(1),
      })
    : `${t('monitor.ram')} : ${t('monitor.unavailable')}`;

  return (
    <footer className="h-16 shrink-0 bg-[#181A1E] border-t border-[#262930] px-4 flex items-center justify-between gap-4">
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex items-center justify-between gap-4 text-[12px]">
          <div className="truncate text-[#9BA1AE]">
            {isExporting ? (
              <span className="inline-flex items-center gap-1.5 min-w-0">
                {batchTotalCount > 0 && (
                  <span className="text-[#8AB8E6] font-semibold shrink-0">
                    {t('bottom.globalLabel', {
                      done: batchCompletedCount,
                      total: batchTotalCount,
                    })}
                  </span>
                )}
                {activeFileName && (
                  <>
                    <span className="text-[#636A78]">·</span>
                    <span className="text-[#ECEEF2] font-medium truncate">
                      {activeFileName}
                    </span>
                  </>
                )}
                {activeStageLabel && (
                  <>
                    <span className="text-[#636A78]">·</span>
                    <span className="text-[#9BA1AE] truncate">{activeStageLabel}</span>
                  </>
                )}
              </span>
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

      <div className="flex items-center gap-3 shrink-0">
        <div
          className="bg-[#111214] border border-[#262930] rounded-lg px-2.5 py-1.5 flex items-center gap-3 shrink-0"
          aria-label="Monitoring système GPU, CPU, RAM"
        >
          <MetricGauge label={gpuLabel} percent={gpuPercent} tooltip={gpuTooltipLines} />
          <div className="h-5 w-px bg-[#262930]" aria-hidden="true" />
          <MetricGauge label={t('monitor.cpu')} percent={cpuPercent} tooltip={cpuTooltip} />
          <div className="h-5 w-px bg-[#262930]" aria-hidden="true" />
          <MetricGauge label={t('monitor.ram')} percent={ramPercent} tooltip={ramTooltip} />
        </div>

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
