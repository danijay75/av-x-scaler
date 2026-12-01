import fs from 'node:fs';
import path from 'node:path';
import type {
  ExportConfig,
  GpuDevice,
  HardwareEncodersStatus,
  MediaItem,
} from '../shared/types';
import {
  computeTargetDimensions,
  formatOutputFileName,
  resolveEffectiveFps,
  resolveEffectiveHardwareAccel,
} from '../shared/exportLogic';

export * from '../shared/exportLogic';

export function resolveDnxhdBitrate(
  fps: number,
  tier: string,
): { bitrate: string; pixFmt: 'yuv422p' | 'yuv422p10le' } {
  const is10Bit = tier === '185x';
  const pixFmt: 'yuv422p' | 'yuv422p10le' = is10Bit ? 'yuv422p10le' : 'yuv422p';
  const f = fps > 0 ? fps : 25;

  if (f <= 24.5) {
    const map: Record<string, string> = { '36': '36M', '120': '115M', '185': '175M', '185x': '175M' };
    return { bitrate: map[tier] ?? '175M', pixFmt };
  }
  if (f <= 27) {
    const map: Record<string, string> = { '36': '36M', '120': '120M', '185': '185M', '185x': '185M' };
    return { bitrate: map[tier] ?? '185M', pixFmt };
  }
  if (f <= 35) {
    const map: Record<string, string> = { '36': '45M', '120': '145M', '185': '220M', '185x': '220M' };
    return { bitrate: map[tier] ?? '220M', pixFmt };
  }
  if (f <= 55) {
    const map: Record<string, string> = { '36': '75M', '120': '240M', '185': '365M', '185x': '365M' };
    return { bitrate: map[tier] ?? '365M', pixFmt };
  }
  const map: Record<string, string> = { '36': '90M', '120': '290M', '185': '440M', '185x': '440M' };
  return { bitrate: map[tier] ?? '440M', pixFmt };
}

export function buildOutputPath(
  item: MediaItem,
  config: ExportConfig,
  existsSyncFn: (target: string) => boolean = fs.existsSync,
): string {
  const dir =
    config.outputMode === 'custom_dir' && config.customOutputDir.trim().length > 0
      ? config.customOutputDir.trim()
      : path.dirname(item.filePath);

  const generatedName = formatOutputFileName(item.fileName, config, {
    width: item.width,
    height: item.height,
    fps: item.fps,
  });
  const parsed = path.parse(generatedName);
  let candidate = path.join(dir, generatedName);
  let counter = 1;
  while (existsSyncFn(candidate) || path.resolve(candidate) === path.resolve(item.filePath)) {
    candidate = path.join(dir, `${parsed.name}_${counter}${parsed.ext}`);
    counter += 1;
  }
  return candidate;
}

export function buildVideo2xArgs(
  inputPath: string,
  tempOutputPath: string,
  item: MediaItem,
  config: ExportConfig,
): string[] {
  const target = computeTargetDimensions(item.width, item.height, config.scaleFactor);
  const args: string[] = ['-i', inputPath, '-o', tempOutputPath, '-p', config.video2xProcessor];

  if (config.gpuIndex !== 'auto') {
    args.push('-g', String(config.gpuIndex));
  }

  if (config.video2xProcessor === 'libplacebo') {
    args.push(
      '-w',
      String(target.width),
      '-h',
      String(target.height),
      '--libplacebo-shader',
      config.video2xModel || 'anime4k-v4-a+a',
    );
  } else if (config.video2xProcessor === 'realesrgan') {
    const v2xScale = config.scaleFactor === 2 ? 2 : 4;
    args.push(
      '-s',
      String(v2xScale),
      '--realesrgan-model',
      config.video2xModel || 'realesr-animevideov3',
    );
  } else {
    const v2xScale = config.scaleFactor === 2 ? 2 : 4;
    args.push(
      '-s',
      String(v2xScale),
      '--realcugan-model',
      config.video2xModel || 'models-se',
    );
  }

  args.push('-c', 'libx264', '-e', 'crf=10', '-e', 'preset=ultrafast');
  return args;
}

