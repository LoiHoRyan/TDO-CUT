/**
 * @license
 * SPDX-License-Identifier: MIT
 */

export const DESKTOP_RELEASE_REPO = 'LoiHoRyan/TDO-CUT';
export const DESKTOP_RELEASES_PAGE_URL = `https://github.com/${DESKTOP_RELEASE_REPO}/releases`;
export const DESKTOP_LATEST_MANIFEST_URL = `https://github.com/${DESKTOP_RELEASE_REPO}/releases/latest/download/latest.json`;
export const DESKTOP_GITHUB_API_LATEST_URL = `https://api.github.com/repos/${DESKTOP_RELEASE_REPO}/releases/latest`;
export const DESKTOP_VERCEL_FALLBACK_MANIFEST_URL = 'https://tdocut.vercel.app/desktop-version.json';

export const ALLOWED_DESKTOP_UPDATE_HOSTS = new Set<string>([
  'github.com',
  'api.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'raw.githubusercontent.com',
  'tdocut.vercel.app',
  'tdo-cut.vercel.app',
]);

export interface DesktopEnginePackManifest {
  fileName: string;
  downloadUrl: string;
  sha256: string;
  sizeBytes?: number;
}

export interface DesktopReleaseManifest {
  version: string;
  installerName: string;
  downloadUrl: string;
  sha256: string;
  sizeBytes?: number;
  publishedAt?: string;
  releaseNotesEn?: string;
  releaseNotesVi?: string;
  minSupportedVersion?: string;
  enginePack?: DesktopEnginePackManifest;
}

export interface DesktopUpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  canAutoInstall: boolean;
  source: 'github_manifest' | 'vercel_manifest' | 'github_release_api' | 'none';
  releasePageUrl: string;
  manifest: DesktopReleaseManifest | null;
  checkedAt: string;
  error?: string;
}

export interface VerifiedAssetEntry {
  id: string;
  file: string;
  bytes: number;
  sha256: string;
  license?: string;
  category?: string;
  downloadUrls: string[];
}

export interface VerifiedAssetManifest {
  version: number;
  assets: VerifiedAssetEntry[];
}

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

export function normalizeSemver(raw?: string | null): string | null {
  const trimmed = String(raw || '').trim();
  const match = trimmed.match(SEMVER_RE);
  if (!match) return null;
  const base = `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}`;
  return match[4] ? `${base}-${match[4]}` : base;
}

export function compareSemver(aRaw: string, bRaw: string): number {
  const aMatch = String(aRaw || '').trim().match(SEMVER_RE);
  const bMatch = String(bRaw || '').trim().match(SEMVER_RE);
  if (!aMatch || !bMatch) {
    return 0;
  }

  for (let i = 1; i <= 3; i += 1) {
    const diff = Number(aMatch[i]) - Number(bMatch[i]);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }

  const preA = aMatch[4] || '';
  const preB = bMatch[4] || '';
  if (!preA && !preB) return 0;
  if (!preA) return 1;
  if (!preB) return -1;

  const partsA = preA.split('.');
  const partsB = preB.split('.');
  const maxLen = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < maxLen; i += 1) {
    const pa = partsA[i];
    const pb = partsB[i];
    if (pa === undefined) return -1;
    if (pb === undefined) return 1;
    const isNumA = /^\d+$/.test(pa);
    const isNumB = /^\d+$/.test(pb);
    if (isNumA && isNumB) {
      const nDiff = Number(pa) - Number(pb);
      if (nDiff !== 0) return nDiff > 0 ? 1 : -1;
    } else if (isNumA !== isNumB) {
      return isNumA ? -1 : 1;
    } else if (pa !== pb) {
      return pa > pb ? 1 : -1;
    }
  }
  return 0;
}

