import type {
  AiModelPresetId,
  CompatibilityNotice,
  ExportConfig,
  GpuDevice,
  HardwareAccelMode,
  HardwareEncodersStatus,
  MediaItem,
  ScaleFactor,
  TargetFpsOption,
  VideoBitDepth,
  VideoCodecId,
} from './types';

export interface FpsOptionSpec {
  id: TargetFpsOption;
  label: string;
  shortLabel: string;
  ffmpegRate: string | null;
  numericValue: number | null;
  description: string;
}

export const FPS_OPTIONS: FpsOptionSpec[] = [
  {
    id: 'source',
    label: 'Source (cadence d’origine)',
    shortLabel: 'Source',
    ffmpegRate: null,
    numericValue: null,
    description: 'Conserve exactement la cadence d’images du fichier importé.',
  },
  {
    id: '23.976',
    label: '23.976 fps (Cinéma NTSC)',
    shortLabel: '23.976 fps',
    ffmpegRate: '24000/1001',
    numericValue: 23.976,
    description: 'Standard cinéma et streaming international.',
  },
  {
    id: '24',
    label: '24 fps (Cinéma)',
    shortLabel: '24 fps',
    ffmpegRate: '24',
    numericValue: 24,
    description: 'Cadence cinéma plein entier.',
  },
  {
    id: '25',
    label: '25 fps (Broadcast PAL)',
    shortLabel: '25 fps',
    ffmpegRate: '25',
    numericValue: 25,
    description: 'Standard broadcast européen (TV / montage).',
  },
  {
    id: '29.97',
    label: '29.97 fps (Broadcast NTSC)',
    shortLabel: '29.97 fps',
    ffmpegRate: '30000/1001',
    numericValue: 29.97,
    description: 'Standard broadcast américain / Japon.',
  },
  {
    id: '30',
    label: '30 fps (Web / Standard)',
    shortLabel: '30 fps',
    ffmpegRate: '30',
    numericValue: 30,
    description: 'Cadence fluide courante pour le web.',
  },
  {
    id: '50',
    label: '50 fps (Fluide PAL)',
    shortLabel: '50 fps',
    ffmpegRate: '50',
    numericValue: 50,
    description: 'Haute fluidité broadcast Europe / sport.',
  },
  {
    id: '59.94',
    label: '59.94 fps (Fluide NTSC)',
    shortLabel: '59.94 fps',
    ffmpegRate: '60000/1001',
    numericValue: 59.94,
    description: 'Haute fluidité broadcast NTSC.',
  },
  {
    id: '60',
    label: '60 fps (Fluidité max)',
    shortLabel: '60 fps',
    ffmpegRate: '60',
    numericValue: 60,
    description: 'Fluidité maximale pour le web et les jeux.',
  },
];

export function resolveEffectiveFps(
  targetFps: TargetFpsOption | undefined,
  sourceFps: number,
): { numericFps: number; ffmpegRate: string | null } {
  if (!targetFps || targetFps === 'source') {
    return { numericFps: sourceFps > 0 ? sourceFps : 25, ffmpegRate: null };
  }
  const spec = FPS_OPTIONS.find((o) => o.id === targetFps);
  if (!spec || spec.numericValue === null) {
    return { numericFps: sourceFps > 0 ? sourceFps : 25, ffmpegRate: null };
  }
  return { numericFps: spec.numericValue, ffmpegRate: spec.ffmpegRate };
}

export interface AiPresetUiMeta {
  id: AiModelPresetId;
  shortLabel: string;
  label: string;
  speedTag: string;
  detail: string;
}

