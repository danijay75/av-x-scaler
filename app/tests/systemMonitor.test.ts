import type os from 'node:os';
import { describe, expect, it } from 'vitest';
import {
  buildSystemMetricsSnapshot,
  computeCpuUsagePercent,
  computeRamUsage,
  parseDarwinIoregGpuUtilization,
  parseGpuUtilizationLine,
} from '../src/main/systemMonitor';
import type { GpuDevice } from '../src/shared/types';

function makeCpu(user: number, sys: number, idle: number): os.CpuInfo {
  return {
    model: 'Test CPU',
    speed: 3500,
    times: { user, nice: 0, sys, irq: 0, idle },
  };
}

describe('systemMonitor helpers', () => {
  it('calcule correctement le pourcentage CPU entre deux échantillons', () => {
    const prev = [makeCpu(100, 50, 850), makeCpu(200, 100, 700)];
    const next = [makeCpu(200, 100, 1050), makeCpu(350, 150, 900)];
    // Delta total = (100+50+200) + (150+50+200) = 350 + 400 = 750
    // Delta idle = 200 + 200 = 400 -> actif = 350 -> 350/750 = 46.66% -> 47%
    expect(computeCpuUsagePercent(prev, next)).toBe(47);
    expect(computeCpuUsagePercent(prev, prev)).toBe(0);
  });

  it('calcule correctement la RAM utilisée en % et Go', () => {
    const gb = 1024 * 1024 * 1024;
    const ram = computeRamUsage(16 * gb, 5.3 * gb);
    expect(ram.ramTotalGb).toBe(16);
    expect(ram.ramUsedGb).toBe(10.7);
    expect(ram.ramPercent).toBe(67);
  });

  it('parse et borne les lignes JSON de charge GPU par LUID', () => {
    expect(parseGpuUtilizationLine('{"0X00000000_0X0001223D": 74.6, "0X00000000_0X00011DC9": 120}')).toEqual({
      '0X00000000_0X0001223D': 75,
      '0X00000000_0X00011DC9': 100,
    });
    expect(parseGpuUtilizationLine('not json')).toBeNull();
  });

  it('construit un snapshot avec correspondance par LUID et sélection du GPU cible', () => {
    const gpus: GpuDevice[] = [
      {
        index: 0,
        name: 'Intel(R) Iris(R) Xe Graphics',
        vendor: 'intel',
        nvencIndex: null,
        dxgiIndex: 0,
        vramMb: 128,
        luid: '0X00000000_0X00011DC9',
        isDiscrete: false,
        active: true,
        source: 'dxgi',
      },
      {
        index: 1,
        name: 'AMD Radeon RX 6900 XT',
        vendor: 'amd',
        nvencIndex: null,
        dxgiIndex: 1,
        vramMb: 16338,
        luid: '0X00000000_0X0001223D',
        isDiscrete: true,
        active: false,
        source: 'dxgi',
      },
    ];

    const snap = buildSystemMetricsSnapshot({
      cpuPercent: 24,
      ram: { ramPercent: 69, ramUsedGb: 10.7, ramTotalGb: 15.6 },
      gpus,
      gpuUsageByLuid: {
        '0X00000000_0X00011DC9': 2,
        '0X00000000_0X0001223D': 83,
      },
      preferredGpuIndex: 1,
      timestamp: 123456,
    });

    expect(snap.cpuPercent).toBe(24);
    expect(snap.ramPercent).toBe(69);
    expect(snap.gpuIndex).toBe(1);
    expect(snap.gpuName).toBe('AMD Radeon RX 6900 XT');
    expect(snap.gpuPercent).toBe(83);
    expect(snap.gpus).toHaveLength(2);
    expect(snap.gpus[0].utilizationPercent).toBe(2);
    expect(snap.gpus[1].utilizationPercent).toBe(83);
  });

  it('parse la charge GPU macOS depuis ioreg IOAccelerator et l’associe au GPU Apple', () => {
    const sampleIoreg = `
      "PerformanceStatistics" = {"Device Utilization %"=42,"Renderer Utilization %"=39,"Tiler Utilization %"=12}
    `;
    expect(parseDarwinIoregGpuUtilization(sampleIoreg)).toBe(42);
    expect(parseDarwinIoregGpuUtilization('"Renderer Utilization %"=18')).toBe(18);
    expect(parseDarwinIoregGpuUtilization('empty')).toBeNull();

    const snap = buildSystemMetricsSnapshot({
      cpuPercent: 12,
      ram: { ramPercent: 50, ramUsedGb: 8, ramTotalGb: 16 },
      gpus: [
        {
          index: 0,
          name: 'Apple M5',
          vendor: 'apple',
          nvencIndex: null,
          active: true,
          source: 'os',
        },
      ],
      gpuUsageByLuid: {},
      darwinGpuPercent: 42,
      timestamp: 999,
    });
    expect(snap.gpuPercent).toBe(42);
    expect(snap.gpus[0].utilizationPercent).toBe(42);
  });
});
