import { describe, expect, it } from 'vitest';
import { normalizeGpuList, parseGpuVendor } from '../src/main/binaries';
import {
  buildFfmpegArgs,
  buildOutputPath,
  buildVideo2xArgs,
  buildVideoFilterChain,
  computeTargetDimensions,
  evaluateCompatibility,
  formatOutputFileName,
  isHardwareModeAvailable,
  pickFastestGpu,
  recommendHardwareSetup,
  resolveDnxhdBitrate,
  resolveEffectiveHardwareAccel,
  resolveTargetGpu,
  toggleSuffixToken,
} from '../src/main/presets';
import {
  DEFAULT_EXPORT_CONFIG,
  type ExportConfig,
  type GpuDevice,
  type HardwareEncodersStatus,
  type MediaItem,
} from '../src/shared/types';

const NO_HW: HardwareEncodersStatus = {
  proresKs: true,
  dnxhd: true,
  libx264: true,
  libx265: true,
  libsvtav1: true,
  nvencH264: false,
  nvencHevc: false,
  nvencAv1: false,
  amfH264: false,
  amfHevc: false,
  amfAv1: false,
  qsvH264: false,
  qsvHevc: false,
  qsvAv1: false,
  mfH264: false,
  mfHevc: false,
  videotoolboxH264: false,
  videotoolboxHevc: false,
  videotoolboxProres: false,
};

const ALL_WIN_HW: HardwareEncodersStatus = {
  ...NO_HW,
  nvencH264: true,
  nvencHevc: true,
  nvencAv1: true,
  amfH264: true,
  amfHevc: true,
  amfAv1: true,
  qsvH264: true,
  qsvHevc: true,
  qsvAv1: true,
  mfH264: true,
  mfHevc: true,
};

const MAC_HW: HardwareEncodersStatus = {
  ...NO_HW,
  videotoolboxH264: true,
  videotoolboxHevc: true,
  videotoolboxProres: true,
};

const SAMPLE_GPUS: GpuDevice[] = [
  {
    index: 0,
    name: 'Intel(R) UHD Graphics 770',
    vendor: 'intel',
    nvencIndex: null,
    active: true,
    source: 'electron',
  },
  {
    index: 1,
    name: 'NVIDIA GeForce RTX 4080',
    vendor: 'nvidia',
    nvencIndex: 0,
    active: false,
    source: 'nvidia-smi',
  },
  {
    index: 2,
    name: 'NVIDIA GeForce RTX 4060',
    vendor: 'nvidia',
    nvencIndex: 1,
    active: false,
    source: 'nvidia-smi',
  },
];

function makeMedia(overrides: Partial<MediaItem> = {}): MediaItem {
  return {
    id: '1',
    filePath: 'D:\\Rushs\\clip01.mp4',
    fileName: 'clip01.mp4',
    extension: '.mp4',
    fileSizeBytes: 10_000_000,
    durationSec: 10,
    width: 640,
    height: 360,
    fps: 25,
    aspectRatio: '16:9',
    videoCodec: 'H.264',
    videoCodecRaw: 'h264',
    videoProfile: 'High',
    pixFmt: 'yuv420p',
    bitDepth: 8,
    hasAlpha: false,
    videoBitrateKbps: 5000,
    hasAudio: true,
    audioCodec: 'AAC',
    audioCodecRaw: 'aac',
    audioBitrateKbps: 192,
    audioSampleRateHz: 48000,
    audioChannels: 2,
    audioChannelLayout: 'stereo',
    selected: true,
    status: 'idle',
    progress: 0,
    ...overrides,
  };
}