export const AI_MODEL_PRESETS: AiPresetUiMeta[] = [
  {
    id: 'none',
    shortLabel: 'Aucun',
    label: 'Aucun (Standard)',
    speedTag: 'Le plus rapide',
    detail: 'Mise à l’échelle directe sans réseau neuronal (applique uniquement les curseurs Netteté / Bruit si > 0).',
  },
  {
    id: 'fast',
    shortLabel: 'Rapide · SPAN',
    label: 'Rapide · SPAN 2x',
    speedTag: 'Très rapide · ~2 Mo',
    detail: 'Modèle neuronal léger SPAN : restaure les lignes et les détails rapidement.',
  },
  {
    id: 'balanced',
    shortLabel: 'Équilibré · RealPLKSR',
    label: 'Équilibré · RealPLKSR 2x',
    speedTag: 'Équilibré · ~30 Mo',
    detail: 'Style DaVinci AI Super Scale : restitue des textures naturelles sans effet plastique.',
  },
  {
    id: 'high',
    shortLabel: 'Haute rest. · Nomos',
    label: 'Haute restauration · Nomos 4x',
    speedTag: 'Calcul poussé · ~30 Mo',
    detail: 'Style Topaz : reconstruit en profondeur les vidéos compressées, floues ou pixelisées.',
  },
  {
    id: 'custom',
    shortLabel: 'Perso (.onnx)',
    label: 'Modèle personnalisé (.onnx)',
    speedTag: 'ONNX local',
    detail: 'Charge votre propre modèle ONNX super-résolution (OpenModelDB / Hugging Face).',
  },
];

export interface ProfileOption {
  id: string;
  label: string;
  description: string;
  bitDepth?: VideoBitDepth;
}

export const PRORES_PROFILES: ProfileOption[] = [
  { id: 'proxy', label: 'ProRes 422 Proxy', description: 'Léger pour montage hors-ligne', bitDepth: 10 },
  { id: 'lt', label: 'ProRes 422 LT', description: 'Économique pour flux broadcast', bitDepth: 10 },
  { id: 'standard', label: 'ProRes 422', description: 'Standard post-production polyvalent', bitDepth: 10 },
  { id: 'hq', label: 'ProRes 422 HQ', description: 'Master haute fidélité 10-bit 4:2:2', bitDepth: 10 },
  { id: '4444', label: 'ProRes 4444', description: 'Qualité maximale 4:4:4 + Alpha', bitDepth: 10 },
];

export const DNXHR_PROFILES: ProfileOption[] = [
  { id: 'dnxhr_lb', label: 'DNxHR LB', description: 'Low Bandwidth 8-bit (proxy / montage)', bitDepth: 8 },
  { id: 'dnxhr_sq', label: 'DNxHR SQ', description: 'Standard Quality 8-bit 4:2:2', bitDepth: 8 },
  { id: 'dnxhr_hq', label: 'DNxHR HQ', description: 'High Quality 8-bit 4:2:2', bitDepth: 8 },
  { id: 'dnxhr_hqx', label: 'DNxHR HQX', description: 'High Quality 10-bit 4:2:2 (UHD/4K)', bitDepth: 10 },
  { id: 'dnxhr_444', label: 'DNxHR 444', description: 'Mastering 10-bit 4:4:4', bitDepth: 10 },
];

export const DNXHD_TIERS: ProfileOption[] = [
  { id: '36', label: 'DNxHD 36/45', description: 'Proxy HD 8-bit (36-45 Mbps selon FPS)', bitDepth: 8 },
  { id: '120', label: 'DNxHD 115/120/145', description: 'Standard HD 8-bit (120 Mbps @ 25p)', bitDepth: 8 },
  { id: '185', label: 'DNxHD 175/185/220', description: 'High Quality HD 8-bit (185 Mbps @ 25p)', bitDepth: 8 },
  { id: '185x', label: 'DNxHD 175X/185X/220X', description: 'Mastering HD 10-bit 4:2:2', bitDepth: 10 },
];

