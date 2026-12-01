import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { MediaItem } from '../shared/types';

const execFileAsync = promisify(execFile);

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  profile?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  bits_per_raw_sample?: string;
  bits_per_sample?: number;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  duration?: string;
  bit_rate?: string;
  sample_rate?: string;
  channels?: number;
  channel_layout?: string;
  tags?: Record<string, string>;
}

interface FfprobeJson {
  format?: {
    duration?: string;
    size?: string;
    bit_rate?: string;
  };
  streams?: FfprobeStream[];
}

function parseFraction(rate?: string): number {
  if (!rate) return 0;
  const parts = rate.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return Math.round((num / den) * 100) / 100;
    }
    return 0;
  }
  const value = Number(rate);
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function computeAspectRatio(width: number, height: number): string {
  if (width <= 0 || height <= 0) return '—';
  const ratio = width / height;
  if (Math.abs(ratio - 16 / 9) < 0.02) return '16:9';
  if (Math.abs(ratio - 9 / 16) < 0.02) return '9:16';
  if (Math.abs(ratio - 4 / 3) < 0.02) return '4:3';
  if (Math.abs(ratio - 21 / 9) < 0.04) return '21:9';
  const div = gcd(width, height);
  return `${Math.round(width / div)}:${Math.round(height / div)}`;
}

