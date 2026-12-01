import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import type { PreviewMediaMeta, PreviewMediaResponse } from '../shared/types';
import { probeMediaFile } from './probe';

const execFileAsync = promisify(execFile);

const DIRECT_EXTENSIONS = new Set(['.mp4', '.webm']);
const DIRECT_VIDEO_CODECS = new Set(['h264', 'avc1', 'vp8', 'vp9', 'av1']);
const DIRECT_AUDIO_CODECS = new Set(['aac', 'mp3', 'mp3float', 'opus', 'vorbis']);

const allowedPreviewPaths = new Set<string>();
const proxyCache = new Map<string, string>();
let previewRootDir: string | null = null;

function getPreviewDir(): string {
  if (!previewRootDir) {
    previewRootDir = path.join(os.tmpdir(), 'av-xscaler-preview');
  }
  return previewRootDir;
}

export function canDirectPlayInChromium(meta: PreviewMediaMeta): boolean {
  const ext = meta.extension.toLowerCase();
  if (!DIRECT_EXTENSIONS.has(ext)) return false;

  const vCodec = meta.videoCodecRaw.toLowerCase();
  if (!DIRECT_VIDEO_CODECS.has(vCodec)) return false;

  if (meta.bitDepth !== null && meta.bitDepth > 8) return false;

  if (meta.hasAudio) {
    const aCodec = meta.audioCodecRaw.toLowerCase();
    if (!DIRECT_AUDIO_CODECS.has(aCodec)) return false;
  }

  return true;
}

function buildPreviewUrl(resolvedPath: string): string {
  return `avx-media://stream?path=${encodeURIComponent(resolvedPath)}`;
}

export async function preparePreviewMedia(
  filePath: string,
  ffmpegPath: string | null,
  ffprobePath: string | null,
  forceProxy = false,
  meta?: PreviewMediaMeta,
): Promise<PreviewMediaResponse> {
  const resolved = path.resolve(filePath);
  const stat = await fsp.stat(resolved);

  let effectiveMeta = meta;
  if (!effectiveMeta && ffprobePath) {
    try {
      const probed = await probeMediaFile(ffprobePath, resolved);
      effectiveMeta = {
        extension: probed.extension,
        videoCodecRaw: probed.videoCodecRaw,
        bitDepth: probed.bitDepth,
        hasAudio: probed.hasAudio,
        audioCodecRaw: probed.audioCodecRaw,
      };
    } catch {
      // Si ffprobe échoue, passer par le proxy si FFmpeg est disponible.
    }
  }

  if (!forceProxy && effectiveMeta && canDirectPlayInChromium(effectiveMeta)) {
    allowedPreviewPaths.add(resolved);
    return { url: buildPreviewUrl(resolved), mode: 'direct' };
  }

  if (!ffmpegPath) {
    allowedPreviewPaths.add(resolved);
    return { url: buildPreviewUrl(resolved), mode: 'direct' };
  }

  const cacheKey = `${resolved}::${stat.size}::${Math.round(stat.mtimeMs)}`;
  const cachedProxy = proxyCache.get(cacheKey);
  if (cachedProxy && fs.existsSync(cachedProxy)) {
    allowedPreviewPaths.add(cachedProxy);
    return { url: buildPreviewUrl(cachedProxy), mode: 'proxy' };
  }

  const dir = getPreviewDir();
  await fsp.mkdir(dir, { recursive: true });
  const hash = crypto.createHash('sha1').update(cacheKey).digest('hex').slice(0, 16);
  const proxyPath = path.join(dir, `preview_${hash}.mp4`);

  await execFileAsync(
    ffmpegPath,
    [
      '-hide_banner',
      '-v',
      'error',
      '-y',
      '-i',
      resolved,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-vf',
      'scale=min(1280\\,iw):-2:flags=fast_bilinear',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '24',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      proxyPath,
    ],
    {
      timeout: 120000,
      windowsHide: true,
    },
  );

  proxyCache.set(cacheKey, proxyPath);
  allowedPreviewPaths.add(proxyPath);
  return { url: buildPreviewUrl(proxyPath), mode: 'proxy' };
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mov') return 'video/quicktime';
  return 'video/mp4';
}

export async function handleMediaProtocolRequest(
  request: Request,
): Promise<Response> {
  try {
    const parsedUrl = new URL(request.url);
    const rawPath = parsedUrl.searchParams.get('path');
    if (!rawPath) {
      return new Response('Missing path', { status: 400 });
    }
    const resolved = path.resolve(rawPath);
    if (!allowedPreviewPaths.has(resolved)) {
      return new Response('Forbidden', { status: 403 });
    }
    if (!fs.existsSync(resolved)) {
      return new Response('Not Found', { status: 404 });
    }

    const stat = await fsp.stat(resolved);
    const totalSize = stat.size;
    const contentType = getMimeType(resolved);
    const rangeHeader = request.headers.get('range');

    if (rangeHeader) {
      const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
      if (!match) {
        return new Response('Invalid Range', {
          status: 416,
          headers: { 'Content-Range': `bytes */${totalSize}` },
        });
      }
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2]
        ? Math.min(totalSize - 1, Number(match[2]))
        : totalSize - 1;

      if (
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        start < 0 ||
        start > end ||
        start >= totalSize
      ) {
        return new Response('Range Not Satisfiable', {
          status: 416,
          headers: { 'Content-Range': `bytes */${totalSize}` },
        });
      }

      const chunkSize = end - start + 1;
      const nodeStream = fs.createReadStream(resolved, { start, end });
      const webStream = Readable.toWeb(nodeStream) as unknown as ConstructorParameters<typeof Response>[0];

      return new Response(webStream, {
        status: 206,
        headers: {
          'Content-Range': `bytes ${start}-${end}/${totalSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkSize),
          'Content-Type': contentType,
        },
      });
    }

    const nodeStream = fs.createReadStream(resolved);
    const webStream = Readable.toWeb(nodeStream) as unknown as ConstructorParameters<typeof Response>[0];
    return new Response(webStream, {
      status: 200,
      headers: {
        'Accept-Ranges': 'bytes',
        'Content-Length': String(totalSize),
        'Content-Type': contentType,
      },
    });
  } catch {
    return new Response('Internal Error', { status: 500 });
  }
}

export async function cleanupPreviewCache(): Promise<void> {
  allowedPreviewPaths.clear();
  proxyCache.clear();
  if (previewRootDir) {
    await fsp.rm(previewRootDir, { recursive: true, force: true }).catch(() => {});
  }
}
