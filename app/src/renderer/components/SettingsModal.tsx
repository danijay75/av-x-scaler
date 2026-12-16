import { Check, Cpu, RefreshCw, RotateCcw, X, Zap } from 'lucide-react';
import { useState } from 'react';
import {
  SUFFIX_TOKENS,
  formatOutputFileName,
  isHardwareModeAvailable,
  pickFastestGpu,
  recommendHardwareSetup,
  toggleSuffixToken,
} from '../../shared/exportLogic';
import type {
  AppSettings,
  BinaryStatus,
  ExportConfig,
  GpuDevice,
  HardwareAccelMode,
} from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/translations';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  binaries: BinaryStatus | null;
  config: ExportConfig;
  previewMedia?: { fileName: string; width: number; height: number; fps: number };
  suffixTemplate: string;
  onClose: () => void;
  onSave: (nextSettings: AppSettings, nextSuffix: string) => Promise<void>;
  onRefreshBinaries: () => Promise<void>;
}

const VENDOR_LABELS: Record<string, string> = {
  nvidia: 'NVIDIA',
  amd: 'AMD',
  intel: 'Intel',
  apple: 'Apple',
  other: 'GPU',
};

const SUFFIX_LABEL_KEYS: Record<string, TranslationKey> = {
  height: 'suffix.height',
  codec: 'suffix.codec',
  dimensions: 'suffix.dimensions',
  scale: 'suffix.scale',
  bitdepth: 'suffix.bitdepth',
  audio: 'suffix.audio',
  fps: 'suffix.fps',
};

