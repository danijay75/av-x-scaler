import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  CleanupDeleteMode,
  CleanupFileResult,
  CleanupFileTarget,
  CleanupSourcesResponse,
} from '../shared/types';

function normalizePathKey(resolvedPath: string): string {
  return process.platform === 'win32' ? resolvedPath.toLowerCase() : resolvedPath;
}

export async function trashConvertedSourceFiles(
  targets: CleanupFileTarget[],
  trashFn: (filePath: string) => Promise<void>,
  options?: {
    mode?: CleanupDeleteMode;
    unlinkFn?: (filePath: string) => Promise<void>;
  },
): Promise<CleanupSourcesResponse> {
  const mode: CleanupDeleteMode = options?.mode === 'permanent' ? 'permanent' : 'trash';
  const unlinkFn = options?.unlinkFn ?? ((p: string) => fs.unlink(p));

  const results: CleanupFileResult[] = [];
  const seenSources = new Set<string>();
  let trashedCount = 0;
  let deletedCount = 0;
  let trashUnavailableCount = 0;
  let freedBytes = 0;
  let failedCount = 0;

  for (const target of targets) {
    const rawSource = typeof target.sourcePath === 'string' ? target.sourcePath.trim() : '';
    const rawOutput = typeof target.outputPath === 'string' ? target.outputPath.trim() : '';

    if (!rawSource || !rawOutput) {
      results.push({
        mediaId: target.mediaId,
        sourcePath: rawSource,
        status: 'skipped_missing_output',
        freedBytes: 0,
        errorMessage: 'Chemin source ou fichier exporté manquant.',
      });
      failedCount += 1;
      continue;
    }

    const resolvedSource = path.resolve(rawSource);
    const resolvedOutput = path.resolve(rawOutput);
    const sourceKey = normalizePathKey(resolvedSource);
    const outputKey = normalizePathKey(resolvedOutput);

    if (seenSources.has(sourceKey)) {
      continue;
    }
    seenSources.add(sourceKey);

    if (sourceKey === outputKey) {
      results.push({
        mediaId: target.mediaId,
        sourcePath: resolvedSource,
        status: 'skipped_same_path',
        freedBytes: 0,
        errorMessage: 'Le fichier source et le fichier exporté sont identiques.',
      });
      failedCount += 1;
      continue;
    }

    let outputExistsAndNonEmpty = false;
    try {
      const outputStat = await fs.stat(resolvedOutput);
      outputExistsAndNonEmpty = outputStat.isFile() && outputStat.size > 0;
    } catch {
      outputExistsAndNonEmpty = false;
    }

    if (!outputExistsAndNonEmpty) {
      results.push({
        mediaId: target.mediaId,
        sourcePath: resolvedSource,
        status: 'skipped_missing_output',
        freedBytes: 0,
        errorMessage: 'Le fichier exporté est introuvable ou vide.',
      });
      failedCount += 1;
      continue;
    }

    let sourceSize = 0;
    try {
      const sourceStat = await fs.stat(resolvedSource);
      sourceSize = sourceStat.isFile() ? sourceStat.size : 0;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') {
        results.push({
          mediaId: target.mediaId,
          sourcePath: resolvedSource,
          status: 'already_missing',
          freedBytes: 0,
        });
        continue;
      }
      results.push({
        mediaId: target.mediaId,
        sourcePath: resolvedSource,
        status: 'error',
        freedBytes: 0,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
      failedCount += 1;
      continue;
    }

    if (mode === 'permanent') {
      try {
        await unlinkFn(resolvedSource);
        results.push({
          mediaId: target.mediaId,
          sourcePath: resolvedSource,
          status: 'deleted',
          freedBytes: sourceSize,
        });
        deletedCount += 1;
        freedBytes += sourceSize;
      } catch (err) {
        results.push({
          mediaId: target.mediaId,
          sourcePath: resolvedSource,
          status: 'error',
          freedBytes: 0,
          errorMessage: err instanceof Error ? err.message : String(err),
        });
        failedCount += 1;
      }
      continue;
    }

    try {
      await trashFn(resolvedSource);
      results.push({
        mediaId: target.mediaId,
        sourcePath: resolvedSource,
        status: 'trashed',
        freedBytes: sourceSize,
      });
      trashedCount += 1;
      freedBytes += sourceSize;
    } catch (err) {
      let stillExists = true;
      try {
        await fs.stat(resolvedSource);
      } catch (statErr) {
        if ((statErr as NodeJS.ErrnoException)?.code === 'ENOENT') {
          stillExists = false;
        }
      }

      if (!stillExists) {
        results.push({
          mediaId: target.mediaId,
          sourcePath: resolvedSource,
          status: 'trashed',
          freedBytes: sourceSize,
        });
        trashedCount += 1;
        freedBytes += sourceSize;
      } else {
        results.push({
          mediaId: target.mediaId,
          sourcePath: resolvedSource,
          status: 'trash_unavailable',
          freedBytes: 0,
          errorMessage: err instanceof Error ? err.message : String(err),
        });
        trashUnavailableCount += 1;
        failedCount += 1;
      }
    }
  }

  return {
    results,
    trashedCount,
    deletedCount,
    trashUnavailableCount,
    freedBytes,
    failedCount,
  };
}
