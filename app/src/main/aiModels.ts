import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type {
  AiModelInfo,
  AiModelPresetId,
  ExportConfig,
  ModelDownloadProgressEvent,
} from '../shared/types';
import { APP_VERSION } from '../shared/appInfo';

export interface AiModelCatalogEntry {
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
}

export const AI_MODEL_CATALOG: AiModelCatalogEntry[] = [
  {
    id: 'fast',
    label: 'Rapide · SPAN 2x',
    architecture: 'SPAN ch48',
    scale: 2,
    speedTag: 'Très rapide',
    detail: 'Réseau neuronal léger 2× préservant les lignes et le grain naturel.',
    fileName: '2x-spanx2-ch48.onnx',
    downloadUrl:
      'https://huggingface.co/huggingworld/onnx-image-models/resolve/main/2x-spanx2-ch48.onnx?download=true',
    approxSizeMb: 2,
    tileSize: 256,
  },
  {
    id: 'balanced',
    label: 'Équilibré · RealPLKSR 2x',
    architecture: 'RealPLKSR',
    scale: 2,
    speedTag: 'Équilibré',
    detail: 'Style DaVinci AI Super Scale : textures naturelles sans effet cire.',
    fileName: 'realplksr_x2.onnx',
    downloadUrl:
      'https://huggingface.co/darktable-org/upscale-realplksr-onnx/resolve/main/onnx/model_x2.onnx?download=true',
    approxSizeMb: 30,
    tileSize: 256,
  },
  {
    id: 'high',
    label: 'Haute restauration · Nomos 4x',
    architecture: 'NomosWebPhoto RealPLKSR',
    scale: 4,
    speedTag: 'Calcul poussé',
    detail: 'Style Topaz : reconstruit les vidéos compressées, floues ou pixelisées.',
    fileName: '4xNomosWebPhoto_RealPLKSR.onnx',
    downloadUrl:
      'https://huggingface.co/huggingworld/onnx-image-models/resolve/main/4xNomosWebPhoto_RealPLKSR.onnx?download=true',
    approxSizeMb: 30,
    tileSize: 256,
  },
];

function getUserDataDir(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as typeof import('electron');
    if (electron?.app) {
      return electron.app.getPath('userData');
    }
  } catch {
    // Fallback hors contexte Electron (ex. tests unitaires).
  }
  return path.join(os.tmpdir(), 'av-xscaler-data');
}

export function getModelsStorageDir(): string {
  return path.join(getUserDataDir(), 'models');
}

function findExistingModelFile(fileName: string): string | null {
  const candidates: string[] = [path.join(getModelsStorageDir(), fileName)];
  const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resPath) {
    candidates.push(path.join(resPath, 'models', fileName));
  }
  candidates.push(path.resolve(__dirname, '../../resources/models', fileName));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      try {
        const stat = fs.statSync(candidate);
        if (stat.size > 100 * 1024) {
          return candidate;
        }
      } catch {
        // Ignorer fichier illisible.
      }
    }
  }
  return null;
}

export function listAiModels(): AiModelInfo[] {
  return AI_MODEL_CATALOG.map((entry) => {
    const localPath = findExistingModelFile(entry.fileName);
    let fileSizeBytes: number | null = null;
    if (localPath) {
      try {
        fileSizeBytes = fs.statSync(localPath).size;
      } catch {
        fileSizeBytes = null;
      }
    }
    return {
      ...entry,
      downloaded: Boolean(localPath),
      localPath,
      fileSizeBytes,
    };
  });
}

export function resolveAiModelSpec(
  config: Pick<ExportConfig, 'aiModelPreset' | 'customOnnxPath'>,
): { modelPath: string | null; catalogEntry: AiModelCatalogEntry | null; tileSize: number } | null {
  if (config.aiModelPreset === 'none') return null;

  if (config.aiModelPreset === 'custom') {
    const customPath = config.customOnnxPath?.trim();
    if (!customPath || !fs.existsSync(customPath)) {
      return { modelPath: null, catalogEntry: null, tileSize: 256 };
    }
    return { modelPath: customPath, catalogEntry: null, tileSize: 256 };
  }

  const entry = AI_MODEL_CATALOG.find((m) => m.id === config.aiModelPreset) ?? null;
  if (!entry) return null;
  const localPath = findExistingModelFile(entry.fileName);
  return {
    modelPath: localPath,
    catalogEntry: entry,
    tileSize: entry.tileSize,
  };
}

const activeDownloads = new Map<string, Promise<AiModelInfo>>();
const progressListeners = new Map<
  string,
  Set<(event: ModelDownloadProgressEvent) => void>
>();

