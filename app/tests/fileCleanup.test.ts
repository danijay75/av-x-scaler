import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trashConvertedSourceFiles } from '../src/main/fileCleanup';

describe('fileCleanup — mise à la Corbeille sécurisée des sources converties', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'avx-cleanup-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('supprime la source via trashFn quand la sortie existe et est non vide', async () => {
    const srcPath = path.join(tmpDir, 'source.mp4');
    const outPath = path.join(tmpDir, 'source_2160p_h265.mp4');
    await fs.writeFile(srcPath, Buffer.alloc(1024, 1));
    await fs.writeFile(outPath, Buffer.alloc(2048, 2));

    const trashFn = vi.fn(async (p: string) => {
      await fs.rm(p);
    });

    const res = await trashConvertedSourceFiles(
      [{ mediaId: 'm1', sourcePath: srcPath, outputPath: outPath }],
      trashFn,
    );

    expect(trashFn).toHaveBeenCalledTimes(1);
    expect(trashFn).toHaveBeenCalledWith(path.resolve(srcPath));
    expect(res.trashedCount).toBe(1);
    expect(res.freedBytes).toBe(1024);
    expect(res.failedCount).toBe(0);
    expect(res.results[0].status).toBe('trashed');
    await expect(fs.stat(outPath)).resolves.toBeDefined();
    await expect(fs.stat(srcPath)).rejects.toThrow();
  });

  it('ignore et protège la source si la sortie est absente ou vide (0 octet)', async () => {
    const src1 = path.join(tmpDir, 'clip1.mov');
    const missingOut = path.join(tmpDir, 'missing.mov');
    const src2 = path.join(tmpDir, 'clip2.mov');
    const emptyOut = path.join(tmpDir, 'empty.mov');

    await fs.writeFile(src1, Buffer.alloc(512, 1));
    await fs.writeFile(src2, Buffer.alloc(512, 1));
    await fs.writeFile(emptyOut, Buffer.alloc(0));

    const trashFn = vi.fn(async () => {});
    const res = await trashConvertedSourceFiles(
      [
        { mediaId: 'm1', sourcePath: src1, outputPath: missingOut },
        { mediaId: 'm2', sourcePath: src2, outputPath: emptyOut },
      ],
      trashFn,
    );

    expect(trashFn).not.toHaveBeenCalled();
    expect(res.trashedCount).toBe(0);
    expect(res.failedCount).toBe(2);
    expect(res.results.map((r) => r.status)).toEqual([
      'skipped_missing_output',
      'skipped_missing_output',
    ]);
    await expect(fs.stat(src1)).resolves.toBeDefined();
    await expect(fs.stat(src2)).resolves.toBeDefined();
  });

  it('refuse de supprimer si sourcePath et outputPath pointent vers le même fichier', async () => {
    const sameFile = path.join(tmpDir, 'video.mp4');
    await fs.writeFile(sameFile, Buffer.alloc(256, 3));

    const trashFn = vi.fn(async () => {});
    const res = await trashConvertedSourceFiles(
      [{ mediaId: 'm1', sourcePath: sameFile, outputPath: sameFile }],
      trashFn,
    );

    expect(trashFn).not.toHaveBeenCalled();
    expect(res.trashedCount).toBe(0);
    expect(res.failedCount).toBe(1);
    expect(res.results[0].status).toBe('skipped_same_path');
  });

  it('signale already_missing si la source n’existe déjà plus sans compter d’erreur', async () => {
    const missingSrc = path.join(tmpDir, 'gone.mp4');
    const outPath = path.join(tmpDir, 'gone_out.mp4');
    await fs.writeFile(outPath, Buffer.alloc(512, 4));

    const trashFn = vi.fn(async () => {});
    const res = await trashConvertedSourceFiles(
      [{ mediaId: 'm1', sourcePath: missingSrc, outputPath: outPath }],
      trashFn,
    );

    expect(trashFn).not.toHaveBeenCalled();
    expect(res.trashedCount).toBe(0);
    expect(res.failedCount).toBe(0);
    expect(res.results[0].status).toBe('already_missing');
  });

  it('déduplique les sources en double et signale trash_unavailable si trashFn échoue', async () => {
    const srcPath = path.join(tmpDir, 'dup.mp4');
    const outPath = path.join(tmpDir, 'dup_out.mp4');
    await fs.writeFile(srcPath, Buffer.alloc(300, 5));
    await fs.writeFile(outPath, Buffer.alloc(600, 6));

    const trashFn = vi.fn(async () => {
      throw new Error('Failed to move item to trash');
    });

    const res = await trashConvertedSourceFiles(
      [
        { mediaId: 'm1', sourcePath: srcPath, outputPath: outPath },
        { mediaId: 'm2', sourcePath: srcPath, outputPath: outPath },
      ],
      trashFn,
    );

    expect(trashFn).toHaveBeenCalledTimes(1);
    expect(res.results).toHaveLength(1);
    expect(res.trashedCount).toBe(0);
    expect(res.trashUnavailableCount).toBe(1);
    expect(res.failedCount).toBe(1);
    expect(res.results[0].status).toBe('trash_unavailable');
    expect(res.results[0].errorMessage).toContain('Failed to move item to trash');
    await expect(fs.stat(srcPath)).resolves.toBeDefined();
  });

  it('supprime directement en mode permanent et protège toujours les sorties manquantes', async () => {
    const src1 = path.join(tmpDir, 'pcloud_src1.mov');
    const out1 = path.join(tmpDir, 'pcloud_out1.mov');
    const src2 = path.join(tmpDir, 'pcloud_src2.mov');
    const missingOut2 = path.join(tmpDir, 'missing_out2.mov');

    await fs.writeFile(src1, Buffer.alloc(750, 7));
    await fs.writeFile(out1, Buffer.alloc(1500, 8));
    await fs.writeFile(src2, Buffer.alloc(400, 9));

    const trashFn = vi.fn(async () => {});
    const res = await trashConvertedSourceFiles(
      [
        { mediaId: 'm1', sourcePath: src1, outputPath: out1 },
        { mediaId: 'm2', sourcePath: src2, outputPath: missingOut2 },
      ],
      trashFn,
      { mode: 'permanent' },
    );

    expect(trashFn).not.toHaveBeenCalled();
    expect(res.trashedCount).toBe(0);
    expect(res.deletedCount).toBe(1);
    expect(res.freedBytes).toBe(750);
    expect(res.failedCount).toBe(1);
    expect(res.results.map((r) => r.status)).toEqual([
      'deleted',
      'skipped_missing_output',
    ]);
    await expect(fs.stat(src1)).rejects.toThrow();
    await expect(fs.stat(out1)).resolves.toBeDefined();
    await expect(fs.stat(src2)).resolves.toBeDefined();
  });
});
