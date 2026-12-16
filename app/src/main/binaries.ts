import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  AppLanguage,
  AppSettings,
  BinaryInfo,
  BinaryStatus,
  GpuDevice,
  GpuVendor,
  HardwareAccelMode,
  HardwareEncodersStatus,
} from '../shared/types';
import { DEFAULT_EXPORT_CONFIG } from '../shared/types';

const execFileAsync = promisify(execFile);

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

function getSettingsPath(): string {
  return path.join(getUserDataDir(), 'settings.json');
}

const VALID_HW_MODES: HardwareAccelMode[] = [
  'auto',
  'none',
  'nvenc',
  'amf',
  'qsv',
  'mf',
  'videotoolbox',
];

const VALID_LANGUAGES: AppLanguage[] = ['fr', 'en', 'es', 'de'];

export function loadSettings(): AppSettings {
  const settingsPath = getSettingsPath();
  try {
    if (fs.existsSync(settingsPath)) {
      const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')) as Partial<AppSettings>;
      const language: AppLanguage =
        parsed.language && VALID_LANGUAGES.includes(parsed.language)
          ? parsed.language
          : 'fr';
      const termsAccepted = parsed.termsAccepted === true;
      const hardwareAccel: HardwareAccelMode =
        parsed.hardwareAccel && VALID_HW_MODES.includes(parsed.hardwareAccel)
          ? parsed.hardwareAccel
          : 'auto';
      const rawVersion = parsed.settingsVersion ?? 1;
      const gpuIndex: number | 'auto' =
        rawVersion < 3
          ? 'auto'
          : typeof parsed.gpuIndex === 'number' &&
              Number.isInteger(parsed.gpuIndex) &&
              parsed.gpuIndex >= 0
            ? parsed.gpuIndex
            : 'auto';
      const rawLast = parsed.lastExportConfig;
      const inferredBitDepth =
        rawLast?.videoBitDepth === 8 || rawLast?.videoBitDepth === 10
          ? rawLast.videoBitDepth
          : rawLast?.videoCodec === 'prores' || !rawLast
            ? 10
            : 8;
      const shouldMigrateSuffix =
        rawVersion < 2 &&
        rawLast?.fileSuffixTemplate === '_x{scale}_{codec}';
      const lastConfig = rawLast
        ? {
            ...DEFAULT_EXPORT_CONFIG,
            ...rawLast,
            aiModelPreset: rawLast.aiModelPreset ?? 'none',
            customOnnxPath: rawLast.customOnnxPath ?? DEFAULT_EXPORT_CONFIG.customOnnxPath,
            aiSharpness:
              typeof rawLast.aiSharpness === 'number'
                ? rawLast.aiSharpness
                : DEFAULT_EXPORT_CONFIG.aiSharpness,
            aiNoiseReduction:
              typeof rawLast.aiNoiseReduction === 'number'
                ? rawLast.aiNoiseReduction
                : DEFAULT_EXPORT_CONFIG.aiNoiseReduction,
            targetFps: rawLast.targetFps ?? DEFAULT_EXPORT_CONFIG.targetFps,
            fpsMode: rawLast.fpsMode ?? DEFAULT_EXPORT_CONFIG.fpsMode,
            fileSuffixTemplate: shouldMigrateSuffix
              ? DEFAULT_EXPORT_CONFIG.fileSuffixTemplate
              : rawLast.fileSuffixTemplate || DEFAULT_EXPORT_CONFIG.fileSuffixTemplate,
            videoBitDepth: inferredBitDepth,
            hardwareAccel,
            gpuIndex,
          }
        : { ...DEFAULT_EXPORT_CONFIG, hardwareAccel, gpuIndex };
      return {
        settingsVersion: 3,
        language,
        termsAccepted,
        ffmpegPath: parsed.ffmpegPath ?? '',
        ffprobePath: parsed.ffprobePath ?? '',
        video2xPath: parsed.video2xPath ?? '',
        hardwareAccel,
        gpuIndex,
        lastExportConfig: lastConfig,
      };
    }
  } catch {
    // Ignorer un fichier corrompu et revenir aux valeurs par défaut.
  }
  return {
    settingsVersion: 3,
    language: 'fr',
    termsAccepted: false,
    ffmpegPath: '',
    ffprobePath: '',
    video2xPath: '',
    hardwareAccel: 'auto',
    gpuIndex: 'auto',
    lastExportConfig: DEFAULT_EXPORT_CONFIG,
  };
}