export function resolveTrustedDesktopUpdateUrl(rawUrl?: string | null): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
    return null;
  }
  const hostLower = parsed.hostname.toLowerCase();
  if (!ALLOWED_DESKTOP_UPDATE_HOSTS.has(hostLower)) return null;

  const pathname = parsed.pathname;
  if (!pathname.startsWith('/') || pathname.includes('..') || pathname.includes('\\') || pathname.includes('@')) {
    return null;
  }

  const repoPathLower = `/${DESKTOP_RELEASE_REPO.toLowerCase()}/`;
  const pathLower = pathname.toLowerCase();
  let safeOrigin: string | null = null;

  switch (hostLower) {
    case 'github.com':
      if (pathLower.startsWith(repoPathLower)) {
        safeOrigin = 'https://github.com';
      }
      break;
    case 'raw.githubusercontent.com':
      if (pathLower.startsWith(repoPathLower)) {
        safeOrigin = 'https://raw.githubusercontent.com';
      }
      break;
    case 'api.github.com':
      if (pathLower.startsWith(`/repos${repoPathLower}`)) {
        safeOrigin = 'https://api.github.com';
      }
      break;
    case 'objects.githubusercontent.com':
      safeOrigin = 'https://objects.githubusercontent.com';
      break;
    case 'release-assets.githubusercontent.com':
      safeOrigin = 'https://release-assets.githubusercontent.com';
      break;
    case 'tdocut.vercel.app':
      safeOrigin = 'https://tdocut.vercel.app';
      break;
    case 'tdo-cut.vercel.app':
      safeOrigin = 'https://tdo-cut.vercel.app';
      break;
    default:
      safeOrigin = null;
      break;
  }

  if (!safeOrigin) return null;
  try {
    const safeUrl = new URL(`${pathname}${parsed.search}`, safeOrigin);
    return safeUrl.origin === safeOrigin ? safeUrl.href : null;
  } catch {
    return null;
  }
}

export function isAllowedDesktopUpdateUrl(rawUrl?: string | null): boolean {
  return Boolean(resolveTrustedDesktopUpdateUrl(rawUrl));
}

export function sanitizeSafeInstallerFilename(version: string): string {
  const norm = normalizeSemver(version) || 'latest';
  const safeVer = norm.replace(/[^0-9A-Za-z._-]/g, '_').slice(0, 48);
  return `TDOCUT_Setup_${safeVer}.exe`;
}

export function parseDesktopReleaseManifest(raw: unknown): DesktopReleaseManifest | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const version = normalizeSemver(typeof obj.version === 'string' ? obj.version : '');
  const sha256 = typeof obj.sha256 === 'string' ? obj.sha256.trim().toLowerCase() : '';
  const downloadUrl = typeof obj.downloadUrl === 'string' ? obj.downloadUrl.trim() : '';
  if (!version || !SHA256_HEX_RE.test(sha256) || !isAllowedDesktopUpdateUrl(downloadUrl)) {
    return null;
  }

  const rawInstallerName =
    typeof obj.installerName === 'string' ? obj.installerName.trim() : '';
  const installerName =
    rawInstallerName && /^[A-Za-z0-9._-]+\.exe$/i.test(rawInstallerName)
      ? rawInstallerName
      : sanitizeSafeInstallerFilename(version);

  const sizeBytes =
    typeof obj.sizeBytes === 'number' && Number.isFinite(obj.sizeBytes) && obj.sizeBytes > 0
      ? Math.round(obj.sizeBytes)
      : undefined;

  const publishedAt =
    typeof obj.publishedAt === 'string' && obj.publishedAt.trim()
      ? obj.publishedAt.trim().slice(0, 64)
      : undefined;

  const releaseNotesEn =
    typeof obj.releaseNotesEn === 'string' && obj.releaseNotesEn.trim()
      ? obj.releaseNotesEn.trim().slice(0, 4000)
      : undefined;

  const releaseNotesVi =
    typeof obj.releaseNotesVi === 'string' && obj.releaseNotesVi.trim()
      ? obj.releaseNotesVi.trim().slice(0, 4000)
      : undefined;

  const minSupportedVersion =
    typeof obj.minSupportedVersion === 'string'
      ? normalizeSemver(obj.minSupportedVersion) || undefined
      : undefined;

  let enginePack: DesktopEnginePackManifest | undefined;
  if (obj.enginePack && typeof obj.enginePack === 'object' && !Array.isArray(obj.enginePack)) {
    const ep = obj.enginePack as Record<string, unknown>;
    const epUrl = typeof ep.downloadUrl === 'string' ? ep.downloadUrl.trim() : '';
    const epSha = typeof ep.sha256 === 'string' ? ep.sha256.trim().toLowerCase() : '';
    if (isAllowedDesktopUpdateUrl(epUrl) && SHA256_HEX_RE.test(epSha)) {
      const epFileRaw = typeof ep.fileName === 'string' ? ep.fileName.trim() : '';
      const epFile =
        epFileRaw && /^[A-Za-z0-9._-]+\.zip$/i.test(epFileRaw)
          ? epFileRaw
          : 'TDOCUT-Engine-Pack-win-x64.zip';
      const epSize =
        typeof ep.sizeBytes === 'number' && Number.isFinite(ep.sizeBytes) && ep.sizeBytes > 0
          ? Math.round(ep.sizeBytes)
          : undefined;
      enginePack = {
        fileName: epFile,
        downloadUrl: epUrl,
        sha256: epSha,
        ...(epSize ? { sizeBytes: epSize } : {}),
      };
    }
  }

  return {
    version,
    installerName,
    downloadUrl,
    sha256,
    ...(sizeBytes ? { sizeBytes } : {}),
    ...(publishedAt ? { publishedAt } : {}),
    ...(releaseNotesEn ? { releaseNotesEn } : {}),
    ...(releaseNotesVi ? { releaseNotesVi } : {}),
    ...(minSupportedVersion ? { minSupportedVersion } : {}),
    ...(enginePack ? { enginePack } : {}),
  };
}