export const VIDEO2X_MODELS: Record<'realesrgan' | 'libplacebo' | 'realcugan', ProfileOption[]> = {
  realesrgan: [
    { id: 'realesr-animevideov3', label: 'RealESR AnimeVideo v3', description: 'Rapide, très net pour animation et graphiques' },
    { id: 'realesrgan-plus', label: 'RealESRGAN Plus', description: 'Prises de vues réelles / textures détaillées' },
    { id: 'realesrgan-plus-anime', label: 'RealESRGAN Plus Anime', description: 'Animation haute fidélité' },
  ],
  libplacebo: [
    { id: 'anime4k-v4-a+a', label: 'Anime4K v4 A+A', description: 'Shader GPU temps réel, compatible x2/x3/x4 exact' },
    { id: 'anime4k-v4-b+b', label: 'Anime4K v4 B+B', description: 'Restauration douce et anti-aliasing' },
  ],
  realcugan: [
    { id: 'models-se', label: 'Real-CUGAN SE', description: 'Débruitage et netteté équilibrée' },
    { id: 'models-pro', label: 'Real-CUGAN Pro', description: 'Préservation des contours fins' },
  ],
};

export const HARDWARE_ACCEL_LABELS: Record<HardwareAccelMode, string> = {
  auto: 'Automatique (selon le GPU)',
  none: 'CPU logiciel uniquement',
  nvenc: 'NVIDIA NVENC',
  amf: 'AMD AMF',
  qsv: 'Intel Quick Sync (QSV)',
  mf: 'Windows MediaFoundation',
  videotoolbox: 'Apple VideoToolbox',
};

export interface HardwareAccelDescription {
  label: string;
  shortTag: string;
  detail: string;
}

export const HARDWARE_ACCEL_DESCRIPTIONS: Record<
  HardwareAccelMode,
  HardwareAccelDescription
> = {
  auto: {
    label: 'Automatique',
    shortTag: 'Meilleur compromis vitesse (auto)',
    detail:
      'Sélectionne automatiquement le moteur GPU le plus rapide détecté sur cette machine.',
  },
  nvenc: {
    label: 'NVIDIA NVENC',
    shortTag: 'Très rapide · Carte NVIDIA',
    detail:
      'Avantage : encodage H.264/H.265 ultra-rapide via puce dédiée NVIDIA. Limite : GPU NVIDIA requis.',
  },
  amf: {
    label: 'AMD AMF',
    shortTag: 'Rapide · Carte AMD Radeon',
    detail:
      'Avantage : encodage matériel rapide sur cartes AMD. Limite : GPU AMD requis.',
  },
  qsv: {
    label: 'Intel Quick Sync (QSV)',
    shortTag: 'Rapide & économe · Puce Intel',
    detail:
      'Avantage : faible consommation, décharge le GPU principal. Limite : plus lent qu’un GPU dédié.',
  },
  mf: {
    label: 'Windows MediaFoundation',
    shortTag: 'Universel Windows · Vitesse moyenne',
    detail:
      'Avantage : fonctionne sur la plupart des PC Windows. Limite : moins rapide et moins fin que NVENC/AMF.',
  },
  videotoolbox: {
    label: 'Apple VideoToolbox',
    shortTag: 'Ultra-rapide · Puce Apple/Mac',
    detail:
      'Avantage : accélération native macOS (H.264, H.265 et ProRes). Limite : macOS uniquement.',
  },
  none: {
    label: 'CPU logiciel uniquement',
    shortTag: 'Qualité max · Plus lent (CPU)',
    detail:
      'Avantage : meilleure finesse de compression et compatibilité totale. Inconvénient : temps de calcul plus long.',
  },
};

export function isHardwareModeAvailable(
  mode: HardwareAccelMode,
  encoders: HardwareEncodersStatus | undefined,
  platform: NodeJS.Platform | undefined,
  gpus?: GpuDevice[],
): boolean {
  if (mode === 'auto' || mode === 'none') return true;
  if (!encoders) return false;
  const hasGpus = Boolean(gpus && gpus.length > 0);
  switch (mode) {
    case 'nvenc':
      return (
        platform !== 'darwin' &&
        (encoders.nvencH264 || encoders.nvencHevc) &&
        (!hasGpus || gpus!.some((g) => g.vendor === 'nvidia'))
      );
    case 'amf':
      return (
        platform !== 'darwin' &&
        (encoders.amfH264 || encoders.amfHevc) &&
        (!hasGpus || gpus!.some((g) => g.vendor === 'amd'))
      );
    case 'qsv':
      return (
        platform !== 'darwin' &&
        (encoders.qsvH264 || encoders.qsvHevc) &&
        (!hasGpus || gpus!.some((g) => g.vendor === 'intel'))
      );
    case 'mf':
      return platform === 'win32' && (encoders.mfH264 || encoders.mfHevc);
    case 'videotoolbox':
      return (
        platform === 'darwin' &&
        (encoders.videotoolboxH264 || encoders.videotoolboxHevc || encoders.videotoolboxProres)
      );
  }
}