export function saveSettings(next: AppSettings): AppSettings {
  const settingsPath = getSettingsPath();
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  const payload: AppSettings = { ...next, settingsVersion: 3 };
  fs.writeFileSync(settingsPath, JSON.stringify(payload, null, 2), 'utf-8');
  return payload;
}

async function findInPath(executableName: string): Promise<string | null> {
  const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
  try {
    const { stdout } = await execFileAsync(cmd, [executableName], {
      timeout: 4000,
      windowsHide: true,
    });
    const firstLine = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0 && fs.existsSync(line));
    return firstLine ?? null;
  } catch {
    return null;
  }
}

function searchWingetPackages(exeName: string): string | null {
  if (process.platform !== 'win32') return null;
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return null;
  const packagesRoot = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
  if (!fs.existsSync(packagesRoot)) return null;

  try {
    const pkgDirs = fs.readdirSync(packagesRoot, { withFileTypes: true });
    for (const pkg of pkgDirs) {
      if (!pkg.isDirectory()) continue;
      if (!pkg.name.toLowerCase().includes('ffmpeg')) continue;
      const pkgPath = path.join(packagesRoot, pkg.name);
      const subEntries = fs.readdirSync(pkgPath, { withFileTypes: true });
      for (const sub of subEntries) {
        if (!sub.isDirectory()) continue;
        const binCandidate = path.join(pkgPath, sub.name, 'bin', exeName);
        if (fs.existsSync(binCandidate)) return binCandidate;
      }
    }
  } catch {
    // Ignorer erreurs d'accès.
  }
  return null;
}

function getCommonBinaryPaths(kind: 'ffmpeg' | 'ffprobe' | 'video2x'): string[] {
  const isWin = process.platform === 'win32';
  const exeName =
    kind === 'video2x'
      ? isWin
        ? 'video2x.exe'
        : 'video2x'
      : isWin
        ? `${kind}.exe`
        : kind;

  // Ressources embarquées dans l'application (packagée ou dev local).
  const bundledCandidates: string[] = [];
  const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resPath) {
    bundledCandidates.push(path.join(resPath, 'bin', process.platform, exeName));
    bundledCandidates.push(path.join(resPath, 'bin', exeName));
  }
  bundledCandidates.push(
    path.resolve(__dirname, '../../resources/bin', process.platform, exeName),
    path.resolve(__dirname, '../../resources/bin', exeName),
  );

  if (kind === 'ffmpeg' || kind === 'ffprobe') {
    const exe = exeName;
    if (isWin) {
      const localAppData = process.env.LOCALAPPDATA ?? '';
      const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files';
      const candidates = [
        ...bundledCandidates,
        path.join('C:\\ffmpeg\\bin', exe),
        path.join(programFiles, 'ffmpeg', 'bin', exe),
        path.join(localAppData, 'Programs', 'Video2X', exe),
        path.join(programFiles, 'Video2X', exe),
      ];
      const wingetHit = searchWingetPackages(exe);
      if (wingetHit) candidates.splice(bundledCandidates.length, 0, wingetHit);
      return candidates;
    }
    return [
      ...bundledCandidates,
      path.join('/opt/homebrew/bin', exe),
      path.join('/usr/local/bin', exe),
      path.join('/usr/bin', exe),
      path.join('/Applications/Video2X.app/Contents/MacOS', exe),
    ];
  }

  if (isWin) {
    const localAppData = process.env.LOCALAPPDATA ?? '';
    const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files';
    const programFilesX86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
    return [
      ...bundledCandidates,
      path.join(localAppData, 'Programs', 'Video2X', 'video2x.exe'),
      path.join(localAppData, 'Programs', 'video2x', 'video2x.exe'),
      path.join(programFiles, 'Video2X', 'video2x.exe'),
      path.join(programFilesX86, 'Video2X', 'video2x.exe'),
    ];
  }
  return [
    ...bundledCandidates,
    '/opt/homebrew/bin/video2x',
    '/usr/local/bin/video2x',
    '/Applications/Video2X.app/Contents/MacOS/video2x',
  ];
}