async function fetchModelResponse(url: string): Promise<Response> {
  const headers = { 'User-Agent': `AV-X-Scaler/${APP_VERSION}` };
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as typeof import('electron');
    if (electron?.app?.isReady?.() && typeof electron?.net?.fetch === 'function') {
      return await electron.net.fetch(url, { redirect: 'follow', headers });
    }
  } catch {
    // Hors Electron : repli sur globalThis.fetch.
  }
  return await fetch(url, { redirect: 'follow', headers });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function performModelDownload(
  entry: AiModelCatalogEntry,
  emitProgress: (event: ModelDownloadProgressEvent) => void,
): Promise<AiModelInfo> {
  const targetDir = getModelsStorageDir();
  await fsp.mkdir(targetDir, { recursive: true });
  const finalPath = path.join(targetDir, entry.fileName);

  const maxAttempts = 3;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const partPath = `${finalPath}.${process.pid}.${Date.now()}.${attempt}.part`;
    try {
      const response = await fetchModelResponse(entry.downloadUrl);
      if (!response.ok || !response.body) {
        throw new Error(
          `Échec du téléchargement HTTP ${response.status} pour ${entry.label}`,
        );
      }

      const totalBytes = Number(response.headers.get('content-length') ?? 0);
      const reader = response.body.getReader();
      const handle = await fsp.open(partPath, 'w');
      let receivedBytes = 0;
      let lastEmit = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            await handle.write(value);
            receivedBytes += value.byteLength;
            const now = Date.now();
            if (now - lastEmit > 120 || (totalBytes > 0 && receivedBytes >= totalBytes)) {
              lastEmit = now;
              const percent =
                totalBytes > 0
                  ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100))
                  : 0;
              emitProgress({
                modelId: entry.id,
                receivedBytes,
                totalBytes,
                percent,
              });
            }
          }
        }
      } finally {
        await handle.close();
      }

      if (receivedBytes < 100 * 1024) {
        throw new Error(
          `Le fichier téléchargé pour ${entry.label} semble incomplet (${receivedBytes} o).`,
        );
      }

      try {
        await fsp.rename(partPath, finalPath);
      } catch (renameErr) {
        if (fs.existsSync(finalPath) && fs.statSync(finalPath).size > 100 * 1024) {
          await fsp.rm(partPath, { force: true }).catch(() => {});
        } else {
          throw renameErr;
        }
      }

      emitProgress({
        modelId: entry.id,
        receivedBytes,
        totalBytes: totalBytes || receivedBytes,
        percent: 100,
      });

      return {
        ...entry,
        downloaded: true,
        localPath: finalPath,
        fileSizeBytes: receivedBytes,
      };
    } catch (err) {
      lastError = err;
      await fsp.rm(partPath, { force: true }).catch(() => {});
      if (attempt < maxAttempts) {
        await sleep(800 * attempt);
      }
    }
  }

  const reason = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(
    `Impossible de télécharger le modèle IA « ${entry.label} » (vérifiez la connexion Internet) : ${reason}`,
  );
}

export async function downloadAiModel(
  modelId: Exclude<AiModelPresetId, 'none' | 'custom'>,
  onProgress?: (event: ModelDownloadProgressEvent) => void,
): Promise<AiModelInfo> {
  const entry = AI_MODEL_CATALOG.find((m) => m.id === modelId);
  if (!entry) {
    throw new Error(`Modèle IA inconnu : ${modelId}`);
  }

  const existing = findExistingModelFile(entry.fileName);
  if (existing) {
    const size = fs.statSync(existing).size;
    return {
      ...entry,
      downloaded: true,
      localPath: existing,
      fileSizeBytes: size,
    };
  }

  let listeners = progressListeners.get(modelId);
  if (!listeners) {
    listeners = new Set();
    progressListeners.set(modelId, listeners);
  }
  if (onProgress) {
    listeners.add(onProgress);
  }

  let inFlight = activeDownloads.get(modelId);
  if (!inFlight) {
    inFlight = performModelDownload(entry, (ev) => {
      const currentListeners = progressListeners.get(modelId);
      if (currentListeners) {
        for (const fn of currentListeners) {
          fn(ev);
        }
      }
    }).finally(() => {
      activeDownloads.delete(modelId);
      progressListeners.delete(modelId);
    });
    activeDownloads.set(modelId, inFlight);
  }

  try {
    return await inFlight;
  } finally {
    if (onProgress) {
      progressListeners.get(modelId)?.delete(onProgress);
    }
  }
}

export async function deleteAiModel(
  modelId: Exclude<AiModelPresetId, 'none' | 'custom'>,
): Promise<void> {
  const entry = AI_MODEL_CATALOG.find((m) => m.id === modelId);
  if (!entry) return;
  const target = path.join(getModelsStorageDir(), entry.fileName);
  await fsp.rm(target, { force: true }).catch(() => {});
}