export function createDesktopReleaseManifest(params: {
  version: string;
  sha256: string;
  sizeBytes?: number;
  downloadUrl?: string;
  installerName?: string;
  publishedAt?: string;
  releaseNotesEn?: string;
  releaseNotesVi?: string;
}): DesktopReleaseManifest {
  const version = normalizeSemver(params.version);
  if (!version) {
    throw new Error(`Invalid SemVer release version: ${params.version}`);
  }
  const sha256 = String(params.sha256 || '').trim().toLowerCase();
  if (!SHA256_HEX_RE.test(sha256)) {
    throw new Error('Invalid SHA-256 hex digest (expected 64 hex chars).');
  }
  const installerName =
    params.installerName && /^[A-Za-z0-9._-]+\.exe$/i.test(params.installerName.trim())
      ? params.installerName.trim()
      : 'TDOCUT_Setup.exe';
  const downloadUrl =
    params.downloadUrl?.trim() ||
    `https://github.com/${DESKTOP_RELEASE_REPO}/releases/download/v${version}/${installerName}`;
  if (!isAllowedDesktopUpdateUrl(downloadUrl)) {
    throw new Error(`Untrusted desktop update downloadUrl: ${downloadUrl}`);
  }

  return {
    version,
    installerName,
    downloadUrl,
    sha256,
    ...(params.sizeBytes && Number.isFinite(params.sizeBytes) && params.sizeBytes > 0
      ? { sizeBytes: Math.round(params.sizeBytes) }
      : {}),
    publishedAt: params.publishedAt || new Date().toISOString(),
    ...(params.releaseNotesEn ? { releaseNotesEn: params.releaseNotesEn.trim() } : {}),
    ...(params.releaseNotesVi ? { releaseNotesVi: params.releaseNotesVi.trim() } : {}),
  };
}

/**
 * Parses an on-demand asset/model manifest requiring every entry to carry a
 * strict SHA-256 digest and HTTPS URL on an allowlisted CDN/GitHub host.
 */
export function parseVerifiedAssetManifest(raw: unknown): VerifiedAssetManifest | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const version = typeof obj.version === 'number' && obj.version > 0 ? Math.floor(obj.version) : 1;
  const rawAssets = Array.isArray(obj.assets) ? obj.assets : null;
  if (!rawAssets) return null;

  const assets: VerifiedAssetEntry[] = [];
  for (const item of rawAssets) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    const file = typeof rec.file === 'string' ? rec.file.trim() : '';
    const bytes = typeof rec.bytes === 'number' && Number.isFinite(rec.bytes) && rec.bytes > 0 ? Math.round(rec.bytes) : 0;
    const sha256 = typeof rec.sha256 === 'string' ? rec.sha256.trim().toLowerCase() : '';
    const rawUrls = Array.isArray(rec.downloadUrls) ? rec.downloadUrls : [];
    const downloadUrls = rawUrls
      .filter((u): u is string => typeof u === 'string')
      .map((u) => u.trim())
      .filter((u) => isAllowedDesktopUpdateUrl(u));
    if (
      !id ||
      !/^[A-Za-z0-9._-]+$/.test(file) ||
      file === '.' ||
      file === '..' ||
      file.includes('..') ||
      bytes <= 0 ||
      !SHA256_HEX_RE.test(sha256) ||
      downloadUrls.length === 0
    ) {
      continue;
    }
    assets.push({
      id,
      file,
      bytes,
      sha256,
      ...(typeof rec.license === 'string' && rec.license.trim() ? { license: rec.license.trim() } : {}),
      ...(typeof rec.category === 'string' && rec.category.trim() ? { category: rec.category.trim() } : {}),
      downloadUrls,
    });
  }

  return { version, assets };
}
