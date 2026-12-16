import { execFile, spawn, type ChildProcess } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import type {
  GpuDevice,
  GpuUsageSample,
  SystemMetricsSnapshot,
} from '../shared/types';

const execFileAsync = promisify(execFile);

export function computeCpuUsagePercent(
  prev: os.CpuInfo[],
  next: os.CpuInfo[],
): number {
  const count = Math.min(prev.length, next.length);
  if (count === 0) return 0;

  let totalDelta = 0;
  let idleDelta = 0;

  for (let i = 0; i < count; i += 1) {
    const a = prev[i].times;
    const b = next[i].times;
    const aTotal = a.user + a.nice + a.sys + a.irq + a.idle;
    const bTotal = b.user + b.nice + b.sys + b.irq + b.idle;
    const dt = Math.max(0, bTotal - aTotal);
    const di = Math.max(0, b.idle - a.idle);
    totalDelta += dt;
    idleDelta += di;
  }

  if (totalDelta <= 0) return 0;
  const active = Math.max(0, totalDelta - idleDelta);
  return Math.min(100, Math.max(0, Math.round((active / totalDelta) * 100)));
}

export function computeRamUsage(
  totalBytes: number,
  freeBytes: number,
): { ramPercent: number; ramUsedGb: number; ramTotalGb: number } {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
    return { ramPercent: 0, ramUsedGb: 0, ramTotalGb: 0 };
  }
  const safeFree = Math.max(0, Math.min(totalBytes, freeBytes));
  const usedBytes = totalBytes - safeFree;
  const gb = 1024 * 1024 * 1024;
  return {
    ramPercent: Math.min(100, Math.max(0, Math.round((usedBytes / totalBytes) * 100))),
    ramUsedGb: Math.round((usedBytes / gb) * 10) / 10,
    ramTotalGb: Math.round((totalBytes / gb) * 10) / 10,
  };
}

export function parseGpuUtilizationLine(line: string): Record<string, number> | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const out: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        out[key.toUpperCase()] = Math.min(100, Math.max(0, Math.round(val)));
      }
    }
    return out;
  } catch {
    return null;
  }
}

export function parseDarwinIoregGpuUtilization(stdout: string): number | null {
  const deviceMatch = stdout.match(/"Device Utilization %"\s*=\s*(\d+(?:\.\d+)?)/i);
  const rendererMatch = stdout.match(/"Renderer Utilization %"\s*=\s*(\d+(?:\.\d+)?)/i);
  const raw = deviceMatch?.[1] ?? rendererMatch?.[1];
  if (!raw) return null;
  const val = Number(raw);
  if (!Number.isFinite(val)) return null;
  return Math.min(100, Math.max(0, Math.round(val)));
}

export interface BuildSnapshotParams {
  cpuPercent: number;
  ram: { ramPercent: number; ramUsedGb: number; ramTotalGb: number };
  gpus: GpuDevice[];
  gpuUsageByLuid: Record<string, number>;
  gpuUsageByNvencIndex?: Record<number, number>;
  darwinGpuPercent?: number | null;
  preferredGpuIndex?: number | null;
  timestamp?: number;
}

