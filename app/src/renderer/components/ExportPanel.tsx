import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Folder,
  Info,
  Loader2,
  Settings2,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import {
  AI_MODEL_PRESETS,
  DNXHD_TIERS,
  DNXHR_PROFILES,
  FPS_OPTIONS,
  PRORES_PROFILES,
  evaluateCompatibility,
  formatOutputFileName,
  getDefaultBitDepthForCodec,
  getDefaultProfileForCodec,
  getSupportedBitDepthsForCodec,
  resolveEffectiveHardwareAccel,
  resolveTargetGpu,
} from '../../shared/exportLogic';
import type {
  AiModelInfo,
  AiModelPresetId,
  AudioCodecId,
  AudioMode,
  BinaryStatus,
  CompatibilityNotice,
  ContainerFormat,
  ExportConfig,
  FpsConversionMode,
  MediaItem,
  ModelDownloadProgressEvent,
  ScaleFactor,
  TargetFpsOption,
  VideoBitDepth,
  VideoCodecId,
} from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/translations';

interface NativeUpscalePreset {
  id: string;
  label: string;
  engine: ExportConfig['upscaleEngine'];
  processor: ExportConfig['video2xProcessor'];
  model: string;
}

const NATIVE_UPSCALE_PRESETS: NativeUpscalePreset[] = [
  {
    id: 'standard',
    label: 'Standard · Précision studio (Rapide)',
    engine: 'ffmpeg_lanczos',
    processor: 'realesrgan',
    model: 'realesr-animevideov3',
  },
  {
    id: 'ai_photo',
    label: 'Super-Résolution IA · Prises de vues réelles',
    engine: 'video2x',
    processor: 'realesrgan',
    model: 'realesrgan-plus',
  },
  {
    id: 'ai_anime',
    label: 'Super-Résolution IA · Animation & Graphiques',
    engine: 'video2x',
    processor: 'realesrgan',
    model: 'realesr-animevideov3',
  },
  {
    id: 'ai_realtime',
    label: 'Super-Résolution IA · Temps réel GPU',
    engine: 'video2x',
    processor: 'libplacebo',
    model: 'anime4k-v4-a+a',
  },
  {
    id: 'ai_restore',
    label: 'Super-Résolution IA · Restauration fine',
    engine: 'video2x',
    processor: 'realcugan',
    model: 'models-se',
  },
];

interface ExportPanelProps {
  config: ExportConfig;
  selectedItems: MediaItem[];
  binaries: BinaryStatus | null;
  aiModels: AiModelInfo[];
  downloadingModels: Record<string, ModelDownloadProgressEvent>;
  isExporting: boolean;
  onChange: (next: ExportConfig) => void;
  onPickDirectory: () => void;
  onPickCustomOnnx: () => void;
  onDownloadModel: (modelId: Exclude<AiModelPresetId, 'none' | 'custom'>) => void;
  onOpenSettings: () => void;
}

const CODEC_OPTIONS: { id: VideoCodecId; label: string; hintKey: TranslationKey }[] = [
  { id: 'prores', label: 'ProRes', hintKey: 'export.codec.proresHint' },
  { id: 'h264', label: 'H.264', hintKey: 'export.codec.h264Hint' },
  { id: 'h265', label: 'H.265', hintKey: 'export.codec.h265Hint' },
  { id: 'av1', label: 'AV1', hintKey: 'export.codec.av1Hint' },
  { id: 'dnxhr', label: 'DNxHR', hintKey: 'export.codec.dnxhrHint' },
  { id: 'dnxhd', label: 'DNxHD', hintKey: 'export.codec.dnxhdHint' },
];

const UPSCALE_LABEL_KEYS: Record<string, TranslationKey> = {
  standard: 'export.upscale.standard',
  ai_photo: 'export.upscale.ai_photo',
  ai_anime: 'export.upscale.ai_anime',
  ai_realtime: 'export.upscale.ai_realtime',
  ai_restore: 'export.upscale.ai_restore',
};

const FPS_LABEL_KEYS: Record<TargetFpsOption, TranslationKey> = {
  source: 'export.fps.source',
  '23.976': 'export.fps.23_976',
  '24': 'export.fps.24',
  '25': 'export.fps.25',
  '29.97': 'export.fps.29_97',
  '30': 'export.fps.30',
  '50': 'export.fps.50',
  '59.94': 'export.fps.59_94',
  '60': 'export.fps.60',
};

const PRORES_DESC_KEYS: Record<string, TranslationKey> = {
  proxy: 'profile.prores.proxy',
  lt: 'profile.prores.lt',
  standard: 'profile.prores.standard',
  hq: 'profile.prores.hq',
  '4444': 'profile.prores.4444',
};