const VENDOR_SPEED_RANK: Record<GpuDevice['vendor'], number> = {
  nvidia: 4,
  amd: 3,
  apple: 3,
  intel: 2,
  other: 1,
};

function isGpuDiscrete(gpu: GpuDevice): boolean {
  if (typeof gpu.isDiscrete === 'boolean') return gpu.isDiscrete;
  if (typeof gpu.vramMb === 'number') return gpu.vramMb >= 1024;
  return gpu.vendor === 'nvidia' || gpu.vendor === 'amd' || gpu.vendor === 'apple';
}

export function pickFastestGpu(gpus: GpuDevice[]): GpuDevice | null {
  if (gpus.length === 0) return null;
  return [...gpus].sort((a, b) => {
    const discreteDiff = Number(isGpuDiscrete(b)) - Number(isGpuDiscrete(a));
    if (discreteDiff !== 0) return discreteDiff;
    const vramDiff = (b.vramMb ?? 0) - (a.vramMb ?? 0);
    if (vramDiff !== 0) return vramDiff;
    const rankDiff = VENDOR_SPEED_RANK[b.vendor] - VENDOR_SPEED_RANK[a.vendor];
    if (rankDiff !== 0) return rankDiff;
    return Number(b.active) - Number(a.active);
  })[0];
}

export function recommendHardwareSetup(
  encoders: HardwareEncodersStatus | undefined,
  platform: NodeJS.Platform | undefined,
  gpus: GpuDevice[],
): { mode: HardwareAccelMode; gpu: GpuDevice | null; reason: string } {
  const fastestGpu = pickFastestGpu(gpus);

  if (platform === 'darwin') {
    if (
      encoders &&
      (encoders.videotoolboxH264 || encoders.videotoolboxHevc || encoders.videotoolboxProres)
    ) {
      return {
        mode: 'videotoolbox',
        gpu: fastestGpu,
        reason: fastestGpu
          ? `Plus rapide sur Mac (${fastestGpu.name})`
          : 'Accélération matérielle native macOS',
      };
    }
    return {
      mode: 'none',
      gpu: fastestGpu,
      reason: 'Encodage CPU logiciel (VideoToolbox indisponible)',
    };
  }

  if (encoders) {
    const nvidiaGpu = pickFastestGpu(gpus.filter((g) => g.vendor === 'nvidia'));
    if ((encoders.nvencH264 || encoders.nvencHevc) && (nvidiaGpu || gpus.length === 0)) {
      return {
        mode: 'nvenc',
        gpu: nvidiaGpu ?? fastestGpu,
        reason: nvidiaGpu
          ? `Plus rapide sur cette machine (${nvidiaGpu.name})`
          : 'Moteur matériel NVIDIA NVENC détecté',
      };
    }

    const amdGpu = pickFastestGpu(gpus.filter((g) => g.vendor === 'amd'));
    if ((encoders.amfH264 || encoders.amfHevc) && (amdGpu || gpus.length === 0)) {
      return {
        mode: 'amf',
        gpu: amdGpu ?? fastestGpu,
        reason: amdGpu
          ? `Plus rapide sur cette machine (${amdGpu.name})`
          : 'Moteur matériel AMD AMF détecté',
      };
    }

    const intelGpu = pickFastestGpu(gpus.filter((g) => g.vendor === 'intel'));
    if ((encoders.qsvH264 || encoders.qsvHevc) && (intelGpu || gpus.length === 0)) {
      return {
        mode: 'qsv',
        gpu: intelGpu ?? fastestGpu,
        reason: intelGpu
          ? `Accélération Intel Quick Sync (${intelGpu.name})`
          : 'Moteur Intel Quick Sync détecté',
      };
    }

    if (platform === 'win32' && (encoders.mfH264 || encoders.mfHevc)) {
      return {
        mode: 'mf',
        gpu: fastestGpu,
        reason: 'Accélération Windows MediaFoundation disponible',
      };
    }
  }

  return {
    mode: 'none',
    gpu: fastestGpu,
    reason: 'Aucun moteur matériel détecté — encodage CPU logiciel',
  };
}

