/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const TDOCUT_CLOUD_ORIGIN = 'https://tdocut.vercel.app';

let cachedHasLocalDatabase: boolean | null = null;
let cachedDesktopModeFromServer = false;

export function setDesktopRuntimeCapabilities(info?: {
  isDesktopApp?: boolean;
  hasLocalDatabase?: boolean;
  cloudOrigin?: string;
} | null): void {
  if (!info) return;
  if (typeof info.isDesktopApp === 'boolean') {
    cachedDesktopModeFromServer = info.isDesktopApp;
  }
  if (typeof info.hasLocalDatabase === 'boolean') {
    cachedHasLocalDatabase = info.hasLocalDatabase;
  }
}

export function isDesktopAppShell(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    __TDOCUT_DESKTOP__?: boolean;
    chrome?: { webview?: { postMessage?: (msg: unknown) => void; addEventListener?: any; removeEventListener?: any } };
  };
  if (w.__TDOCUT_DESKTOP__ === true || Boolean(w.chrome?.webview?.postMessage)) {
    return true;
  }
  return cachedDesktopModeFromServer;
}

export function isDesktopNativeHost(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    __TDOCUT_DESKTOP__?: boolean;
    chrome?: { webview?: { postMessage?: (msg: unknown) => void; addEventListener?: any; removeEventListener?: any } };
  };
  return w.__TDOCUT_DESKTOP__ === true || Boolean(w.chrome?.webview?.postMessage);
}

export function isLocalDesktopServerOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(window.location.origin);
}

export function shouldRouteCloudApisToVercel(): boolean {
  if (typeof window === 'undefined') return false;
  if (!isDesktopAppShell() && !isLocalDesktopServerOrigin()) return false;
  if (cachedHasLocalDatabase === true) return false;
  return isDesktopAppShell();
}

const LOCAL_ONLY_API_PREFIXES = [
  '/api/app-info',
  '/api/health',
  '/api/export-ffmpeg',
  '/api/export-video/',
  '/api/local/',
  '/api/desktop/',
];

export function resolveCloudApiUrl(inputPath: string): string {
  if (!inputPath || /^https?:\/\//i.test(inputPath)) return inputPath;
  const normalized = inputPath.startsWith('/') ? inputPath : `/${inputPath}`;
  if (LOCAL_ONLY_API_PREFIXES.some((prefix) => normalized.startsWith(prefix))) {
    return normalized;
  }
  if (shouldRouteCloudApisToVercel()) {
    const customOrigin =
      typeof window !== 'undefined' &&
      typeof (window as unknown as { __TDOCUT_API_ORIGIN__?: string }).__TDOCUT_API_ORIGIN__ === 'string'
        ? (window as unknown as { __TDOCUT_API_ORIGIN__?: string }).__TDOCUT_API_ORIGIN__!.trim().replace(/\/+$/, '')
        : '';
    return `${customOrigin || TDOCUT_CLOUD_ORIGIN}${normalized}`;
  }
  return normalized;
}

const CLOUD_AUTH_BEARER_KEY = 'tdocut_auth_bearer_token_v1';

export function fetchCloudApi(inputPath: string, init?: RequestInit): Promise<Response> {
  const targetUrl = resolveCloudApiUrl(inputPath);
  const routeCloud = shouldRouteCloudApisToVercel();
  const headers = new Headers(init?.headers);
  if (inputPath.startsWith('/') && !headers.has('authorization')) {
    try {
      if (typeof localStorage !== 'undefined') {
        const bearerToken = (localStorage.getItem(CLOUD_AUTH_BEARER_KEY) || '').trim();
        if (bearerToken) {
          headers.set('Authorization', `Bearer ${bearerToken}`);
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }
  return fetch(targetUrl, {
    ...init,
    credentials: init?.credentials ?? (routeCloud ? 'omit' : 'include'),
    headers,
  });
}

export type DesktopHostCommandType =
  | 'window-minimize'
  | 'window-maximize'
  | 'window-close'
  | 'start-drag'
  | 'open-external-url'
  | 'save-auth-token'
  | 'clear-auth-token'
  | 'request-pending-auth-token'
  | 'pick-export-save-path'
  | 'open-path-in-explorer'
  | 'open-media-file'
  | 'launch-installer-update';

export function sendDesktopHostCommand(
  type: DesktopHostCommandType,
  payload?: Record<string, unknown>
): boolean {
  if (typeof window === 'undefined') return false;
  const webview = (window as unknown as { chrome?: { webview?: { postMessage?: (msg: unknown) => void } } }).chrome
    ?.webview;
  if (!webview?.postMessage) return false;
  try {
    webview.postMessage({ type, ...(payload || {}) });
    return true;
  } catch {
    return false;
  }
}

export function dispatchDesktopAuthToken(token: string): void {
  if (typeof window === 'undefined' || !token.trim()) return;
  window.dispatchEvent(new CustomEvent('tdocut-desktop-auth-token', { detail: { token: token.trim() } }));
}
