export type MediaStatus =
  | 'idle'
  | 'queued'
  | 'upscaling'
  | 'encoding'
  | 'done'
  | 'error'
  | 'cancelled';

export interface MediaItem {
  id: string;
  filePath: string;
  fileName: string;
  extension: string;
  fileSizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  aspectRatio: string;
  videoCodec: string;
  videoCodecRaw: string;
  videoProfile: string;
  pixFmt: string;
  bitDepth: number | null;
  hasAlpha: boolean;
  videoBitrateKbps: number | null;
  hasAudio: boolean;
  audioCodec: string;
  audioCodecRaw: string;
  audioBitrateKbps: number | null;
  audioSampleRateHz: number | null;
  audioChannels: number | null;
  audioChannelLayout: string;
  selected: boolean;
  status: MediaStatus;
  progress: number;
  thumbnailDataUrl?: string;
  stageLabel?: string;
  etaSeconds?: number | null;
  outputPath?: string;
  errorMessage?: string;
  sourceTrashed?: boolean;
}

export type CleanupDeleteMode = 'trash' | 'permanent';

export interface CleanupFileTarget {
  mediaId: string;
  sourcePath: string;
  outputPath: string;
}

export type CleanupFileStatus =
  | 'trashed'
  | 'deleted'
  | 'trash_unavailable'
  | 'skipped_missing_output'
  | 'skipped_same_path'
  | 'already_missing'
  | 'error';

export interface CleanupFileResult {
  mediaId: string;
  sourcePath: string;
  status: CleanupFileStatus;
  freedBytes: number;
  errorMessage?: string;
}

export interface CleanupSourcesResponse {
  results: CleanupFileResult[];
  trashedCount: number;
  deletedCount: number;
  trashUnavailableCount: number;
  freedBytes: number;
  failedCount: number;
}

export interface PreviewMediaMeta {
  extension: string;
  videoCodecRaw: string;
  bitDepth: number | null;
  hasAudio: boolean;
  audioCodecRaw: string;
}

export interface PreviewMediaResponse {
  url: string;
  mode: 'direct' | 'proxy';
}

export interface AiModelInfo {
  id: Exclude<AiModelPresetId, 'none' | 'custom'>;
  label: string;
  architecture: string;
  scale: 2 | 4;
  speedTag: string;
  detail: string;
  fileName: string;
  downloadUrl: string;
  approxSizeMb: number;
  tileSize: number;
  downloaded: boolean;
  localPath: string | null;
  fileSizeBytes: number | null;
}

export interface ModelDownloadProgressEvent {
  modelId: string;
  receivedBytes: number;
  totalBytes: number;
  percent: number;
}

export type ScaleFactor = 1 | 2 | 3 | 4;
export type UpscaleEngine = 'video2x' | 'ffmpeg_lanczos';
export type Video2xProcessor = 'realesrgan' | 'libplacebo' | 'realcugan';
export type ContainerFormat = 'mov' | 'mp4';
export type VideoCodecId = 'prores' | 'h264' | 'h265' | 'av1' | 'dnxhr' | 'dnxhd';
export type VideoBitDepth = 8 | 10;
export type AiModelPresetId = 'none' | 'fast' | 'balanced' | 'high' | 'custom';
export type TargetFpsOption =
  | 'source'
  | '23.976'
  | '24'
  | '25'
  | '29.97'
  | '30'
  | '50'
  | '59.94'
  | '60';
export type FpsConversionMode = 'standard' | 'optical_flow';
export type AudioMode = 'keep' | 'remove' | 'transcode';
export type AudioCodecId = 'pcm_s16le' | 'pcm_s24le' | 'aac' | 'mp3' | 'alac';

export type HardwareAccelMode =
  | 'auto'
  | 'none'
  | 'nvenc'
  | 'amf'
  | 'qsv'
  | 'mf'
  | 'videotoolbox';

export type AppLanguage = 'fr' | 'en' | 'es' | 'de';

export type GpuVendor = 'nvidia' | 'amd' | 'intel' | 'apple' | 'other';

export interface GpuDevice {
  index: number;
  name: string;
  vendor: GpuVendor;
  nvencIndex: number | null;
  dxgiIndex?: number | null;
  vulkanIndex?: number | null;
  vramMb?: number | null;
  luid?: string | null;
  isDiscrete?: boolean;
  active: boolean;
  source: 'dxgi' | 'electron' | 'nvidia-smi' | 'video2x' | 'os';
}

export interface GpuUsageSample {
  index: number;
  name: string;
  vendor: GpuVendor;
  luid: string | null;
  utilizationPercent: number | null;
}