export function resolveTargetGpu(
  config: Pick<ExportConfig, 'hardwareAccel' | 'gpuIndex'>,
  gpus: GpuDevice[],
  encoders?: HardwareEncodersStatus,
  platform?: NodeJS.Platform,
): GpuDevice | null {
  if (gpus.length === 0) return null;

  if (config.gpuIndex !== 'auto') {
    const explicit = gpus.find((g) => g.index === config.gpuIndex);
    if (explicit) return explicit;
  }

  if (config.hardwareAccel === 'nvenc') {
    return pickFastestGpu(gpus.filter((g) => g.vendor === 'nvidia')) ?? pickFastestGpu(gpus);
  }
  if (config.hardwareAccel === 'amf') {
    return pickFastestGpu(gpus.filter((g) => g.vendor === 'amd')) ?? pickFastestGpu(gpus);
  }
  if (config.hardwareAccel === 'qsv') {
    return pickFastestGpu(gpus.filter((g) => g.vendor === 'intel')) ?? pickFastestGpu(gpus);
  }

  if (encoders) {
    return recommendHardwareSetup(encoders, platform, gpus).gpu ?? pickFastestGpu(gpus);
  }
  return pickFastestGpu(gpus);
}

export function resolveEffectiveHardwareAccel(
  config: Pick<ExportConfig, 'hardwareAccel' | 'gpuIndex' | 'useHardwareAccel'>,
  encoders: HardwareEncodersStatus,
  platform: NodeJS.Platform,
  gpus: GpuDevice[],
): HardwareAccelMode {
  if (config.hardwareAccel === 'none' || !config.useHardwareAccel) {
    return 'none';
  }

  if (config.hardwareAccel !== 'auto') {
    return isHardwareModeAvailable(config.hardwareAccel, encoders, platform)
      ? config.hardwareAccel
      : 'none';
  }

  if (config.gpuIndex !== 'auto') {
    const selectedGpu = gpus.find((g) => g.index === config.gpuIndex);
    if (selectedGpu) {
      if (platform === 'darwin') {
        return encoders.videotoolboxH264 || encoders.videotoolboxHevc || encoders.videotoolboxProres
          ? 'videotoolbox'
          : 'none';
      }
      if (selectedGpu.vendor === 'nvidia' && (encoders.nvencH264 || encoders.nvencHevc)) {
        return 'nvenc';
      }
      if (selectedGpu.vendor === 'amd' && (encoders.amfH264 || encoders.amfHevc)) {
        return 'amf';
      }
      if (selectedGpu.vendor === 'intel' && (encoders.qsvH264 || encoders.qsvHevc)) {
        return 'qsv';
      }
    }
  }

  return recommendHardwareSetup(encoders, platform, gpus).mode;
}

export function getSupportedBitDepthsForCodec(codec: VideoCodecId): VideoBitDepth[] {
  if (codec === 'prores') return [10];
  return [8, 10];
}

export function getDefaultBitDepthForCodec(codec: VideoCodecId): VideoBitDepth {
  return codec === 'prores' ? 10 : 8;
}

export function getDefaultProfileForCodec(
  codec: VideoCodecId,
  bitDepth?: VideoBitDepth,
): string {
  switch (codec) {
    case 'prores':
      return 'hq';
    case 'dnxhr':
      return bitDepth === 10 ? 'dnxhr_hqx' : 'dnxhr_hq';
    case 'dnxhd':
      return bitDepth === 10 ? '185x' : '185';
    case 'h264':
    case 'h265':
    case 'av1':
      return 'high';
  }
}