describe('presets, GPU & compatibilité AV Xscaler', () => {
  it('calcule des dimensions cibles paires pour x2, x3 et x4', () => {
    expect(computeTargetDimensions(640, 360, 2)).toEqual({ width: 1280, height: 720 });
    expect(computeTargetDimensions(640, 360, 3)).toEqual({ width: 1920, height: 1080 });
    expect(computeTargetDimensions(853, 480, 3)).toEqual({ width: 2560, height: 1440 });
    expect(computeTargetDimensions(1920, 1080, 4)).toEqual({ width: 7680, height: 4320 });
  });

  it('résout les débits SMPTE exacts pour DNxHD selon le FPS', () => {
    expect(resolveDnxhdBitrate(23.976, '185')).toEqual({ bitrate: '175M', pixFmt: 'yuv422p' });
    expect(resolveDnxhdBitrate(25, '185')).toEqual({ bitrate: '185M', pixFmt: 'yuv422p' });
    expect(resolveDnxhdBitrate(29.97, '185x')).toEqual({ bitrate: '220M', pixFmt: 'yuv422p10le' });
  });

  it('signale les incompatibilités .mp4 + ProRes et DNxHD hors 1080p/720p', () => {
    const item = makeMedia({ width: 640, height: 360 });
    const badProres: ExportConfig = {
      ...DEFAULT_EXPORT_CONFIG,
      container: 'mp4',
      videoCodec: 'prores',
    };
    const notices1 = evaluateCompatibility(badProres, [item]);
    expect(notices1.some((n) => n.code === 'pro_codec_requires_mov')).toBe(true);

    const badDnxhd: ExportConfig = {
      ...DEFAULT_EXPORT_CONFIG,
      container: 'mov',
      videoCodec: 'dnxhd',
      scaleFactor: 4,
    };
    const notices2 = evaluateCompatibility(badDnxhd, [item]);
    expect(notices2.some((n) => n.code === 'dnxhd_resolution_locked')).toBe(true);
  });

  it('construit les arguments FFmpeg ProRes 422 HQ + WAV 24-bit', () => {
    const item = makeMedia();
    const cfg: ExportConfig = {
      ...DEFAULT_EXPORT_CONFIG,
      scaleFactor: 2,
      container: 'mov',
      videoCodec: 'prores',
      videoProfile: 'hq',
      audioMode: 'transcode',
      audioCodec: 'pcm_s24le',
      audioSampleRateHz: 48000,
    };

    const args = buildFfmpegArgs(item.filePath, null, 'out.mov', item, cfg, {
      applyScale: true,
      hasSeparateAudioInput: false,
      encoders: NO_HW,
      platform: 'win32',
    });

    const vfIndex = args.indexOf('-vf');
    expect(vfIndex).toBeGreaterThan(-1);
    expect(args[vfIndex + 1]).toContain('scale=1280:720:flags=lanczos');
    expect(args).toContain('prores_ks');
    expect(args).toContain('yuv422p10le');
    expect(args).toContain('apl0');
    expect(args).toContain('pcm_s24le');
    expect(args).toContain('48000');
  });

  it('construit les arguments Video2X avec index GPU (-g) et évite les collisions de nom', () => {
    const item = makeMedia();
    const cfg: ExportConfig = {
      ...DEFAULT_EXPORT_CONFIG,
      scaleFactor: 3,
      upscaleEngine: 'video2x',
      video2xProcessor: 'libplacebo',
      video2xModel: 'anime4k-v4-a+a',
      gpuIndex: 1,
    };
    const v2xArgs = buildVideo2xArgs(item.filePath, 'tmp.mkv', item, cfg);
    expect(v2xArgs).toContain('libplacebo');
    expect(v2xArgs).toContain('1920');
    expect(v2xArgs).toContain('1080');
    expect(v2xArgs).toContain('-g');
    expect(v2xArgs).toContain('1');

    const out = buildOutputPath(item, cfg, (p) => p.endsWith('clip01_1080p_prores_hq.mov'));
    expect(out.endsWith('clip01_1080p_prores_hq_1.mov')).toBe(true);
  });

  it('gère le modèle de suffixe par défaut (hauteur + codec) et les boutons de jetons', () => {
    expect(DEFAULT_EXPORT_CONFIG.fileSuffixTemplate).toBe('_{height}p_{codec}');

    const name = formatOutputFileName(
      'rush_4k.mp4',
      {
        ...DEFAULT_EXPORT_CONFIG,
        scaleFactor: 2,
        container: 'mov',
        videoCodec: 'prores',
        videoProfile: 'hq',
        audioMode: 'transcode',
        audioCodec: 'pcm_s24le',
        fileSuffixTemplate: '_{height}p_{codec}_{audio}',
      },
      { width: 1920, height: 1080, fps: 25 },
    );
    expect(name).toBe('rush_4k_2160p_prores_hq_wav24.mov');

    let tpl = '_{height}p_{codec}';
    tpl = toggleSuffixToken(tpl, '{fps}fps');
    expect(tpl).toBe('_{height}p_{codec}_{fps}fps');
    tpl = toggleSuffixToken(tpl, '{codec}');
    expect(tpl).toBe('_{height}p_{fps}fps');
    tpl = toggleSuffixToken(tpl, '{height}p');
    expect(tpl).toBe('_{fps}fps');
    tpl = toggleSuffixToken(tpl, '{fps}fps');
    expect(tpl).toBe('');
  });

  it('résout le moteur matériel selon le GPU sélectionné (Windows & macOS)', () => {
    expect(
      resolveEffectiveHardwareAccel(
        { hardwareAccel: 'auto', gpuIndex: 0, useHardwareAccel: true },
        ALL_WIN_HW,
        'win32',
        SAMPLE_GPUS,
      ),
    ).toBe('qsv');

    expect(
      resolveEffectiveHardwareAccel(
        { hardwareAccel: 'auto', gpuIndex: 1, useHardwareAccel: true },
        ALL_WIN_HW,
        'win32',
        SAMPLE_GPUS,
      ),
    ).toBe('nvenc');

    expect(
      resolveEffectiveHardwareAccel(
        { hardwareAccel: 'none', gpuIndex: 1, useHardwareAccel: true },
        ALL_WIN_HW,
        'win32',
        SAMPLE_GPUS,
      ),
    ).toBe('none');

    expect(
      resolveEffectiveHardwareAccel(
        { hardwareAccel: 'auto', gpuIndex: 'auto', useHardwareAccel: true },
        MAC_HW,
        'darwin',
        [],
      ),
    ).toBe('videotoolbox');
  });

  it('génère les arguments FFmpeg NVENC (-gpu), AMF, QSV, MF et macOS VideoToolbox', () => {
    const item = makeMedia();

    const nvencArgs = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        container: 'mp4',
        videoCodec: 'h264',
        videoBitDepth: 8,
        hardwareAccel: 'nvenc',
        gpuIndex: 2,
      },
      {
        applyScale: false,
        hasSeparateAudioInput: false,
        encoders: ALL_WIN_HW,
        platform: 'win32',
        gpus: SAMPLE_GPUS,
      },
    );
    expect(nvencArgs).toContain('h264_nvenc');
    expect(nvencArgs).toContain('-gpu');
    expect(nvencArgs).toContain('1'); // nvencIndex du GPU 2

    const amfArgs = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      { ...DEFAULT_EXPORT_CONFIG, container: 'mp4', videoCodec: 'h265', videoBitDepth: 8, hardwareAccel: 'amf' },
      { applyScale: false, hasSeparateAudioInput: false, encoders: ALL_WIN_HW, platform: 'win32', gpus: SAMPLE_GPUS },
    );
    expect(amfArgs).toContain('hevc_amf');
    expect(amfArgs).toContain('hvc1');

    const qsvArgs = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      { ...DEFAULT_EXPORT_CONFIG, container: 'mp4', videoCodec: 'h264', videoBitDepth: 8, hardwareAccel: 'qsv' },
      { applyScale: false, hasSeparateAudioInput: false, encoders: ALL_WIN_HW, platform: 'win32', gpus: SAMPLE_GPUS },
    );
    expect(qsvArgs).toContain('h264_qsv');

    const mfArgs = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      { ...DEFAULT_EXPORT_CONFIG, container: 'mp4', videoCodec: 'h264', videoBitDepth: 8, hardwareAccel: 'mf' },
      { applyScale: false, hasSeparateAudioInput: false, encoders: ALL_WIN_HW, platform: 'win32', gpus: SAMPLE_GPUS },
    );
    expect(mfArgs).toContain('h264_mf');

    const vtProresArgs = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mov',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        container: 'mov',
        videoCodec: 'prores',
        videoProfile: 'hq',
        hardwareAccel: 'videotoolbox',
      },
      { applyScale: false, hasSeparateAudioInput: false, encoders: MAC_HW, platform: 'darwin', gpus: [] },
    );
    expect(vtProresArgs).toContain('prores_videotoolbox');
  });

  it('normalise et déduplique les GPU détectés', () => {
    expect(parseGpuVendor(0x10de)).toBe('nvidia');
    expect(parseGpuVendor('AMD Radeon RX 7900 XT')).toBe('amd');
    expect(parseGpuVendor('Apple M3 Max')).toBe('apple');

    const normalized = normalizeGpuList([
      { name: 'Microsoft Basic Render Driver', vendor: 'other', active: false, nvencIndex: null, source: 'os' },
      { name: 'NVIDIA GeForce RTX 4070', vendor: 'nvidia', active: true, nvencIndex: 0, source: 'nvidia-smi' },
      { name: 'NVIDIA GeForce RTX 4070', vendor: 'nvidia', active: false, nvencIndex: null, source: 'electron' },
    ]);
    expect(normalized).toHaveLength(1);
    expect(normalized[0]).toMatchObject({
      index: 0,
      name: 'NVIDIA GeForce RTX 4070',
      vendor: 'nvidia',
      nvencIndex: 0,
      active: true,
    });
  });

  it('recommande la configuration matérielle la plus rapide selon les GPU détectés', () => {
    const recWin = recommendHardwareSetup(ALL_WIN_HW, 'win32', SAMPLE_GPUS);
    expect(recWin.mode).toBe('nvenc');
    expect(recWin.gpu?.name).toBe('NVIDIA GeForce RTX 4080');

    expect(isHardwareModeAvailable('amf', ALL_WIN_HW, 'win32', SAMPLE_GPUS)).toBe(false);
    expect(isHardwareModeAvailable('nvenc', ALL_WIN_HW, 'win32', SAMPLE_GPUS)).toBe(true);
    expect(isHardwareModeAvailable('videotoolbox', ALL_WIN_HW, 'win32', SAMPLE_GPUS)).toBe(false);

    const recMac = recommendHardwareSetup(MAC_HW, 'darwin', [
      { index: 0, name: 'Apple M3 Pro', vendor: 'apple', nvencIndex: null, active: true, source: 'os' },
    ]);
    expect(recMac.mode).toBe('videotoolbox');
    expect(recMac.gpu?.vendor).toBe('apple');
  });

  it('gère le choix explicite 8-bit et 10-bit sur H.264, H.265 et AV1', () => {
    const item = makeMedia();

    const h264_10 = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        container: 'mp4',
        videoCodec: 'h264',
        videoBitDepth: 10,
        hardwareAccel: 'nvenc',
      },
      { applyScale: false, hasSeparateAudioInput: false, encoders: ALL_WIN_HW, platform: 'win32', gpus: SAMPLE_GPUS },
    );
    expect(h264_10).toContain('libx264');
    expect(h264_10).toContain('high10');
    expect(h264_10).toContain('yuv420p10le');

    const h265_10_nvenc = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        container: 'mp4',
        videoCodec: 'h265',
        videoBitDepth: 10,
        hardwareAccel: 'nvenc',
      },
      { applyScale: false, hasSeparateAudioInput: false, encoders: ALL_WIN_HW, platform: 'win32', gpus: SAMPLE_GPUS },
    );
    expect(h265_10_nvenc).toContain('hevc_nvenc');
    expect(h265_10_nvenc).toContain('main10');
    expect(h265_10_nvenc).toContain('p010le');

    const av1_8 = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        container: 'mp4',
        videoCodec: 'av1',
        videoBitDepth: 8,
        hardwareAccel: 'none',
      },
      { applyScale: false, hasSeparateAudioInput: false, encoders: NO_HW, platform: 'win32', gpus: [] },
    );
    expect(av1_8).toContain('libsvtav1');
    expect(av1_8).toContain('yuv420p');

    const av1_10 = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        container: 'mp4',
        videoCodec: 'av1',
        videoBitDepth: 10,
        hardwareAccel: 'none',
      },
      { applyScale: false, hasSeparateAudioInput: false, encoders: NO_HW, platform: 'win32', gpus: [] },
    );
    expect(av1_10).toContain('libsvtav1');
    expect(av1_10).toContain('yuv420p10le');
  });

  it('vérifie la compatibilité AV1 .mp4, les filtres d’amélioration d’image et le repli logiciel', () => {
    const item = makeMedia();
    const badAv1 = evaluateCompatibility(
      { ...DEFAULT_EXPORT_CONFIG, videoCodec: 'av1', container: 'mov' },
      [item],
    );
    expect(badAv1.some((n) => n.code === 'av1_requires_mp4')).toBe(true);

    expect(
      buildVideoFilterChain(
        item,
        { scaleFactor: 2, aiSharpness: 0, aiNoiseReduction: 0 },
        true,
      ),
    ).toBe('scale=1280:720:flags=lanczos+accurate_rnd+full_chroma_int');
    expect(
      buildVideoFilterChain(
        item,
        { scaleFactor: 2, aiSharpness: 0.3, aiNoiseReduction: 0.2 },
        true,
      ),
    ).toContain('deblock=filter=weak');
    expect(
      buildVideoFilterChain(
        item,
        { scaleFactor: 2, aiSharpness: 0.6, aiNoiseReduction: 0.6 },
        true,
      ),
    ).toContain('hqdn3d=');
    expect(
      buildVideoFilterChain(
        item,
        { scaleFactor: 1, aiSharpness: 0, aiNoiseReduction: 0 },
        false,
      ),
    ).toBeNull();

    const fallbackArgs = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        container: 'mp4',
        videoCodec: 'av1',
        videoBitDepth: 8,
        hardwareAccel: 'nvenc',
      },
      {
        applyScale: true,
        hasSeparateAudioInput: false,
        encoders: ALL_WIN_HW,
        platform: 'win32',
        gpus: SAMPLE_GPUS,
        forceSoftware: true,
      },
    );
    expect(fallbackArgs).toContain('libsvtav1');
    expect(fallbackArgs).not.toContain('av1_nvenc');
  });

  it('gère le changement de cadence FPS (standard, optique, DNxHD et suffixe)', () => {
    const item = makeMedia({ width: 1920, height: 1080, fps: 30 });

    const ntscArgs = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        container: 'mp4',
        videoCodec: 'h264',
        videoBitDepth: 8,
        targetFps: '29.97',
        fpsMode: 'standard',
        hardwareAccel: 'none',
      },
      { applyScale: false, hasSeparateAudioInput: false, encoders: NO_HW, platform: 'win32', gpus: [] },
    );
    const rIdx = ntscArgs.indexOf('-r');
    expect(rIdx).toBeGreaterThan(-1);
    expect(ntscArgs[rIdx + 1]).toBe('30000/1001');

    const opticalChain = buildVideoFilterChain(
      item,
      {
        scaleFactor: 1,
        aiSharpness: 0,
        aiNoiseReduction: 0,
        targetFps: '50',
        fpsMode: 'optical_flow',
      },
      false,
    );
    expect(opticalChain).toContain('minterpolate=fps=50:');

    const dnxhdPalArgs = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mov',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        scaleFactor: 1,
        container: 'mov',
        videoCodec: 'dnxhd',
        videoProfile: '185',
        targetFps: '25',
        fpsMode: 'standard',
      },
      { applyScale: false, hasSeparateAudioInput: false, encoders: NO_HW, platform: 'win32', gpus: [] },
    );
    expect(dnxhdPalArgs).toContain('185M');

    const outName = formatOutputFileName(
      'clip.mp4',
      {
        ...DEFAULT_EXPORT_CONFIG,
        targetFps: '59.94',
        fileSuffixTemplate: '_{height}p_{fps}fps',
      },
      { width: 1920, height: 1080, fps: 25 },
    );
    expect(outName).toBe('clip_2160p_59.94fps.mov');
  });

  it('construit la chaîne de filtres avec les curseurs Netteté et Réduction de bruit', () => {
    const item = makeMedia({ width: 1280, height: 720, fps: 25 });

    expect(
      buildVideoFilterChain(
        item,
        {
          scaleFactor: 2,
          aiSharpness: 0,
          aiNoiseReduction: 0,
        },
        true,
      ),
    ).toBe('scale=2560:1440:flags=lanczos+accurate_rnd+full_chroma_int');

    const enhanced = buildVideoFilterChain(
      item,
      {
        scaleFactor: 2,
        aiSharpness: 0.5,
        aiNoiseReduction: 0.5,
      },
      true,
    );
    expect(enhanced).toContain('deblock=filter=strong');
    expect(enhanced).toContain('hqdn3d=');
    expect(enhanced).toContain('cas=strength=0.45');
  });

  it('préserve l’ordre DXGI Windows (Intel GPU 0, AMD GPU 1) et cible le GPU dédié', () => {
    const dxgiGpus = normalizeGpuList([
      {
        name: 'Intel(R) Iris(R) Xe Graphics',
        vendor: 'intel',
        active: true,
        nvencIndex: null,
        explicitIndex: 0,
        dxgiIndex: 0,
        vulkanIndex: 1,
        vramMb: 128,
        luid: '0X00000000_0X00011DC9',
        isDiscrete: false,
        source: 'dxgi',
      },
      {
        name: 'AMD Radeon RX 6900 XT',
        vendor: 'amd',
        active: false,
        nvencIndex: null,
        explicitIndex: 1,
        dxgiIndex: 1,
        vulkanIndex: 0,
        vramMb: 16338,
        luid: '0X00000000_0X0001223D',
        isDiscrete: true,
        source: 'dxgi',
      },
    ]);

    expect(dxgiGpus[0].index).toBe(0);
    expect(dxgiGpus[0].vendor).toBe('intel');
    expect(dxgiGpus[1].index).toBe(1);
    expect(dxgiGpus[1].vendor).toBe('amd');

    expect(pickFastestGpu(dxgiGpus)?.index).toBe(1);
    expect(
      resolveTargetGpu({ hardwareAccel: 'auto', gpuIndex: 'auto' }, dxgiGpus)?.index,
    ).toBe(1);

    const rec = recommendHardwareSetup(ALL_WIN_HW, 'win32', dxgiGpus);
    expect(rec.mode).toBe('amf');
    expect(rec.gpu?.index).toBe(1);

    const item = makeMedia();
    const amfArgs = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        container: 'mp4',
        videoCodec: 'h265',
        videoBitDepth: 8,
        hardwareAccel: 'auto',
        gpuIndex: 'auto',
      },
      {
        applyScale: false,
        hasSeparateAudioInput: false,
        encoders: ALL_WIN_HW,
        platform: 'win32',
        gpus: dxgiGpus,
      },
    );
    const hwDevIdx = amfArgs.indexOf('-init_hw_device');
    expect(hwDevIdx).toBeGreaterThan(-1);
    expect(amfArgs[hwDevIdx + 1]).toBe('d3d11va=gpu:1');
    expect(amfArgs).toContain('hevc_amf');

    const qsvArgs = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        container: 'mp4',
        videoCodec: 'h264',
        videoBitDepth: 8,
        hardwareAccel: 'qsv',
        gpuIndex: 0,
      },
      {
        applyScale: false,
        hasSeparateAudioInput: false,
        encoders: ALL_WIN_HW,
        platform: 'win32',
        gpus: dxgiGpus,
      },
    );
    const qsvHwIdx = qsvArgs.indexOf('-init_hw_device');
    expect(qsvHwIdx).toBeGreaterThan(-1);
    expect(qsvArgs[qsvHwIdx + 1]).toBe('d3d11va=gpu:0');
    expect(qsvArgs).toContain('h264_qsv');

    const v2xArgs = buildVideo2xArgs(
      item.filePath,
      'tmp.mkv',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        scaleFactor: 2,
        upscaleEngine: 'video2x',
        gpuIndex: 1,
      },
      dxgiGpus,
    );
    const gIdx = v2xArgs.indexOf('-g');
    expect(gIdx).toBeGreaterThan(-1);
    expect(v2xArgs[gIdx + 1]).toBe('0'); // vulkanIndex du GPU 1
  });

  it('déporte le redimensionnement et la conversion colorimétrique sur GPU (AMF, CUDA, QSV) avec repli logiciel propre', () => {
    const dxgiGpus = normalizeGpuList([
      {
        name: 'Intel(R) Iris(R) Xe Graphics',
        vendor: 'intel',
        active: true,
        nvencIndex: null,
        explicitIndex: 0,
        dxgiIndex: 0,
        isDiscrete: false,
        source: 'dxgi',
      },
      {
        name: 'AMD Radeon RX 6900 XT',
        vendor: 'amd',
        active: false,
        nvencIndex: null,
        explicitIndex: 1,
        dxgiIndex: 1,
        isDiscrete: true,
        source: 'dxgi',
      },
    ]);
    const hwWithFilters: HardwareEncodersStatus = {
      ...ALL_WIN_HW,
      vppAmf: true,
      scaleCuda: true,
      scaleQsv: true,
    };

    const dxvItem = makeMedia({
      width: 640,
      height: 480,
      videoCodec: 'DXV',
      videoCodecRaw: 'dxv',
      pixFmt: 'rgba',
      hasAlpha: true,
      bitDepth: 8,
    });

    // 1) DXV rgba 640x480 -> x4 H.265 10-bit AMD AMF (zéro-copie VRAM)
    const amfDxvArgs = buildFfmpegArgs(
      dxvItem.filePath,
      null,
      'out.mov',
      dxvItem,
      {
        ...DEFAULT_EXPORT_CONFIG,
        scaleFactor: 4,
        container: 'mov',
        videoCodec: 'h265',
        videoBitDepth: 10,
        hardwareAccel: 'auto',
        gpuIndex: 'auto',
      },
      {
        applyScale: true,
        hasSeparateAudioInput: false,
        encoders: hwWithFilters,
        platform: 'win32',
        gpus: dxgiGpus,
      },
    );
    expect(amfDxvArgs).toContain('d3d11va=gpu:1');
    expect(amfDxvArgs).toContain('amf=amf@gpu');
    expect(amfDxvArgs).toContain('-filter_hw_device');
    expect(amfDxvArgs).toContain('amf');
    expect(amfDxvArgs).toContain('-hwaccel');
    expect(amfDxvArgs).toContain('d3d11va');
    const vfIdx = amfDxvArgs.indexOf('-vf');
    expect(vfIdx).toBeGreaterThan(-1);
    expect(amfDxvArgs[vfIdx + 1]).toBe(
      'format=bgra,hwupload,vpp_amf=w=2560:h=1920:format=p010le:scale_type=bicubic',
    );
    expect(amfDxvArgs).toContain('hevc_amf');
    expect(amfDxvArgs).not.toContain('-pix_fmt');

    // 2) NVIDIA NVENC x2 -> scale_cuda + h264_nvenc sans -pix_fmt
    const item = makeMedia({ width: 640, height: 360 });
    const nvencScaleArgs = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        scaleFactor: 2,
        container: 'mp4',
        videoCodec: 'h264',
        videoBitDepth: 8,
        hardwareAccel: 'nvenc',
        gpuIndex: 1,
      },
      {
        applyScale: true,
        hasSeparateAudioInput: false,
        encoders: hwWithFilters,
        platform: 'win32',
        gpus: SAMPLE_GPUS,
      },
    );
    const nvVfIdx = nvencScaleArgs.indexOf('-vf');
    expect(nvencScaleArgs[nvVfIdx + 1]).toBe(
      'format=nv12,hwupload_cuda,scale_cuda=w=1280:h=720:format=nv12:interp_algo=lanczos',
    );
    expect(nvencScaleArgs).toContain('h264_nvenc');
    expect(nvencScaleArgs).not.toContain('-pix_fmt');

    // 3) Intel QSV x2 -> scale_qsv + h264_qsv sans -pix_fmt
    const qsvScaleArgs = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mp4',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        scaleFactor: 2,
        container: 'mp4',
        videoCodec: 'h264',
        videoBitDepth: 8,
        hardwareAccel: 'qsv',
        gpuIndex: 0,
      },
      {
        applyScale: true,
        hasSeparateAudioInput: false,
        encoders: hwWithFilters,
        platform: 'win32',
        gpus: dxgiGpus,
      },
    );
    const qsvVfIdx = qsvScaleArgs.indexOf('-vf');
    expect(qsvScaleArgs[qsvVfIdx + 1]).toBe(
      'format=nv12,hwupload=extra_hw_frames=64,scale_qsv=w=1280:h=720:format=nv12:mode=hq',
    );
    expect(qsvScaleArgs).toContain('h264_qsv');
    expect(qsvScaleArgs).not.toContain('-pix_fmt');

    // 4) ProRes 422 HQ x2 sur GPU AMD -> vpp_amf + hwdownload puis prores_ks
    const proresGpuArgs = buildFfmpegArgs(
      item.filePath,
      null,
      'out.mov',
      item,
      {
        ...DEFAULT_EXPORT_CONFIG,
        scaleFactor: 2,
        container: 'mov',
        videoCodec: 'prores',
        videoProfile: 'hq',
        hardwareAccel: 'auto',
        gpuIndex: 'auto',
      },
      {
        applyScale: true,
        hasSeparateAudioInput: false,
        encoders: hwWithFilters,
        platform: 'win32',
        gpus: dxgiGpus,
      },
    );
    const prVfIdx = proresGpuArgs.indexOf('-vf');
    expect(proresGpuArgs[prVfIdx + 1]).toBe(
      'format=nv12,hwupload,vpp_amf=w=1280:h=720:format=bgra:scale_type=bicubic,hwdownload,format=bgra',
    );
    expect(proresGpuArgs).toContain('prores_ks');

    // 5) ProRes 4444 avec couche alpha -> reste sur scale CPU pour préserver l'alpha
    const prores4444AlphaArgs = buildFfmpegArgs(
      dxvItem.filePath,
      null,
      'out.mov',
      dxvItem,
      {
        ...DEFAULT_EXPORT_CONFIG,
        scaleFactor: 2,
        container: 'mov',
        videoCodec: 'prores',
        videoProfile: '4444',
        hardwareAccel: 'auto',
        gpuIndex: 'auto',
      },
      {
        applyScale: true,
        hasSeparateAudioInput: false,
        encoders: hwWithFilters,
        platform: 'win32',
        gpus: dxgiGpus,
      },
    );
    const pr4VfIdx = prores4444AlphaArgs.indexOf('-vf');
    expect(prores4444AlphaArgs[pr4VfIdx + 1]).toContain('scale=1280:960:flags=lanczos');
    expect(prores4444AlphaArgs).not.toContain('vpp_amf');

    // 6) disableGpuFilters: true -> revient sur scale CPU tout en conservant hevc_amf + -pix_fmt p010le
    const noGpuFilterArgs = buildFfmpegArgs(
      dxvItem.filePath,
      null,
      'out.mov',
      dxvItem,
      {
        ...DEFAULT_EXPORT_CONFIG,
        scaleFactor: 4,
        container: 'mov',
        videoCodec: 'h265',
        videoBitDepth: 10,
        hardwareAccel: 'auto',
        gpuIndex: 'auto',
      },
      {
        applyScale: true,
        hasSeparateAudioInput: false,
        encoders: hwWithFilters,
        platform: 'win32',
        gpus: dxgiGpus,
        disableGpuFilters: true,
      },
    );
    const ngVfIdx = noGpuFilterArgs.indexOf('-vf');
    expect(noGpuFilterArgs[ngVfIdx + 1]).toContain('scale=2560:1920:flags=lanczos');
    expect(noGpuFilterArgs).toContain('hevc_amf');
    expect(noGpuFilterArgs).toContain('-pix_fmt');
    expect(noGpuFilterArgs).toContain('p010le');

    // 7) targetFps: 'source' -> conserve exactement les FPS d'origine (pas de -r ni minterpolate)
    const keepFpsArgs = buildFfmpegArgs(
      dxvItem.filePath,
      null,
      'out.mov',
      dxvItem,
      {
        ...DEFAULT_EXPORT_CONFIG,
        targetFps: 'source',
        fpsMode: 'optical_flow',
        container: 'mov',
        videoCodec: 'h265',
        videoBitDepth: 10,
      },
      {
        applyScale: false,
        hasSeparateAudioInput: false,
        encoders: NO_HW,
        platform: 'win32',
        gpus: [],
      },
    );
    expect(keepFpsArgs).not.toContain('-r');
    expect(keepFpsArgs.join(' ')).not.toContain('minterpolate');
  });
});