async function readBinaryVersion(
  binaryPath: string,
  args: string[],
): Promise<string | null> {
  try {
    const { stdout, stderr } = await execFileAsync(binaryPath, args, {
      timeout: 5000,
      windowsHide: true,
    });
    const combined = `${stdout}\n${stderr}`.trim();
    const firstLine = combined.split(/\r?\n/).find((l) => l.trim().length > 0);
    if (!firstLine) return null;
    const match = firstLine.match(/(?:version\s+|v)(\d+[\w.-]*)/i);
    return match ? match[1] : firstLine.slice(0, 48);
  } catch {
    return null;
  }
}

async function resolveBinary(
  kind: 'ffmpeg' | 'ffprobe' | 'video2x',
  customPath: string,
): Promise<BinaryInfo> {
  if (customPath && fs.existsSync(customPath)) {
    const version = await readBinaryVersion(
      customPath,
      kind === 'video2x' ? ['--version'] : ['-version'],
    );
    return { found: true, path: customPath, version, source: 'custom' };
  }

  const execName = process.platform === 'win32' ? `${kind}.exe` : kind;
  const pathHit = await findInPath(execName);
  if (pathHit) {
    const version = await readBinaryVersion(
      pathHit,
      kind === 'video2x' ? ['--version'] : ['-version'],
    );
    return { found: true, path: pathHit, version, source: 'path' };
  }

  for (const candidate of getCommonBinaryPaths(kind)) {
    if (candidate && fs.existsSync(candidate)) {
      const version = await readBinaryVersion(
        candidate,
        kind === 'video2x' ? ['--version'] : ['-version'],
      );
      return { found: true, path: candidate, version, source: 'common' };
    }
  }

  return { found: false, path: null, version: null, source: 'missing' };
}

async function detectEncoders(ffmpegPath: string | null): Promise<HardwareEncodersStatus> {
  const empty: HardwareEncodersStatus = {
    proresKs: false,
    dnxhd: false,
    libx264: false,
    libx265: false,
    libsvtav1: false,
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
    vppAmf: false,
    scaleCuda: false,
    scaleQsv: false,
  };
  if (!ffmpegPath) return empty;

  try {
    const [{ stdout }, { stdout: filtersStdout }] = await Promise.all([
      execFileAsync(ffmpegPath, ['-hide_banner', '-encoders'], {
        timeout: 5000,
        windowsHide: true,
      }),
      execFileAsync(ffmpegPath, ['-hide_banner', '-filters'], {
        timeout: 5000,
        windowsHide: true,
      }).catch(() => ({ stdout: '' })),
    ]);
    return {
      proresKs: /\bprores_ks\b/.test(stdout),
      dnxhd: /\bdnxhd\b/.test(stdout),
      libx264: /\blibx264\b/.test(stdout),
      libx265: /\blibx265\b/.test(stdout),
      libsvtav1: /\blibsvtav1\b/.test(stdout),
      nvencH264: /\bh264_nvenc\b/.test(stdout),
      nvencHevc: /\bhevc_nvenc\b/.test(stdout),
      nvencAv1: /\bav1_nvenc\b/.test(stdout),
      amfH264: /\bh264_amf\b/.test(stdout),
      amfHevc: /\bhevc_amf\b/.test(stdout),
      amfAv1: /\bav1_amf\b/.test(stdout),
      qsvH264: /\bh264_qsv\b/.test(stdout),
      qsvHevc: /\bhevc_qsv\b/.test(stdout),
      qsvAv1: /\bav1_qsv\b/.test(stdout),
      mfH264: /\bh264_mf\b/.test(stdout),
      mfHevc: /\bhevc_mf\b/.test(stdout),
      videotoolboxH264: /\bh264_videotoolbox\b/.test(stdout),
      videotoolboxHevc: /\bhevc_videotoolbox\b/.test(stdout),
      videotoolboxProres: /\bprores_videotoolbox\b/.test(stdout),
      vppAmf: /\bvpp_amf\b/.test(filtersStdout),
      scaleCuda: /\bscale_cuda\b/.test(filtersStdout),
      scaleQsv: /\bscale_qsv\b/.test(filtersStdout),
    };
  } catch {
    return empty;
  }
}