export function buildSystemMetricsSnapshot(
  params: BuildSnapshotParams,
): SystemMetricsSnapshot {
  const samples: GpuUsageSample[] = params.gpus.map((gpu, idx) => {
    let utilization: number | null = null;
    if (gpu.luid) {
      const val = params.gpuUsageByLuid[gpu.luid.toUpperCase()];
      if (typeof val === 'number' && Number.isFinite(val)) {
        utilization = val;
      }
    }
    if (
      utilization === null &&
      gpu.nvencIndex !== null &&
      params.gpuUsageByNvencIndex
    ) {
      const nvVal = params.gpuUsageByNvencIndex[gpu.nvencIndex];
      if (typeof nvVal === 'number' && Number.isFinite(nvVal)) {
        utilization = nvVal;
      }
    }
    if (
      utilization === null &&
      typeof params.darwinGpuPercent === 'number' &&
      Number.isFinite(params.darwinGpuPercent) &&
      (gpu.vendor === 'apple' || idx === 0)
    ) {
      utilization = Math.min(100, Math.max(0, Math.round(params.darwinGpuPercent)));
    }
    return {
      index: gpu.index,
      name: gpu.name,
      vendor: gpu.vendor,
      luid: gpu.luid ?? null,
      utilizationPercent: utilization,
    };
  });

  let primarySample: GpuUsageSample | undefined;
  if (
    params.preferredGpuIndex !== undefined &&
    params.preferredGpuIndex !== null
  ) {
    primarySample = samples.find((s) => s.index === params.preferredGpuIndex);
  }
  if (!primarySample) {
    const discreteGpu = params.gpus.find((g) => g.isDiscrete);
    if (discreteGpu) {
      primarySample = samples.find((s) => s.index === discreteGpu.index);
    }
  }
  if (!primarySample) {
    primarySample = samples[0];
  }

  return {
    cpuPercent: params.cpuPercent,
    ramPercent: params.ram.ramPercent,
    ramUsedGb: params.ram.ramUsedGb,
    ramTotalGb: params.ram.ramTotalGb,
    gpuPercent: primarySample?.utilizationPercent ?? null,
    gpuIndex: primarySample?.index ?? null,
    gpuName: primarySample?.name ?? null,
    gpus: samples,
    timestamp: params.timestamp ?? Date.now(),
  };
}

const PDH_MONITOR_PS_SCRIPT = `
$OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$code = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

public class AvxGpuPdhCollector {
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)]
    static extern uint PdhOpenQueryW(string dataSource, IntPtr userData, out IntPtr query);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)]
    static extern uint PdhAddEnglishCounterW(IntPtr query, string counterPath, IntPtr userData, out IntPtr counter);
    [DllImport("pdh.dll")]
    static extern uint PdhCollectQueryData(IntPtr query);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)]
    static extern uint PdhGetFormattedCounterArrayW(IntPtr counter, uint format, ref uint bufSize, ref uint itemCount, IntPtr itemBuffer);
    [DllImport("pdh.dll")]
    static extern uint PdhCloseQuery(IntPtr query);

    [StructLayout(LayoutKind.Sequential)]
    struct PDH_FMT_COUNTERVALUE {
        public uint CStatus;
        public double DoubleValue;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct PDH_FMT_COUNTERVALUE_ITEM_W {
        public IntPtr szName;
        public PDH_FMT_COUNTERVALUE FmtValue;
    }

    const uint PDH_FMT_DOUBLE = 0x00000200;
    const uint PDH_MORE_DATA = 0x800007D2;
    static readonly Regex LuidEngRx = new Regex(@"luid_(0x[0-9A-Fa-f]+_0x[0-9A-Fa-f]+)_phys_\\d+_eng_(\\d+)", RegexOptions.Compiled);

    private IntPtr _query = IntPtr.Zero;
    private IntPtr _counter = IntPtr.Zero;

    public bool Init() {
        uint st = PdhOpenQueryW(null, IntPtr.Zero, out _query);
        if (st != 0 || _query == IntPtr.Zero) return false;
        st = PdhAddEnglishCounterW(_query, "\\\\GPU Engine(*)\\\\Utilization Percentage", IntPtr.Zero, out _counter);
        if (st != 0 || _counter == IntPtr.Zero) return false;
        PdhCollectQueryData(_query);
        return true;
    }

    public Dictionary<string, double> Sample() {
        var res = new Dictionary<string, double>();
        if (_query == IntPtr.Zero || _counter == IntPtr.Zero) return res;
        PdhCollectQueryData(_query);
        uint bufSize = 0;
        uint count = 0;
        uint st = PdhGetFormattedCounterArrayW(_counter, PDH_FMT_DOUBLE, ref bufSize, ref count, IntPtr.Zero);
        if (st != PDH_MORE_DATA || bufSize == 0) return res;

        var byLuidEngine = new Dictionary<string, Dictionary<string, double>>();
        IntPtr mem = Marshal.AllocHGlobal((int)bufSize);
        try {
            st = PdhGetFormattedCounterArrayW(_counter, PDH_FMT_DOUBLE, ref bufSize, ref count, mem);
            if (st == 0) {
                int sz = Marshal.SizeOf(typeof(PDH_FMT_COUNTERVALUE_ITEM_W));
                for (int i = 0; i < count; i++) {
                    var item = (PDH_FMT_COUNTERVALUE_ITEM_W)Marshal.PtrToStructure(IntPtr.Add(mem, i * sz), typeof(PDH_FMT_COUNTERVALUE_ITEM_W));
                    if (item.FmtValue.CStatus != 0) continue;
                    string name = Marshal.PtrToStringUni(item.szName);
                    if (string.IsNullOrEmpty(name)) continue;
                    var m = LuidEngRx.Match(name);
                    if (!m.Success) continue;
                    string luid = m.Groups[1].Value.ToUpperInvariant();
                    string eng = m.Groups[2].Value;
                    Dictionary<string, double> engMap;
                    if (!byLuidEngine.TryGetValue(luid, out engMap)) {
                        engMap = new Dictionary<string, double>();
                        byLuidEngine[luid] = engMap;
                    }
                    double prev;
                    engMap.TryGetValue(eng, out prev);
                    engMap[eng] = prev + item.FmtValue.DoubleValue;
                }
            }
        } finally {
            Marshal.FreeHGlobal(mem);
        }

        foreach (var kv in byLuidEngine) {
            double maxEng = 0;
            foreach (var v in kv.Value.Values) {
                if (v > maxEng) maxEng = v;
            }
            res[kv.Key] = Math.Min(100.0, Math.Max(0.0, Math.Round(maxEng, 1)));
        }
        return res;
    }

    public void Close() {
        if (_query != IntPtr.Zero) {
            PdhCloseQuery(_query);
            _query = IntPtr.Zero;
        }
    }
}
'@
Add-Type -TypeDefinition $code
$collector = New-Object AvxGpuPdhCollector
if (-not $collector.Init()) { exit 2 }
try {
    while ($true) {
        Start-Sleep -Milliseconds 1000
        $sample = $collector.Sample()
        if ($sample.Count -gt 0) {
            [Console]::Out.WriteLine(($sample | ConvertTo-Json -Compress))
            [Console]::Out.Flush()
        } else {
            [Console]::Out.WriteLine('{}')
            [Console]::Out.Flush()
        }
    }
} finally {
    $collector.Close()
}
`.trim();