function inferBitDepth(stream: FfprobeStream): number | null {
  if (stream.bits_per_raw_sample) {
    const parsed = Number(stream.bits_per_raw_sample);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const pixFmt = (stream.pix_fmt ?? '').toLowerCase();
  if (!pixFmt) return null;
  if (/p16|16le|16be/.test(pixFmt)) return 16;
  if (/p12|12le|12be/.test(pixFmt)) return 12;
  if (/p10|10le|10be/.test(pixFmt)) return 10;
  return 8;
}

export function detectAlphaChannel(stream: Pick<FfprobeStream, 'pix_fmt' | 'tags'>): boolean {
  const alphaModeTag = stream.tags?.alpha_mode ?? stream.tags?.ALPHA_MODE;
  if (alphaModeTag === '1' || alphaModeTag?.toLowerCase() === 'true') {
    return true;
  }
  const pixFmt = (stream.pix_fmt ?? '').trim().toLowerCase();
  if (!pixFmt) return false;
  return /^(?:yuva|rgba|bgra|argb|abgr|gbrap|ayuv|ya\d)/.test(pixFmt);
}

export function formatVideoCodecLabel(codecRaw: string, profile: string): string {
  const raw = codecRaw.toLowerCase();
  if (raw === 'h264' || raw === 'avc1') return 'H.264';
  if (raw === 'hevc' || raw === 'h265') return 'H.265 / HEVC';
  if (raw === 'prores') return profile ? `ProRes (${profile})` : 'ProRes';
  if (raw === 'dnxhd') {
    if (profile.toLowerCase().includes('dnxhr')) return profile;
    return 'DNxHD';
  }
  if (raw === 'vp9') return 'VP9';
  if (raw === 'av1') return 'AV1';
  if (raw === 'mpeg4') return 'MPEG-4';
  if (raw === 'mjpeg') return 'MJPEG';
  return codecRaw ? codecRaw.toUpperCase() : 'Inconnu';
}

export function formatAudioCodecLabel(codecRaw: string): string {
  const raw = codecRaw.toLowerCase();
  if (!raw) return 'Aucun';
  if (raw.startsWith('pcm_')) return 'PCM / WAV';
  if (raw === 'aac') return 'AAC';
  if (raw === 'mp3' || raw === 'mp3float') return 'MP3';
  if (raw === 'alac') return 'ALAC';
  if (raw === 'flac') return 'FLAC';
  if (raw === 'opus') return 'Opus';
  if (raw === 'ac3') return 'AC-3';
  if (raw === 'eac3') return 'E-AC-3';
  return codecRaw.toUpperCase();
}

function inferPcmBitDepth(codecRaw: string, stream: FfprobeStream): number {
  if (stream.bits_per_sample && stream.bits_per_sample > 0) {
    return stream.bits_per_sample;
  }
  if (stream.bits_per_raw_sample) {
    const parsed = Number(stream.bits_per_raw_sample);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const match = codecRaw.toLowerCase().match(/(?:s|u|f)(\d{2})/);
  return match ? Number(match[1]) : 16;
}

export function parseFfprobeOutput(
  filePath: string,
  fileSizeBytes: number,
  rawJson: string,
): MediaItem {
  const parsed = JSON.parse(rawJson) as FfprobeJson;
  const streams = parsed.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');

  if (!videoStream) {
    throw new Error(`Aucun flux vidéo détecté dans « ${path.basename(filePath)} ».`);
  }

  const width = Number(videoStream.width ?? 0);
  const height = Number(videoStream.height ?? 0);
  const fps =
    parseFraction(videoStream.avg_frame_rate) ||
    parseFraction(videoStream.r_frame_rate) ||
    0;

  const durationRaw =
    Number(parsed.format?.duration ?? videoStream.duration ?? 0);
  const durationSec = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : 0;

  const videoCodecRaw = (videoStream.codec_name ?? '').toLowerCase();
  const videoProfile = videoStream.profile ?? '';
  const videoBitrateBps = Number(videoStream.bit_rate ?? 0);
  const videoBitrateKbps =
    Number.isFinite(videoBitrateBps) && videoBitrateBps > 0
      ? Math.round(videoBitrateBps / 1000)
      : null;

  const hasAudio = Boolean(audioStream);
  const audioCodecRaw = (audioStream?.codec_name ?? '').toLowerCase();
  const sampleRateHz = audioStream?.sample_rate ? Number(audioStream.sample_rate) : null;
  const audioChannels = audioStream?.channels ?? null;

  let audioBitrateKbps: number | null = null;
  if (audioStream) {
    const rawBitrate = Number(audioStream.bit_rate ?? 0);
    if (Number.isFinite(rawBitrate) && rawBitrate > 0) {
      audioBitrateKbps = Math.round(rawBitrate / 1000);
    } else if (
      audioCodecRaw.startsWith('pcm_') &&
      sampleRateHz &&
      audioChannels
    ) {
      const pcmBits = inferPcmBitDepth(audioCodecRaw, audioStream);
      audioBitrateKbps = Math.round((sampleRateHz * audioChannels * pcmBits) / 1000);
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const baseName = path.basename(filePath);

  return {
    id: `${filePath}::${fileSizeBytes}`,
    filePath,
    fileName: baseName,
    extension: ext,
    fileSizeBytes,
    durationSec,
    width,
    height,
    fps,
    aspectRatio: computeAspectRatio(width, height),
    videoCodec: formatVideoCodecLabel(videoCodecRaw, videoProfile),
    videoCodecRaw,
    videoProfile,
    pixFmt: videoStream.pix_fmt ?? '',
    bitDepth: inferBitDepth(videoStream),
    hasAlpha: detectAlphaChannel(videoStream),
    videoBitrateKbps,
    hasAudio,
    audioCodec: hasAudio ? formatAudioCodecLabel(audioCodecRaw) : 'Aucun',
    audioCodecRaw,
    audioBitrateKbps,
    audioSampleRateHz: Number.isFinite(sampleRateHz) ? sampleRateHz : null,
    audioChannels,
    audioChannelLayout: audioStream?.channel_layout ?? '',
    selected: true,
    status: 'idle',
    progress: 0,
  };
}

export async function generateThumbnailDataUrl(
  ffmpegPath: string,
  filePath: string,
): Promise<string | undefined> {
  const extract = async (vf: string): Promise<Buffer | null> => {
    const { stdout } = await execFileAsync(
      ffmpegPath,
      [
        '-hide_banner',
        '-v',
        'error',
        '-i',
        filePath,
        '-vf',
        vf,
        '-fps_mode',
        'vfr',
        '-frames:v',
        '1',
        '-pix_fmt',
        'yuvj420p',
        '-strict',
        '-1',
        '-q:v',
        '5',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        'pipe:1',
      ],
      {
        encoding: 'buffer',
        timeout: 10000,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
      },
    );
    return Buffer.isBuffer(stdout) && stdout.length > 0 ? stdout : null;
  };

  let buf: Buffer | null = null;
  try {
    buf = await extract('select=eq(n\\,12),scale=160:-2:flags=fast_bilinear');
  } catch {
    buf = null;
  }

  if (!buf) {
    try {
      buf = await extract('scale=160:-2:flags=fast_bilinear');
    } catch {
      buf = null;
    }
  }

  if (buf) {
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  }
  return undefined;
}

export async function probeMediaFile(
  ffprobePath: string,
  filePath: string,
  ffmpegPath?: string | null,
): Promise<MediaItem> {
  const stat = await fs.stat(filePath);
  const { stdout } = await execFileAsync(
    ffprobePath,
    [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      filePath,
    ],
    {
      timeout: 15000,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    },
  );
  const item = parseFfprobeOutput(filePath, stat.size, stdout);
  if (ffmpegPath) {
    item.thumbnailDataUrl = await generateThumbnailDataUrl(ffmpegPath, filePath);
  }
  return item;
}