export function parseGpuVendor(nameOrVendorId: string | number): GpuVendor {
  if (typeof nameOrVendorId === 'number') {
    if (nameOrVendorId === 0x10de) return 'nvidia';
    if (nameOrVendorId === 0x1002) return 'amd';
    if (nameOrVendorId === 0x8086) return 'intel';
    if (nameOrVendorId === 0x106b) return 'apple';
    return 'other';
  }
  const s = nameOrVendorId.toLowerCase();
  if (/nvidia|geforce|rtx|gtx|quadro|tesla|0x10de/.test(s)) return 'nvidia';
  if (/amd|radeon|advanced micro devices|0x1002/.test(s)) return 'amd';
  if (/intel|uhd|iris|arc|0x8086/.test(s)) return 'intel';
  if (/apple|m1|m2|m3|m4|0x106b/.test(s)) return 'apple';
  return 'other';
}

export interface RawGpuCandidate {
  name: string;
  vendor: GpuVendor;
  active: boolean;
  nvencIndex: number | null;
  explicitIndex?: number;
  dxgiIndex?: number | null;
  vulkanIndex?: number | null;
  vramMb?: number | null;
  luid?: string | null;
  isDiscrete?: boolean;
  source: GpuDevice['source'];
}

function normalizeGpuNameKey(name: string): string {
  return name.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function normalizeGpuList(candidates: RawGpuCandidate[]): GpuDevice[] {
  const cleaned = candidates
    .map((c) => ({ ...c, name: c.name.trim() }))
    .filter((c) => c.name.length > 0);

  const nonVirtual = cleaned.filter(
    (c) => !/microsoft basic render|remote display|vnc|virtual/i.test(c.name),
  );
  const pool = nonVirtual.length > 0 ? nonVirtual : cleaned;

  const byKey = new Map<string, RawGpuCandidate>();
  for (const item of pool) {
    const key = item.luid
      ? `luid:${item.luid.toUpperCase()}`
      : `name:${normalizeGpuNameKey(item.name)}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, item);
    } else {
      byKey.set(key, {
        ...existing,
        active: existing.active || item.active,
        nvencIndex: existing.nvencIndex ?? item.nvencIndex,
        explicitIndex: existing.explicitIndex ?? item.explicitIndex,
        dxgiIndex: existing.dxgiIndex ?? item.dxgiIndex,
        vulkanIndex: existing.vulkanIndex ?? item.vulkanIndex,
        vramMb: existing.vramMb ?? item.vramMb,
        luid: existing.luid ?? item.luid,
        isDiscrete: existing.isDiscrete ?? item.isDiscrete,
        vendor: existing.vendor !== 'other' ? existing.vendor : item.vendor,
      });
    }
  }

  let nextNvenc = 0;
  return Array.from(byKey.values()).map((item, idx) => {
    let nvencIndex = item.nvencIndex;
    if (item.vendor === 'nvidia' && nvencIndex === null) {
      nvencIndex = nextNvenc;
      nextNvenc += 1;
    } else if (nvencIndex !== null) {
      nextNvenc = Math.max(nextNvenc, nvencIndex + 1);
    }
    const device: GpuDevice = {
      index: item.explicitIndex ?? idx,
      name: item.name,
      vendor: item.vendor,
      nvencIndex,
      active: item.active,
      source: item.source,
    };
    if (item.dxgiIndex !== undefined) device.dxgiIndex = item.dxgiIndex;
    if (item.vulkanIndex !== undefined) device.vulkanIndex = item.vulkanIndex;
    if (item.vramMb !== undefined) device.vramMb = item.vramMb;
    if (item.luid !== undefined) device.luid = item.luid;
    if (item.isDiscrete !== undefined) device.isDiscrete = item.isDiscrete;
    return device;
  });
}

function encodePowerShellUtf16(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64');
}

const DXGI_ENUM_PS_SCRIPT = `
$code = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class AvxDxgiEnum {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct LUID { public uint LowPart; public int HighPart; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DXGI_ADAPTER_DESC1 {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string Description;
        public uint VendorId;
        public uint DeviceId;
        public uint SubSysId;
        public uint Revision;
        public UIntPtr DedicatedVideoMemory;
        public UIntPtr DedicatedSystemMemory;
        public UIntPtr SharedSystemMemory;
        public LUID AdapterLuid;
        public uint Flags;
    }

    [ComImport, Guid("770aae78-f26f-4dba-a829-253c83d1b387"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDXGIFactory1 {
        [PreserveSig] int SetPrivateData();
        [PreserveSig] int SetPrivateDataInterface();
        [PreserveSig] int GetPrivateData();
        [PreserveSig] int GetParent();
        [PreserveSig] int EnumAdapters();
        [PreserveSig] int MakeWindowAssociation();
        [PreserveSig] int GetWindowAssociation();
        [PreserveSig] int CreateSwapChain();
        [PreserveSig] int CreateSoftwareAdapter();
        [PreserveSig] int EnumAdapters1(uint adapter, out IDXGIAdapter1 ppAdapter);
        [PreserveSig] int IsCurrent();
    }

    [ComImport, Guid("29038f61-3839-4626-91fd-086879011a05"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDXGIAdapter1 {
        [PreserveSig] int SetPrivateData();
        [PreserveSig] int SetPrivateDataInterface();
        [PreserveSig] int GetPrivateData();
        [PreserveSig] int GetParent();
        [PreserveSig] int EnumOutputs();
        [PreserveSig] int GetDesc();
        [PreserveSig] int CheckInterfaceSupport();
        [PreserveSig] int GetDesc1(out DXGI_ADAPTER_DESC1 pDesc);
    }

    [DllImport("dxgi.dll")]
    static extern int CreateDXGIFactory1(ref Guid riid, out IDXGIFactory1 ppFactory);

    public static List<object> List() {
        var res = new List<object>();
        Guid g = new Guid("770aae78-f26f-4dba-a829-253c83d1b387");
        IDXGIFactory1 factory;
        int hr = CreateDXGIFactory1(ref g, out factory);
        if (hr != 0 || factory == null) return res;
        uint i = 0;
        while (true) {
            IDXGIAdapter1 adapter;
            hr = factory.EnumAdapters1(i, out adapter);
            if (hr != 0 || adapter == null) break;
            DXGI_ADAPTER_DESC1 desc;
            adapter.GetDesc1(out desc);
            res.Add(new {
                Index = i,
                Description = desc.Description,
                VendorId = desc.VendorId,
                DedicatedVideoMemoryMB = Math.Round((double)desc.DedicatedVideoMemory.ToUInt64() / (1024.0 * 1024.0)),
                LuidHex = string.Format("0X{0:X8}_0X{1:X8}", (uint)desc.AdapterLuid.HighPart, desc.AdapterLuid.LowPart),
                Flags = desc.Flags
            });
            Marshal.ReleaseComObject(adapter);
            i++;
        }
        Marshal.ReleaseComObject(factory);
        return res;
    }
}
'@
Add-Type -TypeDefinition $code
[AvxDxgiEnum]::List() | ConvertTo-Json -Compress
`.trim();

interface DxgiAdapterRow {
  Index?: number;
  Description?: string;
  VendorId?: number;
  DedicatedVideoMemoryMB?: number;
  LuidHex?: string;
  Flags?: number;
}

async function detectDxgiGpus(): Promise<RawGpuCandidate[]> {
  if (process.platform !== 'win32') return [];
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        encodePowerShellUtf16(DXGI_ENUM_PS_SCRIPT),
      ],
      { timeout: 6000, windowsHide: true },
    );
    const trimmed = stdout.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed) as DxgiAdapterRow | DxgiAdapterRow[];
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    const out: RawGpuCandidate[] = [];

    for (const row of rows) {
      const flags = typeof row.Flags === 'number' ? row.Flags : 0;
      // DXGI_ADAPTER_FLAG_SOFTWARE = 2 (ex. Microsoft Basic Render Driver)
      if ((flags & 2) !== 0) continue;
      const name = (row.Description ?? '').trim();
      if (!name || /microsoft basic render/i.test(name)) continue;

      const dxgiIdx = typeof row.Index === 'number' ? row.Index : out.length;
      const vramMb =
        typeof row.DedicatedVideoMemoryMB === 'number' &&
        Number.isFinite(row.DedicatedVideoMemoryMB)
          ? Math.max(0, Math.round(row.DedicatedVideoMemoryMB))
          : null;
      const vendorFromId =
        typeof row.VendorId === 'number' && row.VendorId > 0
          ? parseGpuVendor(row.VendorId)
          : 'other';
      const vendor = vendorFromId !== 'other' ? vendorFromId : parseGpuVendor(name);
      const isDiscrete =
        (vramMb !== null && vramMb >= 1024) ||
        vendor === 'nvidia' ||
        (vendor === 'amd' && (vramMb === null || vramMb >= 512));

      out.push({
        name,
        vendor,
        active: dxgiIdx === 0,
        nvencIndex: null,
        explicitIndex: dxgiIdx,
        dxgiIndex: dxgiIdx,
        vramMb,
        luid: row.LuidHex ? row.LuidHex.toUpperCase() : null,
        isDiscrete,
        source: 'dxgi',
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function detectGpusFromElectron(): Promise<RawGpuCandidate[]> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as typeof import('electron');
    if (!electron?.app || !electron.app.isReady()) return [];
    const info = (await electron.app.getGPUInfo('complete')) as {
      gpuDevice?: Array<{
        vendorId?: number;
        vendorString?: string;
        deviceString?: string;
        description?: string;
        active?: boolean;
      }>;
    };
    const devices = info?.gpuDevice ?? [];
    return devices
      .map((d) => {
        const rawName = (d.deviceString || d.description || d.vendorString || '').trim();
        const vendor =
          typeof d.vendorId === 'number' && d.vendorId > 0
            ? parseGpuVendor(d.vendorId)
            : parseGpuVendor(rawName);
        return {
          name: rawName,
          vendor: vendor !== 'other' ? vendor : parseGpuVendor(rawName),
          active: Boolean(d.active),
          nvencIndex: null,
          source: 'electron' as const,
        };
      })
      .filter((d) => d.name.length > 0);
  } catch {
    return [];
  }
}

async function detectNvidiaSmiGpus(): Promise<RawGpuCandidate[]> {
  try {
    const { stdout } = await execFileAsync(
      'nvidia-smi',
      ['--query-gpu=index,name', '--format=csv,noheader'],
      { timeout: 3000, windowsHide: true },
    );
    const out: RawGpuCandidate[] = [];
    for (const line of stdout.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const comma = trimmed.indexOf(',');
      if (comma <= 0) continue;
      const idx = Number(trimmed.slice(0, comma).trim());
      const name = trimmed.slice(comma + 1).trim();
      if (name) {
        out.push({
          name,
          vendor: 'nvidia',
          active: idx === 0,
          nvencIndex: Number.isFinite(idx) ? idx : null,
          source: 'nvidia-smi',
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function detectOsFallbackGpus(): Promise<RawGpuCandidate[]> {
  if (process.platform === 'win32') {
    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          'Get-CimInstance Win32_VideoController | Select-Object Name,AdapterCompatibility | ConvertTo-Json -Compress',
        ],
        { timeout: 4000, windowsHide: true },
      );
      const parsed = JSON.parse(stdout.trim()) as
        | { Name?: string; AdapterCompatibility?: string }
        | Array<{ Name?: string; AdapterCompatibility?: string }>;
      const list = Array.isArray(parsed) ? parsed : [parsed];
      return list
        .filter((d) => Boolean(d?.Name))
        .map((d, i) => {
          const name = (d.Name ?? '').trim();
          const vendor = parseGpuVendor(`${name} ${d.AdapterCompatibility ?? ''}`);
          return {
            name,
            vendor,
            active: i === 0,
            nvencIndex: null,
            source: 'os' as const,
          };
        });
    } catch {
      return [];
    }
  }

  if (process.platform === 'darwin') {
    try {
      const { stdout } = await execFileAsync(
        'system_profiler',
        ['SPDisplaysDataType', '-json'],
        { timeout: 4000 },
      );
      const parsed = JSON.parse(stdout) as {
        SPDisplaysDataType?: Array<{
          sppci_model?: string;
          spdisplays_vendor?: string;
        }>;
      };
      return (parsed.SPDisplaysDataType ?? [])
        .filter((d) => Boolean(d.sppci_model))
        .map((d, i) => {
          const name = (d.sppci_model ?? '').trim();
          const vendor = parseGpuVendor(`${name} ${d.spdisplays_vendor ?? ''}`);
          return {
            name,
            vendor,
            active: i === 0,
            nvencIndex: null,
            source: 'os' as const,
          };
        });
    } catch {
      return [];
    }
  }
  return [];
}

async function detectVideo2xGpus(video2xPath: string | null): Promise<RawGpuCandidate[]> {
  if (!video2xPath) return [];
  try {
    const { stdout } = await execFileAsync(video2xPath, ['--list-gpus'], {
      timeout: 4000,
      windowsHide: true,
    });
    const out: RawGpuCandidate[] = [];
    for (const line of stdout.split(/\r?\n/)) {
      const match = line.trim().match(/^\[?(\d+)\]?[:.\s-]+(.+)$/);
      if (match) {
        const vulkanIdx = Number(match[1]);
        const name = match[2].trim();
        out.push({
          name,
          vendor: parseGpuVendor(name),
          active: match[1] === '0',
          nvencIndex: null,
          vulkanIndex: Number.isFinite(vulkanIdx) ? vulkanIdx : null,
          source: 'video2x',
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

function gpuNamesMatch(a: string, b: string): boolean {
  const na = normalizeGpuNameKey(a);
  const nb = normalizeGpuNameKey(b);
  return na === nb || na.includes(nb) || nb.includes(na);
}

let cachedGpus: GpuDevice[] | null = null;
let cachedGpusVideo2xPath: string | null = null;

export async function detectGpus(
  video2xPath: string | null,
  forceRefresh = false,
): Promise<GpuDevice[]> {
  if (!forceRefresh && cachedGpus !== null && cachedGpusVideo2xPath === video2xPath) {
    return cachedGpus;
  }

  let result: GpuDevice[];

  if (process.platform === 'win32') {
    const [dxgiGpus, nvidiaGpus, v2xGpus] = await Promise.all([
      detectDxgiGpus(),
      detectNvidiaSmiGpus(),
      detectVideo2xGpus(video2xPath),
    ]);

    if (dxgiGpus.length > 0) {
      const usedNvenc = new Set<number>();
      const usedVulkan = new Set<number>();
      const enriched = dxgiGpus.map((gpu) => {
        let nvencIndex = gpu.nvencIndex;
        if (gpu.vendor === 'nvidia') {
          const nvIdx = nvidiaGpus.findIndex(
            (n, idx) => !usedNvenc.has(idx) && gpuNamesMatch(gpu.name, n.name),
          );
          if (nvIdx !== -1) {
            usedNvenc.add(nvIdx);
            nvencIndex = nvidiaGpus[nvIdx].nvencIndex;
          }
        }
        let vulkanIndex = gpu.vulkanIndex ?? null;
        const vkIdx = v2xGpus.findIndex(
          (v, idx) => !usedVulkan.has(idx) && gpuNamesMatch(gpu.name, v.name),
        );
        if (vkIdx !== -1) {
          usedVulkan.add(vkIdx);
          vulkanIndex = v2xGpus[vkIdx].vulkanIndex ?? null;
        }
        return {
          ...gpu,
          nvencIndex,
          vulkanIndex,
        };
      });
      result = normalizeGpuList(enriched);
    } else {
      const electronGpus = await detectGpusFromElectron();
      let combined = [...electronGpus, ...nvidiaGpus, ...v2xGpus];
      if (combined.length === 0) {
        combined = await detectOsFallbackGpus();
      }
      result = normalizeGpuList(combined);
    }
  } else {
    const [electronGpus, nvidiaGpus, v2xGpus] = await Promise.all([
      detectGpusFromElectron(),
      detectNvidiaSmiGpus(),
      detectVideo2xGpus(video2xPath),
    ]);

    let combined = [...electronGpus, ...nvidiaGpus, ...v2xGpus];
    if (combined.length === 0) {
      combined = await detectOsFallbackGpus();
    }
    result = normalizeGpuList(combined);
  }

  cachedGpus = result;
  cachedGpusVideo2xPath = video2xPath;
  return result;
}

export async function detectBinaries(
  settings?: AppSettings,
  options?: { refreshGpus?: boolean },
): Promise<BinaryStatus> {
  const activeSettings = settings ?? loadSettings();
  const [ffmpeg, ffprobe, video2x] = await Promise.all([
    resolveBinary('ffmpeg', activeSettings.ffmpegPath),
    resolveBinary('ffprobe', activeSettings.ffprobePath),
    resolveBinary('video2x', activeSettings.video2xPath),
  ]);

  const [encoders, gpus] = await Promise.all([
    detectEncoders(ffmpeg.path),
    detectGpus(video2x.path, Boolean(options?.refreshGpus)),
  ]);

  return {
    platform: process.platform,
    ffmpeg,
    ffprobe,
    video2x,
    encoders,
    gpus,
  };
}