function encodePowerShellUtf16(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64');
}

export class SystemMonitorService {
  private gpus: GpuDevice[] = [];
  private preferredGpuIndex: number | null = null;
  private gpuUsageByLuid: Record<string, number> = {};
  private gpuUsageByNvencIndex: Record<number, number> = {};
  private darwinGpuPercent: number | null = null;
  private darwinGpuPollInFlight = false;
  private prevCpus: os.CpuInfo[] = os.cpus();
  private latest: SystemMetricsSnapshot;
  private timer: ReturnType<typeof setInterval> | null = null;
  private psChild: ChildProcess | null = null;
  private psRestarts = 0;
  private psRestartTimer: ReturnType<typeof setTimeout> | null = null;
  private nvidiaPollInFlight = false;
  private tickCount = 0;
  private running = false;
  private onSnapshot: ((snap: SystemMetricsSnapshot) => void) | null = null;

  constructor() {
    this.latest = buildSystemMetricsSnapshot({
      cpuPercent: 0,
      ram: computeRamUsage(os.totalmem(), os.freemem()),
      gpus: [],
      gpuUsageByLuid: {},
    });
  }

  public setGpus(gpus: GpuDevice[]): void {
    this.gpus = gpus;
    this.refreshSnapshot(false);
  }

  public setPreferredGpuIndex(gpuIndex: number | null): void {
    this.preferredGpuIndex = gpuIndex;
    this.refreshSnapshot(false);
  }

  public getLatest(): SystemMetricsSnapshot {
    return this.latest;
  }

  public start(onSnapshot: (snap: SystemMetricsSnapshot) => void): void {
    this.onSnapshot = onSnapshot;
    if (this.running) return;
    this.running = true;
    this.psRestarts = 0;
    this.prevCpus = os.cpus();

    this.startGpuCollector();

    this.timer = setInterval(() => {
      if (!this.running) return;
      this.tickCount += 1;
      if (process.platform === 'darwin' && this.tickCount % 2 === 0) {
        void this.pollDarwinGpu();
      } else if (process.platform !== 'win32' && this.tickCount % 2 === 0) {
        void this.pollNvidiaSmi();
      }
      this.refreshSnapshot(true);
    }, 1000);
  }