export function computeTargetDimensions(
  width: number,
  height: number,
  scaleFactor: ScaleFactor,
): { width: number; height: number } {
  const even = (val: number) => Math.max(2, Math.round(val / 2) * 2);
  return {
    width: even(width * scaleFactor),
    height: even(height * scaleFactor),
  };
}

export function codecShortTag(config: ExportConfig): string {
  const is10 = config.videoBitDepth === 10;
  switch (config.videoCodec) {
    case 'prores':
      return `prores_${config.videoProfile || 'hq'}`;
    case 'dnxhr':
      return config.videoProfile || 'dnxhr_hq';
    case 'dnxhd':
      return `dnxhd_${config.videoProfile || '185'}`;
    case 'h264':
      return is10 ? 'h264_10bit' : 'h264';
    case 'h265':
      return is10 ? 'h265_10bit' : 'h265';
    case 'av1':
      return is10 ? 'av1_10bit' : 'av1';
  }
}

export interface SuffixTokenOption {
  id: string;
  label: string;
  token: string;
  example: string;
}

export const SUFFIX_TOKENS: SuffixTokenOption[] = [
  { id: 'height', label: 'Hauteur', token: '{height}p', example: '2160p' },
  { id: 'codec', label: 'Codec', token: '{codec}', example: 'prores_hq' },
  { id: 'dimensions', label: 'Dimensions', token: '{width}x{height}', example: '3840x2160' },
  { id: 'scale', label: 'Facteur', token: 'x{scale}', example: 'x2' },
  { id: 'bitdepth', label: 'Profondeur', token: '{bitdepth}bit', example: '10bit' },
  { id: 'audio', label: 'Audio', token: '{audio}', example: 'wav24' },
  { id: 'fps', label: 'FPS', token: '{fps}fps', example: '25fps' },
];

export function toggleSuffixToken(currentTemplate: string, token: string): string {
  const current = currentTemplate.trim();
  if (current.includes(token)) {
    const cleaned = current
      .replaceAll(token, '')
      .replace(/_{2,}/g, '_')
      .replace(/_+$/g, '')
      .replace(/^_+/, '');
    return cleaned ? `_${cleaned}` : '';
  }
  if (!current) return `_${token}`;
  return current.endsWith('_') ? `${current}${token}` : `${current}_${token}`;
}

export function audioShortTag(config: ExportConfig): string {
  if (config.audioMode === 'remove') return 'muet';
  if (config.audioMode === 'keep') return 'audio';
  switch (config.audioCodec) {
    case 'pcm_s24le':
      return 'wav24';
    case 'pcm_s16le':
      return 'wav16';
    case 'aac':
      return 'aac';
    case 'mp3':
      return 'mp3';
    case 'alac':
      return 'alac';
  }
}