export interface SystemMetricsSnapshot {
  cpuPercent: number;
  ramPercent: number;
  ramUsedGb: number;
  ramTotalGb: number;
  gpuPercent: number | null;
  gpuIndex: number | null;
  gpuName: string | null;
  gpus: GpuUsageSample[];
  timestamp: number;
}

export interface ExportConfig {
  scaleFactor: ScaleFactor;
  upscaleEngine: UpscaleEngine;
  video2xProcessor: Video2xProcessor;
  video2xModel: string;
  aiModelPreset: AiModelPresetId;
  customOnnxPath: string;
  aiSharpness: number;
  aiNoiseReduction: number;
  targetFps: TargetFpsOption;
  fpsMode: FpsConversionMode;
  container: ContainerFormat;
  videoCodec: VideoCodecId;
  videoProfile: string;
  videoBitDepth: VideoBitDepth;
  qualityCrf: number;
  useHardwareAccel: boolean;
  hardwareAccel: HardwareAccelMode;
  gpuIndex: number | 'auto';
  audioMode: AudioMode;
  audioCodec: AudioCodecId;
  audioBitrateKbps: 128 | 192 | 256 | 320;
  audioSampleRateHz: 48000 | 44100;
  outputMode: 'same_dir' | 'custom_dir';
  customOutputDir: string;
  fileSuffixTemplate: string;
}

export interface CompatibilityNotice {
  level: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  autoFixLabel?: string;
  patch?: Partial<ExportConfig>;
}

export interface HardwareEncodersStatus {
  proresKs: boolean;
  dnxhd: boolean;
  libx264: boolean;
  libx265: boolean;
  libsvtav1: boolean;
  nvencH264: boolean;
  nvencHevc: boolean;
  nvencAv1: boolean;
  amfH264: boolean;
  amfHevc: boolean;
  amfAv1: boolean;
  qsvH264: boolean;
  qsvHevc: boolean;
  qsvAv1: boolean;
  mfH264: boolean;
  mfHevc: boolean;
  videotoolboxH264: boolean;
  videotoolboxHevc: boolean;
  videotoolboxProres: boolean;
  vppAmf?: boolean;
  scaleCuda?: boolean;
  scaleQsv?: boolean;
}

export interface BinaryInfo {
  found: boolean;
  path: string | null;
  version: string | null;
  source: 'custom' | 'path' | 'common' | 'missing';
}

export interface BinaryStatus {
  platform: NodeJS.Platform;
  ffmpeg: BinaryInfo;
  ffprobe: BinaryInfo;
  video2x: BinaryInfo;
  encoders: HardwareEncodersStatus;
  gpus: GpuDevice[];
}

export interface AppSettings {
  settingsVersion?: number;
  language?: AppLanguage;
  termsAccepted?: boolean;
  ffmpegPath: string;
  ffprobePath: string;
  video2xPath: string;
  hardwareAccel: HardwareAccelMode;
  gpuIndex: number | 'auto';
  lastExportConfig?: ExportConfig;
}

export interface JobProgressEvent {
  mediaId: string;
  status: MediaStatus;
  progress: number;
  stageLabel: string;
  etaSeconds: number | null;
}

export interface JobDoneEvent {
  mediaId: string;
  status: 'done' | 'error' | 'cancelled';
  outputPath?: string;
  errorMessage?: string;
}

export interface QueueFinishedEvent {
  completed: number;
  failed: number;
  cancelled: number;
}

export interface ProbeResult {
  items: MediaItem[];
  errors: { filePath: string; message: string }[];
}

export interface UpdateCheckResult {
  checked: boolean;
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string | null;
  releaseUrl: string;
  releaseName?: string | null;
  publishedAt?: string | null;
}

export const DEFAULT_EXPORT_CONFIG: ExportConfig = {
  scaleFactor: 2,
  upscaleEngine: 'ffmpeg_lanczos',
  video2xProcessor: 'realesrgan',
  video2xModel: 'realesr-animevideov3',
  aiModelPreset: 'none',
  customOnnxPath: '',
  aiSharpness: 0,
  aiNoiseReduction: 0,
  targetFps: 'source',
  fpsMode: 'standard',
  container: 'mov',
  videoCodec: 'prores',
  videoProfile: 'hq',
  videoBitDepth: 10,
  qualityCrf: 18,
  useHardwareAccel: true,
  hardwareAccel: 'auto',
  gpuIndex: 'auto',
  audioMode: 'keep',
  audioCodec: 'pcm_s24le',
  audioBitrateKbps: 256,
  audioSampleRateHz: 48000,
  outputMode: 'same_dir',
  customOutputDir: '',
  fileSuffixTemplate: '_{height}p_{codec}',
};