const PRORES_PROFILE_MAP: Record<string, { index: string; pixFmt: string }> = {
  proxy: { index: '0', pixFmt: 'yuv422p10le' },
  lt: { index: '1', pixFmt: 'yuv422p10le' },
  standard: { index: '2', pixFmt: 'yuv422p10le' },
  hq: { index: '3', pixFmt: 'yuv422p10le' },
  '4444': { index: '4', pixFmt: 'yuva444p10le' },
};

const DNXHR_PIXFMT_MAP: Record<string, string> = {
  dnxhr_lb: 'yuv422p',
  dnxhr_sq: 'yuv422p',
  dnxhr_hq: 'yuv422p',
  dnxhr_hqx: 'yuv422p10le',
  dnxhr_444: 'yuv444p10le',
};

export interface RawVideoInputSpec {
  width: number;
  height: number;
  fps: number;
  pixFmt: string;
}

export interface BuildFfmpegArgsOptions {
  applyScale: boolean;
  hasSeparateAudioInput: boolean;
  rawInputVideo?: RawVideoInputSpec;
  encoders: HardwareEncodersStatus;
  platform: NodeJS.Platform;
  gpus?: GpuDevice[];
  forceSoftware?: boolean;
}

export function buildPreCleanFilterChain(aiNoiseReduction: number): string | null {
  const nr = Math.max(0, Math.min(1, Number.isFinite(aiNoiseReduction) ? aiNoiseReduction : 0));
  if (nr <= 0.01) return null;
  const lumaSpatial = (nr * 4.5).toFixed(2);
  const chromaSpatial = (nr * 3.5).toFixed(2);
  const lumaTmp = (nr * 5.5).toFixed(2);
  const chromaTmp = (nr * 4.0).toFixed(2);
  const deblockMode = nr >= 0.4 ? 'strong' : 'weak';
  return `deblock=filter=${deblockMode}:block=4,hqdn3d=luma_spatial=${lumaSpatial}:chroma_spatial=${chromaSpatial}:luma_tmp=${lumaTmp}:chroma_tmp=${chromaTmp}`;
}

export function buildVideoFilterChain(
  item: Pick<MediaItem, 'width' | 'height'>,
  config: Pick<ExportConfig, 'scaleFactor'> &
    Partial<
      Pick<
        ExportConfig,
        'aiSharpness' | 'aiNoiseReduction' | 'targetFps' | 'fpsMode'
      >
    >,
  applyScale: boolean,
  skipNoiseClean = false,
): string | null {
  const target = computeTargetDimensions(item.width, item.height, config.scaleFactor);
  const scaleFilter =
    applyScale
      ? `scale=${target.width}:${target.height}:flags=lanczos+accurate_rnd+full_chroma_int`
      : null;

  const filters: (string | null)[] = [];

  if (!skipNoiseClean) {
    filters.push(buildPreCleanFilterChain(config.aiNoiseReduction ?? 0));
  }

  filters.push(scaleFilter);

  const sharp = Math.max(
    0,
    Math.min(1, Number.isFinite(config.aiSharpness) ? config.aiSharpness! : 0),
  );
  if (sharp > 0.01) {
    const strength = Math.min(0.95, sharp * 0.9).toFixed(2);
    filters.push(`cas=strength=${strength}`);
  }

  if (config.targetFps && config.targetFps !== 'source' && config.fpsMode === 'optical_flow') {
    const eff = resolveEffectiveFps(config.targetFps, 25);
    if (eff.ffmpegRate) {
      filters.push(
        `minterpolate=fps=${eff.ffmpegRate}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`,
      );
    }
  }

  const active = filters.filter((f): f is string => Boolean(f));
  return active.length > 0 ? active.join(',') : null;
}

