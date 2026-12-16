import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  AiModelInfo,
  AiModelPresetId,
  AppSettings,
  BinaryStatus,
  CleanupDeleteMode,
  CleanupFileTarget,
  CleanupSourcesResponse,
  ExportConfig,
  JobDoneEvent,
  JobProgressEvent,
  MediaItem,
  ModelDownloadProgressEvent,
  PreviewMediaMeta,
  PreviewMediaResponse,
  ProbeResult,
  QueueFinishedEvent,
  SystemMetricsSnapshot,
  UpdateCheckResult,
} from '../shared/types';

export interface AvXscalerApi {
  getPathForFile: (file: File) => string;
  detectBinaries: (refreshGpus?: boolean) => Promise<BinaryStatus>;
  getSystemMetrics: () => Promise<SystemMetricsSnapshot>;
  onSystemMetrics: (callback: (snapshot: SystemMetricsSnapshot) => void) => () => void;
  getSettings: () => Promise<AppSettings>;
  saveSettings: (settings: AppSettings) => Promise<AppSettings>;
  pickFiles: () => Promise<string[]>;
  pickDirectory: () => Promise<string | null>;
  pickBinary: (title: string) => Promise<string | null>;
  pickOnnxModel: () => Promise<string | null>;
  listAiModels: () => Promise<AiModelInfo[]>;
  downloadAiModel: (modelId: Exclude<AiModelPresetId, 'none' | 'custom'>) => Promise<AiModelInfo>;
  deleteAiModel: (modelId: Exclude<AiModelPresetId, 'none' | 'custom'>) => Promise<void>;
  onModelDownloadProgress: (callback: (event: ModelDownloadProgressEvent) => void) => () => void;
  probeMedia: (filePaths: string[]) => Promise<ProbeResult>;
  preparePreview: (
    filePath: string,
    forceProxy?: boolean,
    meta?: PreviewMediaMeta,
  ) => Promise<PreviewMediaResponse>;
  startQueue: (items: MediaItem[], config: ExportConfig) => Promise<void>;
  cancelQueue: () => Promise<void>;
  openFolder: (folderPath: string) => Promise<void>;
  showItemInFolder: (filePath: string) => Promise<void>;
  trashConvertedSources: (
    targets: CleanupFileTarget[],
    mode?: CleanupDeleteMode,
  ) => Promise<CleanupSourcesResponse>;
  openExternalUrl: (url: string) => Promise<void>;
  getDonationQr: () => Promise<string | null>;
  onJobProgress: (callback: (event: JobProgressEvent) => void) => () => void;
  onJobDone: (callback: (event: JobDoneEvent) => void) => () => void;
  onQueueFinished: (callback: (event: QueueFinishedEvent) => void) => () => void;
  onAppCloseRequested: (callback: (payload: { isExporting: boolean }) => void) => () => void;
  getUpdateStatus: () => Promise<UpdateCheckResult>;
  onUpdateStatus: (callback: (status: UpdateCheckResult) => void) => () => void;
  confirmAppClose: () => Promise<void>;
  quitAppImmediately: () => Promise<void>;
}

const api: AvXscalerApi = {
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  detectBinaries: (refreshGpus?: boolean) => ipcRenderer.invoke('binaries:detect', refreshGpus),
  getSystemMetrics: () => ipcRenderer.invoke('system:getMetrics'),
  onSystemMetrics: (callback) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      payload: SystemMetricsSnapshot,
    ) => callback(payload);
    ipcRenderer.on('system:metrics', listener);
    return () => ipcRenderer.removeListener('system:metrics', listener);
  },
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings: AppSettings) => ipcRenderer.invoke('settings:save', settings),
  pickFiles: () => ipcRenderer.invoke('dialog:pickFiles'),
  pickDirectory: () => ipcRenderer.invoke('dialog:pickDirectory'),
  pickBinary: (title: string) => ipcRenderer.invoke('dialog:pickBinary', title),
  pickOnnxModel: () => ipcRenderer.invoke('dialog:pickOnnxModel'),
  listAiModels: () => ipcRenderer.invoke('ai:listModels'),
  downloadAiModel: (modelId: Exclude<AiModelPresetId, 'none' | 'custom'>) =>
    ipcRenderer.invoke('ai:downloadModel', modelId),
  deleteAiModel: (modelId: Exclude<AiModelPresetId, 'none' | 'custom'>) =>
    ipcRenderer.invoke('ai:deleteModel', modelId),
  onModelDownloadProgress: (callback) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      payload: ModelDownloadProgressEvent,
    ) => callback(payload);
    ipcRenderer.on('ai:downloadProgress', listener);
    return () => ipcRenderer.removeListener('ai:downloadProgress', listener);
  },
  probeMedia: (filePaths: string[]) => ipcRenderer.invoke('media:probe', filePaths),
  preparePreview: (
    filePath: string,
    forceProxy?: boolean,
    meta?: PreviewMediaMeta,
  ) => ipcRenderer.invoke('media:preparePreview', filePath, forceProxy, meta),
  startQueue: (items: MediaItem[], config: ExportConfig) =>
    ipcRenderer.invoke('queue:start', items, config),
  cancelQueue: () => ipcRenderer.invoke('queue:cancel'),
  openFolder: (folderPath: string) => ipcRenderer.invoke('shell:openFolder', folderPath),
  showItemInFolder: (filePath: string) =>
    ipcRenderer.invoke('shell:showItemInFolder', filePath),
  trashConvertedSources: (targets: CleanupFileTarget[], mode?: CleanupDeleteMode) =>
    ipcRenderer.invoke('files:trashConvertedSources', targets, mode ?? 'trash'),
  openExternalUrl: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  getDonationQr: () => ipcRenderer.invoke('app:getDonationQr'),
  onJobProgress: (callback) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: JobProgressEvent) =>
      callback(payload);
    ipcRenderer.on('job:progress', listener);
    return () => ipcRenderer.removeListener('job:progress', listener);
  },
  onJobDone: (callback) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: JobDoneEvent) =>
      callback(payload);
    ipcRenderer.on('job:done', listener);
    return () => ipcRenderer.removeListener('job:done', listener);
  },
  onQueueFinished: (callback) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: QueueFinishedEvent) =>
      callback(payload);
    ipcRenderer.on('queue:finished', listener);
    return () => ipcRenderer.removeListener('queue:finished', listener);
  },
  onAppCloseRequested: (callback) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      payload?: { isExporting?: boolean },
    ) => callback({ isExporting: Boolean(payload?.isExporting) });
    ipcRenderer.on('app:closeRequested', listener);
    return () => ipcRenderer.removeListener('app:closeRequested', listener);
  },
  confirmAppClose: () => ipcRenderer.invoke('app:confirmClose'),
  getUpdateStatus: () => ipcRenderer.invoke('app:getUpdateStatus'),
  onUpdateStatus: (callback) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      payload: UpdateCheckResult,
    ) => callback(payload);
    ipcRenderer.on('app:updateStatus', listener);
    return () => ipcRenderer.removeListener('app:updateStatus', listener);
  },
  quitAppImmediately: () => ipcRenderer.invoke('app:quitImmediately'),
};

contextBridge.exposeInMainWorld('avXscaler', api);