export function SettingsModal({
  isOpen,
  settings,
  binaries,
  config,
  previewMedia,
  suffixTemplate,
  onClose,
  onSave,
  onRefreshBinaries,
}: SettingsModalProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [suffix, setSuffix] = useState<string>(suffixTemplate);
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft, suffix);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const hwModes: HardwareAccelMode[] = [
    'auto',
    'nvenc',
    'amf',
    'qsv',
    'mf',
    'videotoolbox',
    'none',
  ];

  const hwDesc = (mode: HardwareAccelMode) => ({
    label: t(`hw.${mode}.label` as TranslationKey),
    shortTag: t(`hw.${mode}.shortTag` as TranslationKey),
    detail: t(`hw.${mode}.detail` as TranslationKey),
  });

  const gpus = binaries?.gpus ?? [];
  const recommendation = recommendHardwareSetup(
    binaries?.encoders,
    binaries?.platform,
    gpus,
  );
  const recDesc = hwDesc(recommendation.mode);
  const currentDesc = hwDesc(draft.hardwareAccel);

  const targetRecommendedGpuIdx = recommendation.gpu ? recommendation.gpu.index : 'auto';
  const matchesRecommended =
    (draft.hardwareAccel === 'auto' || draft.hardwareAccel === recommendation.mode) &&
    (draft.gpuIndex === 'auto' || draft.gpuIndex === targetRecommendedGpuIdx);

  const vendorForEngine = (mode: HardwareAccelMode): GpuDevice['vendor'] | null => {
    if (mode === 'nvenc') return 'nvidia';
    if (mode === 'amf') return 'amd';
    if (mode === 'qsv') return 'intel';
    return null;
  };

  const engineForVendor = (vendor: GpuDevice['vendor']): HardwareAccelMode => {
    if (vendor === 'nvidia' && isHardwareModeAvailable('nvenc', binaries?.encoders, binaries?.platform, gpus)) {
      return 'nvenc';
    }
    if (vendor === 'amd' && isHardwareModeAvailable('amf', binaries?.encoders, binaries?.platform, gpus)) {
      return 'amf';
    }
    if (vendor === 'intel' && isHardwareModeAvailable('qsv', binaries?.encoders, binaries?.platform, gpus)) {
      return 'qsv';
    }
    if (vendor === 'apple' && isHardwareModeAvailable('videotoolbox', binaries?.encoders, binaries?.platform, gpus)) {
      return 'videotoolbox';
    }
    return 'auto';
  };

  const formatGpuMeta = (gpu: GpuDevice): string => {
    const parts: string[] = [VENDOR_LABELS[gpu.vendor] ?? 'GPU'];
    if (typeof gpu.vramMb === 'number' && gpu.vramMb > 0) {
      parts.push(
        gpu.vramMb >= 1024
          ? `${Math.round((gpu.vramMb / 1024) * 10) / 10} Go`
          : `${gpu.vramMb} Mo`,
      );
    }
    if (typeof gpu.isDiscrete === 'boolean') {
      parts.push(
        gpu.isDiscrete
          ? t('settings.gpuTypeDiscrete')
          : t('settings.gpuTypeIntegrated'),
      );
    }
    return parts.join(' · ');
  };

  const handleEngineChange = (nextMode: HardwareAccelMode) => {
    setDraft((prev) => {
      const expectedVendor = vendorForEngine(nextMode);
      let nextGpuIndex = prev.gpuIndex;
      if (expectedVendor && prev.gpuIndex !== 'auto') {
        const currentGpu = gpus.find((g) => g.index === prev.gpuIndex);
        if (currentGpu && currentGpu.vendor !== expectedVendor) {
          const bestMatch = pickFastestGpu(
            gpus.filter((g) => g.vendor === expectedVendor),
          );
          nextGpuIndex = bestMatch ? bestMatch.index : 'auto';
        }
      }
      return {
        ...prev,
        hardwareAccel: nextMode,
        gpuIndex: nextGpuIndex,
      };
    });
  };

  const handleGpuChange = (val: string) => {
    const nextGpuIndex: number | 'auto' = val === 'auto' ? 'auto' : Number(val);
    setDraft((prev) => {
      let nextEngine = prev.hardwareAccel;
      if (nextGpuIndex !== 'auto') {
        const chosenGpu = gpus.find((g) => g.index === nextGpuIndex);
        const currentEngineVendor = vendorForEngine(prev.hardwareAccel);
        if (
          chosenGpu &&
          currentEngineVendor &&
          chosenGpu.vendor !== currentEngineVendor
        ) {
          nextEngine = engineForVendor(chosenGpu.vendor);
        }
      }
      return {
        ...prev,
        gpuIndex: nextGpuIndex,
        hardwareAccel: nextEngine,
      };
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl max-h-[86vh] rounded-xl bg-[#181A1E] border border-[#2C313A] shadow-2xl overflow-hidden flex flex-col">
        <div className="px-5 py-3.5 border-b border-[#262930] flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-[14px] font-semibold text-[#ECEEF2]">
              {t('settings.title')}
            </h2>
            <p className="text-[11px] text-[#9BA1AE]">
              {t('settings.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#9BA1AE] hover:text-[#ECEEF2] hover:bg-[#1F2228] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Accélération matérielle & Carte graphique */}
          <div className="rounded-lg bg-[#111214] border border-[#262930] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#4F7CAC]" />
                <span className="text-[12px] font-semibold text-[#ECEEF2]">
                  {t('settings.hwSectionTitle')}
                </span>
              </div>
              <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#4F7CAC]/15 text-[#8CB4DC] border border-[#4F7CAC]/30">
                {t('settings.recommendedBadge', { label: recDesc.label })}
              </span>
            </div>

            {/* Bandeau recommandation vitesse de calcul */}
            <div className="rounded-md bg-[#181A1E] border border-[#262930] px-3 py-2 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2 min-w-0">
                <Zap className="w-3.5 h-3.5 text-[#4D9A70] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#ECEEF2]">
                    {t('settings.fastestConfig', { label: recDesc.label })}
                    {recommendation.gpu ? ` · GPU ${recommendation.gpu.index}` : ''}
                  </div>
                  <div className="text-[10px] text-[#9BA1AE] truncate">
                    {recDesc.detail}
                  </div>
                </div>
              </div>
              {!matchesRecommended && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      hardwareAccel: recommendation.mode,
                      gpuIndex: targetRecommendedGpuIdx,
                    }))
                  }
                  className="px-2.5 py-1 rounded bg-[#4F7CAC] hover:bg-[#5D8BBA] text-[10px] font-medium text-[#ECEEF2] shrink-0 cursor-pointer transition-colors"
                >
                  {t('settings.apply')}
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] text-[#9BA1AE] block">
                {t('settings.hwEngineLabel')}
              </label>
              <select
                value={draft.hardwareAccel}
                onChange={(e) => handleEngineChange(e.target.value as HardwareAccelMode)}
                aria-label={t('settings.hwEngineLabel')}
                className="w-full h-8 px-2.5 rounded-md bg-[#181A1E] border border-[#262930] text-[12px] text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none cursor-pointer"
              >
                {hwModes.map((mode) => {
                  const desc = hwDesc(mode);
                  const available = isHardwareModeAvailable(
                    mode,
                    binaries?.encoders,
                    binaries?.platform,
                    gpus,
                  );
                  const isRecommended = mode === recommendation.mode;

                  let optionText = `${desc.label} — ${desc.shortTag}`;
                  if (mode === 'auto') {
                    optionText = t('settings.hwOptionAuto', { label: recDesc.label });
                  } else if (mode === 'videotoolbox' && binaries?.platform !== 'darwin') {
                    optionText = t('settings.hwOptionMacOnly', {
                      label: desc.label,
                      tag: desc.shortTag,
                    });
                  } else if (!available) {
                    optionText = t('settings.hwOptionMissing', {
                      label: desc.label,
                      tag: desc.shortTag,
                    });
                  } else if (isRecommended) {
                    optionText = t('settings.hwOptionRecommended', {
                      label: desc.label,
                      tag: desc.shortTag,
                    });
                  }

                  return (
                    <option
                      key={mode}
                      value={mode}
                      disabled={!available && mode !== draft.hardwareAccel}
                    >
                      {optionText}
                    </option>
                  );
                })}
              </select>
              <p className="text-[11px] text-[#9BA1AE] leading-snug">
                {currentDesc.detail}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] text-[#9BA1AE] block">
                {t('settings.gpuLabel')}
              </label>
              <select
                value={draft.gpuIndex === 'auto' ? 'auto' : String(draft.gpuIndex)}
                onChange={(e) => handleGpuChange(e.target.value)}
                aria-label={t('settings.gpuLabel')}
                className="w-full h-8 px-2.5 rounded-md bg-[#181A1E] border border-[#262930] text-[12px] text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none cursor-pointer"
              >
                <option value="auto">
                  {recommendation.gpu
                    ? t('settings.gpuAutoWithName', { name: recommendation.gpu.name })
                    : t('settings.gpuAutoFallback')}
                </option>
                {gpus.map((gpu) => {
                  const isRecGpu = recommendation.gpu?.index === gpu.index;
                  return (
                    <option key={gpu.index} value={String(gpu.index)}>
                      GPU {gpu.index} — {gpu.name} ({formatGpuMeta(gpu)})
                      {isRecGpu
                        ? ` · ${t('settings.gpuRecSuffix')}`
                        : gpu.active
                          ? ` · ${t('settings.gpuActiveSuffix')}`
                          : ''}
                    </option>
                  );
                })}
              </select>
              {gpus.length === 0 && (
                <p className="text-[11px] text-[#C49A45]">
                  {t('settings.noGpuHint')}
                </p>
              )}
            </div>

            <p className="text-[11px] text-[#636A78] leading-relaxed">
              {t('settings.gpuNote')}
            </p>
          </div>

          <div className="h-px bg-[#262930]" />

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[12px] font-medium text-[#ECEEF2]">
                {t('settings.suffixLabel')}
              </label>
              {suffix !== '_{height}p_{codec}' && (
                <button
                  type="button"
                  onClick={() => setSuffix('_{height}p_{codec}')}
                  className="inline-flex items-center gap-1 text-[11px] text-[#9BA1AE] hover:text-[#ECEEF2] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  {t('settings.defaultBtn')}
                </button>
              )}
            </div>

            {/* Pastilles cliquables au-dessus du champ */}
            <div className="flex flex-wrap gap-1.5">
              {SUFFIX_TOKENS.map((item) => {
                const active = suffix.includes(item.token);
                const labelKey = SUFFIX_LABEL_KEYS[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSuffix((prev) => toggleSuffixToken(prev, item.token))}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#4F7CAC]/20 border-[#4F7CAC] text-[#ECEEF2]'
                        : 'bg-[#111214] border-[#262930] text-[#9BA1AE] hover:text-[#ECEEF2] hover:border-[#3A404D]'
                    }`}
                  >
                    {active && <Check className="w-3 h-3 text-[#4F7CAC]" />}
                    <span className="font-medium">
                      {labelKey ? t(labelKey) : item.label}
                    </span>
                    <span className="font-mono-nums text-[10px] text-[#636A78]">
                      {item.example}
                    </span>
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              value={suffix}
              onChange={(e) => setSuffix(e.target.value)}
              placeholder="_{height}p_{codec}"
              className="w-full h-8 px-2.5 rounded-md bg-[#111214] border border-[#262930] text-[12px] font-mono-nums text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2 text-[11px] bg-[#111214] border border-[#262930] rounded-md px-2.5 py-1.5">
              <span className="text-[#636A78] shrink-0">{t('settings.previewLabel')}</span>
              <span className="font-mono-nums text-[#ECEEF2] truncate">
                {formatOutputFileName(
                  previewMedia?.fileName ?? 'video_source.mp4',
                  { ...config, fileSuffixTemplate: suffix.trim() || '_{height}p_{codec}' },
                  previewMedia,
                )}
              </span>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-[#111214] border-t border-[#262930] flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={() => void onRefreshBinaries()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#181A1E] hover:bg-[#1F2228] border border-[#262930] text-[12px] text-[#9BA1AE] hover:text-[#ECEEF2] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t('settings.refreshGpus')}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-md bg-[#181A1E] hover:bg-[#1F2228] border border-[#262930] text-[12px] text-[#ECEEF2] cursor-pointer"
            >
              {t('settings.close')}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-4 py-1.5 rounded-md bg-[#4F7CAC] hover:bg-[#5D8BBA] disabled:opacity-50 text-[12px] font-medium text-[#ECEEF2] cursor-pointer"
            >
              {t('settings.save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