const DNXHR_DESC_KEYS: Record<string, TranslationKey> = {
  dnxhr_lb: 'profile.dnxhr.lb',
  dnxhr_sq: 'profile.dnxhr.sq',
  dnxhr_hq: 'profile.dnxhr.hq',
  dnxhr_hqx: 'profile.dnxhr.hqx',
  dnxhr_444: 'profile.dnxhr.444',
};

const DNXHD_DESC_KEYS: Record<string, TranslationKey> = {
  '36': 'profile.dnxhd.36',
  '120': 'profile.dnxhd.120',
  '185': 'profile.dnxhd.185',
  '185x': 'profile.dnxhd.185x',
};

function formatSliderIntensity(
  value: number,
  t: (k: TranslationKey) => string,
): string {
  if (value <= 0.01) return t('export.intensity.off');
  if (value <= 0.35) return t('export.intensity.low');
  if (value <= 0.65) return t('export.intensity.medium');
  return t('export.intensity.high');
}

function formatNoticeText(
  notice: CompatibilityNotice,
  codec: VideoCodecId,
  t: (k: TranslationKey, vars?: Record<string, string | number>) => string,
): { message: string; autoFixLabel?: string } {
  switch (notice.code) {
    case 'pro_codec_requires_mov':
      return {
        message: t('notice.pro_codec_requires_mov', { codec: codec.toUpperCase() }),
        autoFixLabel: t('notice.pro_codec_requires_mov.fix'),
      };
    case 'av1_requires_mp4':
      return {
        message: t('notice.av1_requires_mp4'),
        autoFixLabel: t('notice.av1_requires_mp4.fix'),
      };
    case 'pcm_in_mp4':
      return {
        message: t('notice.pcm_in_mp4'),
        autoFixLabel: t('notice.pcm_in_mp4.fix'),
      };
    case 'keep_pcm_in_mp4':
      return {
        message: t('notice.keep_pcm_in_mp4'),
        autoFixLabel: t('notice.keep_pcm_in_mp4.fix'),
      };
    case 'dnxhd_resolution_locked':
      return {
        message: t('notice.dnxhd_resolution_locked'),
        autoFixLabel: t('notice.dnxhd_resolution_locked.fix'),
      };
    case 'custom_onnx_missing':
      return {
        message: t('notice.custom_onnx_missing'),
        autoFixLabel: t('notice.custom_onnx_missing.fix'),
      };
    default:
      return { message: notice.message, autoFixLabel: notice.autoFixLabel };
  }
}

