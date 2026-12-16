import { describe, expect, it } from 'vitest';
import {
  blendNchwTileIntoOutput,
  computeTileGrid,
  finalizeBlendedFrame,
  resolveDirectMlDevice,
  rgb24TileToNchwFloat32,
} from '../src/main/onnxEngine';
import type { GpuDevice } from '../src/shared/types';

describe('onnxEngine tiling & blending', () => {
  it('calcule une grille de tuiles couvrant toute l’image (dynamique et fixe)', () => {
    const dynTiles = computeTileGrid(400, 300, 256, 16, false);
    expect(dynTiles.length).toBe(4);
    expect(dynTiles[0]).toEqual({
      x: 0,
      y: 0,
      validW: 256,
      validH: 256,
      paddedW: 256,
      paddedH: 256,
    });
    expect(dynTiles[3].x + dynTiles[3].validW).toBe(400);
    expect(dynTiles[3].y + dynTiles[3].validH).toBe(300);

    const fixedTiles = computeTileGrid(400, 300, 256, 16, true);
    expect(fixedTiles[3].paddedW).toBe(256);
    expect(fixedTiles[3].paddedH).toBe(256);
  });

  it('convertit RGB24 -> NCHW float32 et réassemble sans erreur de couleur sur tuiles chevauchantes', () => {
    const w = 40;
    const h = 30;
    const rgb = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const idx = (y * w + x) * 3;
        rgb[idx] = (x * 6) % 256;
        rgb[idx + 1] = (y * 8) % 256;
        rgb[idx + 2] = 120;
      }
    }

    const tiles = computeTileGrid(w, h, 32, 8, false);
    expect(tiles.length).toBe(2);

    const outAccum = new Float32Array(w * h * 3);
    const outWeight = new Float32Array(w * h);

    for (const tile of tiles) {
      const nchw = rgb24TileToNchwFloat32(rgb, w, h, tile);
      // Simuler une sortie modèle 1x identité pour valider la géométrie et le fondu.
      blendNchwTileIntoOutput(
        nchw,
        tile.paddedW,
        tile.paddedH,
        outAccum,
        outWeight,
        w,
        h,
        tile,
        1,
        8,
      );
    }

    const outRgb = new Uint8Array(w * h * 3);
    finalizeBlendedFrame(outAccum, outWeight, outRgb);
    expect(Array.from(outRgb)).toEqual(Array.from(rgb));
  });

  it('résout le périphérique DirectML sur le GPU discret AMD (GPU 1) en mode auto et explicite', () => {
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

    const autoRes = resolveDirectMlDevice({ hardwareAccel: 'auto', gpuIndex: 'auto' }, gpus);
    expect(autoRes.deviceId).toBe(1);
    expect(autoRes.gpu?.name).toBe('AMD Radeon RX 6900 XT');

    const amdRes = resolveDirectMlDevice({ hardwareAccel: 'amf', gpuIndex: 1 }, gpus);
    expect(amdRes.deviceId).toBe(1);
    expect(amdRes.gpu?.vendor).toBe('amd');

    const intelRes = resolveDirectMlDevice({ hardwareAccel: 'qsv', gpuIndex: 0 }, gpus);
    expect(intelRes.deviceId).toBe(0);
    expect(intelRes.gpu?.vendor).toBe('intel');
  });
});