export function formatOutputFileName(
  fileName: string,
  config: ExportConfig,
  mediaDims?: { width: number; height: number; fps?: number },
): string {
  const dotIdx = fileName.lastIndexOf('.');
  const baseName = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;
  const target = computeTargetDimensions(
    mediaDims?.width && mediaDims.width > 0 ? mediaDims.width : 1920,
    mediaDims?.height && mediaDims.height > 0 ? mediaDims.height : 1080,
    config.scaleFactor,
  );
  const effectiveFps = resolveEffectiveFps(
    config.targetFps,
    mediaDims?.fps && mediaDims.fps > 0 ? mediaDims.fps : 25,
  );
  const fpsStr = String(Math.round(effectiveFps.numericFps * 1000) / 1000);
  const template = config.fileSuffixTemplate?.trim() || '_{height}p_{codec}';
  const suffix = template
    .replaceAll('{height}', String(target.height))
    .replaceAll('{width}', String(target.width))
    .replaceAll('{scale}', String(config.scaleFactor))
    .replaceAll('{codec}', codecShortTag(config))
    .replaceAll('{bitdepth}', String(config.videoBitDepth))
    .replaceAll('{audio}', audioShortTag(config))
    .replaceAll('{fps}', fpsStr)
    .replace(/[<>:"/\\|?*]/g, '_');
  return `${baseName}${suffix}.${config.container}`;
}

export function evaluateCompatibility(
  config: ExportConfig,
  selectedItems: MediaItem[],
): CompatibilityNotice[] {
  const notices: CompatibilityNotice[] = [];

  if (
    config.container === 'mp4' &&
    (config.videoCodec === 'prores' || config.videoCodec === 'dnxhr' || config.videoCodec === 'dnxhd')
  ) {
    notices.push({
      level: 'error',
      code: 'pro_codec_requires_mov',
      message: `Le codec ${config.videoCodec.toUpperCase()} nécessite la capsule .MOV (incompatible avec .MP4).`,
      autoFixLabel: 'Passer en .MOV',
      patch: { container: 'mov' },
    });
  }

  if (config.container === 'mov' && config.videoCodec === 'av1') {
    notices.push({
      level: 'error',
      code: 'av1_requires_mp4',
      message: 'Le codec AV1 nécessite la capsule .MP4 (incompatible avec .MOV).',
      autoFixLabel: 'Passer en .MP4',
      patch: { container: 'mp4' },
    });
  }

  if (
    config.container === 'mp4' &&
    config.audioMode === 'transcode' &&
    (config.audioCodec === 'pcm_s16le' || config.audioCodec === 'pcm_s24le' || config.audioCodec === 'alac')
  ) {
    notices.push({
      level: 'warning',
      code: 'pcm_in_mp4',
      message: 'Le son WAV / PCM ou ALAC est réservé aux capsules .MOV ; pour .MP4, utilisez AAC ou MP3.',
      autoFixLabel: 'Passer en .MOV',
      patch: { container: 'mov' },
    });
  }

  if (config.container === 'mp4' && config.audioMode === 'keep') {
    const hasPcmOrFlac = selectedItems.some(
      (item) =>
        item.hasAudio &&
        (item.audioCodecRaw.startsWith('pcm_') ||
          item.audioCodecRaw === 'alac' ||
          item.audioCodecRaw === 'flac'),
    );
    if (hasPcmOrFlac) {
      notices.push({
        level: 'warning',
        code: 'keep_pcm_in_mp4',
        message: 'Un média sélectionné contient de l’audio PCM/sans perte qui risque d’être refusé en copie directe dans .MP4.',
        autoFixLabel: 'Transcoder en AAC',
        patch: { audioMode: 'transcode', audioCodec: 'aac' },
      });
    }
  }

  if (config.videoCodec === 'dnxhd' && selectedItems.length > 0) {
    const incompatibleItem = selectedItems.find((item) => {
      const target = computeTargetDimensions(item.width, item.height, config.scaleFactor);
      const is1080 = target.width === 1920 && target.height === 1080;
      const is720 = target.width === 1280 && target.height === 720;
      return !is1080 && !is720;
    });
    if (incompatibleItem) {
      const target = computeTargetDimensions(
        incompatibleItem.width,
        incompatibleItem.height,
        config.scaleFactor,
      );
      notices.push({
        level: 'error',
        code: 'dnxhd_resolution_locked',
        message: `DNxHD exige une sortie 1920×1080 ou 1280×720 (cible actuelle : ${target.width}×${target.height}). Utilisez DNxHR pour toute résolution.`,
        autoFixLabel: 'Basculer vers DNxHR HQ',
        patch: { videoCodec: 'dnxhr', videoProfile: 'dnxhr_hq' },
      });
    }
  }

  if (config.aiModelPreset === 'custom' && !config.customOnnxPath?.trim()) {
    notices.push({
      level: 'error',
      code: 'custom_onnx_missing',
      message: 'Sélectionnez un fichier modèle .onnx valide pour le mode personnalisé, ou choisissez un modèle intégré.',
      autoFixLabel: 'Passer en Équilibré',
      patch: { aiModelPreset: 'balanced' },
    });
  }

  return notices;
}