export function ExportPanel({
  config,
  selectedItems,
  binaries,
  aiModels,
  downloadingModels,
  isExporting,
  onChange,
  onPickDirectory,
  onPickCustomOnnx,
  onDownloadModel,
  onOpenSettings,
}: ExportPanelProps) {
  const { t } = useI18n();
  const [lastCustomFps, setLastCustomFps] =
    useState<Exclude<TargetFpsOption, 'source'>>('30');
  const notices = evaluateCompatibility(config, selectedItems);
  const aiUpscaleAvailable = Boolean(binaries?.video2x.found);

  const activeUpscalePresetId =
    config.upscaleEngine === 'ffmpeg_lanczos'
      ? 'standard'
      : NATIVE_UPSCALE_PRESETS.find(
          (p) =>
            p.engine === 'video2x' &&
            p.processor === config.video2xProcessor &&
            p.model === config.video2xModel,
        )?.id ?? 'ai_anime';

  const effectiveHw = binaries
    ? resolveEffectiveHardwareAccel(
        config,
        binaries.encoders,
        binaries.platform,
        binaries.gpus,
      )
    : 'none';
  const selectedGpu = resolveTargetGpu(
    config,
    binaries?.gpus ?? [],
    binaries?.encoders,
    binaries?.platform,
  );

  const update = (patch: Partial<ExportConfig>) => onChange({ ...config, ...patch });

  const handleSelectCodec = (codec: VideoCodecId) => {
    const supportedDepths = getSupportedBitDepthsForCodec(codec);
    const nextBitDepth =
      config.videoCodec === 'prores'
        ? getDefaultBitDepthForCodec(codec)
        : supportedDepths.includes(config.videoBitDepth)
          ? config.videoBitDepth
          : getDefaultBitDepthForCodec(codec);
    const defaultProfile = getDefaultProfileForCodec(codec, nextBitDepth);
    const requiresMov = codec === 'prores' || codec === 'dnxhr' || codec === 'dnxhd';
    const requiresMp4 = codec === 'av1';
    update({
      videoCodec: codec,
      videoBitDepth: nextBitDepth,
      videoProfile: defaultProfile,
      container: requiresMov ? 'mov' : requiresMp4 ? 'mp4' : config.container,
    });
  };

  const handleSelectBitDepth = (bitDepth: VideoBitDepth) => {
    const patch: Partial<ExportConfig> = { videoBitDepth: bitDepth };
    if (config.videoCodec === 'dnxhr') {
      const currentOpt = DNXHR_PROFILES.find((p) => p.id === config.videoProfile);
      if (!currentOpt || currentOpt.bitDepth !== bitDepth) {
        patch.videoProfile = bitDepth === 10 ? 'dnxhr_hqx' : 'dnxhr_hq';
      }
    } else if (config.videoCodec === 'dnxhd') {
      const currentOpt = DNXHD_TIERS.find((p) => p.id === config.videoProfile);
      if (!currentOpt || currentOpt.bitDepth !== bitDepth) {
        patch.videoProfile = bitDepth === 10 ? '185x' : '185';
      }
    }
    update(patch);
  };

  const handleSelectContainer = (container: ContainerFormat) => {
    update({ container });
  };

  const supportedDepths = getSupportedBitDepthsForCodec(config.videoCodec);
  const firstSelected = selectedItems[0];
  const previewName = firstSelected
    ? formatOutputFileName(firstSelected.fileName, config, {
        width: firstSelected.width,
        height: firstSelected.height,
        fps: firstSelected.fps,
      })
    : formatOutputFileName('video_source.mp4', config);

  return (
    <aside className="w-[370px] shrink-0 bg-[#181A1E] border-l border-[#262930] flex flex-col min-h-0">
      <div className="px-4 py-3 border-b border-[#262930] flex items-center justify-between">
        <h2 className="text-[12px] font-semibold uppercase tracking-wider text-[#9BA1AE]">
          {t('export.title')}
        </h2>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* 1. Niveau d'Upscale */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-[#ECEEF2]">{t('export.s1.title')}</span>
            <span className="font-mono-nums text-[11px] text-[#4F7CAC]">
              {config.scaleFactor === 1
                ? t('export.s1.native')
                : t('export.s1.factor', { factor: config.scaleFactor })}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1.5 bg-[#111214] p-1 rounded-lg border border-[#262930]">
            {([1, 2, 3, 4] as ScaleFactor[]).map((factor) => (
              <button
                key={factor}
                type="button"
                disabled={isExporting}
                onClick={() => update({ scaleFactor: factor })}
                className={`py-1.5 rounded-md font-mono-nums text-[12px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  config.scaleFactor === factor
                    ? 'bg-[#4F7CAC] text-[#ECEEF2]'
                    : 'text-[#9BA1AE] hover:text-[#ECEEF2] hover:bg-[#1F2228]'
                }`}
              >
                x{factor}
              </button>
            ))}
          </div>

          {config.scaleFactor > 1 && aiUpscaleAvailable && (
            <div className="space-y-1 pt-0.5">
              <label className="text-[11px] text-[#9BA1AE] block">
                {t('export.s1.modeLabel')}
              </label>
              <select
                value={activeUpscalePresetId}
                disabled={isExporting}
                onChange={(e) => {
                  const chosen =
                    NATIVE_UPSCALE_PRESETS.find((p) => p.id === e.target.value) ??
                    NATIVE_UPSCALE_PRESETS[0];
                  update({
                    upscaleEngine: chosen.engine,
                    video2xProcessor: chosen.processor,
                    video2xModel: chosen.model,
                  });
                }}
                aria-label={t('export.s1.modeLabel')}
                className="w-full h-8 px-2.5 rounded-md bg-[#111214] border border-[#262930] text-[12px] text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none cursor-pointer"
              >
                {NATIVE_UPSCALE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {UPSCALE_LABEL_KEYS[preset.id] ? t(UPSCALE_LABEL_KEYS[preset.id]) : preset.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </section>

        <div className="h-px bg-[#262930]" />

        {/* 2. Capsule & Codec Vidéo */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-[#ECEEF2]">{t('export.s2.title')}</span>
            <div className="inline-flex rounded-md bg-[#111214] border border-[#262930] p-0.5">
              {(['mov', 'mp4'] as ContainerFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  disabled={isExporting}
                  onClick={() => handleSelectContainer(fmt)}
                  className={`px-2.5 py-0.5 rounded font-mono-nums text-[11px] font-semibold uppercase transition-colors cursor-pointer ${
                    config.container === fmt
                      ? 'bg-[#4F7CAC] text-[#ECEEF2]'
                      : 'text-[#9BA1AE] hover:text-[#ECEEF2]'
                  }`}
                >
                  .{fmt}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {CODEC_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={isExporting}
                onClick={() => handleSelectCodec(opt.id)}
                className={`px-2.5 py-2 rounded-md border text-left transition-colors cursor-pointer ${
                  config.videoCodec === opt.id
                    ? 'bg-[#1F2228] border-[#4F7CAC] text-[#ECEEF2]'
                    : 'bg-[#111214] border-[#262930] text-[#9BA1AE] hover:text-[#ECEEF2]'
                }`}
              >
                <div className="text-[12px] font-semibold">{opt.label}</div>
                <div className="text-[10px] text-[#636A78]">{t(opt.hintKey)}</div>
              </button>
            ))}
          </div>

          {/* Sélecteur 8-bit / 10-bit */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#9BA1AE]">{t('export.bitDepth.label')}</span>
              <div className="inline-flex rounded-md bg-[#111214] border border-[#262930] p-0.5">
                {([8, 10] as VideoBitDepth[]).map((depth) => {
                  const supported = supportedDepths.includes(depth);
                  const active = config.videoBitDepth === depth;
                  return (
                    <button
                      key={depth}
                      type="button"
                      disabled={isExporting || !supported}
                      onClick={() => handleSelectBitDepth(depth)}
                      title={
                        supported
                          ? t('export.bitDepth.encodeTooltip', { depth })
                          : t('export.bitDepth.unsupportedTooltip', {
                              codec: config.videoCodec.toUpperCase(),
                              depth,
                            })
                      }
                      className={`px-2.5 py-0.5 rounded font-mono-nums text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-[#4F7CAC] text-[#ECEEF2]'
                          : 'text-[#9BA1AE] hover:text-[#ECEEF2]'
                      }`}
                    >
                      {depth}-bit
                    </button>
                  );
                })}
              </div>
            </div>
            {config.videoCodec === 'prores' && (
              <p className="text-[10px] text-[#636A78]">
                {t('export.bitDepth.proresNote')}
              </p>
            )}
          </div>

          {/* Profil contextuel selon le codec */}
          {config.videoCodec === 'prores' && (
            <div className="space-y-1">
              <label className="text-[11px] text-[#9BA1AE]">{t('export.profile.prores')}</label>
              <select
                value={config.videoProfile}
                disabled={isExporting}
                onChange={(e) => update({ videoProfile: e.target.value })}
                className="w-full h-8 px-2.5 rounded-md bg-[#111214] border border-[#262930] text-[12px] text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none"
              >
                {PRORES_PROFILES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {PRORES_DESC_KEYS[p.id] ? t(PRORES_DESC_KEYS[p.id]) : p.description}
                  </option>
                ))}
              </select>
            </div>
          )}

          {config.videoCodec === 'dnxhr' && (
            <div className="space-y-1">
              <label className="text-[11px] text-[#9BA1AE]">{t('export.profile.dnxhr')}</label>
              <select
                value={config.videoProfile}
                disabled={isExporting}
                onChange={(e) => {
                  const chosen = DNXHR_PROFILES.find((p) => p.id === e.target.value);
                  update({
                    videoProfile: e.target.value,
                    videoBitDepth: chosen?.bitDepth ?? config.videoBitDepth,
                  });
                }}
                className="w-full h-8 px-2.5 rounded-md bg-[#111214] border border-[#262930] text-[12px] text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none"
              >
                {DNXHR_PROFILES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {DNXHR_DESC_KEYS[p.id] ? t(DNXHR_DESC_KEYS[p.id]) : p.description}
                  </option>
                ))}
              </select>
            </div>
          )}

          {config.videoCodec === 'dnxhd' && (
            <div className="space-y-1">
              <label className="text-[11px] text-[#9BA1AE]">{t('export.profile.dnxhd')}</label>
              <select
                value={config.videoProfile}
                disabled={isExporting}
                onChange={(e) => {
                  const chosen = DNXHD_TIERS.find((p) => p.id === e.target.value);
                  update({
                    videoProfile: e.target.value,
                    videoBitDepth: chosen?.bitDepth ?? config.videoBitDepth,
                  });
                }}
                className="w-full h-8 px-2.5 rounded-md bg-[#111214] border border-[#262930] text-[12px] text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none"
              >
                {DNXHD_TIERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {DNXHD_DESC_KEYS[p.id] ? t(DNXHD_DESC_KEYS[p.id]) : p.description}
                  </option>
                ))}
              </select>
            </div>
          )}

          {(config.videoCodec === 'h264' ||
            config.videoCodec === 'h265' ||
            config.videoCodec === 'av1') && (
            <div className="space-y-2.5 bg-[#111214] border border-[#262930] rounded-lg p-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#9BA1AE]">{t('export.crf.label')}</span>
                <span className="font-mono-nums text-[#ECEEF2] font-medium">
                  CRF {config.qualityCrf}{' '}
                  <span className="text-[#636A78]">
                    ({config.qualityCrf <= 17
                      ? t('export.crf.veryHigh')
                      : config.qualityCrf <= 22
                        ? t('export.crf.balanced')
                        : t('export.crf.compact')})
                  </span>
                </span>
              </div>
              <input
                type="range"
                min={14}
                max={28}
                step={1}
                disabled={isExporting}
                value={config.qualityCrf}
                onChange={(e) => update({ qualityCrf: Number(e.target.value) })}
                className="w-full accent-[#4F7CAC] cursor-pointer"
              />
              {config.videoCodec === 'h264' && config.videoBitDepth === 10 ? (
                <p className="text-[10px] text-[#9BA1AE] pt-0.5 border-t border-[#262930]/80">
                  {t('export.h264_10Note')}
                </p>
              ) : (
                <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-[#262930]/80">
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#9BA1AE] truncate">
                      {t('export.engineLabel')}{' '}
                      <span className="text-[#ECEEF2] font-medium">
                        {t(`hw.${effectiveHw}.label` as TranslationKey)}
                      </span>
                    </div>
                    {selectedGpu && effectiveHw !== 'none' && (
                      <div className="text-[10px] text-[#636A78] truncate">
                        GPU {selectedGpu.index} · {selectedGpu.name}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#181A1E] hover:bg-[#1F2228] border border-[#262930] text-[10px] text-[#9BA1AE] hover:text-[#ECEEF2] cursor-pointer shrink-0"
                  >
                    <Settings2 className="w-3 h-3 text-[#4F7CAC]" />
                    {t('export.settingsBtn')}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        <div className="h-px bg-[#262930]" />

        {/* 3. Amélioration IA (Super-Résolution neuronale ONNX) */}
        <section className="space-y-2.5">
          {(() => {
            const activeMeta =
              AI_MODEL_PRESETS.find((p) => p.id === config.aiModelPreset) ??
              AI_MODEL_PRESETS[0];
            const catalogModel =
              config.aiModelPreset !== 'none' && config.aiModelPreset !== 'custom'
                ? aiModels.find((m) => m.id === config.aiModelPreset) ?? null
                : null;
            const dlProgress = catalogModel
              ? downloadingModels[catalogModel.id]
              : undefined;

            return (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#ECEEF2] inline-flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-[#4F7CAC]" />
                    {t('export.s3.title')}
                  </span>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#111214] border border-[#262930] text-[#9BA1AE]">
                    {t(`export.aiPreset.${activeMeta.id}.tag` as TranslationKey)}
                  </span>
                </div>

                {/* Sélecteur de Modèle IA */}
                <div className="grid grid-cols-2 gap-1.5">
                  {AI_MODEL_PRESETS.filter((p) => p.id !== 'custom').map((preset) => {
                    const presetDl =
                      preset.id !== 'none' ? downloadingModels[preset.id] : undefined;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={isExporting}
                        onClick={() => {
                          update({ aiModelPreset: preset.id });
                          if (preset.id !== 'none' && preset.id !== 'custom') {
                            const targetModel = aiModels.find((m) => m.id === preset.id);
                            if (!targetModel?.downloaded && !downloadingModels[preset.id]) {
                              onDownloadModel(preset.id);
                            }
                          }
                        }}
                        className={`relative overflow-hidden px-2.5 py-2 rounded-md border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                          config.aiModelPreset === preset.id
                            ? 'bg-[#1F2228] border-[#4F7CAC] text-[#ECEEF2]'
                            : 'bg-[#111214] border-[#262930] text-[#9BA1AE] hover:text-[#ECEEF2]'
                        }`}
                      >
                        <div className="text-[11px] font-semibold truncate">
                          {t(`export.aiPreset.${preset.id}.short` as TranslationKey)}
                        </div>
                        <div className="text-[10px] text-[#636A78] truncate">
                          {presetDl
                            ? t('export.ai.downloadingPct', { percent: presetDl.percent })
                            : t(`export.aiPreset.${preset.id}.tag` as TranslationKey)}
                        </div>
                        {presetDl && (
                          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#262930]">
                            <div
                              className="h-full bg-[#4F7CAC] transition-all duration-150"
                              style={{ width: `${Math.max(4, presetDl.percent)}%` }}
                            />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => update({ aiModelPreset: 'custom' })}
                    className={`flex-1 py-1.5 px-2.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                      config.aiModelPreset === 'custom'
                        ? 'bg-[#1F2228] border-[#4F7CAC] text-[#ECEEF2]'
                        : 'bg-[#111214] border-[#262930] text-[#9BA1AE] hover:text-[#ECEEF2]'
                    }`}
                  >
                    {t('export.ai.customBtn')}
                  </button>
                  {config.aiModelPreset === 'custom' && (
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={onPickCustomOnnx}
                      className="py-1.5 px-2.5 rounded-md bg-[#111214] hover:bg-[#1F2228] border border-[#262930] text-[11px] text-[#ECEEF2] inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Folder className="w-3.5 h-3.5 text-[#4F7CAC]" />
                      {t('export.ai.browse')}
                    </button>
                  )}
                </div>

                {/* Statut & barre de chargement du modèle sélectionné */}
                {catalogModel && (
                  <div className="space-y-1.5 px-0.5">
                    {dlProgress ? (
                      <>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="inline-flex items-center gap-1.5 text-[#ECEEF2]">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4F7CAC] shrink-0" />
                            {t('export.ai.downloadingModel')}
                          </span>
                          <span className="font-mono-nums text-[#9BA1AE]">
                            {dlProgress.percent}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#111214] border border-[#262930]/70 overflow-hidden">
                          <div
                            className="h-full bg-[#4F7CAC] transition-all duration-150"
                            style={{ width: `${Math.max(4, dlProgress.percent)}%` }}
                          />
                        </div>
                      </>
                    ) : catalogModel.downloaded ? (
                      <div className="flex items-center gap-1.5 text-[11px] text-[#4D9A70]">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('export.ai.modelReady')}</span>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#636A78]">
                        {t('export.ai.clickToDownload')}
                      </p>
                    )}
                  </div>
                )}

                {config.aiModelPreset === 'custom' && (
                  <div className="rounded-md bg-[#111214] border border-[#262930] px-2.5 py-1.5 text-[11px] font-mono-nums text-[#9BA1AE] truncate">
                    {config.customOnnxPath || t('export.ai.noCustomSelected')}
                  </div>
                )}

                {config.aiModelPreset !== 'none' && selectedGpu && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-[#111214] border border-[#262930] text-[10px]">
                    <span className="text-[#9BA1AE] truncate">
                      {config.hardwareAccel === 'none' || !config.useHardwareAccel
                        ? t('hw.none.label')
                        : t('export.aiGpuTarget', {
                            index: selectedGpu.index,
                            name: selectedGpu.name,
                          })}
                    </span>
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="text-[#4F7CAC] hover:text-[#8CB4DC] font-medium shrink-0 cursor-pointer"
                    >
                      {t('export.settingsBtn')}
                    </button>
                  </div>
                )}

                {/* Curseurs Netteté & Réduction de bruit */}
                <div className="space-y-2.5 bg-[#111214] border border-[#262930] rounded-lg p-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#9BA1AE]">{t('export.ai.sharpness')}</span>
                      <span className="inline-flex items-baseline gap-1">
                        <span className="text-[12px] font-medium text-[#ECEEF2]">
                          {formatSliderIntensity(config.aiSharpness, t)}
                        </span>
                        <span className="font-mono-nums text-[10px] text-[#B8BFC9]">
                          ({config.aiSharpness.toFixed(2)})
                        </span>
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      disabled={isExporting}
                      value={config.aiSharpness}
                      onChange={(e) =>
                        update({ aiSharpness: Number(e.target.value) })
                      }
                      aria-label={t('export.ai.sharpness')}
                      className="w-full accent-[#4F7CAC] cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#9BA1AE]">{t('export.ai.noiseReduction')}</span>
                      <span className="inline-flex items-baseline gap-1">
                        <span className="text-[12px] font-medium text-[#ECEEF2]">
                          {formatSliderIntensity(config.aiNoiseReduction, t)}
                        </span>
                        <span className="font-mono-nums text-[10px] text-[#B8BFC9]">
                          ({config.aiNoiseReduction.toFixed(2)})
                        </span>
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      disabled={isExporting}
                      value={config.aiNoiseReduction}
                      onChange={(e) =>
                        update({ aiNoiseReduction: Number(e.target.value) })
                      }
                      aria-label={t('export.ai.noiseReduction')}
                      className="w-full accent-[#4F7CAC] cursor-pointer"
                    />
                  </div>
                </div>
              </>
            );
          })()}
        </section>

        <div className="h-px bg-[#262930]" />

        {/* 4. Cadence d'image (FPS) */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[#ECEEF2]">
              {t('export.s4.title')}
            </span>
            <span
              className={`font-mono-nums text-[11px] ${
                config.targetFps === 'source'
                  ? 'text-[#4D9A70]'
                  : 'text-[#4F7CAC]'
              }`}
            >
              {config.targetFps === 'source'
                ? firstSelected && firstSelected.fps > 0
                  ? t('export.s4.sourceWithFps', { fps: firstSelected.fps })
                  : t('export.s4.source')
                : `${config.targetFps} fps`}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 bg-[#111214] p-1 rounded-lg border border-[#262930]">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => update({ targetFps: 'source' })}
              className={`py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                config.targetFps === 'source'
                  ? 'bg-[#4F7CAC] text-[#ECEEF2]'
                  : 'text-[#9BA1AE] hover:text-[#ECEEF2] hover:bg-[#1F2228]'
              }`}
            >
              {t('export.s4.keep')}
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => {
                if (config.targetFps === 'source') {
                  update({ targetFps: lastCustomFps });
                }
              }}
              className={`py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                config.targetFps !== 'source'
                  ? 'bg-[#4F7CAC] text-[#ECEEF2]'
                  : 'text-[#9BA1AE] hover:text-[#ECEEF2] hover:bg-[#1F2228]'
              }`}
            >
              {t('export.s4.change')}
            </button>
          </div>

          <select
            value={config.targetFps}
            disabled={isExporting}
            onChange={(e) => {
              const next = e.target.value as TargetFpsOption;
              if (next !== 'source') {
                setLastCustomFps(next);
              }
              update({ targetFps: next });
            }}
            aria-label={t('export.s4.aria')}
            className="w-full h-8 px-2.5 rounded-md bg-[#111214] border border-[#262930] text-[12px] text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none cursor-pointer"
          >
            {FPS_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {t(FPS_LABEL_KEYS[opt.id])}
              </option>
            ))}
          </select>

          {config.targetFps === 'source' ? (
            <div className="flex items-center gap-1.5 text-[11px] text-[#4D9A70]">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t('export.s4.keepDesc')}</span>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1 bg-[#111214] p-1 rounded-lg border border-[#262930]">
                {(
                  [
                    { id: 'standard', labelKey: 'export.s4.modeStandard' },
                    { id: 'optical_flow', labelKey: 'export.s4.modeOptical' },
                  ] as { id: FpsConversionMode; labelKey: TranslationKey }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={isExporting}
                    onClick={() => update({ fpsMode: m.id })}
                    className={`py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                      config.fpsMode === m.id
                        ? 'bg-[#4F7CAC] text-[#ECEEF2]'
                        : 'text-[#9BA1AE] hover:text-[#ECEEF2] hover:bg-[#1F2228]'
                    }`}
                  >
                    {t(m.labelKey)}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-[#636A78] leading-snug">
                {config.fpsMode === 'optical_flow'
                  ? t('export.s4.descOptical')
                  : t('export.s4.descStandard')}
              </p>
            </div>
          )}
        </section>

        <div className="h-px bg-[#262930]" />

        {/* 5. Audio */}
        <section className="space-y-2.5">
          <span className="text-[12px] font-medium text-[#ECEEF2] block">{t('export.s5.title')}</span>

          <div className="grid grid-cols-3 gap-1 bg-[#111214] p-1 rounded-lg border border-[#262930]">
            {(
              [
                { id: 'keep', labelKey: 'export.audio.keep' },
                { id: 'remove', labelKey: 'export.audio.remove' },
                { id: 'transcode', labelKey: 'export.audio.transcode' },
              ] as { id: AudioMode; labelKey: TranslationKey }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={isExporting}
                onClick={() => update({ audioMode: opt.id })}
                className={`py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  config.audioMode === opt.id
                    ? 'bg-[#4F7CAC] text-[#ECEEF2]'
                    : 'text-[#9BA1AE] hover:text-[#ECEEF2] hover:bg-[#1F2228]'
                }`}
              >
                {t(opt.labelKey)}
              </button>
            ))}
          </div>

          {config.audioMode === 'keep' && (
            <p className="text-[11px] text-[#9BA1AE] flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-[#4D9A70] shrink-0" />
              {t('export.audio.keepDesc')}
            </p>
          )}

          {config.audioMode === 'remove' && (
            <p className="text-[11px] text-[#9BA1AE] flex items-center gap-1.5">
              <VolumeX className="w-3.5 h-3.5 text-[#636A78] shrink-0" />
              {t('export.audio.removeDesc')}
            </p>
          )}

          {config.audioMode === 'transcode' && (
            <div className="space-y-2 bg-[#111214] border border-[#262930] rounded-lg p-3">
              <div className="space-y-1">
                <label className="text-[11px] text-[#9BA1AE]">{t('export.audio.formatLabel')}</label>
                <select
                  value={config.audioCodec}
                  disabled={isExporting}
                  onChange={(e) => update({ audioCodec: e.target.value as AudioCodecId })}
                  className="w-full h-8 px-2.5 rounded-md bg-[#181A1E] border border-[#262930] text-[12px] text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none"
                >
                  <option value="pcm_s24le">{t('export.audio.pcm24')}</option>
                  <option value="pcm_s16le">{t('export.audio.pcm16')}</option>
                  <option value="aac">{t('export.audio.aac')}</option>
                  <option value="mp3">{t('export.audio.mp3')}</option>
                  <option value="alac">{t('export.audio.alac')}</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(config.audioCodec === 'aac' || config.audioCodec === 'mp3') && (
                  <div className="space-y-1">
                    <label className="text-[11px] text-[#9BA1AE]">{t('export.audio.bitrateLabel')}</label>
                    <select
                      value={config.audioBitrateKbps}
                      disabled={isExporting}
                      onChange={(e) =>
                        update({
                          audioBitrateKbps: Number(e.target.value) as 128 | 192 | 256 | 320,
                        })
                      }
                      className="w-full h-8 px-2 rounded-md bg-[#181A1E] border border-[#262930] text-[11px] font-mono-nums text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none"
                    >
                      <option value={128}>128 kbps</option>
                      <option value={192}>192 kbps</option>
                      <option value={256}>256 kbps</option>
                      <option value={320}>320 kbps</option>
                    </select>
                  </div>
                )}

                <div
                  className={`space-y-1 ${
                    config.audioCodec === 'aac' || config.audioCodec === 'mp3'
                      ? ''
                      : 'col-span-2'
                  }`}
                >
                  <label className="text-[11px] text-[#9BA1AE]">{t('export.audio.sampleRateLabel')}</label>
                  <select
                    value={config.audioSampleRateHz}
                    disabled={isExporting}
                    onChange={(e) =>
                      update({ audioSampleRateHz: Number(e.target.value) as 48000 | 44100 })
                    }
                    className="w-full h-8 px-2 rounded-md bg-[#181A1E] border border-[#262930] text-[11px] font-mono-nums text-[#ECEEF2] focus:border-[#4F7CAC] focus:outline-none"
                  >
                    <option value={48000}>{t('export.audio.sr48')}</option>
                    <option value={44100}>{t('export.audio.sr44')}</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </section>

        <div className="h-px bg-[#262930]" />

        {/* 6. Destination */}
        <section className="space-y-2.5">
          <span className="text-[12px] font-medium text-[#ECEEF2] block">{t('export.s6.title')}</span>

          <div className="grid grid-cols-2 gap-1 bg-[#111214] p-1 rounded-lg border border-[#262930]">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => update({ outputMode: 'same_dir' })}
              className={`py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                config.outputMode === 'same_dir'
                  ? 'bg-[#262930] text-[#ECEEF2]'
                  : 'text-[#9BA1AE] hover:text-[#ECEEF2]'
              }`}
            >
              {t('export.dest.sameDir')}
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => update({ outputMode: 'custom_dir' })}
              className={`py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                config.outputMode === 'custom_dir'
                  ? 'bg-[#262930] text-[#ECEEF2]'
                  : 'text-[#9BA1AE] hover:text-[#ECEEF2]'
              }`}
            >
              {t('export.dest.customDir')}
            </button>
          </div>

          {config.outputMode === 'custom_dir' && (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                readOnly
                value={config.customOutputDir}
                placeholder={t('export.dest.noDir')}
                className="flex-1 h-8 px-2.5 rounded-md bg-[#111214] border border-[#262930] text-[11px] text-[#9BA1AE] truncate"
              />
              <button
                type="button"
                disabled={isExporting}
                onClick={onPickDirectory}
                className="h-8 px-2.5 rounded-md bg-[#111214] hover:bg-[#1F2228] border border-[#262930] text-[11px] text-[#ECEEF2] inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Folder className="w-3.5 h-3.5 text-[#4F7CAC]" />
                {t('export.ai.browse')}
              </button>
            </div>
          )}

          <div className="px-2.5 py-2 rounded-md bg-[#111214] border border-[#262930] text-[11px]">
            <span className="text-[#636A78] block mb-0.5">{t('export.dest.outputPreview')}</span>
            <span className="font-mono-nums text-[#ECEEF2] break-all">{previewName}</span>
          </div>
        </section>

        {/* Notices de compatibilité */}
        {notices.length > 0 && (
          <section className="space-y-2">
            {notices.map((notice) => {
              const borderCls =
                notice.level === 'error'
                  ? 'border-[#C45C5C]/50 bg-[#C45C5C]/10'
                  : notice.level === 'warning'
                    ? 'border-[#C49A45]/50 bg-[#C49A45]/10'
                    : 'border-[#4F7CAC]/40 bg-[#4F7CAC]/10';
              const Icon =
                notice.level === 'info' ? Info : AlertTriangle;
              const iconCls =
                notice.level === 'error'
                  ? 'text-[#C45C5C]'
                  : notice.level === 'warning'
                    ? 'text-[#C49A45]'
                    : 'text-[#4F7CAC]';
              const localized = formatNoticeText(notice, config.videoCodec, t);

              return (
                <div
                  key={notice.code}
                  className={`rounded-lg border p-2.5 text-[11px] space-y-2 ${borderCls}`}
                >
                  <div className="flex items-start gap-2">
                    <Icon className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${iconCls}`} />
                    <p className="text-[#ECEEF2] leading-relaxed">{localized.message}</p>
                  </div>
                  {localized.autoFixLabel && notice.patch && (
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => update(notice.patch!)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#181A1E] hover:bg-[#1F2228] border border-[#2C313A] text-[11px] font-medium text-[#ECEEF2] cursor-pointer transition-colors"
                    >
                      <Wrench className="w-3 h-3 text-[#4F7CAC]" />
                      {localized.autoFixLabel}
                    </button>
                  )}
                </div>
              );
            })}
          </section>
        )}
      </div>
    </aside>
  );
}
