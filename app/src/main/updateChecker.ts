import {
  APP_VERSION,
  GITHUB_RELEASES_URL,
  GITHUB_REPO_NAME,
  GITHUB_REPO_OWNER,
} from '../shared/appInfo';
import type { UpdateCheckResult } from '../shared/types';

export interface CheckGithubUpdateOptions {
  currentVersion?: string;
  repoOwner?: string;
  repoName?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

interface GithubLatestReleasePayload {
  tag_name?: string;
  name?: string | null;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  published_at?: string | null;
}

interface GithubTagPayload {
  name?: string;
}

export function isPrereleaseVersion(raw: string): boolean {
  const trimmed = raw.trim().replace(/^v/i, '');
  return /-(alpha|beta|rc|pre|dev|nightly|canary)/i.test(trimmed) || trimmed.includes('-');
}

export function normalizeVersion(raw: string): string | null {
  const cleaned = raw.trim().replace(/^v/i, '');
  const core = cleaned.split(/[+-]/)[0]?.trim() ?? '';
  if (!/^\d+(?:\.\d+)*$/.test(core)) {
    return null;
  }
  const parts = core.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return null;
  }
  while (parts.length < 3) {
    parts.push(0);
  }
  return parts.join('.');
}

export function compareVersions(a: string, b: string): number {
  const normA = normalizeVersion(a);
  const normB = normalizeVersion(b);
  if (!normA && !normB) return 0;
  if (!normA) return -1;
  if (!normB) return 1;

  const partsA = normA.split('.').map((n) => Number.parseInt(n, 10));
  const partsB = normB.split('.').map((n) => Number.parseInt(n, 10));
  const len = Math.max(partsA.length, partsB.length);

  for (let i = 0; i < len; i += 1) {
    const valA = partsA[i] ?? 0;
    const valB = partsB[i] ?? 0;
    if (valA > valB) return 1;
    if (valA < valB) return -1;
  }
  return 0;
}

export function isNewerVersion(current: string, candidate: string): boolean {
  if (!candidate || isPrereleaseVersion(candidate)) return false;
  if (!normalizeVersion(candidate)) return false;
  return compareVersions(candidate, current) > 0;
}

function sanitizeReleaseUrl(candidateUrl: string | undefined, fallbackUrl: string): string {
  if (typeof candidateUrl === 'string' && /^https:\/\//i.test(candidateUrl)) {
    return candidateUrl;
  }
  return fallbackUrl;
}

export async function checkGithubForUpdate(
  options: CheckGithubUpdateOptions = {},
): Promise<UpdateCheckResult> {
  const currentVersion = options.currentVersion ?? APP_VERSION;
  const repoOwner = options.repoOwner ?? GITHUB_REPO_OWNER;
  const repoName = options.repoName ?? GITHUB_REPO_NAME;
  const timeoutMs = options.timeoutMs ?? 4000;
  const fetchFn = options.fetchFn ?? fetch;
  const defaultReleasesUrl =
    repoOwner === GITHUB_REPO_OWNER && repoName === GITHUB_REPO_NAME
      ? GITHUB_RELEASES_URL
      : `https://github.com/${repoOwner}/${repoName}/releases`;

  const unavailResult: UpdateCheckResult = {
    checked: false,
    updateAvailable: false,
    currentVersion,
    latestVersion: null,
    releaseUrl: defaultReleasesUrl,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'AV-X-Scaler',
  };

  try {
    const latestRes = await fetchFn(
      `https://api.github.com/repos/${repoOwner}/${repoName}/releases/latest`,
      { headers, signal: controller.signal },
    );

    if (latestRes.ok) {
      const payload = (await latestRes.json()) as GithubLatestReleasePayload;
      if (payload && !payload.draft && !payload.prerelease && payload.tag_name) {
        const latestNorm = normalizeVersion(payload.tag_name);
        if (latestNorm) {
          return {
            checked: true,
            updateAvailable: isNewerVersion(currentVersion, payload.tag_name),
            currentVersion,
            latestVersion: latestNorm,
            releaseUrl: sanitizeReleaseUrl(payload.html_url, defaultReleasesUrl),
            releaseName: payload.name ?? null,
            publishedAt: payload.published_at ?? null,
          };
        }
      }
      return {
        checked: true,
        updateAvailable: false,
        currentVersion,
        latestVersion: null,
        releaseUrl: defaultReleasesUrl,
      };
    }

    // Repli sur /tags si aucune release GitHub publiée n'existe (404)
    if (latestRes.status === 404) {
      const tagsRes = await fetchFn(
        `https://api.github.com/repos/${repoOwner}/${repoName}/tags?per_page=20`,
        { headers, signal: controller.signal },
      );
      if (!tagsRes.ok) {
        return unavailResult;
      }
      const tags = (await tagsRes.json()) as GithubTagPayload[];
      if (!Array.isArray(tags)) {
        return unavailResult;
      }

      let bestTag: { raw: string; normalized: string } | null = null;
      for (const tag of tags) {
        const raw = tag?.name;
        if (!raw || isPrereleaseVersion(raw)) continue;
        const normalized = normalizeVersion(raw);
        if (!normalized) continue;
        if (!bestTag || compareVersions(normalized, bestTag.normalized) > 0) {
          bestTag = { raw, normalized };
        }
      }

      if (!bestTag) {
        return {
          checked: true,
          updateAvailable: false,
          currentVersion,
          latestVersion: null,
          releaseUrl: defaultReleasesUrl,
        };
      }

      return {
        checked: true,
        updateAvailable: isNewerVersion(currentVersion, bestTag.raw),
        currentVersion,
        latestVersion: bestTag.normalized,
        releaseUrl: `https://github.com/${repoOwner}/${repoName}/releases/tag/${encodeURIComponent(bestTag.raw)}`,
      };
    }

    return unavailResult;
  } catch {
    return unavailResult;
  } finally {
    clearTimeout(timer);
  }
}
