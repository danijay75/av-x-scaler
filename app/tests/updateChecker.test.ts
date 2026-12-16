import { describe, expect, it, vi } from 'vitest';
import {
  checkGithubForUpdate,
  compareVersions,
  isNewerVersion,
  normalizeVersion,
} from '../src/main/updateChecker';

function mockJsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

describe('updateChecker (vérification de mise à jour GitHub)', () => {
  it('normalise et compare correctement les numéros de version sémantiques', () => {
    expect(normalizeVersion('v1.5')).toBe('1.5.0');
    expect(normalizeVersion('1.6.2')).toBe('1.6.2');
    expect(normalizeVersion('invalid')).toBeNull();

    expect(compareVersions('1.5', 'v1.5.0')).toBe(0);
    expect(compareVersions('1.10.0', '1.5')).toBe(1);
    expect(compareVersions('v1.4.0', '1.5')).toBe(-1);

    expect(isNewerVersion('1.5', 'v1.6.0')).toBe(true);
    expect(isNewerVersion('1.5', 'v1.5.0')).toBe(false);
    expect(isNewerVersion('1.5', 'v1.4.0')).toBe(false);
    expect(isNewerVersion('1.5', 'v1.6.0-beta.1')).toBe(false);
  });

  it('détecte une nouvelle release stable sur GitHub /releases/latest', async () => {
    const fetchMock = vi.fn(async () =>
      mockJsonResponse(200, {
        tag_name: 'v1.6.0',
        name: 'AV X-Scaler 1.6.0',
        html_url: 'https://github.com/danijay75/av-x-scaler/releases/tag/v1.6.0',
        draft: false,
        prerelease: false,
        published_at: '2026-12-16T12:00:00Z',
      }),
    ) as unknown as typeof fetch;

    const result = await checkGithubForUpdate({
      currentVersion: '1.5',
      fetchFn: fetchMock,
    });

    expect(result).toEqual({
      checked: true,
      updateAvailable: true,
      currentVersion: '1.5',
      latestVersion: '1.6.0',
      releaseUrl: 'https://github.com/danijay75/av-x-scaler/releases/tag/v1.6.0',
      releaseName: 'AV X-Scaler 1.6.0',
      publishedAt: '2026-12-16T12:00:00Z',
    });
  });

  it('ne signale pas de mise à jour quand la release GitHub est identique ou antérieure', async () => {
    const fetchSame = vi.fn(async () =>
      mockJsonResponse(200, {
        tag_name: 'v1.5.0',
        html_url: 'https://github.com/danijay75/av-x-scaler/releases/tag/v1.5.0',
        draft: false,
        prerelease: false,
      }),
    ) as unknown as typeof fetch;

    const sameRes = await checkGithubForUpdate({
      currentVersion: '1.5',
      fetchFn: fetchSame,
    });
    expect(sameRes.checked).toBe(true);
    expect(sameRes.updateAvailable).toBe(false);
    expect(sameRes.latestVersion).toBe('1.5.0');

    const fetchOlder = vi.fn(async () =>
      mockJsonResponse(200, {
        tag_name: 'v1.4.0',
        html_url: 'https://github.com/danijay75/av-x-scaler/releases/tag/v1.4.0',
        draft: false,
        prerelease: false,
      }),
    ) as unknown as typeof fetch;

    const olderRes = await checkGithubForUpdate({
      currentVersion: '1.5',
      fetchFn: fetchOlder,
    });
    expect(olderRes.checked).toBe(true);
    expect(olderRes.updateAvailable).toBe(false);
  });

  it('bascule sur /tags lorsque /releases/latest répond 404 en ignorant les pré-versions', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const s = String(url);
      if (s.endsWith('/releases/latest')) {
        return mockJsonResponse(404, { message: 'Not Found' });
      }
      return mockJsonResponse(200, [
        { name: 'v2.0.0-rc1' },
        { name: 'v1.7.0' },
        { name: 'v1.4.0' },
      ]);
    }) as unknown as typeof fetch;

    const result = await checkGithubForUpdate({
      currentVersion: '1.5',
      fetchFn: fetchMock,
    });

    expect(result.checked).toBe(true);
    expect(result.updateAvailable).toBe(true);
    expect(result.latestVersion).toBe('1.7.0');
    expect(result.releaseUrl).toBe(
      'https://github.com/danijay75/av-x-scaler/releases/tag/v1.7.0',
    );
  });

  it('retourne checked: false sans erreur en cas de panne réseau ou timeout', async () => {
    const fetchErr = vi.fn(async () => {
      throw new Error('Network unreachable');
    }) as unknown as typeof fetch;

    const result = await checkGithubForUpdate({
      currentVersion: '1.5',
      fetchFn: fetchErr,
    });

    expect(result).toEqual({
      checked: false,
      updateAvailable: false,
      currentVersion: '1.5',
      latestVersion: null,
      releaseUrl: 'https://github.com/danijay75/av-x-scaler/releases',
    });
  });
});
