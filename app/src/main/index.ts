import { app, BrowserWindow, dialog, ipcMain, protocol, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AiModelPresetId,
  AppSettings,
  CleanupDeleteMode,
  CleanupFileTarget,
  ExportConfig,
  MediaItem,
  PreviewMediaMeta,
  ProbeResult,
  UpdateCheckResult,
} from '../shared/types';
import { deleteAiModel, downloadAiModel, listAiModels } from './aiModels';
import { detectBinaries, loadSettings, saveSettings } from './binaries';
import { trashConvertedSourceFiles } from './fileCleanup';
import { ExportQueueManager } from './pipeline';
import {
  cleanupPreviewCache,
  handleMediaProtocolRequest,
  preparePreviewMedia,
} from './preview';
import { probeMediaFile } from './probe';
import { SystemMonitorService } from './systemMonitor';
import { checkGithubForUpdate } from './updateChecker';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'avx-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let allowForceClose = false;
let latestUpdateResult: UpdateCheckResult | null = null;
let startupUpdateCheckPromise: Promise<UpdateCheckResult> | null = null;
const queueManager = new ExportQueueManager();
const systemMonitor = new SystemMonitorService();

function startStartupUpdateCheck(): Promise<UpdateCheckResult> {
  if (!startupUpdateCheckPromise) {
    startupUpdateCheckPromise = checkGithubForUpdate().then((result) => {
      latestUpdateResult = result;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('app:updateStatus', result);
      }
      return result;
    });
  }
  return startupUpdateCheckPromise;
}

function loadDonationQrDataUrl(): string | null {
  const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const candidates = [
    resPath ? path.join(resPath, 'assets', 'donation-qr.png') : '',
    path.resolve(__dirname, '../../resources/assets/donation-qr.png'),
    path.resolve(__dirname, '../../dist-renderer/donation-qr.png'),
    path.resolve(__dirname, '../../public/donation-qr.png'),
    path.resolve(__dirname, '../../../../AV IP-Switch/assets/donation-qr.png'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const buf = fs.readFileSync(candidate);
        if (buf.length > 0) {
          return `data:image/png;base64,${buf.toString('base64')}`;
        }
      }
    } catch {
      // Ignorer un fichier illisible et tester le candidat suivant.
    }
  }
  return null;
}

function resolveWindowsIcoPath(): string | undefined {
  const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const candidates = [
    path.resolve(__dirname, '../../build/icon.ico'),
    path.resolve(__dirname, '../../resources/assets/icon.ico'),
    resPath ? path.join(resPath, 'assets', 'icon.ico') : '',
  ].filter((c) => Boolean(c) && !c.includes('.asar'));

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // Ignorer un chemin inaccessible.
    }
  }
  return undefined;
}

function resolveAppIconPath(): string | undefined {
  const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const pngCandidates = [
    resPath ? path.join(resPath, 'assets', 'icon.png') : '',
    path.resolve(__dirname, '../../resources/assets/icon.png'),
    path.resolve(__dirname, '../../build/icon.png'),
  ].filter(Boolean);

  const candidates =
    process.platform === 'win32'
      ? [
          path.resolve(__dirname, '../../build/icon.ico'),
          path.resolve(__dirname, '../../resources/assets/icon.ico'),
          resPath ? path.join(resPath, 'assets', 'icon.ico') : '',
          ...pngCandidates,
        ].filter(Boolean)
      : pngCandidates;

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // Ignorer un chemin inaccessible.
    }
  }
  return undefined;
}

function shouldPromptOnClose(): boolean {
  if (allowForceClose) return false;
  if (queueManager.isRunning()) return true;
  return loadSettings().termsAccepted === true;
}