  public stop(): void {
    this.running = false;
    this.onSnapshot = null;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.psRestartTimer) {
      clearTimeout(this.psRestartTimer);
      this.psRestartTimer = null;
    }
    if (this.psChild) {
      try {
        this.psChild.kill();
      } catch {
        // Ignorer si déjà terminé.
      }
      this.psChild = null;
    }
  }

  private refreshSnapshot(emit: boolean): void {
    const nextCpus = os.cpus();
    const cpuPercent = computeCpuUsagePercent(this.prevCpus, nextCpus);
    this.prevCpus = nextCpus;

    const ram = computeRamUsage(os.totalmem(), os.freemem());
    this.latest = buildSystemMetricsSnapshot({
      cpuPercent,
      ram,
      gpus: this.gpus,
      gpuUsageByLuid: this.gpuUsageByLuid,
      gpuUsageByNvencIndex: this.gpuUsageByNvencIndex,
      darwinGpuPercent: this.darwinGpuPercent,
      preferredGpuIndex: this.preferredGpuIndex,
      timestamp: Date.now(),
    });

    if (emit && this.onSnapshot) {
      this.onSnapshot(this.latest);
    }
  }

  private startGpuCollector(): void {
    if (process.platform !== 'win32' || !this.running || this.psChild) return;

    const child = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        encodePowerShellUtf16(PDH_MONITOR_PS_SCRIPT),
      ],
      {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    this.psChild = child;

    let stdoutBuffer = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuffer += chunk.toString('utf-8');
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() ?? '';
      for (const line of lines) {
        const parsed = parseGpuUtilizationLine(line);
        if (parsed) {
          this.gpuUsageByLuid = parsed;
        }
      }
    });

    child.on('error', () => {
      if (this.psChild === child) {
        this.psChild = null;
      }
    });

    child.on('close', () => {
      if (this.psChild === child) {
        this.psChild = null;
      }
      if (!this.running || this.psRestarts >= 3) return;
      this.psRestarts += 1;
      const delayMs = 1000 * 2 ** (this.psRestarts - 1);
      this.psRestartTimer = setTimeout(() => {
        this.psRestartTimer = null;
        this.startGpuCollector();
      }, delayMs);
    });
  }

  private async pollDarwinGpu(): Promise<void> {
    if (this.darwinGpuPollInFlight) return;
    this.darwinGpuPollInFlight = true;
    try {
      const { stdout } = await execFileAsync(
        'ioreg',
        ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator'],
        { timeout: 1500 },
      );
      const parsed = parseDarwinIoregGpuUtilization(stdout);
      if (parsed !== null) {
        this.darwinGpuPercent = parsed;
      }
    } catch {
      // Ignorer si ioreg indisponible.
    } finally {
      this.darwinGpuPollInFlight = false;
    }
  }

  private async pollNvidiaSmi(): Promise<void> {
    if (this.nvidiaPollInFlight) return;
    if (!this.gpus.some((g) => g.vendor === 'nvidia')) return;
    this.nvidiaPollInFlight = true;
    try {
      const { stdout } = await execFileAsync(
        'nvidia-smi',
        ['--query-gpu=index,utilization.gpu', '--format=csv,noheader,nounits'],
        { timeout: 1500, windowsHide: true },
      );
      const next: Record<number, number> = {};
      for (const line of stdout.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const parts = trimmed.split(',');
        if (parts.length < 2) continue;
        const idx = Number(parts[0].trim());
        const pct = Number(parts[1].trim());
        if (Number.isFinite(idx) && Number.isFinite(pct)) {
          next[idx] = Math.min(100, Math.max(0, Math.round(pct)));
        }
      }
      this.gpuUsageByNvencIndex = next;
    } catch {
      // Ignorer si nvidia-smi indisponible.
    } finally {
      this.nvidiaPollInFlight = false;
    }
  }
}