export function buildFfmpegArgs(
  inputVideoPath: string,
  originalAudioSourcePath: string | null,
  outputPath: string,
  item: MediaItem,
  config: ExportConfig,
  options: BuildFfmpegArgsOptions,
): string[] {
  const args: string[] = ['-hide_banner', '-progress', 'pipe:1', '-nostats', '-y'];

  if (options.rawInputVideo) {
    args.push(
      '-f',
      'rawvideo',
      '-pix_fmt',
      options.rawInputVideo.pixFmt,
      '-s',
      `${options.rawInputVideo.width}x${options.rawInputVideo.height}`,
      '-r',
      String(options.rawInputVideo.fps > 0 ? options.rawInputVideo.fps : 25),
    );
  }
  args.push('-i', inputVideoPath);
  if (options.hasSeparateAudioInput && originalAudioSourcePath) {
    args.push('-i', originalAudioSourcePath);
    args.push('-map', '0:v:0');
    if (item.hasAudio && config.audioMode !== 'remove') {
      args.push('-map', '1:a:0?');
    }
  } else {
    args.push('-map', '0:v:0');
    if (item.hasAudio && config.audioMode !== 'remove') {
      args.push('-map', '0:a:0?');
    }
  }

  const vfChain = buildVideoFilterChain(
    item,
    config,
    options.applyScale,
    Boolean(options.rawInputVideo),
  );
  if (vfChain) {
    args.push('-vf', vfChain);
  }

  const effectiveFps = resolveEffectiveFps(config.targetFps, item.fps);
  if (
    config.targetFps &&
    config.targetFps !== 'source' &&
    config.fpsMode !== 'optical_flow' &&
    effectiveFps.ffmpegRate
  ) {
    args.push('-r', effectiveFps.ffmpegRate);
  }

  const gpus = options.gpus ?? [];
  const effectiveHw = options.forceSoftware
    ? 'none'
    : resolveEffectiveHardwareAccel(
        config,
        options.encoders,
        options.platform,
        gpus,
      );
  const selectedGpu =
    config.gpuIndex !== 'auto'
      ? gpus.find((g) => g.index === config.gpuIndex)
      : undefined;

  switch (config.videoCodec) {
    case 'prores': {
      const spec = PRORES_PROFILE_MAP[config.videoProfile] ?? PRORES_PROFILE_MAP.hq;
      if (
        effectiveHw === 'videotoolbox' &&
        options.platform === 'darwin' &&
        options.encoders.videotoolboxProres
      ) {
        args.push('-c:v', 'prores_videotoolbox', '-profile:v', spec.index);
      } else {
        args.push(
          '-c:v',
          'prores_ks',
          '-profile:v',
          spec.index,
          '-pix_fmt',
          spec.pixFmt,
          '-vendor',
          'apl0',
          '-quant_mat',
          'auto',
        );
      }
      break;
    }
    case 'dnxhr': {
      const profile = config.videoProfile in DNXHR_PIXFMT_MAP ? config.videoProfile : 'dnxhr_hq';
      args.push(
        '-c:v',
        'dnxhd',
        '-profile:v',
        profile,
        '-pix_fmt',
        DNXHR_PIXFMT_MAP[profile],
      );
      break;
    }
    case 'dnxhd': {
      const spec = resolveDnxhdBitrate(effectiveFps.numericFps, config.videoProfile || '185');
      args.push('-c:v', 'dnxhd', '-b:v', spec.bitrate, '-pix_fmt', spec.pixFmt);
      break;
    }
    case 'h264': {
      const is10Bit = config.videoBitDepth === 10;
      if (is10Bit) {
        // H.264 10-bit (High 10) : encodage logiciel libx264 fiable sur toutes les machines.
        args.push(
          '-c:v',
          'libx264',
          '-profile:v',
          'high10',
          '-crf',
          String(config.qualityCrf),
          '-preset',
          'medium',
          '-pix_fmt',
          'yuv420p10le',
        );
      } else if (effectiveHw === 'nvenc' && options.encoders.nvencH264) {
        args.push('-c:v', 'h264_nvenc', '-rc', 'vbr', '-cq', String(config.qualityCrf), '-preset', 'p5', '-pix_fmt', 'yuv420p');
        if (selectedGpu && selectedGpu.nvencIndex !== null) {
          args.push('-gpu', String(selectedGpu.nvencIndex));
        }
      } else if (effectiveHw === 'amf' && options.encoders.amfH264) {
        args.push('-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', String(config.qualityCrf), '-qp_p', String(config.qualityCrf), '-pix_fmt', 'yuv420p');
      } else if (effectiveHw === 'qsv' && options.encoders.qsvH264) {
        args.push('-c:v', 'h264_qsv', '-global_quality', String(config.qualityCrf), '-preset', 'medium', '-pix_fmt', 'nv12');
      } else if (effectiveHw === 'mf' && options.encoders.mfH264) {
        const q = Math.max(10, Math.min(100, 100 - config.qualityCrf * 2));
        args.push('-c:v', 'h264_mf', '-rate_control', 'quality', '-quality', String(q), '-pix_fmt', 'nv12');
      } else if (effectiveHw === 'videotoolbox' && options.encoders.videotoolboxH264) {
        const q = Math.max(1, 100 - config.qualityCrf * 2);
        args.push('-c:v', 'h264_videotoolbox', '-q:v', String(q), '-pix_fmt', 'yuv420p');
      } else {
        args.push('-c:v', 'libx264', '-crf', String(config.qualityCrf), '-preset', 'medium', '-pix_fmt', 'yuv420p');
      }
      if (config.container === 'mp4') {
        args.push('-movflags', '+faststart');
      }
      break;
    }
    case 'h265': {
      const is10Bit = config.videoBitDepth === 10;
      if (is10Bit) {
        if (effectiveHw === 'nvenc' && options.encoders.nvencHevc) {
          args.push('-c:v', 'hevc_nvenc', '-rc', 'vbr', '-cq', String(config.qualityCrf), '-preset', 'p5', '-profile:v', 'main10', '-pix_fmt', 'p010le', '-tag:v', 'hvc1');
          if (selectedGpu && selectedGpu.nvencIndex !== null) {
            args.push('-gpu', String(selectedGpu.nvencIndex));
          }
        } else if (effectiveHw === 'amf' && options.encoders.amfHevc) {
          args.push('-c:v', 'hevc_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', String(config.qualityCrf), '-qp_p', String(config.qualityCrf), '-pix_fmt', 'p010le', '-tag:v', 'hvc1');
        } else if (effectiveHw === 'qsv' && options.encoders.qsvHevc) {
          args.push('-c:v', 'hevc_qsv', '-global_quality', String(config.qualityCrf), '-preset', 'medium', '-pix_fmt', 'p010le', '-tag:v', 'hvc1');
        } else if (effectiveHw === 'videotoolbox' && options.encoders.videotoolboxHevc) {
          const q = Math.max(1, 100 - config.qualityCrf * 2);
          args.push('-c:v', 'hevc_videotoolbox', '-q:v', String(q), '-profile:v', 'main10', '-pix_fmt', 'p010le', '-tag:v', 'hvc1');
        } else {
          args.push('-c:v', 'libx265', '-crf', String(config.qualityCrf), '-preset', 'medium', '-pix_fmt', 'yuv420p10le', '-tag:v', 'hvc1');
        }
      } else {
        if (effectiveHw === 'nvenc' && options.encoders.nvencHevc) {
          args.push('-c:v', 'hevc_nvenc', '-rc', 'vbr', '-cq', String(config.qualityCrf), '-preset', 'p5', '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1');
          if (selectedGpu && selectedGpu.nvencIndex !== null) {
            args.push('-gpu', String(selectedGpu.nvencIndex));
          }
        } else if (effectiveHw === 'amf' && options.encoders.amfHevc) {
          args.push('-c:v', 'hevc_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', String(config.qualityCrf), '-qp_p', String(config.qualityCrf), '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1');
        } else if (effectiveHw === 'qsv' && options.encoders.qsvHevc) {
          args.push('-c:v', 'hevc_qsv', '-global_quality', String(config.qualityCrf), '-preset', 'medium', '-pix_fmt', 'nv12', '-tag:v', 'hvc1');
        } else if (effectiveHw === 'mf' && options.encoders.mfHevc) {
          const q = Math.max(10, Math.min(100, 100 - config.qualityCrf * 2));
          args.push('-c:v', 'hevc_mf', '-rate_control', 'quality', '-quality', String(q), '-pix_fmt', 'nv12', '-tag:v', 'hvc1');
        } else if (effectiveHw === 'videotoolbox' && options.encoders.videotoolboxHevc) {
          const q = Math.max(1, 100 - config.qualityCrf * 2);
          args.push('-c:v', 'hevc_videotoolbox', '-q:v', String(q), '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1');
        } else {
          args.push('-c:v', 'libx265', '-crf', String(config.qualityCrf), '-preset', 'medium', '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1');
        }
      }
      if (config.container === 'mp4') {
        args.push('-movflags', '+faststart');
      }
      break;
    }
    case 'av1': {
      const is10Bit = config.videoBitDepth === 10;
      if (is10Bit) {
        if (effectiveHw === 'nvenc' && options.encoders.nvencAv1) {
          args.push('-c:v', 'av1_nvenc', '-rc', 'vbr', '-cq', String(config.qualityCrf), '-preset', 'p5', '-pix_fmt', 'p010le');
          if (selectedGpu && selectedGpu.nvencIndex !== null) {
            args.push('-gpu', String(selectedGpu.nvencIndex));
          }
        } else {
          args.push('-c:v', 'libsvtav1', '-crf', String(config.qualityCrf), '-preset', '6', '-pix_fmt', 'yuv420p10le');
        }
      } else {
        if (effectiveHw === 'nvenc' && options.encoders.nvencAv1) {
          args.push('-c:v', 'av1_nvenc', '-rc', 'vbr', '-cq', String(config.qualityCrf), '-preset', 'p5', '-pix_fmt', 'yuv420p');
          if (selectedGpu && selectedGpu.nvencIndex !== null) {
            args.push('-gpu', String(selectedGpu.nvencIndex));
          }
        } else if (effectiveHw === 'amf' && options.encoders.amfAv1) {
          args.push('-c:v', 'av1_amf', '-quality', 'quality', '-pix_fmt', 'yuv420p');
        } else if (effectiveHw === 'qsv' && options.encoders.qsvAv1) {
          args.push('-c:v', 'av1_qsv', '-global_quality', String(config.qualityCrf), '-pix_fmt', 'nv12');
        } else {
          args.push('-c:v', 'libsvtav1', '-crf', String(config.qualityCrf), '-preset', '6', '-pix_fmt', 'yuv420p');
        }
      }
      if (config.container === 'mp4') {
        args.push('-movflags', '+faststart');
      }
      break;
    }
  }

  if (!item.hasAudio || config.audioMode === 'remove') {
    args.push('-an');
  } else if (config.audioMode === 'keep') {
    args.push('-c:a', 'copy');
  } else {
    const sampleRate = String(config.audioSampleRateHz || 48000);
    switch (config.audioCodec) {
      case 'pcm_s16le':
        args.push('-c:a', 'pcm_s16le', '-ar', sampleRate);
        break;
      case 'pcm_s24le':
        args.push('-c:a', 'pcm_s24le', '-ar', sampleRate);
        break;
      case 'aac':
        args.push('-c:a', 'aac', '-b:a', `${config.audioBitrateKbps}k`, '-ar', sampleRate);
        break;
      case 'mp3':
        args.push('-c:a', 'libmp3lame', '-b:a', `${config.audioBitrateKbps}k`, '-ar', sampleRate);
        break;
      case 'alac':
        args.push('-c:a', 'alac', '-ar', sampleRate);
        break;
    }
  }

  args.push(outputPath);
  return args;
}