function createWindow(): void {
  const iconPath = resolveAppIconPath();

  if (process.platform === 'darwin' && iconPath && !app.isPackaged) {
    try {
      app.dock?.setIcon(iconPath);
    } catch {
      // Ignorer si l'icône Dock ne peut pas être définie en dev.
    }
  }

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1080,
    minHeight: 680,
    backgroundColor: '#111214',
    title: 'AV X-Scaler',
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.platform === 'win32') {
    if (iconPath) {
      mainWindow.setIcon(iconPath);
    }
    const appIconPath = app.isPackaged
      ? process.execPath
      : resolveWindowsIcoPath();
    if (appIconPath) {
      mainWindow.setAppDetails({
        appId: 'com.avxscaler.app',
        appIconPath,
        appIconIndex: 0,
        relaunchDisplayName: 'AV X-Scaler',
      });
    }
  }

  mainWindow.on('close', (event) => {
    if (shouldPromptOnClose()) {
      event.preventDefault();
      mainWindow?.show();
      mainWindow?.focus();
      mainWindow?.webContents.send('app:closeRequested', {
        isExporting: queueManager.isRunning(),
      });
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../../dist-renderer/index.html'));
  }
}

async function probeWithConcurrency(
  ffprobePath: string,
  ffmpegPath: string | null,
  filePaths: string[],
  concurrency = 4,
): Promise<ProbeResult> {
  const items: MediaItem[] = [];
  const errors: { filePath: string; message: string }[] = [];
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < filePaths.length) {
      const idx = cursor;
      cursor += 1;
      const target = filePaths[idx];
      try {
        const item = await probeMediaFile(ffprobePath, target, ffmpegPath);
        items.push(item);
      } catch (err) {
        errors.push({
          filePath: target,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, filePaths.length) }, () => worker());
  await Promise.all(workers);
  return { items, errors };
}

function registerIpcHandlers(): void {
  ipcMain.handle('binaries:detect', async (_e, refreshGpus?: boolean) => {
    const res = await detectBinaries(undefined, {
      refreshGpus: Boolean(refreshGpus),
    });
    systemMonitor.setGpus(res.gpus);
    return res;
  });

  ipcMain.handle('system:getMetrics', () => systemMonitor.getLatest());

  ipcMain.handle('settings:get', () => loadSettings());

  ipcMain.handle('settings:save', (_e, next: AppSettings) => saveSettings(next));

  ipcMain.handle('dialog:pickFiles', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Importer des fichiers vidéo',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Vidéos',
          extensions: [
            'mp4',
            'mov',
            'mkv',
            'avi',
            'mxf',
            'webm',
            'ts',
            'mts',
            'm2ts',
            'mpg',
            'mpeg',
            'flv',
            'wmv',
          ],
        },
        { name: 'Tous les fichiers', extensions: ['*'] },
      ],
    });
    return result.canceled ? [] : result.filePaths;
  });

  ipcMain.handle('dialog:pickDirectory', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Choisir le dossier de destination',
      properties: ['openDirectory', 'createDirectory'],
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });

  ipcMain.handle('dialog:pickBinary', async (_e, title: string) => {
    const filters =
      process.platform === 'win32'
        ? [{ name: 'Exécutable', extensions: ['exe'] }]
        : [{ name: 'Tous les fichiers', extensions: ['*'] }];
    const result = await dialog.showOpenDialog({
      title,
      properties: ['openFile'],
      filters,
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });

  ipcMain.handle('dialog:pickOnnxModel', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Importer un modèle IA ONNX',
      properties: ['openFile'],
      filters: [{ name: 'Modèle ONNX', extensions: ['onnx'] }],
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });

  ipcMain.handle('ai:listModels', () => listAiModels());

  ipcMain.handle(
    'ai:downloadModel',
    async (_e, modelId: Exclude<AiModelPresetId, 'none' | 'custom'>) =>
      downloadAiModel(modelId, (progress) => {
        mainWindow?.webContents.send('ai:downloadProgress', progress);
      }),
  );

  ipcMain.handle(
    'ai:deleteModel',
    async (_e, modelId: Exclude<AiModelPresetId, 'none' | 'custom'>) =>
      deleteAiModel(modelId),
  );

  ipcMain.handle('media:probe', async (_e, filePaths: string[]) => {
    const binaries = await detectBinaries();
    if (!binaries.ffprobe.found || !binaries.ffprobe.path) {
      return {
        items: [],
        errors: filePaths.map((filePath) => ({
          filePath,
          message: 'Analyse média indisponible.',
        })),
      };
    }
    return probeWithConcurrency(
      binaries.ffprobe.path,
      binaries.ffmpeg.path,
      filePaths,
    );
  });

  ipcMain.handle(
    'media:preparePreview',
    async (
      _e,
      filePath: string,
      forceProxy?: boolean,
      meta?: PreviewMediaMeta,
    ) => {
      const binaries = await detectBinaries();
      return preparePreviewMedia(
        filePath,
        binaries.ffmpeg.path,
        binaries.ffprobe.path,
        Boolean(forceProxy),
        meta,
      );
    },
  );

  ipcMain.handle(
    'queue:start',
    async (_e, items: MediaItem[], config: ExportConfig) => {
      const binaries = await detectBinaries();
      void queueManager.start(items, config, binaries, {
        onProgress: (event) => mainWindow?.webContents.send('job:progress', event),
        onJobDone: (event) => mainWindow?.webContents.send('job:done', event),
        onQueueFinished: (event) => mainWindow?.webContents.send('queue:finished', event),
      });
    },
  );

  ipcMain.handle('queue:cancel', () => {
    queueManager.cancel();
  });

  ipcMain.handle('app:confirmClose', () => {
    allowForceClose = true;
    queueManager.cancel();
    mainWindow?.close();
    app.quit();
  });

  ipcMain.handle('app:quitImmediately', () => {
    allowForceClose = true;
    queueManager.cancel();
    mainWindow?.close();
    app.quit();
  });

  ipcMain.handle('app:getDonationQr', () => loadDonationQrDataUrl());
  ipcMain.handle('app:getUpdateStatus', async () => {
    return latestUpdateResult ?? (await startStartupUpdateCheck());
  });

  ipcMain.handle('shell:openExternal', async (_e, url: string) => {
    if (typeof url === 'string' && /^https:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('shell:openFolder', async (_e, folderPath: string) => {
    await shell.openPath(folderPath);
  });

  ipcMain.handle('shell:showItemInFolder', (_e, filePath: string) => {
    shell.showItemInFolder(filePath);
  });

  ipcMain.handle(
    'files:trashConvertedSources',
    async (
      _e,
      targets: CleanupFileTarget[],
      mode?: CleanupDeleteMode,
    ) => {
      if (queueManager.isRunning()) {
        throw new Error(
          'Impossible de nettoyer les fichiers pendant un export en cours.',
        );
      }
      const safeMode: CleanupDeleteMode = mode === 'permanent' ? 'permanent' : 'trash';
      return trashConvertedSourceFiles(
        targets,
        (p) => shell.trashItem(p),
        { mode: safeMode },
      );
    },
  );
}

if (process.platform === 'win32') {
  app.setAppUserModelId('com.avxscaler.app');
}

void app.whenReady().then(async () => {
  protocol.handle('avx-media', handleMediaProtocolRequest);
  registerIpcHandlers();

  const updatePromise = startStartupUpdateCheck();
  await Promise.race([
    updatePromise,
    new Promise<void>((resolve) => setTimeout(resolve, 1500)),
  ]);

  createWindow();
  systemMonitor.start((snapshot) => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
      mainWindow.webContents.send('system:metrics', snapshot);
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', (event) => {
  if (
    shouldPromptOnClose() &&
    mainWindow &&
    !mainWindow.isDestroyed()
  ) {
    event.preventDefault();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send('app:closeRequested', {
      isExporting: queueManager.isRunning(),
    });
  }
});

app.on('will-quit', () => {
  systemMonitor.stop();
  void cleanupPreviewCache();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    systemMonitor.stop();
    app.quit();
  }
});
