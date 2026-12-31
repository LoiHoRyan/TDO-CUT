import express from 'express';
import { rateLimit } from 'express-rate-limit';
import http from 'node:http';
import dotenv from 'dotenv';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import fsSync, { createReadStream, createWriteStream } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

function resolveDesktopStoragePaths() {
  const isDesktopAppRuntime = process.env.TDOCUT_DESKTOP_MODE === '1';
  const isWinLocal = process.platform === 'win32' || isDesktopAppRuntime;
  if (!isWinLocal) {
    return {
      isDesktopApp: false,
      isDesktopPersistent: false,
      workspaceDir: '.',
      userDataDir: process.env.TDOCUT_USER_DATA_DIR || path.join(os.tmpdir(), 'tdocut-userdata'),
      webView2UserDataDir:
        process.env.WEBVIEW2_USER_DATA_FOLDER ||
        process.env.TDOCUT_USER_DATA_DIR ||
        path.join(os.tmpdir(), 'tdocut-userdata'),
      projectsDir: process.env.TDOCUT_PROJECTS_DIR || 'projects',
      exportsDir: process.env.TDOCUT_EXPORTS_DIR || 'exports',
      mediaDir: process.env.TDOCUT_MEDIA_DIR || path.join(os.tmpdir(), 'tdocut-media'),
    };
  }

  const localAppData =
    process.env.LOCALAPPDATA ||
    (process.platform === 'win32'
      ? path.join(os.homedir(), 'AppData', 'Local')
      : process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'));
  const userDataDir =
    process.env.TDOCUT_USER_DATA_DIR || path.join(localAppData, 'TDOCUT', 'UserData');
  const videosBase = path.join(os.homedir(), 'Videos', 'TDOCUT');
  const projectsDir = process.env.TDOCUT_PROJECTS_DIR || path.join(videosBase, 'Projects');
  const exportsDir = process.env.TDOCUT_EXPORTS_DIR || path.join(videosBase, 'Exports');
  const mediaDir = process.env.TDOCUT_MEDIA_DIR || path.join(videosBase, 'Media');

  return {
    isDesktopApp: isDesktopAppRuntime,
    isDesktopPersistent: true,
    workspaceDir: videosBase,
    userDataDir,
    webView2UserDataDir: process.env.WEBVIEW2_USER_DATA_FOLDER || userDataDir,
    projectsDir,
    exportsDir,
    mediaDir,
  };
}

dotenv.config({ path: '.env.local', override: false });
dotenv.config({ override: false });

import authHandler from './api/auth';
import dbStatusHandler from './api/db/status';
import projectsHandler from './api/projects';
import projectByIdHandler from './api/projects/[id]';
import projectTrashHandler from './api/projects/[id]/trash';
import projectDuplicateHandler from './api/projects/[id]/duplicate';
import settingsHandler from './api/settings';
import { initPostgresDatabase, resolveDatabaseConnectionInfo } from './src/server/db';
import ttsHandler from './api/tts';
import aiProxyHandler from './api/ai-proxy';
import transcribeHandler from './api/transcribe';
import translateHandler from './api/translate';
import {
  probeLocalEngineCapabilities,
  runCsharpHostCli,
  runPythonStudioBridge,
  withTempBinaryFile,
  writeCapCutDraftBundleToDesktop,
} from './src/server/localEngine';
import {
  computeProxyTargetDimensions,
  type ProxyTargetTier,
} from './src/utils/proxyMediaPlanner';
import {
  compareSemver,
  DESKTOP_GITHUB_API_LATEST_URL,
  DESKTOP_LATEST_MANIFEST_URL,
  DESKTOP_RELEASES_PAGE_URL,
  DESKTOP_VERCEL_FALLBACK_MANIFEST_URL,
  isAllowedDesktopUpdateUrl,
  normalizeSemver,
  parseDesktopReleaseManifest,
  resolveTrustedDesktopUpdateUrl,
  sanitizeSafeInstallerFilename,
  type DesktopReleaseManifest,
  type DesktopUpdateCheckResult,
} from './src/utils/desktopReleaseManifest';

function readInstalledAppVersion(): string {
  const envVer = normalizeSemver(process.env.TDOCUT_APP_VERSION);
  if (envVer) return envVer;
  try {
    const pkgPath = path.join(process.cwd(), 'package.json');
    if (fsSync.existsSync(pkgPath)) {
      const parsed = JSON.parse(fsSync.readFileSync(pkgPath, 'utf8')) as { version?: string };
      const v = normalizeSemver(parsed?.version);
      if (v) return v;
    }
  } catch {
    // Fallback below
  }
  return '1.0.0';
}

interface MediaFileMeta {
  index: number;
  byteOffset: number;
  byteLength: number;
  ext: string;
}

interface VideoSegmentMeta {
  mediaIndex: number;
  startTime: number;
  duration: number;
  sourceIn: number;
  speed: number;
  volume: number;
  muted: boolean;
  flipH: boolean;
  flipV: boolean;
  brightness: number;
  contrast: number;
  saturation: number;
  scale?: number;
  posX?: number;
  posY?: number;
  rotation?: number;
  opacity?: number;
  warmth?: number;
  vignette?: number;
  filterPreset?: string;
  cropLeft?: number;
  cropTop?: number;
  cropRight?: number;
  cropBottom?: number;
  transitionType?: string;
  transitionDuration?: number;
}

interface AudioSegmentMeta {
  mediaIndex: number;
  startTime: number;
  duration: number;
  sourceIn: number;
  volume: number;
  muted: boolean;
  eqLowDb?: number;
  eqMidDb?: number;
  eqHighDb?: number;
}

function buildFfmpegEqFilterChain(eqLowDb?: number, eqMidDb?: number, eqHighDb?: number): string {
  const parts: string[] = [];
  const low = Math.max(-12, Math.min(12, Number(eqLowDb || 0)));
  const mid = Math.max(-12, Math.min(12, Number(eqMidDb || 0)));
  const high = Math.max(-12, Math.min(12, Number(eqHighDb || 0)));
  if (Math.abs(low) >= 0.25) parts.push(`equalizer=f=120:width_type=q:width=0.7:g=${low.toFixed(1)}`);
  if (Math.abs(mid) >= 0.25) parts.push(`equalizer=f=1000:width_type=q:width=1.0:g=${mid.toFixed(1)}`);
  if (Math.abs(high) >= 0.25) parts.push(`equalizer=f=6000:width_type=q:width=0.7:g=${high.toFixed(1)}`);
  return parts.join(',');
}

interface OverlayPngMeta {
  pngBase64: string;
  startTime: number;
  endTime: number;
  x?: number;
  y?: number;
  frameWidth?: number;
  frameHeight?: number;
  frameCount?: number;
}

interface ExportRequestPayload {
  width: number;
  height: number;
  respectNativeResolution?: boolean;
  fps: number;
  format: 'mp4' | 'mov' | 'webm' | 'gif';
  codec: 'h264' | 'hevc' | 'av1' | 'prores4444';
  preferGpuEncoder?: boolean;
  bitrateMode?: 'recommended' | 'higher' | 'lower';
  targetBitrateMbps?: number;
  videoBitsPerSecond?: number;
  crf: number;
  totalDurationSec: number;
  mediaFiles: MediaFileMeta[];
  videoSegments: VideoSegmentMeta[];
  audioSegments: AudioSegmentMeta[];
  overlays: OverlayPngMeta[];
}

function resolveMediaBinary(binName: 'ffmpeg' | 'ffprobe'): string {
  const envKey = binName === 'ffmpeg' ? 'TDOCUT_FFMPEG_PATH' : 'TDOCUT_FFPROBE_PATH';
  const envVal = (process.env[envKey] || '').trim();
  if (envVal && fsSync.existsSync(envVal)) return envVal;
  const ext = process.platform === 'win32' ? '.exe' : '';
  const engineDir = (process.env.TDOCUT_ENGINE_DIR || '').trim();
  if (engineDir) {
    const engineBin = path.join(engineDir, 'bin', `${binName}${ext}`);
    if (fsSync.existsSync(engineBin)) return engineBin;
  }
  const bundled = path.join(process.cwd(), 'bin', `${binName}${ext}`);
  if (fsSync.existsSync(bundled)) return bundled;
  return binName;
}

function getQueryString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function getQueryFlag(value: unknown): boolean {
  return typeof value === 'string' && (value === '1' || value === 'true');
}

function getQueryNumber(value: unknown, fallback: number): number {
  if (typeof value !== 'string' && typeof value !== 'number') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function resolveContainedFilePath(baseDir: string, fileName: string): string | null {
  if (!fileName || fileName.includes('\0')) return null;
  const cleanName = path.basename(fileName);
  if (!cleanName || cleanName === '.' || cleanName === '..') return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, cleanName);
  if (!resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)) return null;
  return resolvedTarget;
}

const ALLOWED_DESKTOP_EXPORT_EXTS = new Set([
  '.mp4',
  '.mov',
  '.webm',
  '.mkv',
  '.gif',
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.png',
  '.jpg',
  '.jpeg',
  '.srt',
]);

function isAllowedDesktopPathWithinRoots(targetPath: string, exportsDir: string): boolean {
  if (!targetPath || targetPath.includes('\0')) return false;
  const resolvedTarget = path.resolve(targetPath);
  const exportsPrefix = `${path.resolve(exportsDir)}${path.sep}`;
  const homePrefix = `${path.resolve(os.homedir())}${path.sep}`;
  if (resolvedTarget.startsWith(exportsPrefix) || resolvedTarget.startsWith(homePrefix)) {
    return true;
  }
  if (process.platform === 'win32') {
    const lowerTarget = resolvedTarget.toLowerCase();
    return (
      lowerTarget.startsWith(exportsPrefix.toLowerCase()) ||
      lowerTarget.startsWith(homePrefix.toLowerCase())
    );
  }
  return false;
}

function resolveContainedDesktopExportPath(rawCustomPath: string, exportsDir: string): string | null {
  const trimmed = String(rawCustomPath || '').trim();
  if (!trimmed || trimmed.includes('\0')) return null;
  const exportsRoot = path.resolve(exportsDir);
  const homeRoot = path.resolve(os.homedir());
  const resolved = path.resolve(trimmed);
  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_DESKTOP_EXPORT_EXTS.has(ext)) return null;
  const exportsPrefix = `${exportsRoot}${path.sep}`;
  const homePrefix = `${homeRoot}${path.sep}`;
  if (resolved.startsWith(exportsPrefix) || resolved.startsWith(homePrefix)) {
    return resolved;
  }
  if (process.platform === 'win32') {
    const lowerResolved = resolved.toLowerCase();
    if (lowerResolved.startsWith(exportsPrefix.toLowerCase())) {
      const rel = resolved.slice(exportsRoot.length).replace(/^[\\/]+/, '');
      const rebuilt = path.resolve(exportsRoot, rel);
      if (rebuilt.startsWith(exportsPrefix)) return rebuilt;
    }
    if (lowerResolved.startsWith(homePrefix.toLowerCase())) {
      const rel = resolved.slice(homeRoot.length).replace(/^[\\/]+/, '');
      const rebuilt = path.resolve(homeRoot, rel);
      if (rebuilt.startsWith(homePrefix)) return rebuilt;
    }
  }
  return null;
}

async function resolveApprovedDesktopExportPath(
  rawCustomPath: string,
  desktopPaths: ReturnType<typeof resolveDesktopStoragePaths>
): Promise<string | null> {
  const contained = resolveContainedDesktopExportPath(rawCustomPath, desktopPaths.exportsDir);
  if (contained && isAllowedDesktopPathWithinRoots(contained, desktopPaths.exportsDir)) {
    return contained;
  }
  const trimmed = String(rawCustomPath || '').trim();
  if (!trimmed || trimmed.includes('\0') || trimmed.startsWith('\\\\') || trimmed.startsWith('//')) {
    return null;
  }
  const resolved = path.resolve(trimmed);
  if (!path.isAbsolute(resolved)) return null;
  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_DESKTOP_EXPORT_EXTS.has(ext)) return null;
  if (!desktopPaths.isDesktopPersistent) return null;
  try {
    const rawAllowlist = await fs.readFile(
      path.join(desktopPaths.userDataDir, 'approved-export-paths.json'),
      'utf8'
    );
    const list = JSON.parse(rawAllowlist);
    if (!Array.isArray(list)) return null;
    const matched = list.find((entry) => {
      if (typeof entry !== 'string' || !entry.trim()) return false;
      const candidate = path.resolve(entry.trim());
      return process.platform === 'win32'
        ? candidate.toLowerCase() === resolved.toLowerCase()
        : candidate === resolved;
    });
    return typeof matched === 'string' ? path.resolve(matched.trim()) : null;
  } catch {
    return null;
  }
}

const SAFE_TRANSCODE_INPUT_EXT_LITERALS = new Map<string, string>([
  ['mp4', '.mp4'],
  ['mov', '.mov'],
  ['webm', '.webm'],
  ['mkv', '.mkv'],
  ['avi', '.avi'],
  ['m4v', '.m4v'],
  ['ts', '.ts'],
  ['mts', '.mts'],
  ['flv', '.flv'],
  ['3gp', '.3gp'],
  ['wmv', '.wmv'],
]);

interface ProbedMediaInfo {
  hasAudio: boolean;
  width: number;
  height: number;
  duration: number;
  pixFmt: string;
  colorSpace: string;
  colorTransfer: string;
  colorPrimaries: string;
  colorRange: string;
}

async function probeMediaStreamInfo(filePath: string): Promise<ProbedMediaInfo> {
  return new Promise<ProbedMediaInfo>((resolve) => {
    const emptyInfo: ProbedMediaInfo = {
      hasAudio: false,
      width: 0,
      height: 0,
      duration: 0,
      pixFmt: 'yuv420p',
      colorSpace: '',
      colorTransfer: '',
      colorPrimaries: '',
      colorRange: '',
    };
    let settled = false;
    const finish = (info: ProbedMediaInfo) => {
      if (settled) return;
      settled = true;
      clearTimeout(probeTimer);
      resolve(info);
    };
    const proc = spawn(
      resolveMediaBinary('ffprobe'),
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration:stream=codec_type,width,height,channels,sample_rate,duration,pix_fmt,color_space,color_transfer,color_primaries,color_range',
        '-of',
        'json',
        filePath,
      ],
      { windowsHide: true }
    );
    const probeTimer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch { /* ignore */ }
      finish(emptyInfo);
    }, 15_000);
    let out = '';
    proc.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString();
    });
    proc.on('close', () => {
      try {
        const parsed = JSON.parse(out) as {
          format?: { duration?: string | number };
          streams?: Array<{
            codec_type?: string;
            width?: number;
            height?: number;
            channels?: number;
            sample_rate?: string | number;
            duration?: string | number;
            pix_fmt?: string;
            color_space?: string;
            color_transfer?: string;
            color_primaries?: string;
            color_range?: string;
          }>;
        };
        const streams = parsed.streams || [];
        const aStream = streams.find(
          (s) =>
            s.codec_type === 'audio' &&
            (s.channels === undefined || Number(s.channels) > 0) &&
            (s.sample_rate === undefined || Number(s.sample_rate) > 0)
        );
        const vStream = streams.find(
          (s) => s.codec_type === 'video' && (s.width || 0) > 0 && (s.height || 0) > 0
        );
        const fmtDur = Number(parsed.format?.duration || vStream?.duration || 0);
        finish({
          hasAudio: Boolean(aStream),
          width: vStream?.width || 0,
          height: vStream?.height || 0,
          duration: Number.isFinite(fmtDur) && fmtDur > 0 ? fmtDur : 0,
          pixFmt: vStream?.pix_fmt || 'yuv420p',
          colorSpace: vStream?.color_space || '',
          colorTransfer: vStream?.color_transfer || '',
          colorPrimaries: vStream?.color_primaries || '',
          colorRange: vStream?.color_range || '',
        });
      } catch {
        finish(emptyInfo);
      }
    });
    proc.on('error', () => {
      finish(emptyInfo);
    });
  });
}

function readPngDimensions(buf: Buffer): { width: number; height: number } | null {
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    if (width > 0 && height > 0) {
      return { width, height };
    }
  }
  return null;
}

function buildAtempoChain(speed: number): string {
  const clamped = Math.max(0.25, Math.min(4.0, speed || 1.0));
  if (Math.abs(clamped - 1.0) < 0.01) return '';
  const filters: string[] = [];
  let rem = clamped;
  while (rem > 2.0) {
    filters.push('atempo=2.0');
    rem /= 2.0;
  }
  while (rem < 0.5) {
    filters.push('atempo=0.5');
    rem /= 0.5;
  }
  filters.push(`atempo=${rem.toFixed(4)}`);
  return filters.join(',');
}

async function cleanupFiles(files: string[]): Promise<void> {
  for (const f of files) {
    try {
      await fs.unlink(f);
    } catch {
      // Ignore cleanup errors
    }
  }
}

interface ExportJobState {
  jobId: string;
  status: 'processing' | 'done' | 'error' | 'cancelled';
  progressPct: number;
  encodedSec: number;
  totalSec: number;
  outPath: string;
  inputTempFiles: string[];
  allTempFiles: string[];
  fileSize: number;
  resolution: string;
  bitrateMbps: string;
  encoderUsed: string;
  mimeType: string;
  error: string | null;
  activeProc: ReturnType<typeof spawn> | null;
  aborted: boolean;
  lastActivityAt: number;
}

const exportJobs = new Map<string, ExportJobState>();
const EXPORT_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const activeDesktopExportStreams = new Map<
  string,
  { fh: fs.FileHandle; targetPath: string; lastActivityAt: number }
>();

async function reapStaleDesktopExportStreams(): Promise<void> {
  const cutoffMs = Date.now() - EXPORT_IDLE_TIMEOUT_MS;
  for (const [sid, entry] of Array.from(activeDesktopExportStreams.entries())) {
    if (entry.lastActivityAt < cutoffMs) {
      activeDesktopExportStreams.delete(sid);
      await entry.fh.close().catch(() => {});
      await fs.unlink(entry.targetPath).catch(() => {});
    }
  }
}

function parseFfmpegTimeSec(stderrChunk: string): number | null {
  const matches = Array.from(stderrChunk.matchAll(/time=\s*(\d+):(\d+):(\d+(?:\.\d+)?)/g));
  if (matches.length === 0) return null;
  const last = matches[matches.length - 1];
  const hh = Number(last[1] || 0);
  const mm = Number(last[2] || 0);
  const ss = Number(last[3] || 0);
  const total = hh * 3600 + mm * 60 + ss;
  return Number.isFinite(total) && total >= 0 ? total : null;
}

function tryFreePort(port: number): boolean {
  let freed = false;
  const safePort = Math.trunc(Number(port));
  if (!Number.isFinite(safePort) || safePort <= 0 || safePort > 65535) return false;
  try {
    if (process.platform === 'win32') {
      const output = execFileSync('netstat', ['-ano'], {
        stdio: ['pipe', 'pipe', 'ignore'],
      }).toString();
      const lines = output.trim().split('\n');
      for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        const localAddr = parts[1] || '';
        const state = parts[3];
        const pid = parts[parts.length - 1] || '';
        const portRegex = new RegExp(`:${safePort}$`);
        if (
          portRegex.test(localAddr) &&
          state === 'LISTENING' &&
          /^\d+$/.test(pid) &&
          pid !== String(process.pid) &&
          pid !== '0'
        ) {
          console.log(`[Server] Freeing port ${safePort} by terminating stale process PID ${pid}...`);
          try {
            execFileSync('taskkill', ['/F', '/PID', pid], { stdio: 'ignore' });
            freed = true;
          } catch {
            // Process may already have terminated
          }
        }
      }
    } else {
      try {
        const pids = execFileSync('lsof', [`-ti:${safePort}`], { stdio: ['pipe', 'pipe', 'ignore'] })
          .toString()
          .trim();
        if (pids) {
          for (const pid of pids.split('\n')) {
            const cleanPid = pid.trim();
            if (/^\d+$/.test(cleanPid) && cleanPid !== String(process.pid)) {
              execFileSync('kill', ['-9', cleanPid], { stdio: 'ignore' });
              freed = true;
            }
          }
        }
      } catch {
        // Port not in use
      }
    }
  } catch {
    // Port not in use or netstat returned non-zero
  }
  if (freed) {
    try {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    } catch {
      // Ignore wait error
    }
  }
  return freed;
}

function startListening(
  server: http.Server,
  initialPort: number,
  host = '0.0.0.0',
  maxRetries = 10
): Promise<number> {
  return new Promise((resolve, reject) => {
    let port = initialPort;
    let retries = 0;
    let retriedCurrentPort = false;

    const onListening = () => {
      server.removeListener('error', onError);
      resolve(port);
    };

    const onError = (err: any) => {
      if (err.code === 'EADDRINUSE') {
        console.warn(`[Server] Port ${port} is already in use.`);
        if (!retriedCurrentPort && process.env.NODE_ENV !== 'production') {
          retriedCurrentPort = true;
          console.log(`[Server] Attempting to free port ${port} and retry...`);
          const wasKilled = tryFreePort(port);
          if (wasKilled) {
            setTimeout(() => {
              try {
                server.close(() => {
                  server.listen(port, host);
                });
              } catch {
                server.listen(port, host);
              }
            }, 300);
            return;
          }
        }
        if (retries < maxRetries) {
          retries++;
          port++;
          retriedCurrentPort = false;
          console.log(`[Server] Falling back to port ${port}...`);
          if (process.env.NODE_ENV !== 'production') {
            tryFreePort(port);
          }
          setTimeout(() => {
            try {
              server.close(() => {
                server.listen(port, host);
              });
            } catch {
              server.listen(port, host);
            }
          }, 150);
        } else {
          server.removeListener('listening', onListening);
          reject(err);
        }
      } else {
        server.removeListener('listening', onListening);
        reject(err);
      }
    };

    server.on('error', onError);
    server.on('listening', onListening);

    if (process.env.NODE_ENV !== 'production') {
      tryFreePort(port);
      tryFreePort(24678);
    }
    server.listen(port, host);
  });
}

interface PackedAssetEntry {
  mime: string;
  body: Buffer;
  etag: string;
}

const PACKED_ASSET_MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

function derivePakAesKey(): Buffer {
  const p1 = Buffer.from([0x54, 0x44, 0x4f, 0x43, 0x55, 0x54, 0x5f, 0x32]);
  const p2 = Buffer.from([0x30, 0x32, 0x36, 0x5f, 0x41, 0x45, 0x53, 0x5f]);
  const p3 = Buffer.from([0x47, 0x43, 0x4d, 0x5f, 0x50, 0x41, 0x4b, 0x5f]);
  const p4 = Buffer.from([0x56, 0x32, 0x5f, 0x4b, 0x45, 0x59, 0x21, 0x23]);
  return crypto.createHash('sha256').update(Buffer.concat([p1, p3, p2, p4])).digest();
}

function loadPackedSeaAssets(): Map<string, PackedAssetEntry> | null {
  try {
    const getBuiltin = (process as unknown as { getBuiltinModule?: (id: string) => any }).getBuiltinModule;
    const sea = getBuiltin ? getBuiltin('node:sea') : null;
    if (!sea || typeof sea.isSea !== 'function' || !sea.isSea()) return null;
    const rawView = sea.getAsset('app.pak');
    if (!rawView) return null;
    const rawBuf = Buffer.from(rawView);
    const magic = rawBuf.length >= 8 ? rawBuf.subarray(0, 8).toString('ascii') : '';
    let compressed: Buffer;
    if (magic === 'TDPK2\0\0\0') {
      if (rawBuf.length < 38) return null;
      const iv = rawBuf.subarray(8, 20);
      const authTag = rawBuf.subarray(20, 36);
      const ciphertext = rawBuf.subarray(36);
      const decipher = crypto.createDecipheriv('aes-256-gcm', derivePakAesKey(), iv);
      decipher.setAuthTag(authTag);
      compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } else if (magic === 'TDPK1\0\0\0') {
      const payload = Buffer.from(rawBuf.subarray(8));
      const key = Buffer.from('TDOCUT_PAK_V1_SEALED');
      for (let i = 0; i < payload.length; i++) {
        payload[i] ^= key[i % key.length];
      }
      compressed = payload;
    } else {
      return null;
    }
    const raw = zlib.inflateSync(compressed);
    let offset = 0;
    const count = raw.readUInt32LE(offset);
    offset += 4;
    const map = new Map<string, PackedAssetEntry>();
    for (let i = 0; i < count; i++) {
      const nameLen = raw.readUInt16LE(offset);
      const dataLen = raw.readUInt32LE(offset + 2);
      offset += 6;
      const rel = raw.subarray(offset, offset + nameLen).toString('utf8');
      offset += nameLen;
      const body = Buffer.from(raw.subarray(offset, offset + dataLen));
      offset += dataLen;
      const ext = path.extname(rel).toLowerCase();
      const mime = PACKED_ASSET_MIME_MAP[ext] || 'application/octet-stream';
      const etag = `"${crypto.createHash('sha1').update(body).digest('hex').slice(0, 16)}"`;
      map.set(rel, { mime, body, etag });
    }
    return map;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const httpServer = http.createServer(app);

  // Mirror Vercel security headers across local & Docker runtime
  app.use((_req: express.Request, res: express.Response, next: express.NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    next();
  });

  // When launched by TDOCUT Desktop host, require per-session cryptographic token injected by WebView2
  const desktopSessionKey = (process.env.TDOCUT_DESKTOP_SESSION_KEY || '').trim();
  if (desktopSessionKey) {
    const expectedKeyBuf = Buffer.from(desktopSessionKey, 'utf8');
    app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
      const provided = (req.get('x-tdocut-session') || '').trim();
      const providedBuf = Buffer.from(provided, 'utf8');
      if (
        providedBuf.length !== expectedKeyBuf.length ||
        !crypto.timingSafeEqual(providedBuf, expectedKeyBuf)
      ) {
        res.status(403).type('text/plain').send('Forbidden');
        return;
      }
      next();
    });
  }

  const apiLimiter = rateLimit({
    windowMs: 60_000,
    limit: (req) => {
      const ip = req.ip || req.socket?.remoteAddress || '';
      const isLoopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
      return isLoopback ? 3000 : 360;
    },
    standardHeaders: false,
    legacyHeaders: false,
    validate: false,
    message: { ok: false, error: 'Too many requests, please slow down.' },
  });
  const spaLimiter = rateLimit({
    windowMs: 60_000,
    limit: (req) => {
      const ip = req.ip || req.socket?.remoteAddress || '';
      const isLoopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
      return isLoopback ? 3000 : 600;
    },
    standardHeaders: false,
    legacyHeaders: false,
    validate: false,
  });
  app.use('/api', apiLimiter);

  // Mount Better Auth BEFORE express.json() so raw request streams remain intact
  app.all('/api/auth/*', async (req: express.Request, res: express.Response) => {
    await authHandler(req as any, res);
  });

  // JSON Body Parser for PostgreSQL Project payloads & metadata
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // Initialize PostgreSQL connection and schema on startup
  initPostgresDatabase().catch((err) => {
    console.warn('[PostgreSQL Startup Init]:', err.message);
  });

  // Periodic cleanup for export jobs whose client stopped polling (long renders stay alive while polled)
  setInterval(() => {
    const now = Date.now();
    for (const [id, job] of exportJobs.entries()) {
      if (now - job.lastActivityAt > EXPORT_IDLE_TIMEOUT_MS) {
        if (job.activeProc && !job.activeProc.killed) {
          try {
            job.activeProc.kill('SIGKILL');
          } catch {
            // Ignore
          }
        }
        cleanupFiles(job.allTempFiles).catch(() => {});
        exportJobs.delete(id);
      }
    }
    reapStaleDesktopExportStreams().catch(() => {});
  }, 5 * 60 * 1000);

  // ========================================================================
  // POSTGRESQL DATABASE API ENDPOINTS (Shared Hardened Handlers with Vercel)
  // ========================================================================

  app.all('/api/db/status', async (req: express.Request, res: express.Response) => {
    await dbStatusHandler(req as any, res);
  });

  app.all(['/api/admin', '/api/admin/*'], async (req: express.Request, res: express.Response) => {
    await dbStatusHandler(req as any, res);
  });

  app.all('/api/projects', async (req: express.Request, res: express.Response) => {
    await projectsHandler(req as any, res);
  });

  app.all('/api/projects/:id/trash', async (req: express.Request, res: express.Response) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    req.query = { ...req.query, id };
    await projectTrashHandler(req as any, res);
  });

  app.all('/api/projects/:id/duplicate', async (req: express.Request, res: express.Response) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    req.query = { ...req.query, id };
    await projectDuplicateHandler(req as any, res);
  });

  app.all('/api/projects/:id/snapshots', async (req: express.Request, res: express.Response) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    req.query = { ...req.query, id, snapshots: '1' };
    await projectByIdHandler(req as any, res);
  });

  app.all('/api/projects/:id', async (req: express.Request, res: express.Response) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    req.query = { ...req.query, id };
    await projectByIdHandler(req as any, res);
  });

  app.all('/api/settings', async (req: express.Request, res: express.Response) => {
    await settingsHandler(req as any, res);
  });

  app.all('/api/tts', async (req: express.Request, res: express.Response) => {
    await ttsHandler(req, res);
  });

  app.all('/api/ai-proxy', async (req: express.Request, res: express.Response) => {
    await aiProxyHandler(req as any, res);
  });

  app.all('/api/transcribe', async (req: express.Request, res: express.Response) => {
    await transcribeHandler(req as any, res);
  });

  app.all('/api/translate', async (req: express.Request, res: express.Response) => {
    await translateHandler(req as any, res);
  });

  const desktopPaths = resolveDesktopStoragePaths();
  let pendingDesktopAuthToken: string | null = null;
  if (desktopPaths.isDesktopPersistent) {
    process.env.WEBVIEW2_USER_DATA_FOLDER = desktopPaths.webView2UserDataDir;
    await Promise.all([
      fs.mkdir(desktopPaths.userDataDir, { recursive: true }),
      fs.mkdir(desktopPaths.projectsDir, { recursive: true }),
      fs.mkdir(desktopPaths.exportsDir, { recursive: true }),
      fs.mkdir(desktopPaths.mediaDir, { recursive: true }),
    ]).catch(() => {});
    try {
      const savedSessionRaw = await fs.readFile(
        path.join(desktopPaths.userDataDir, 'auth-session.json'),
        'utf8'
      );
      const parsedSession = JSON.parse(savedSessionRaw);
      if (typeof parsedSession?.token === 'string' && parsedSession.token.trim()) {
        pendingDesktopAuthToken = parsedSession.token.trim();
      }
    } catch {
      // No pre-existing desktop token file yet
    }
  }

  const isLoopbackRemote = (req: express.Request): boolean => {
    const ip = String(req.socket?.remoteAddress || '').trim();
    return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
  };

  const guardLocalRoute = (options?: { allowRemoteEnv?: boolean }) =>
    (req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (!isLoopbackRemote(req)) {
        if (!options?.allowRemoteEnv || process.env.TDOCUT_ALLOW_REMOTE_EXPORT !== '1') {
          res.status(403).json({ ok: false, error: 'Loopback access only' });
          return;
        }
      }
      const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
      if (secFetchSite === 'cross-site') {
        res.status(403).json({ ok: false, error: 'Cross-site request blocked' });
        return;
      }
      const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (rawOrigin) {
        try {
          const parsedOrigin = new URL(rawOrigin);
          const originHost = parsedOrigin.hostname.toLowerCase();
          const isLocalOrigin = originHost === '127.0.0.1' || originHost === 'localhost';
          if (!isLocalOrigin && !options?.allowRemoteEnv) {
            res.status(403).json({ ok: false, error: 'Untrusted request origin' });
            return;
          }
        } catch {
          res.status(403).json({ ok: false, error: 'Invalid request origin' });
          return;
        }
      }
      const method = req.method.toUpperCase();
      if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
        const ct = String(req.headers['content-type'] || '').toLowerCase();
        if (ct.startsWith('application/x-www-form-urlencoded') || ct.startsWith('text/plain')) {
          res.status(415).json({ ok: false, error: 'Unsupported content type' });
          return;
        }
      }
      next();
    };

  app.use('/api/desktop', guardLocalRoute());
  app.use('/api/local', guardLocalRoute());
  app.use('/api/export-video', guardLocalRoute({ allowRemoteEnv: true }));

  const writeAuthSessionAtomic = async (token: string) => {
    await fs.mkdir(desktopPaths.userDataDir, { recursive: true }).catch(() => {});
    const targetPath = path.join(desktopPaths.userDataDir, 'auth-session.json');
    const tempPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(
      tempPath,
      JSON.stringify({ token, receivedAtUtc: new Date().toISOString() }, null, 2),
      'utf8'
    );
    await fs.rename(tempPath, targetPath);
  };

  const readAuthSessionFromDisk = async () => {
    if (!desktopPaths.isDesktopPersistent) return;
    try {
      const raw = await fs.readFile(
        path.join(desktopPaths.userDataDir, 'auth-session.json'),
        'utf8'
      );
      const parsed = JSON.parse(raw);
      pendingDesktopAuthToken =
        typeof parsed?.token === 'string' && parsed.token.trim() ? parsed.token.trim() : null;
    } catch (err: any) {
      if (err?.code === 'ENOENT') {
        pendingDesktopAuthToken = null;
      }
    }
  };

  let ffmpegAvailableCache: boolean | null = null;
  app.post('/api/desktop/auth-callback', async (req: express.Request, res: express.Response) => {
    if (!isLoopbackRemote(req)) {
      res.status(403).json({ ok: false, error: 'Loopback only' });
      return;
    }
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (contentType && !contentType.includes('application/json')) {
      res.status(415).json({ ok: false, error: 'JSON body required' });
      return;
    }
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!token) {
      res.status(400).json({ ok: false, error: 'Missing token' });
      return;
    }
    pendingDesktopAuthToken = token;
    if (desktopPaths.isDesktopPersistent) {
      await writeAuthSessionAtomic(token).catch(() => {});
    }
    res.json({ ok: true });
  });

  app.get('/api/desktop/auth-session', async (req: express.Request, res: express.Response) => {
    if (!isLoopbackRemote(req)) {
      res.status(403).json({ ok: false, error: 'Loopback only' });
      return;
    }
    await readAuthSessionFromDisk();
    res.json({ ok: true, token: pendingDesktopAuthToken });
  });

  app.delete('/api/desktop/auth-session', async (req: express.Request, res: express.Response) => {
    if (!isLoopbackRemote(req)) {
      res.status(403).json({ ok: false, error: 'Loopback only' });
      return;
    }
    pendingDesktopAuthToken = null;
    if (desktopPaths.isDesktopPersistent) {
      await fs.unlink(path.join(desktopPaths.userDataDir, 'auth-session.json')).catch(() => {});
    }
    res.json({ ok: true });
  });

  const installedAppVersion = readInstalledAppVersion();

  app.get('/api/app-info', async (req: express.Request, res: express.Response) => {
    const hasLocalDatabase = resolveDatabaseConnectionInfo().configured;
    await readAuthSessionFromDisk();
    res.json({
      appName: 'TDOCUT',
      version: installedAppVersion,
      desktopBridgeVersion: 3,
      pid: process.pid,
      isDesktopApp: desktopPaths.isDesktopApp,
      hasLocalDatabase,
      cloudOrigin: 'https://tdocut.vercel.app',
      workspaceDir: desktopPaths.workspaceDir,
      userDataDir: desktopPaths.userDataDir,
      webView2UserDataDir: desktopPaths.webView2UserDataDir,
      projectsDir: desktopPaths.projectsDir,
      exportsDir: desktopPaths.exportsDir,
      mediaDir: desktopPaths.mediaDir,
      protocolScheme: 'tdocut',
      desktopAuthToken: isLoopbackRemote(req) ? pendingDesktopAuthToken : null,
    });
  });

  let cachedDesktopManifest: { payload: ReturnType<typeof parseDesktopReleaseManifest>; fetchedAtMs: number } | null = null;
  app.get('/desktop-version.json', apiLimiter, async (_req: express.Request, res: express.Response) => {
    const now = Date.now();
    if (cachedDesktopManifest?.payload && now - cachedDesktopManifest.fetchedAtMs < 5 * 60 * 1000) {
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(cachedDesktopManifest.payload);
      return;
    }
    try {
      const resp = await fetch(DESKTOP_LATEST_MANIFEST_URL, {
        headers: { 'User-Agent': 'TDOCUT-Server-Manifest-Proxy', Accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      });
      if (resp.ok) {
        const parsed = parseDesktopReleaseManifest(await resp.json());
        if (parsed) {
          cachedDesktopManifest = { payload: parsed, fetchedAtMs: now };
          res.setHeader('Cache-Control', 'public, max-age=60');
          res.json(parsed);
          return;
        }
      }
    } catch {
      // Fall through to cached manifest or 503
    }
    if (cachedDesktopManifest?.payload) {
      res.json(cachedDesktopManifest.payload);
      return;
    }
    res.status(503).json({ ok: false, error: 'Desktop release manifest temporarily unavailable' });
  });

  app.get('/api/health', async (req: express.Request, res: express.Response) => {
    const forceRefresh = getQueryFlag(req.query?.refresh);
    const localCaps = await probeLocalEngineCapabilities(forceRefresh).catch(() => null);
    let available = localCaps ? localCaps.ffmpegAvailable : ffmpegAvailableCache;
    if (available === null || available === undefined) {
      available = await new Promise<boolean>((resolve) => {
        try {
          const proc = spawn(resolveMediaBinary('ffmpeg'), ['-version'], { windowsHide: true });
          proc.on('close', (code) => resolve(code === 0));
          proc.on('error', () => resolve(false));
        } catch {
          resolve(false);
        }
      });
      ffmpegAvailableCache = available;
    }
    const mem = process.memoryUsage();
    res.json({
      ok: true,
      selfHosted: true,
      service: 'tdo-cut-local-server',
      runtime: 'express-nodejs',
      engine: available ? 'ffmpeg' : 'webcodecs-client',
      ffmpegAvailable: available,
      pythonAvailable: Boolean(localCaps?.pythonAvailable),
      pythonVersion: localCaps?.pythonVersion || null,
      csharpHostAvailable: Boolean(localCaps?.csharpHostAvailable),
      gpuEncoders: localCaps?.gpu.encoders || [],
      nvidiaGpu: localCaps?.gpu.nvidiaGpu || null,
      preferredGpuH264: localCaps?.gpu.preferredH264 || 'libx264',
      preferredGpuHevc: localCaps?.gpu.preferredHevc || 'libx265',
      packages: localCaps?.packages || null,
      features: localCaps?.features || null,
      uptimeSec: Math.round(process.uptime()),
      rssMb: Math.round(mem.rss / (1024 * 1024)),
      endpoints: {
        tts: '/api/tts',
        health: '/api/health',
        dbStatus: '/api/db/status',
        projects: '/api/projects',
        projectById: '/api/projects/:id',
        projectSnapshots: '/api/projects/:id/snapshots',
        projectTrash: '/api/projects/:id/trash',
        projectDuplicate: '/api/projects/:id/duplicate',
        settings: '/api/settings',
        aiProxy: '/api/ai-proxy',
        transcribe: '/api/transcribe',
        translate: '/api/translate',
        auth: '/api/auth/*',
        exportVideo: '/api/export-video',
        localCapabilities: '/api/local/capabilities',
        localSceneCut: '/api/local/scene-cut',
        localBeatDetect: '/api/local/beat-detect',
        localSilenceDetect: '/api/local/silence-detect',
        localContactSheet: '/api/local/contact-sheet',
        localCapCutDraftExport: '/api/local/capcut-draft/export',
        localTranscribe: '/api/local/transcribe',
        localCsharpAudit: '/api/local/csharp-audit',
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/local/capabilities', async (req: express.Request, res: express.Response) => {
    try {
      const caps = await probeLocalEngineCapabilities(getQueryFlag(req.query?.refresh));
      res.json({ ok: true, data: caps });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Capability probe failed',
      });
    }
  });

  app.post(
    '/api/local/scene-cut',
    express.raw({ type: 'application/octet-stream', limit: '500mb' }),
    async (req: express.Request, res: express.Response) => {
      const rawBody: unknown = req.body;
      if (typeof rawBody === 'string' || Array.isArray(rawBody) || !Buffer.isBuffer(rawBody) || rawBody.byteLength < 32) {
        res.status(400).json({ ok: false, error: 'Binary media payload is required.' });
        return;
      }
      const buf: Buffer = rawBody;
      const ext = getQueryString(req.query?.ext, 'mp4').replace(/[^a-z0-9]/gi, '') || 'mp4';
      const threshold = Math.max(0.05, Math.min(0.95, getQueryNumber(req.query?.threshold, 0.35)));
      const minSceneLen = Math.max(0.2, Math.min(10, getQueryNumber(req.query?.minSceneLen, 0.8)));
      try {
        const data = await withTempBinaryFile(buf, ext, (tmpPath) =>
          runPythonStudioBridge([
            'scene-cut',
            tmpPath,
            '--threshold',
            threshold.toFixed(3),
            '--min-scene-len',
            minSceneLen.toFixed(2),
          ])
        );
        res.json({ ok: true, data });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Local scene detection failed',
        });
      }
    }
  );

  app.post(
    '/api/local/beat-detect',
    express.raw({ type: 'application/octet-stream', limit: '500mb' }),
    async (req: express.Request, res: express.Response) => {
      const rawBody: unknown = req.body;
      if (typeof rawBody === 'string' || Array.isArray(rawBody) || !Buffer.isBuffer(rawBody) || rawBody.byteLength < 32) {
        res.status(400).json({ ok: false, error: 'Binary audio/video payload is required.' });
        return;
      }
      const buf: Buffer = rawBody;
      const ext = getQueryString(req.query?.ext, 'mp4').replace(/[^a-z0-9]/gi, '') || 'mp4';
      const sensitivity = Math.max(0.6, Math.min(3.5, getQueryNumber(req.query?.sensitivity, 1.35)));
      const minInterval = Math.max(0.1, Math.min(2.0, getQueryNumber(req.query?.minInterval, 0.28)));
      const minBpm = Math.max(40, Math.min(140, getQueryNumber(req.query?.minBpm, 60)));
      const maxBpm = Math.max(minBpm + 10, Math.min(220, getQueryNumber(req.query?.maxBpm, 180)));
      try {
        const data = await withTempBinaryFile(buf, ext, (tmpPath) =>
          runPythonStudioBridge([
            'beat-detect',
            tmpPath,
            '--sensitivity',
            sensitivity.toFixed(2),
            '--min-interval',
            minInterval.toFixed(2),
            '--min-bpm',
            String(minBpm),
            '--max-bpm',
            String(maxBpm),
          ])
        );
        res.json({ ok: true, data });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Local beat detection failed',
        });
      }
    }
  );

  app.post(
    '/api/local/silence-detect',
    express.raw({ type: 'application/octet-stream', limit: '500mb' }),
    async (req: express.Request, res: express.Response) => {
      const rawBody: unknown = req.body;
      if (typeof rawBody === 'string' || Array.isArray(rawBody) || !Buffer.isBuffer(rawBody) || rawBody.byteLength < 32) {
        res.status(400).json({ ok: false, error: 'Binary audio/video payload is required.' });
        return;
      }
      const buf: Buffer = rawBody;
      const ext = getQueryString(req.query?.ext, 'mp4').replace(/[^a-z0-9]/gi, '') || 'mp4';
      const noiseDb = Math.max(-80, Math.min(-10, getQueryNumber(req.query?.noiseDb, -34)));
      const minSilenceSec = Math.max(0.1, Math.min(5.0, getQueryNumber(req.query?.minSilenceSec, 0.45)));
      const minKeepSec = Math.max(0.1, Math.min(3.0, getQueryNumber(req.query?.minKeepSec, 0.25)));
      try {
        const data = await withTempBinaryFile(buf, ext, (tmpPath) =>
          runPythonStudioBridge([
            'silence-detect',
            tmpPath,
            '--noise-db',
            noiseDb.toFixed(1),
            '--min-silence-sec',
            minSilenceSec.toFixed(2),
            '--min-keep-sec',
            minKeepSec.toFixed(2),
          ])
        );
        res.json({ ok: true, data });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Local silence detection failed',
        });
      }
    }
  );

  app.post(
    '/api/local/waveform-peaks',
    express.raw({ type: 'application/octet-stream', limit: '500mb' }),
    async (req: express.Request, res: express.Response) => {
      const rawBody: unknown = req.body;
      if (typeof rawBody === 'string' || Array.isArray(rawBody) || !Buffer.isBuffer(rawBody) || rawBody.byteLength < 32) {
        res.status(400).json({ ok: false, error: 'Binary audio/video payload is required.' });
        return;
      }
      const buf: Buffer = rawBody;
      const ext = getQueryString(req.query?.ext, 'mp4').replace(/[^a-z0-9]/gi, '') || 'mp4';
      const targetBars = Math.max(24, Math.min(2400, Math.round(getQueryNumber(req.query?.bars, 360))));
      try {
        const peaks = await withTempBinaryFile(buf, ext, (tmpPath) =>
          new Promise<number[]>((resolve) => {
            const chunks: Buffer[] = [];
            const proc = spawn(
              resolveMediaBinary('ffmpeg'),
              ['-v', 'error', '-i', tmpPath, '-vn', '-ac', '1', '-ar', '8000', '-f', 'f32le', 'pipe:1'],
              { windowsHide: true }
            );
            const timer = setTimeout(() => {
              try { proc.kill(); } catch {}
              resolve([]);
            }, 35_000);
            proc.stdout?.on('data', (chunk: Buffer) => chunks.push(chunk));
            proc.on('close', () => {
              clearTimeout(timer);
              const pcmBytes = Buffer.concat(chunks);
              const sampleCount = Math.floor(pcmBytes.byteLength / 4);
              if (sampleCount <= 0) {
                resolve([0.03, 0.03, 0.03, 0.03]);
                return;
              }
              const rawEnv = new Float64Array(targetBars);
              const step = sampleCount / targetBars;
              let maxEnv = 0;
              for (let b = 0; b < targetBars; b++) {
                const start = Math.floor(b * step);
                const end = Math.max(start + 1, Math.min(sampleCount, Math.floor((b + 1) * step)));
                const stride = Math.max(1, Math.floor((end - start) / 48));
                let sumSq = 0;
                let peak = 0;
                let count = 0;
                for (let i = start; i < end; i += stride) {
                  const s = pcmBytes.readFloatLE(i * 4);
                  const a = Math.abs(s);
                  if (a > peak) peak = a;
                  sumSq += s * s;
                  count++;
                }
                const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
                const env = peak * 0.55 + rms * 0.45;
                rawEnv[b] = env;
                if (env > maxEnv) maxEnv = env;
              }
              if (maxEnv <= 0.0015) {
                resolve(Array.from({ length: targetBars }, () => 0.03));
                return;
              }
              const out: number[] = new Array(targetBars);
              for (let b = 0; b < targetBars; b++) {
                const norm = rawEnv[b] / maxEnv;
                out[b] = norm < 0.012 ? 0.03 : Number(Math.max(0.04, Math.min(1, norm)).toFixed(3));
              }
              resolve(out);
            });
            proc.on('error', () => {
              clearTimeout(timer);
              resolve([]);
            });
          })
        );
        res.json({ ok: true, peaks });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Waveform extraction failed',
        });
      }
    }
  );

  app.post(
    '/api/local/contact-sheet',
    express.raw({ type: 'application/octet-stream', limit: '500mb' }),
    async (req: express.Request, res: express.Response) => {
      const rawBody: unknown = req.body;
      if (typeof rawBody === 'string' || Array.isArray(rawBody) || !Buffer.isBuffer(rawBody) || rawBody.byteLength < 32) {
        res.status(400).json({ ok: false, error: 'Binary video payload is required.' });
        return;
      }
      const buf: Buffer = rawBody;
      const ext = getQueryString(req.query?.ext, 'mp4').replace(/[^a-z0-9]/gi, '') || 'mp4';
      const cols = Math.max(1, Math.min(8, Math.round(getQueryNumber(req.query?.cols, 4))));
      const rows = Math.max(1, Math.min(8, Math.round(getQueryNumber(req.query?.rows, 3))));
      const tileWidth = Math.max(120, Math.min(640, Math.round(getQueryNumber(req.query?.tileWidth, 280))));
      try {
        const data = await withTempBinaryFile(buf, ext, (tmpPath) =>
          runPythonStudioBridge(
            [
              'contact-sheet',
              tmpPath,
              '--cols',
              String(cols),
              '--rows',
              String(rows),
              '--tile-width',
              String(tileWidth),
              '--embed-base64',
            ],
            120_000
          )
        );
        res.json({ ok: true, data });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Local contact-sheet generation failed',
        });
      }
    }
  );

  app.post('/api/local/capcut-draft/export', async (req: express.Request, res: express.Response) => {
    const body = req.body as {
      folderSlug?: unknown;
      draftContent?: unknown;
      draftMetaInfo?: unknown;
    } | null;
    if (
      !body ||
      typeof body !== 'object' ||
      !body.draftContent ||
      typeof body.draftContent !== 'object' ||
      Array.isArray(body.draftContent) ||
      !body.draftMetaInfo ||
      typeof body.draftMetaInfo !== 'object' ||
      Array.isArray(body.draftMetaInfo)
    ) {
      res.status(400).json({ ok: false, error: 'Missing draftContent or draftMetaInfo payload.' });
      return;
    }
    try {
      const result = await writeCapCutDraftBundleToDesktop({
        folderSlug: String(body.folderSlug || 'TDOCUT_Draft'),
        draftContent: body.draftContent as Record<string, unknown>,
        draftMetaInfo: body.draftMetaInfo as Record<string, unknown>,
      });
      if (!result.ok) {
        res.status(404).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to write CapCut draft folder.',
      });
    }
  });

  app.post(
    '/api/local/transcribe',
    express.raw({ type: 'application/octet-stream', limit: '500mb' }),
    async (req: express.Request, res: express.Response) => {
      const rawBody: unknown = req.body;
      if (typeof rawBody === 'string' || Array.isArray(rawBody) || !Buffer.isBuffer(rawBody) || rawBody.byteLength < 32) {
        res.status(400).json({ ok: false, error: 'Binary audio payload is required.' });
        return;
      }
      const buf: Buffer = rawBody;
      const ext = getQueryString(req.query?.ext, 'wav').replace(/[^a-z0-9]/gi, '') || 'wav';
      const model = getQueryString(req.query?.model, 'base').replace(/[^a-z0-9._-]/gi, '') || 'base';
      const language = getQueryString(req.query?.language, 'auto').replace(/[^a-z0-9-]/gi, '') || 'auto';
      const device = getQueryString(req.query?.device, 'auto').replace(/[^a-z]/gi, '') || 'auto';
      try {
        const data = await withTempBinaryFile(buf, ext, (tmpPath) =>
          runPythonStudioBridge(
            [
              'transcribe',
              tmpPath,
              '--model',
              model,
              '--language',
              language,
              '--device',
              device,
            ],
            300_000
          )
        );
        res.json({ ok: true, data });
      } catch (err: any) {
        const isMissingDep = err?.code === 'MISSING_DEPENDENCY';
        res.status(isMissingDep ? 501 : 500).json({
          ok: false,
          missingDependency: isMissingDep ? 'faster-whisper' : undefined,
          error: err instanceof Error ? err.message : 'Local Faster-Whisper failed',
        });
      }
    }
  );

  app.post('/api/local/csharp-audit', async (req: express.Request, res: express.Response) => {
    const action = typeof req.body?.action === 'string' ? req.body.action : 'inspect';
    const fps = Math.max(12, Math.min(120, Math.round(getQueryNumber(req.body?.fps, 30))));
    const project = req.body?.project;
    if (!project || typeof project !== 'object' || Array.isArray(project)) {
      res.status(400).json({ ok: false, error: 'Missing project payload.' });
      return;
    }
    const jsonText = JSON.stringify(project);
    try {
      const result = await withTempBinaryFile(Buffer.from(jsonText, 'utf8'), 'json', async (tmpJson) => {
        if (action === 'export-edl') {
          return runCsharpHostCli(['--export-edl', tmpJson, String(fps)]);
        }
        if (action === 'export-fcpxml') {
          return runCsharpHostCli(['--export-fcpxml', tmpJson, String(fps)]);
        }
        if (action === 'chapters') {
          return runCsharpHostCli(['--chapters', tmpJson]);
        }
        if (action === 'validate') {
          return runCsharpHostCli(['--validate', tmpJson], 25_000, [0, 1]);
        }
        return runCsharpHostCli(['--inspect', tmpJson], 25_000, [0, 1]);
      });
      let parsedJson: unknown = null;
      if (action === 'inspect') {
        try {
          parsedJson = JSON.parse(result.stdout);
        } catch {
          parsedJson = null;
        }
      }
      res.json({
        ok: true,
        action,
        mode: result.mode,
        output: result.stdout,
        ...(parsedJson ? { report: parsedJson } : {}),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'C# TdoCutHost execution failed',
      });
    }
  });

  app.get('/api/export-video/status/:jobId', (req: express.Request, res: express.Response) => {
    const jobId = typeof req.params.jobId === 'string' ? req.params.jobId : '';
    const job = exportJobs.get(jobId);
    if (!job) {
      res.status(404).json({ error: 'Export job not found' });
      return;
    }
    job.lastActivityAt = Date.now();
    res.json({
      jobId: job.jobId,
      status: job.status,
      progressPct: job.progressPct,
      encodedSec: job.encodedSec,
      totalSec: job.totalSec,
      fileSize: job.fileSize,
      resolution: job.resolution,
      bitrateMbps: job.bitrateMbps,
      encoderUsed: job.encoderUsed,
      mimeType: job.mimeType,
      error: job.error,
    });
  });

  app.post('/api/export-video/cancel/:jobId', async (req: express.Request, res: express.Response) => {
    const jobId = typeof req.params.jobId === 'string' ? req.params.jobId : '';
    const job = exportJobs.get(jobId);
    if (job) {
      job.aborted = true;
      job.status = 'cancelled';
      const proc = job.activeProc;
      if (proc && proc.exitCode === null && proc.signalCode === null) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 1500);
          proc.once('close', () => {
            clearTimeout(timer);
            resolve();
          });
          try {
            if (!proc.killed) proc.kill('SIGKILL');
          } catch {
            clearTimeout(timer);
            resolve();
          }
        });
      }
      await cleanupFiles(job.allTempFiles);
      exportJobs.delete(jobId);
    }
    res.json({ ok: true });
  });

  app.get('/api/export-video/chunk/:jobId', async (req: express.Request, res: express.Response) => {
    const jobId = typeof req.params.jobId === 'string' ? req.params.jobId : '';
    const job = exportJobs.get(jobId);
    if (!job || job.status !== 'done' || job.fileSize <= 0) {
      res.status(404).json({ error: 'Export output not ready' });
      return;
    }
    job.lastActivityAt = Date.now();
    const rawOffset = req.query?.offset === undefined ? 0 : getQueryNumber(req.query.offset, -1);
    if (!Number.isFinite(rawOffset) || rawOffset < 0) {
      res.status(400).json({ error: 'Invalid offset parameter' });
      return;
    }
    const offset = Math.floor(rawOffset);
    const maxChunk = 16 * 1024 * 1024; // 16 MB max per chunk (safely below Cloud Run 32 MB limit)
    const rawLen = req.query?.length === undefined ? maxChunk : getQueryNumber(req.query.length, -1);
    if (!Number.isFinite(rawLen) || rawLen <= 0) {
      res.status(400).json({ error: 'Invalid length parameter' });
      return;
    }
    const reqLen = Math.max(1, Math.min(maxChunk, Math.floor(rawLen)));
    if (offset >= job.fileSize) {
      res.status(416).json({ error: 'Offset out of range' });
      return;
    }
    const endByte = Math.min(job.fileSize - 1, offset + reqLen - 1);
    const sliceLen = endByte - offset + 1;
    const isFinalChunk = endByte >= job.fileSize - 1;

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(sliceLen));
    res.setHeader('X-Chunk-Start', String(offset));
    res.setHeader('X-Chunk-End', String(endByte));
    res.setHeader('X-Total-Size', String(job.fileSize));

    const completed = await new Promise<boolean>((resolve) => {
      const readStream = createReadStream(job.outPath, { start: offset, end: endByte });
      readStream.on('error', () => {
        readStream.destroy();
        resolve(false);
      });
      res.on('finish', () => resolve(true));
      res.on('close', () => {
        if (!res.writableEnded) {
          readStream.destroy();
          resolve(false);
        } else {
          resolve(true);
        }
      });
      readStream.pipe(res);
    });

    if (isFinalChunk && completed && res.writableEnded) {
      await cleanupFiles(job.allTempFiles);
      exportJobs.delete(jobId);
    }
  });

  app.post(
    '/api/export-video',
    express.raw({ type: 'application/octet-stream', limit: '1500mb' }),
    async (req: express.Request, res: express.Response) => {
      const rawBody: unknown = req.body;
      if (typeof rawBody === 'string' || Array.isArray(rawBody) || !Buffer.isBuffer(rawBody) || rawBody.byteLength < 8) {
        res.status(400).json({ error: 'Invalid binary export payload' });
        return;
      }
      const bodyBuf: Buffer = rawBody;
      const bodyByteLength = bodyBuf.byteLength;

      const isAsyncMode = getQueryFlag(req.query?.async);
      const jobId = crypto.randomBytes(6).toString('hex');
      const tmpDir = os.tmpdir();
      const inputTempFiles: string[] = [];
      const allTempFiles: string[] = [];

      const jobState: ExportJobState = {
        jobId,
        status: 'processing',
        progressPct: 5,
        encodedSec: 0,
        totalSec: 1,
        outPath: '',
        inputTempFiles,
        allTempFiles,
        fileSize: 0,
        resolution: '1080×1920',
        bitrateMbps: '8.5',
        encoderUsed: 'libx264',
        mimeType: 'video/mp4',
        error: null,
        activeProc: null,
        aborted: false,
        lastActivityAt: Date.now(),
      };

      const onClientAbort = () => {
        if (isAsyncMode) return;
        jobState.aborted = true;
        if (jobState.activeProc && !jobState.activeProc.killed) {
          try {
            jobState.activeProc.kill('SIGKILL');
          } catch {
            // Ignore
          }
        }
      };
      req.on('aborted', onClientAbort);
      res.on('close', () => {
        if (!isAsyncMode && !res.writableEnded) {
          onClientAbort();
        }
      });

      try {
        const metaLen = bodyBuf.readUInt32BE(0);
        if (4 + metaLen > bodyByteLength) {
          res.status(400).json({ error: 'Corrupted metadata header length' });
          return;
        }
        const metaJsonStr = bodyBuf.subarray(4, 4 + metaLen).toString('utf8');
        const meta = JSON.parse(metaJsonStr) as ExportRequestPayload;
        if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
          res.status(400).json({ error: 'Invalid export metadata object' });
          return;
        }
        const binaryStartOffset = 4 + metaLen;

        const reqW = Math.max(2, Math.round((Number(meta.width) || 1920) / 2) * 2);
        const reqH = Math.max(2, Math.round((Number(meta.height) || 1080) / 2) * 2);
        const safeFps = Math.max(24, Math.min(60, Math.round(Number(meta.fps) || 30)));
        const outExt =
          meta.format === 'mov'
            ? 'mov'
            : meta.format === 'webm'
            ? 'webm'
            : 'mp4';

        const mediaList = Array.isArray(meta.mediaFiles) ? meta.mediaFiles : [];
        if (mediaList.length === 0) {
          res.status(400).json({ error: 'Missing mediaFiles array in export metadata' });
          await cleanupFiles(allTempFiles);
          return;
        }
        // 1. Write uploaded media blobs to disk and probe audio + native resolution + duration
        const mediaPaths: string[] = [];
        const mediaInfoList: ProbedMediaInfo[] = [];

        for (let i = 0; i < mediaList.length; i++) {
          const mf = mediaList[i];
          const byteOffset = Number(mf?.byteOffset);
          const byteLength = Number(mf?.byteLength);
          if (
            !Number.isFinite(byteOffset) ||
            !Number.isFinite(byteLength) ||
            byteOffset < 0 ||
            byteLength <= 0 ||
            binaryStartOffset + byteOffset >= bodyByteLength
          ) {
            res.status(400).json({ error: `Invalid media file byte range at index ${i}` });
            await cleanupFiles(allTempFiles);
            return;
          }
          const rawMfExt = typeof mf?.ext === 'string' ? mf.ext : 'mp4';
          const cleanExt = rawMfExt.replace(/[^a-z0-9]/gi, '') || 'mp4';
          const filePath = resolveContainedFilePath(tmpDir, `tdocut_${jobId}_in_${i}.${cleanExt}`);
          if (!filePath) {
            res.status(400).json({ error: `Invalid media filename extension at index ${i}` });
            await cleanupFiles(allTempFiles);
            return;
          }
          const start = binaryStartOffset + byteOffset;
          const end = Math.min(bodyByteLength, start + byteLength);
          await fs.writeFile(filePath, bodyBuf.subarray(start, end));
          inputTempFiles.push(filePath);
          allTempFiles.push(filePath);
          mediaPaths.push(filePath);
          const info = await probeMediaStreamInfo(filePath);
          mediaInfoList.push(info);
        }

        // Release raw upload buffer from Node.js heap immediately after writing temp files
        (req as unknown as { body: unknown }).body = null;

        const vSegs = Array.isArray(meta.videoSegments) ? meta.videoSegments : [];
        if (vSegs.length === 0) {
          res.status(400).json({ error: 'No video segments provided' });
          await cleanupFiles(allTempFiles);
          return;
        }
        for (let si = 0; si < vSegs.length; si++) {
          const mIdx = Number(vSegs[si]?.mediaIndex);
          if (!Number.isInteger(mIdx) || mIdx < 0 || mIdx >= mediaPaths.length) {
            res.status(400).json({ error: `Invalid video segment mediaIndex at ${si}` });
            await cleanupFiles(allTempFiles);
            return;
          }
        }

        let safeW = reqW;
        let safeH = reqH;
        const primaryProbed = mediaInfoList[vSegs[0].mediaIndex];
        if (
          meta.respectNativeResolution === true &&
          primaryProbed &&
          primaryProbed.width >= reqW &&
          primaryProbed.height >= reqH
        ) {
          const pRatio = primaryProbed.width / primaryProbed.height;
          const reqRatio = reqW / reqH;
          if (Math.abs(pRatio - reqRatio) < 0.25) {
            safeW = Math.max(2, Math.round(primaryProbed.width / 2) * 2);
            safeH = Math.max(2, Math.round(primaryProbed.height / 2) * 2);
          }
        }
        const scaleRatioX = safeW / reqW;
        const scaleRatioY = safeH / reqH;

        // 2. Write and validate overlay sprite PNGs on disk
        const overlayPaths: Array<{
          path: string;
          startTime: number;
          endTime: number;
          x: number;
          y: number;
          frameWidth: number;
          frameHeight: number;
          frameCount: number;
        }> = [];
        const metaOverlays = Array.isArray(meta.overlays) ? meta.overlays : [];
        for (let k = 0; k < metaOverlays.length; k++) {
          const ov = metaOverlays[k];
          if (!ov || typeof ov.pngBase64 !== 'string' || ov.pngBase64.length < 100) continue;
          const rawB64 = ov.pngBase64.replace(/^data:image\/\w+;base64,/, '');
          const pngBuf = Buffer.from(rawB64, 'base64');
          const pngDims = readPngDimensions(pngBuf);
          if (!pngDims) continue;

          const ovPath = resolveContainedFilePath(tmpDir, `tdocut_${jobId}_ov_${k}.png`);
          if (!ovPath) continue;
          await fs.writeFile(ovPath, pngBuf);
          inputTempFiles.push(ovPath);
          allTempFiles.push(ovPath);

          const finiteNumOr = (v: unknown, fallback: number): number => {
            const n = Number(v);
            return Number.isFinite(n) ? n : fallback;
          };
          const rawFc = Math.max(1, Math.round(finiteNumOr(ov.frameCount, 1)));
          const actualFw =
            rawFc > 1
              ? Math.max(2, Math.floor(pngDims.width / rawFc / 2) * 2)
              : pngDims.width;
          const actualFh = pngDims.height;

          overlayPaths.push({
            path: ovPath,
            startTime: Math.max(0, finiteNumOr(ov.startTime, 0)),
            endTime: Math.max(0.1, finiteNumOr(ov.endTime, finiteNumOr(meta.totalDurationSec, 1))),
            x: Math.max(0, Math.min(safeW - 2, Math.round(finiteNumOr(ov.x, 0) * scaleRatioX))),
            y: Math.max(0, Math.min(safeH - 2, Math.round(finiteNumOr(ov.y, 0) * scaleRatioY))),
            frameWidth: actualFw,
            frameHeight: actualFh,
            frameCount: rawFc,
          });
        }

        if (jobState.aborted) {
          await cleanupFiles(allTempFiles);
          return;
        }

        const outPath = path.join(tmpDir, `tdocut_${jobId}_out.${outExt}`);
        allTempFiles.push(outPath);

        const totalTargetDur = Math.max(
          0.5,
          Number(meta.totalDurationSec) > 0
            ? Number(meta.totalDurationSec)
            : vSegs.reduce((acc, s) => acc + Math.max(0.1, s.duration || 0), 0)
        );
        const mimeType =
          outExt === 'webm'
            ? 'video/webm'
            : outExt === 'mov'
            ? 'video/quicktime'
            : 'video/mp4';

        jobState.outPath = outPath;
        jobState.totalSec = totalTargetDur;
        jobState.resolution = `${safeW}×${safeH}`;
        jobState.mimeType = mimeType;

        // Compute Studio HD target bitrate & VBV ceiling (in kbps)
        const pixelCount = safeW * safeH;
        const baseKbps =
          pixelCount >= 3840 * 2000
            ? 55000
            : pixelCount >= 2500 * 1400
            ? 34000
            : pixelCount >= 1900 * 1000
            ? 20000
            : pixelCount >= 1200 * 700
            ? 12000
            : 6000;
        const modeMult =
          meta.bitrateMode === 'higher'
            ? 1.45
            : meta.bitrateMode === 'lower'
            ? 0.72
            : 1.0;
        const fpsMult = safeFps >= 50 ? 1.25 : 1.0;
        const studioFloorKbps = Math.round(baseKbps * modeMult * fpsMult);
        const requestedKbps = meta.videoBitsPerSecond
          ? Math.round(meta.videoBitsPerSecond / 1000)
          : meta.targetBitrateMbps
          ? Math.round(meta.targetBitrateMbps * 1000)
          : studioFloorKbps;
        const targetKbps = Math.max(
          5000,
          Math.min(85000, Math.max(requestedKbps, studioFloorKbps))
        );
        const minRateKbps = Math.round(targetKbps * 0.75);
        const bufSizeKbps = Math.round(targetKbps * 2.0);
        const maxDim = Math.max(safeW, safeH);

        // Check whether any input video actually requires 10-bit HLG/PQ HDR -> SDR conversion
        const hasAnyHdrSegment = vSegs.some((seg) => {
          const p = mediaInfoList[seg.mediaIndex];
          return (
            p &&
            (p.colorTransfer === 'arib-std-b67' || p.colorTransfer === 'smpte2084')
          );
        });

        const localCaps = await probeLocalEngineCapabilities().catch(() => null);
        const allowGpuHardware = meta.preferGpuEncoder !== false && outExt !== 'webm' && meta.codec !== 'av1' && meta.codec !== 'prores4444';
        const hwH264 = localCaps?.gpu.preferredH264 && localCaps.gpu.preferredH264 !== 'libx264' ? localCaps.gpu.preferredH264 : null;
        const hwHevc = localCaps?.gpu.preferredHevc && localCaps.gpu.preferredHevc !== 'libx265' ? localCaps.gpu.preferredHevc : null;
        const selectedHwCodec = allowGpuHardware ? (meta.codec === 'hevc' ? hwHevc : hwH264) : null;

        const buildFfmpegCommandArgs = (
          includeOverlays: boolean,
          enableHdrToneMap: boolean,
          useHardwareGpu: boolean = Boolean(selectedHwCodec)
        ): string[] => {
          const ffArgs: string[] = ['-y', '-threads', '0'];
          let nextInputIdx = 0;

          // Add each video segment as an input with safe clamped seek
          const vSegInputIndices: number[] = [];
          const vSegTrimOffsets: number[] = [];
          vSegs.forEach((seg) => {
            const mIdx = seg.mediaIndex;
            const probed = mediaInfoList[mIdx];
            const spd = Math.max(0.25, Math.min(4.0, seg.speed || 1.0));
            let srcIn = Math.max(0, Number((seg.sourceIn || 0).toFixed(3)));
            if (probed && probed.duration > 0.25 && srcIn >= probed.duration - 0.1) {
              srcIn = Math.max(0, Number((probed.duration - 0.2).toFixed(3)));
            }
            const outDur = Math.max(0.1, Number((seg.duration || 1.0).toFixed(3)));
            const srcDur = Number((outDur * spd).toFixed(3));

            // To completely prevent 0.8s initial freeze and audio/video desync:
            // If srcIn <= 1.0s, demux without input -ss so FFmpeg decodes cleanly from frame 0 with exact PTS 0.
            // If srcIn > 1.0s, seek to (srcIn - 0.5s) on input and trim from 0.5s via filter!
            if (srcIn <= 1.0) {
              ffArgs.push('-t', String(Number((srcIn + srcDur + 0.6).toFixed(3))), '-i', mediaPaths[mIdx]);
              vSegTrimOffsets.push(srcIn);
            } else {
              const seekPre = Number((srcIn - 0.5).toFixed(3));
              ffArgs.push('-ss', String(seekPre), '-t', String(Number((srcDur + 1.0).toFixed(3))), '-i', mediaPaths[mIdx]);
              vSegTrimOffsets.push(0.5);
            }
            vSegInputIndices.push(nextInputIdx++);
          });

          // Add each overlay sprite / PNG as a loop-buffered input matching output framerate (decoded ONCE in memory)
          const ovInputIndices: number[] = [];
          const activeOverlays = includeOverlays ? overlayPaths : [];
          activeOverlays.forEach((ov) => {
            ffArgs.push('-framerate', String(safeFps), '-loop', '1', '-i', ov.path);
            ovInputIndices.push(nextInputIdx++);
          });

          // Add any external Track 1 / PIP audio segments as fast-seeked inputs
          const rawAudioSegs = Array.isArray(meta.audioSegments) ? meta.audioSegments : [];
          const validAudioSegs = rawAudioSegs.filter(
            (a) => a && !a.muted && (a.volume ?? 100) > 0 && mediaInfoList[a.mediaIndex]?.hasAudio
          );
          const extAudioInputIndices: number[] = [];
          validAudioSegs.forEach((aseg) => {
            const mIdx = aseg.mediaIndex;
            const probed = mediaInfoList[mIdx];
            let srcIn = Math.max(0, Number((aseg.sourceIn || 0).toFixed(3)));
            if (probed && probed.duration > 0.25 && srcIn >= probed.duration - 0.1) {
              srcIn = Math.max(0, Number((probed.duration - 0.2).toFixed(3)));
            }
            const dur = Math.max(0.1, Number((aseg.duration || 1.0).toFixed(3)));
            ffArgs.push('-ss', String(srcIn), '-t', String(dur), '-i', mediaPaths[mIdx]);
            extAudioInputIndices.push(nextInputIdx++);
          });

          const filterParts: string[] = [];
          const concatPairs: string[] = [];

          vSegs.forEach((seg, idx) => {
            const inIdx = vSegInputIndices[idx];
            const trimOffset = vSegTrimOffsets[idx] || 0;
            const mIdx = seg.mediaIndex;
            const probed = mediaInfoList[mIdx];
            const spd = Math.max(0.25, Math.min(4.0, seg.speed || 1.0));
            const outDur = Math.max(0.1, Number((seg.duration || 1.0).toFixed(3)));

            const vChain: string[] = [
              `trim=start=${trimOffset.toFixed(3)}:duration=${(outDur * spd).toFixed(3)}`,
              `setpts=(PTS-STARTPTS)/${spd.toFixed(4)}`,
              `fps=${safeFps}`,
            ];

            // Optional spatial crop if user cropped this clip
            const cL = Math.max(0, Math.min(45, Number(seg.cropLeft || 0)));
            const cR = Math.max(0, Math.min(45, Number(seg.cropRight || 0)));
            const cT = Math.max(0, Math.min(45, Number(seg.cropTop || 0)));
            const cB = Math.max(0, Math.min(45, Number(seg.cropBottom || 0)));
            if (cL > 0.5 || cR > 0.5 || cT > 0.5 || cB > 0.5) {
              const keepW = Math.max(0.1, (100 - cL - cR) / 100).toFixed(4);
              const keepH = Math.max(0.1, (100 - cT - cB) / 100).toFixed(4);
              const offX = (cL / 100).toFixed(4);
              const offY = (cT / 100).toFixed(4);
              vChain.push(
                `crop=trunc(iw*${keepW}/2)*2:trunc(ih*${keepH}/2)*2:trunc(iw*${offX}):trunc(ih*${offY})`
              );
            }

            // Detect 10-bit HLG / PQ HDR smartphone footage (e.g. iPhone Dolby Vision / HLG)
            const isHdrInput =
              enableHdrToneMap &&
              probed &&
              (probed.colorTransfer === 'arib-std-b67' ||
                probed.colorTransfer === 'smpte2084');

            const safeFin = (v: unknown, d: number = 0): number => {
              const n = Number(v);
              return Number.isFinite(n) ? n : d;
            };
            const userScale = Math.max(0.1, Math.min(5.0, safeFin(seg.scale, 100) / 100));
            const userPosX = Math.round(safeFin(seg.posX, 0) * scaleRatioX);
            const userPosY = Math.round(safeFin(seg.posY, 0) * scaleRatioY);

            if (isHdrInput) {
              const tin =
                probed.colorTransfer === 'smpte2084' ? 'smpte2084' : 'arib-std-b67';
              const min =
                probed.colorSpace === 'bt2020c' ? 'bt2020c' : 'bt2020nc';
              const rin = probed.colorRange === 'pc' ? 'pc' : 'tv';
              vChain.push(
                `zscale=tin=${tin}:pin=bt2020:min=${min}:rin=${rin}:t=bt709:p=bt709:m=bt709:r=tv`,
                `scale=${safeW}:${safeH}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos+accurate_rnd+full_chroma_int`,
                `scale='trunc(iw*${userScale.toFixed(3)}/2)*2':'trunc(ih*${userScale.toFixed(3)}/2)*2':flags=lanczos+accurate_rnd`,
                `pad='max(iw,${safeW})':'max(ih,${safeH})':'(ow-iw)/2+${userPosX}':'(oh-ih)/2+${userPosY}':black`,
                `crop=${safeW}:${safeH}:'(iw-${safeW})/2':'(ih-${safeH})/2'`,
                `unsharp=5:5:0.6:5:5:0.0`,
                `setsar=1`,
                `format=yuv420p`
              );
            } else {
              vChain.push(
                `scale=${safeW}:${safeH}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos+accurate_rnd+full_chroma_int`,
                `scale='trunc(iw*${userScale.toFixed(3)}/2)*2':'trunc(ih*${userScale.toFixed(3)}/2)*2':flags=lanczos+accurate_rnd`,
                `pad='max(iw,${safeW})':'max(ih,${safeH})':'(ow-iw)/2+${userPosX}':'(oh-ih)/2+${userPosY}':black`,
                `crop=${safeW}:${safeH}:'(iw-${safeW})/2':'(ih-${safeH})/2'`,
                `unsharp=5:5:0.6:5:5:0.0`,
                `setsar=1`,
                `format=yuv420p`
              );
            }

            if (seg.flipH) vChain.push('hflip');
            if (seg.flipV) vChain.push('vflip');
            const safeRot = Number.isFinite(Number(seg.rotation)) ? Number(seg.rotation) : 0;
            if (Math.abs(safeRot) > 0.1) {
              const rad = ((safeRot * Math.PI) / 180).toFixed(4);
              vChain.push(`rotate=${rad}:fillcolor=black`);
            }
            const safeBriVal = Number.isFinite(Number(seg.brightness)) ? Number(seg.brightness) : 0;
            const safeConVal = Number.isFinite(Number(seg.contrast)) ? Number(seg.contrast) : 0;
            const safeSatVal = Number.isFinite(Number(seg.saturation)) ? Number(seg.saturation) : 0;
            const bri = Number((safeBriVal / 100).toFixed(2));
            const con = Number((1 + safeConVal / 100).toFixed(2));
            const sat = Number((1 + safeSatVal / 100).toFixed(2));
            if (bri !== 0 || con !== 1 || sat !== 1) {
              vChain.push(`eq=brightness=${bri}:contrast=${con}:saturation=${sat}`);
            }
            const safeWarmRaw = Number.isFinite(Number(seg.warmth)) ? Number(seg.warmth) : 0;
            const warm = Math.max(-100, Math.min(100, safeWarmRaw));
            if (Math.abs(warm) > 1) {
              const rs = Number((warm / 280).toFixed(3));
              const bs = Number((-warm / 280).toFixed(3));
              vChain.push(`colorbalance=rs=${rs}:rm=${rs}:bs=${bs}:bm=${bs}`);
            }
            const vig = Number.isFinite(Number(seg.vignette)) ? Number(seg.vignette) : 0;
            if (vig > 2) {
              const angleRad = Math.min(1.35, 0.25 + (vig / 100) * 1.1).toFixed(3);
              vChain.push(`vignette=angle=${angleRad}`);
            }
            if (seg.transitionType && seg.transitionType !== 'none') {
              const safeTDur = Number.isFinite(Number(seg.transitionDuration)) ? Number(seg.transitionDuration) : 0.5;
              const tDur = Math.max(0.15, Math.min(outDur * 0.5, safeTDur));
              vChain.push(`fade=t=in:st=0:d=${tDur.toFixed(2)}`);
            }
            vChain.push(
              `trim=0:${outDur.toFixed(3)}`,
              `setpts=PTS-STARTPTS`
            );

            filterParts.push(`[${inIdx}:v]${vChain.join(',')}[vseg${idx}]`);

            // Bulletproof 48kHz stereo audio chain for segment idx
            const hasAud = Boolean(probed?.hasAudio);
            const vol = seg.muted ? 0 : Math.max(0, Math.min(2.0, (seg.volume ?? 100) / 100));

            if (hasAud && vol > 0.001) {
              const aChain: string[] = [
                `atrim=start=${trimOffset.toFixed(3)}:duration=${(outDur * spd).toFixed(3)}`,
                `asetpts=PTS-STARTPTS`,
                `aresample=48000:async=1:first_pts=0`,
              ];
              const atempo = buildAtempoChain(spd);
              if (atempo) aChain.push(atempo);
              if (Math.abs(vol - 1.0) > 0.01) {
                aChain.push(`volume=${vol.toFixed(2)}`);
              }
              aChain.push(
                'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo',
                `atrim=0:${outDur.toFixed(3)}`,
                'asetpts=PTS-STARTPTS'
              );
              filterParts.push(`[${inIdx}:a]${aChain.join(',')}[aseg${idx}]`);
            } else {
              filterParts.push(
                `anullsrc=r=48000:cl=stereo,atrim=0:${outDur.toFixed(
                  3
                )},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[aseg${idx}]`
              );
            }

            concatPairs.push(`[vseg${idx}][aseg${idx}]`);
          });

          if (vSegs.length === 1) {
            filterParts.push(`[vseg0]null[vcat]`);
            filterParts.push(`[aseg0]anull[acat]`);
          } else {
            filterParts.push(
              `${concatPairs.join('')}concat=n=${vSegs.length}:v=1:a=1[vcat][acat]`
            );
          }

          // Convert overlay PNGs ONCE to yuva420p and loop in-memory so the main video NEVER undergoes yuv420p->rgba->yuv420p color range distortion!
          let currentVLabel = '[vcat]';
          activeOverlays.forEach((ov, k) => {
            const inputIdx = ovInputIndices[k];
            const nextVLabel = `[vov${k}]`;
            const sTime = ov.startTime.toFixed(3);
            const eTime = ov.endTime.toFixed(3);
            const needScale = Math.abs(scaleRatioX - 1) > 0.02 || Math.abs(scaleRatioY - 1) > 0.02;
            const targetFw = Math.max(2, Math.round((ov.frameWidth * scaleRatioX) / 2) * 2);
            const targetFh = Math.max(2, Math.round((ov.frameHeight * scaleRatioY) / 2) * 2);

            if (ov.frameCount > 1) {
              const animLbl = `[ov_anim_${k}]`;
              const scaleStep = needScale ? `,scale=${targetFw}:${targetFh}:flags=lanczos+accurate_rnd+full_chroma_int` : '';
              filterParts.push(
                `[${inputIdx}:v]format=yuva420p,loop=loop=-1:size=1:start=0,fps=16,crop=${ov.frameWidth}:${ov.frameHeight}:'${ov.frameWidth}*mod(n,${ov.frameCount})':0${scaleStep},trim=0:${eTime},setpts=PTS-STARTPTS${animLbl}`
              );
              filterParts.push(
                `${currentVLabel}${animLbl}overlay=x=${ov.x}:y=${ov.y}:format=yuv420:eof_action=pass:enable='between(t,${sTime},${eTime})'${nextVLabel}`
              );
            } else {
              const scLbl = `[ov_sc_${k}]`;
              const scaleStep = needScale ? `,scale=${targetFw}:${targetFh}:flags=lanczos+accurate_rnd+full_chroma_int` : '';
              filterParts.push(
                `[${inputIdx}:v]format=yuva420p,setpts=PTS-STARTPTS${scaleStep}${scLbl}`
              );
              filterParts.push(
                `${currentVLabel}${scLbl}overlay=x=${ov.x}:y=${ov.y}:format=yuv420:eof_action=pass:enable='between(t,${sTime},${eTime})'${nextVLabel}`
              );
            }
            currentVLabel = nextVLabel;
          });

          const finalVLabel = '[vfinal]';
          filterParts.push(`${currentVLabel}setpts=PTS-STARTPTS,format=yuv420p${finalVLabel}`);

          // Mix any external Track 1 / PIP audio clips if present
          let currentALabel = '[acat]';
          if (validAudioSegs.length > 0) {
            const mixInputs: string[] = [currentALabel];
            validAudioSegs.forEach((aseg, aIdx) => {
              const inIdx = extAudioInputIndices[aIdx];
              const rawStart = Number(aseg.startTime);
              const rawVol = Number(aseg.volume);
              const delayMs = Math.max(0, Math.round((Number.isFinite(rawStart) ? rawStart : 0) * 1000));
              const vol = Math.max(0, Math.min(2.0, (Number.isFinite(rawVol) ? rawVol : 100) / 100));
              const eqChain = buildFfmpegEqFilterChain(aseg.eqLowDb, aseg.eqMidDb, aseg.eqHighDb);
              const eqSegment = eqChain ? `,${eqChain}` : '';
              const lbl = `[exta${aIdx}]`;
              filterParts.push(
                `[${inIdx}:a]aresample=48000:async=1:first_pts=0,asetpts=PTS-STARTPTS,volume=${vol.toFixed(
                  2
                )}${eqSegment},adelay=${delayMs}:all=1,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo${lbl}`
              );
              mixInputs.push(lbl);
            });
            filterParts.push(
              `${mixInputs.join('')}amix=inputs=${
                mixInputs.length
              }:duration=first:dropout_transition=0:normalize=0,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS[amixed]`
            );
            currentALabel = '[amixed]';
          }

          ffArgs.push(
            '-filter_complex',
            filterParts.join(';'),
            '-map',
            finalVLabel,
            '-map',
            currentALabel,
            '-r',
            String(safeFps),
            '-fps_mode',
            'cfr'
          );

          if (outExt === 'webm') {
            ffArgs.push(
              '-c:v',
              'libvpx-vp9',
              '-deadline',
              'good',
              '-cpu-used',
              '2',
              '-b:v',
              `${targetKbps}k`,
              '-minrate',
              `${minRateKbps}k`,
              '-maxrate',
              `${targetKbps}k`,
              '-bufsize',
              `${bufSizeKbps}k`,
              '-g',
              String(safeFps),
              '-keyint_min',
              String(safeFps),
              '-sc_threshold',
              '0',
              '-start_at_zero',
              '-avoid_negative_ts',
              'make_zero',
              '-c:a',
              'libopus',
              '-b:a',
              '192k',
              '-ar',
              '48000',
              '-ac',
              '2'
            );
          } else if (meta.codec === 'hevc') {
            if (useHardwareGpu && hwHevc) {
              if (hwHevc === 'hevc_nvenc') {
                ffArgs.push(
                  '-c:v',
                  'hevc_nvenc',
                  '-preset',
                  'p5',
                  '-tune',
                  'hq',
                  '-rc',
                  'vbr',
                  '-b:v',
                  `${Math.round(targetKbps * 0.78)}k`,
                  '-maxrate',
                  `${Math.round(targetKbps * 1.1)}k`,
                  '-bufsize',
                  `${bufSizeKbps}k`
                );
              } else {
                ffArgs.push(
                  '-c:v',
                  hwHevc,
                  '-b:v',
                  `${Math.round(targetKbps * 0.78)}k`,
                  '-maxrate',
                  `${Math.round(targetKbps * 1.1)}k`
                );
              }
              ffArgs.push(
                '-tag:v',
                'hvc1',
                '-g',
                String(safeFps),
                '-start_at_zero',
                '-avoid_negative_ts',
                'make_zero',
                '-pix_fmt',
                'yuv420p',
                '-c:a',
                'aac',
                '-b:a',
                '320k',
                '-ar',
                '48000',
                '-ac',
                '2',
                '-movflags',
                '+faststart'
              );
            } else {
              ffArgs.push(
                '-c:v',
                'libx265',
                '-preset',
                'medium',
                '-tag:v',
                'hvc1',
                '-b:v',
                `${Math.round(targetKbps * 0.78)}k`,
                '-maxrate',
                `${Math.round(targetKbps * 1.05)}k`,
                '-bufsize',
                `${bufSizeKbps}k`,
                '-g',
                String(safeFps),
                '-start_at_zero',
                '-avoid_negative_ts',
                'make_zero',
                '-pix_fmt',
                'yuv420p',
                '-c:a',
                'aac',
                '-b:a',
                '320k',
                '-ar',
                '48000',
                '-ac',
                '2',
                '-movflags',
                '+faststart'
              );
            }
          } else if (meta.codec === 'av1') {
            ffArgs.push(
              '-c:v',
              'libsvtav1',
              '-preset',
              '6',
              '-b:v',
              `${Math.round(targetKbps * 0.68)}k`,
              '-g',
              String(safeFps * 2),
              '-start_at_zero',
              '-avoid_negative_ts',
              'make_zero',
              '-pix_fmt',
              'yuv420p',
              '-c:a',
              'aac',
              '-b:a',
              '256k',
              '-ar',
              '48000',
              '-ac',
              '2',
              '-movflags',
              '+faststart'
            );
          } else if (meta.codec === 'prores4444') {
            ffArgs.push(
              '-c:v',
              'prores_ks',
              '-profile:v',
              '4',
              '-pix_fmt',
              'yuva444p10le',
              '-start_at_zero',
              '-avoid_negative_ts',
              'make_zero',
              '-c:a',
              'pcm_s16le',
              '-ar',
              '48000',
              '-ac',
              '2',
              '-movflags',
              '+faststart'
            );
          } else if (useHardwareGpu && hwH264) {
            if (hwH264 === 'h264_nvenc') {
              ffArgs.push(
                '-c:v',
                'h264_nvenc',
                '-preset',
                'p5',
                '-tune',
                'hq',
                '-profile:v',
                'high',
                '-rc',
                'vbr',
                '-cq',
                '19',
                '-b:v',
                `${targetKbps}k`,
                '-maxrate',
                `${Math.round(targetKbps * 1.35)}k`,
                '-bufsize',
                `${bufSizeKbps}k`,
                '-bf',
                '0'
              );
            } else {
              ffArgs.push(
                '-c:v',
                hwH264,
                '-b:v',
                `${targetKbps}k`,
                '-maxrate',
                `${Math.round(targetKbps * 1.35)}k`,
                '-bufsize',
                `${bufSizeKbps}k`
              );
            }
            ffArgs.push(
              '-g',
              String(safeFps),
              '-start_at_zero',
              '-avoid_negative_ts',
              'make_zero',
              '-use_editlist',
              '0',
              '-pix_fmt',
              'yuv420p',
              '-color_primaries',
              'bt709',
              '-color_trc',
              'bt709',
              '-colorspace',
              'bt709',
              '-c:a',
              'aac',
              '-b:a',
              '320k',
              '-ar',
              '48000',
              '-ac',
              '2',
              '-movflags',
              '+faststart'
            );
          } else {
            // Studio Master High-Profile H.264 + CABAC + In-Loop Deblocking + 8x8DCT + AQ-Mode 2 + AAC-LC 48kHz Stereo 320k
            ffArgs.push(
              '-c:v',
              'libx264',
              '-preset',
              'medium',
              '-profile:v',
              'high',
              '-level:v',
              maxDim > 1920 ? '5.2' : '4.2',
              '-b:v',
              `${targetKbps}k`,
              '-minrate',
              `${minRateKbps}k`,
              '-maxrate',
              `${Math.round(targetKbps * 1.35)}k`,
              '-bufsize',
              `${bufSizeKbps}k`,
              '-x264-params',
              'cabac=1:deblock=1,0,0:8x8dct=1:aq-mode=2:aq-strength=1.0:bframes=0',
              '-bf',
              '0',
              '-g',
              String(safeFps),
              '-keyint_min',
              String(Math.max(12, Math.round(safeFps / 2))),
              '-sc_threshold',
              '0',
              '-start_at_zero',
              '-avoid_negative_ts',
              'make_zero',
              '-use_editlist',
              '0',
              '-pix_fmt',
              'yuv420p',
              '-color_primaries',
              'bt709',
              '-color_trc',
              'bt709',
              '-colorspace',
              'bt709',
              '-video_track_timescale',
              '90000',
              '-c:a',
              'aac',
              '-b:a',
              '320k',
              '-ar',
              '48000',
              '-ac',
              '2',
              '-movflags',
              '+faststart'
            );
          }

          if (totalTargetDur > 0) {
            ffArgs.push('-t', totalTargetDur.toFixed(3));
          }

          ffArgs.push(outPath);
          return ffArgs;
        };

        const runFfmpeg = (args: string[]) =>
          new Promise<void>((resolve, reject) => {
            if (jobState.aborted) {
              reject(new Error('Export cancelled by client'));
              return;
            }
            const proc = spawn(resolveMediaBinary('ffmpeg'), args, { windowsHide: true });
            jobState.activeProc = proc;
            let stderrLog = '';
            let stderrLineBuffer = '';
            const processStderrLine = (line: string) => {
              const tSec = parseFfmpegTimeSec(line);
              if (tSec !== null && totalTargetDur > 0) {
                jobState.encodedSec = Number(Math.min(totalTargetDur, tSec).toFixed(2));
                const ratio = Math.min(1, tSec / totalTargetDur);
                jobState.progressPct = Math.min(99, Math.max(8, Math.round(8 + ratio * 90)));
              }
            };
            proc.stderr.on('data', (chunk: Buffer) => {
              const text = chunk.toString();
              stderrLog = (stderrLog + text).slice(-2000);
              stderrLineBuffer += text;
              const parts = stderrLineBuffer.split(/[\r\n]+/);
              stderrLineBuffer = parts.pop() || '';
              for (const line of parts) {
                if (line) processStderrLine(line);
              }
            });
            proc.on('close', (code) => {
              if (stderrLineBuffer) {
                processStderrLine(stderrLineBuffer);
                stderrLineBuffer = '';
              }
              jobState.activeProc = null;
              if (jobState.aborted) {
                reject(new Error('Export cancelled by client'));
                return;
              }
              if (code === 0) {
                resolve();
              } else {
                reject(new Error(`FFmpeg exited with code ${code}: ${stderrLog.slice(-500)}`));
              }
            });
            proc.on('error', (err) => {
              jobState.activeProc = null;
              reject(err);
            });
          });

        const executePipeline = async () => {
          let activeEncoderLabel = selectedHwCodec
            ? selectedHwCodec
            : outExt === 'webm'
            ? 'libvpx-vp9'
            : meta.codec === 'hevc'
            ? 'libx265'
            : meta.codec === 'av1'
            ? 'libsvtav1'
            : meta.codec === 'prores4444'
            ? 'prores_ks'
            : 'libx264';
          const runWithFallback = async (includeOv: boolean, enableHdr: boolean) => {
            if (selectedHwCodec) {
              try {
                activeEncoderLabel = selectedHwCodec;
                await runFfmpeg(buildFfmpegCommandArgs(includeOv, enableHdr, true));
                return;
              } catch (gpuErr) {
                if (jobState.aborted) throw gpuErr;
                console.warn('[Export] Hardware GPU encode failed, retrying with software CPU:', gpuErr);
              }
            }
            activeEncoderLabel =
              outExt === 'webm'
                ? 'libvpx-vp9'
                : meta.codec === 'hevc'
                ? 'libx265'
                : meta.codec === 'av1'
                ? 'libsvtav1'
                : meta.codec === 'prores4444'
                ? 'prores_ks'
                : 'libx264';
            await runFfmpeg(buildFfmpegCommandArgs(includeOv, enableHdr, false));
          };

          try {
            if (hasAnyHdrSegment) {
              try {
                await runWithFallback(true, true);
              } catch (hdrErr) {
                if (jobState.aborted) throw hdrErr;
                await runWithFallback(true, false);
              }
            } else {
              await runWithFallback(true, false);
            }
          } catch (mainErr) {
            if (jobState.aborted) throw mainErr;
            if (overlayPaths.length > 0) {
              await runWithFallback(false, false);
            } else {
              throw mainErr;
            }
          }

          // Immediately delete uploaded input files from /tmp to free container RAM
          await cleanupFiles(inputTempFiles);

          const stat = await fs.stat(outPath);
          const actualMbps = (
            (stat.size * 8) /
            Math.max(0.5, totalTargetDur) /
            1_000_000
          ).toFixed(1);

          jobState.fileSize = stat.size;
          jobState.bitrateMbps = actualMbps;
          jobState.encoderUsed = activeEncoderLabel;
          jobState.encodedSec = totalTargetDur;
          jobState.progressPct = 100;
          jobState.status = 'done';
        };

        if (isAsyncMode) {
          exportJobs.set(jobId, jobState);
          executePipeline().catch(async (err) => {
            jobState.status = 'error';
            jobState.error = err instanceof Error ? err.message : 'FFmpeg export failed';
            await cleanupFiles(allTempFiles);
          });
          res.status(200).json({
            jobId,
            status: 'processing',
            totalDurationSec: totalTargetDur,
          });
          return;
        }

        await executePipeline();

        if (jobState.aborted) {
          await cleanupFiles(allTempFiles);
          return;
        }

        res.setHeader('Content-Type', jobState.mimeType);
        res.setHeader('Content-Length', String(jobState.fileSize));
        res.setHeader('X-Export-Duration', totalTargetDur.toFixed(2));
        res.setHeader('X-Export-Resolution', jobState.resolution);
        res.setHeader('X-Export-Bitrate-Mbps', jobState.bitrateMbps);
        res.setHeader('X-Export-Encoder', jobState.encoderUsed);

        await new Promise<void>((resolve, reject) => {
          const readStream = createReadStream(outPath);
          readStream.on('error', reject);
          res.on('finish', resolve);
          res.on('close', () => {
            readStream.destroy();
            resolve();
          });
          readStream.pipe(res);
        });
        await cleanupFiles(allTempFiles);
      } catch (err) {
        if (!isAsyncMode) {
          await cleanupFiles(allTempFiles);
        }
        if (!jobState.aborted && !res.headersSent) {
          res.status(500).json({
            error: err instanceof Error ? err.message : 'FFmpeg export failed',
          });
        }
      }
    }
  );

function sanitizeExportBaseName(rawName: string, fallback = 'tdocut_export.mp4'): string {
  const base = path.basename(String(rawName || '').trim() || fallback);
  const cleaned = base.replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_').replace(/\s+/g, ' ').trim();
  return cleaned || fallback;
}

async function allocateUniqueDesktopPath(dir: string, fileName: string): Promise<string> {
  await fs.mkdir(dir, { recursive: true });
  const safe = sanitizeExportBaseName(fileName);
  const parsed = path.parse(safe);
  let candidate = path.join(dir, safe);
  for (let i = 1; i < 100; i++) {
    try {
      await fs.access(candidate);
      candidate = path.join(dir, `${parsed.name} (${i})${parsed.ext}`);
    } catch {
      return candidate;
    }
  }
  return path.join(dir, `${parsed.name}_${Date.now()}${parsed.ext}`);
}

  const SAFE_PROXY_TIER_LITERALS = new Map<string, ProxyTargetTier>([
    ['540p', '540p'],
    ['720p', '720p'],
  ]);

  // Transcode HEVC / 10-bit / non-WebView2-playable clips (or 540p/720p edit proxies) into cached fast H.264 MP4
  app.post('/api/local/transcode-compat', async (req: express.Request, res: express.Response) => {
    const extKey = getQueryString(req.query?.ext, 'mp4').trim().toLowerCase().replace(/^\.+/, '');
    const safeExtSuffix = SAFE_TRANSCODE_INPUT_EXT_LITERALS.get(extKey) ?? '.mp4';
    const forceTranscode = getQueryFlag(req.query?.force);
    const rawTier = getQueryString(req.query?.proxyTier, '').trim().toLowerCase();
    const safeProxyTier = SAFE_PROXY_TIER_LITERALS.get(rawTier) ?? null;
    const tmpId = `${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
    const tmpInPath = path.join(os.tmpdir(), `tdocut_compat_in_${tmpId}${safeExtSuffix}`);
    const cacheDir = path.join(desktopPaths.userDataDir, 'TranscodeCache');
    let tmpOutPath: string | null = null;

    try {
      await fs.mkdir(cacheDir, { recursive: true });
      const hash = crypto.createHash('sha1');
      let totalBytes = 0;

      await new Promise<void>((resolve, reject) => {
        const MAX_TRANSCODE_UPLOAD_BYTES = 1024 * 1024 * 1024;
        const ws = createWriteStream(tmpInPath);
        let abortedByLimit = false;
        req.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > MAX_TRANSCODE_UPLOAD_BYTES) {
            abortedByLimit = true;
            ws.destroy();
            req.unpipe(ws);
            req.resume();
            reject(new Error('Media payload exceeds 1 GB limit'));
            return;
          }
          hash.update(chunk);
        });
        req.on('error', (err) => {
          ws.destroy();
          reject(err);
        });
        req.on('aborted', () => {
          ws.destroy();
          reject(new Error('Upload aborted'));
        });
        ws.on('error', reject);
        ws.on('finish', () => {
          if (!abortedByLimit) resolve();
        });
        req.pipe(ws);
      });

      if (totalBytes < 32) {
        res.status(400).json({ ok: false, error: 'Empty media payload' });
        return;
      }

      const fileDigest = hash.digest('hex').slice(0, 24);
      const cacheSuffix =
        safeProxyTier === '540p'
          ? '_proxy_540p.mp4'
          : safeProxyTier === '720p'
          ? '_proxy_720p.mp4'
          : '_h264.mp4';
      const cachedOutPath = path.join(cacheDir, `${fileDigest}${cacheSuffix}`);

      // Check cached H.264 file first for instant re-import
      try {
        const st = await fs.stat(cachedOutPath);
        if (st.size > 512) {
          res.setHeader('Content-Type', 'video/mp4');
          res.setHeader('Content-Length', String(st.size));
          res.setHeader('X-Transcode-Cache', 'hit');
          await new Promise<void>((resolve) => {
            const rs = createReadStream(cachedOutPath);
            rs.on('error', () => {
              rs.destroy();
              resolve();
            });
            res.on('finish', resolve);
            res.on('close', () => {
              if (!res.writableEnded) rs.destroy();
              resolve();
            });
            rs.pipe(res);
          });
          return;
        }
      } catch {
        // Cache miss
      }

      const ffprobeBin = resolveMediaBinary('ffprobe');
      const probeJson = await new Promise<{
        codecName: string;
        pixFmt: string;
        width: number;
        height: number;
        hasAudio: boolean;
      }>((resolve) => {
        const p = spawn(
          ffprobeBin,
          [
            '-v',
            'error',
            '-show_entries',
            'stream=codec_type,codec_name,pix_fmt,width,height',
            '-of',
            'json',
            tmpInPath,
          ],
          { windowsHide: true }
        );
        let out = '';
        const probeTimer = setTimeout(() => {
          try { p.kill('SIGKILL'); } catch { /* ignore */ }
        }, 15_000);
        p.on('error', () => {
          clearTimeout(probeTimer);
          resolve({ codecName: '', pixFmt: '', width: 0, height: 0, hasAudio: false });
        });
        p.stdout?.on('data', (d: Buffer) => {
          out += d.toString();
        });
        p.on('close', () => {
          clearTimeout(probeTimer);
          try {
            const parsed = JSON.parse(out) as { streams?: Array<any> };
            const v = (parsed.streams || []).find((s) => s.codec_type === 'video');
            const a = (parsed.streams || []).find((s) => s.codec_type === 'audio');
            resolve({
              codecName: String(v?.codec_name || '').toLowerCase(),
              pixFmt: String(v?.pix_fmt || '').toLowerCase(),
              width: Number(v?.width || 0),
              height: Number(v?.height || 0),
              hasAudio: Boolean(a),
            });
          } catch {
            resolve({ codecName: '', pixFmt: '', width: 0, height: 0, hasAudio: false });
          }
        });
      });

      if (probeJson.width <= 0 || probeJson.height <= 0) {
        res.status(422).json({ ok: false, error: 'No decodable video stream found in file.' });
        return;
      }

      const browserSafeCodecs = new Set(['h264', 'vp8', 'vp9', 'av1']);
      const browserSafePixFmts = new Set(['yuv420p', 'yuvj420p']);
      const alreadyBrowserSafe =
        browserSafeCodecs.has(probeJson.codecName) &&
        (browserSafePixFmts.has(probeJson.pixFmt) || !probeJson.pixFmt);
      if (!safeProxyTier && alreadyBrowserSafe && !forceTranscode) {
        res.status(204).end();
        return;
      }

      const proxyDims = safeProxyTier
        ? computeProxyTargetDimensions(probeJson.width, probeJson.height, safeProxyTier)
        : null;
      const outEvenW = proxyDims
        ? proxyDims.width
        : Math.max(2, Math.floor(probeJson.width / 2) * 2);
      const outEvenH = proxyDims
        ? proxyDims.height
        : Math.max(2, Math.floor(probeJson.height / 2) * 2);

      const ffmpegBin = resolveMediaBinary('ffmpeg');
      tmpOutPath = path.join(cacheDir, `${fileDigest}_tmp_${Date.now()}.mp4`);
      const ffArgs = [
        '-y',
        '-i',
        tmpInPath,
        '-map',
        '0:v:0',
        ...(probeJson.hasAudio ? ['-map', '0:a:0?'] : []),
        '-c:v',
        'libx264',
        '-preset',
        'superfast',
        '-crf',
        safeProxyTier ? '24' : '19',
        ...(safeProxyTier ? ['-g', '15'] : []),
        '-pix_fmt',
        'yuv420p',
        '-vf',
        proxyDims
          ? `scale=${outEvenW}:${outEvenH}`
          : 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        ...(probeJson.hasAudio
          ? ['-c:a', 'aac', '-b:a', safeProxyTier ? '128k' : '192k']
          : ['-an']),
        '-movflags',
        '+faststart',
        tmpOutPath,
      ];

      await new Promise<void>((resolve, reject) => {
        const proc = spawn(ffmpegBin, ffArgs, { windowsHide: true });
        let settled = false;
        const onClientClose = () => {
          if (!settled && !res.writableEnded) {
            try { proc.kill('SIGKILL'); } catch { /* ignore */ }
          }
        };
        res.once('close', onClientClose);
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          res.removeListener('close', onClientClose);
          try { proc.kill('SIGKILL'); } catch { /* ignore */ }
          reject(new Error('FFmpeg compat transcode timed out'));
        }, 10 * 60_000);
        let stderrTail = '';
        proc.stderr?.on('data', (d: Buffer) => {
          stderrTail = (stderrTail + d.toString()).slice(-1000);
        });
        proc.on('error', (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          res.removeListener('close', onClientClose);
          reject(err);
        });
        proc.on('close', (code) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          res.removeListener('close', onClientClose);
          if (code === 0) resolve();
          else reject(new Error(`FFmpeg compat transcode failed (${code}): ${stderrTail.slice(-260)}`));
        });
      });

      const builtOutPath = tmpOutPath;
      await fs.rename(builtOutPath, cachedOutPath).catch(async () => {
        await fs.copyFile(builtOutPath, cachedOutPath);
        await fs.unlink(builtOutPath).catch(() => {});
      });

      const outStat = await fs.stat(cachedOutPath);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(outStat.size));
      res.setHeader('X-Transcoded-From', `${probeJson.codecName || 'unknown'}/${probeJson.pixFmt || 'unknown'}`);
      res.setHeader('X-Video-Width', String(outEvenW));
      res.setHeader('X-Video-Height', String(outEvenH));
      await new Promise<void>((resolve, reject) => {
        const rs = createReadStream(cachedOutPath);
        rs.on('error', reject);
        res.on('finish', resolve);
        res.on('close', () => {
          rs.destroy();
          resolve();
        });
        rs.pipe(res);
      });
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Compat transcode error',
        });
      }
    } finally {
      await fs.unlink(tmpInPath).catch(() => {});
      if (tmpOutPath) {
        await fs.unlink(tmpOutPath).catch(() => {});
      }
    }
  });

  // List all projects saved locally in %UserProfile%\Videos\TDOCUT\Projects\
  app.get('/api/desktop/projects/list', async (_req: express.Request, res: express.Response) => {
    try {
      await fs.mkdir(desktopPaths.projectsDir, { recursive: true });
      const entries = await fs.readdir(desktopPaths.projectsDir, { withFileTypes: true });
      const projects: any[] = [];
      for (const ent of entries) {
        if (!ent.isFile() || !ent.name.endsWith('.tdocut.json')) continue;
        try {
          const raw = await fs.readFile(path.join(desktopPaths.projectsDir, ent.name), 'utf8');
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.id === 'string' && typeof parsed.name === 'string') {
            projects.push(parsed);
          }
        } catch {
          // Ignore corrupted partial project file
        }
      }
      res.json({ ok: true, data: projects, projectsDir: desktopPaths.projectsDir });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to list local desktop projects',
      });
    }
  });

  // Persist & restore original media files in %UserProfile%\Videos\TDOCUT\Media\ across sign-outs & restarts
  app.post('/api/desktop/media/put', async (req: express.Request, res: express.Response) => {
    const rawKey = getQueryString(req.query?.key).trim();
    if (!rawKey) {
      res.status(400).json({ ok: false, error: 'Missing media storageKey' });
      return;
    }
    const safeKey = rawKey.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '_').slice(0, 140);
    const rawMime = getQueryString(req.query?.mime) || (typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : '') || 'application/octet-stream';
    const mimeType = rawMime.split(';')[0].trim();
    const rawName = getQueryString(req.query?.name).trim();
    try {
      await fs.mkdir(desktopPaths.mediaDir, { recursive: true });
      const binPath = resolveContainedFilePath(desktopPaths.mediaDir, `${safeKey}.bin`);
      const metaPath = resolveContainedFilePath(desktopPaths.mediaDir, `${safeKey}.meta.json`);
      if (!binPath || !metaPath) {
        res.status(400).json({ ok: false, error: 'Invalid media storageKey' });
        return;
      }
      const tmpPath = `${binPath}.tmp_${Date.now()}`;
      let byteSize = 0;
      try {
        await new Promise<void>((resolve, reject) => {
          const MAX_LOCAL_MEDIA_BYTES = 1024 * 1024 * 1024;
          const ws = createWriteStream(tmpPath);
          let abortedByLimit = false;
          req.on('data', (chunk: Buffer) => {
            byteSize += chunk.length;
            if (byteSize > MAX_LOCAL_MEDIA_BYTES) {
              abortedByLimit = true;
              ws.destroy();
              req.unpipe(ws);
              req.resume();
              reject(new Error('Media file exceeds 1 GB limit'));
            }
          });
          req.on('error', (err) => {
            ws.destroy();
            reject(err);
          });
          req.on('aborted', () => {
            ws.destroy();
            reject(new Error('Upload aborted'));
          });
          ws.on('error', reject);
          ws.on('finish', () => {
            if (!abortedByLimit) resolve();
          });
          req.pipe(ws);
        });
      } catch (streamErr) {
        await fs.unlink(tmpPath).catch(() => {});
        throw streamErr;
      }
      if (byteSize <= 0) {
        await fs.unlink(tmpPath).catch(() => {});
        res.status(400).json({ ok: false, error: 'Empty media stream' });
        return;
      }
      await fs.rename(tmpPath, binPath).catch(async () => {
        await fs.copyFile(tmpPath, binPath);
        await fs.unlink(tmpPath).catch(() => {});
      });
      await fs.writeFile(
        metaPath,
        JSON.stringify({ key: rawKey, safeKey, mimeType, fileName: rawName, byteSize, savedAt: new Date().toISOString() }, null, 2),
        'utf8'
      );
      res.json({ ok: true, key: rawKey, byteSize, mediaDir: desktopPaths.mediaDir });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed caching media to local Windows disk',
      });
    }
  });

  app.get('/api/desktop/media/get', async (req: express.Request, res: express.Response) => {
    const rawKey = getQueryString(req.query?.key).trim();
    if (!rawKey) {
      res.status(400).json({ ok: false, error: 'Missing media storageKey' });
      return;
    }
    const safeKey = rawKey.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '_').slice(0, 140);
    const binPath = resolveContainedFilePath(desktopPaths.mediaDir, `${safeKey}.bin`);
    const metaPath = resolveContainedFilePath(desktopPaths.mediaDir, `${safeKey}.meta.json`);
    if (!binPath || !metaPath) {
      res.status(400).json({ ok: false, error: 'Invalid media storageKey' });
      return;
    }
    try {
      await fs.access(binPath);
      let mimeType = 'application/octet-stream';
      try {
        const rawMeta = await fs.readFile(metaPath, 'utf8');
        const parsedMeta = JSON.parse(rawMeta);
        if (typeof parsedMeta?.mimeType === 'string' && parsedMeta.mimeType.trim()) {
          mimeType = parsedMeta.mimeType.trim();
        }
      } catch {
        // Use fallback content type
      }
      const safeMediaMime = /^(video|audio)\/[a-zA-Z0-9.+-]+$|^image\/(png|jpeg|jpg|webp|gif|bmp|avif)$/i.test(mimeType);
      const outMime = safeMediaMime ? mimeType : 'application/octet-stream';
      res.setHeader('Content-Type', outMime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (!safeMediaMime) {
        res.setHeader('Content-Disposition', 'attachment');
      }
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.sendFile(binPath);
    } catch {
      res.status(404).json({ ok: false, error: 'Local desktop media not found' });
    }
  });

  // Mirror Desktop project manifest JSON under %UserProfile%\Videos\TDOCUT\Projects\
  app.post('/api/desktop/projects/save', async (req: express.Request, res: express.Response) => {
    try {
      const proj = req.body;
      const rawId = !Array.isArray(proj) && typeof proj?.id === 'string' ? proj.id.trim() : '';
      if (!rawId) {
        res.status(400).json({ ok: false, error: 'Missing project id' });
        return;
      }
      const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
      await fs.mkdir(desktopPaths.projectsDir, { recursive: true });
      const filePath = resolveContainedFilePath(desktopPaths.projectsDir, `${safeId}.tdocut.json`);
      if (!filePath) {
        res.status(400).json({ ok: false, error: 'Invalid project id' });
        return;
      }
      await fs.writeFile(filePath, JSON.stringify(proj, null, 2), 'utf8');
      res.json({ ok: true, filePath, projectsDir: desktopPaths.projectsDir });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save local project file',
      });
    }
  });

  app.delete('/api/desktop/projects/:id', async (req: express.Request, res: express.Response) => {
    try {
      const rawParamId = typeof req.params.id === 'string' ? req.params.id : '';
      const safeId = rawParamId.replace(/[^a-zA-Z0-9_-]/g, '_');
      if (!safeId) {
        res.status(400).json({ ok: false, error: 'Invalid project id' });
        return;
      }
      const filePath = resolveContainedFilePath(desktopPaths.projectsDir, `${safeId}.tdocut.json`);
      if (!filePath) {
        res.status(400).json({ ok: false, error: 'Invalid project id' });
        return;
      }
      await fs.unlink(filePath).catch(() => {});
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to remove local project file',
      });
    }
  });

  // Native Desktop streaming file export (random-access writes directly to %UserProfile%\Videos\TDOCUT\Exports or user-picked path)
  app.post('/api/desktop/export-stream/open', async (req: express.Request, res: express.Response) => {
    try {
      await reapStaleDesktopExportStreams();
      const suggestedName = sanitizeExportBaseName(
        typeof req.body?.suggestedName === 'string' ? req.body.suggestedName : 'tdocut_export.mp4'
      );
      const customPathRaw = typeof req.body?.customPath === 'string' ? req.body.customPath.trim() : '';
      let targetPath = '';
      if (customPathRaw) {
        const approved = await resolveApprovedDesktopExportPath(customPathRaw, desktopPaths);
        if (!approved) {
          res.status(400).json({ ok: false, error: 'Unsupported or unsafe export file path.' });
          return;
        }
        targetPath = approved;
      } else {
        targetPath = await allocateUniqueDesktopPath(desktopPaths.exportsDir, suggestedName);
      }
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      const fh = await fs.open(targetPath, 'w+');
      const streamId = `dexp_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
      activeDesktopExportStreams.set(streamId, { fh, targetPath, lastActivityAt: Date.now() });
      res.json({ ok: true, streamId, targetPath, exportsDir: desktopPaths.exportsDir });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Cannot open desktop export stream',
      });
    }
  });

  app.post('/api/desktop/export-stream/chunk', async (req: express.Request, res: express.Response) => {
    const streamId = getQueryString(req.query?.streamId).trim();
    const rawPos = getQueryNumber(req.query?.position, -1);
    if (!Number.isFinite(rawPos) || rawPos < 0) {
      res.status(400).json({ ok: false, error: 'Invalid chunk position.' });
      return;
    }
    const pos = Math.floor(rawPos);
    const entry = activeDesktopExportStreams.get(streamId);
    if (!entry) {
      res.status(404).json({ ok: false, error: 'Export stream session not found.' });
      return;
    }
    entry.lastActivityAt = Date.now();
    const MAX_EXPORT_CHUNK_BYTES = 64 * 1024 * 1024;
    try {
      const chunks: Buffer[] = [];
      let total = 0;
      await new Promise<void>((resolve, reject) => {
        req.on('data', (c: Buffer) => {
          total += c.length;
          if (total > MAX_EXPORT_CHUNK_BYTES) {
            chunks.length = 0;
            req.removeAllListeners('data');
            req.resume();
            reject(new Error('Chunk exceeds maximum allowed size (64 MB).'));
            return;
          }
          chunks.push(c);
        });
        req.on('error', reject);
        req.on('aborted', () => reject(new Error('Chunk upload aborted')));
        req.on('end', () => resolve());
      });
      const buf = Buffer.concat(chunks);
      if (buf.length > 0) {
        await entry.fh.write(buf, 0, buf.length, pos);
      }
      res.json({ ok: true, bytesWritten: buf.length });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed writing chunk to disk';
      res.status(/exceeds maximum/.test(msg) ? 413 : 500).json({
        ok: false,
        error: msg,
      });
    }
  });

  app.post('/api/desktop/export-stream/finish', async (req: express.Request, res: express.Response) => {
    const streamId = typeof req.body?.streamId === 'string' ? req.body.streamId.trim() : '';
    const abort = Boolean(req.body?.abort);
    const entry = activeDesktopExportStreams.get(streamId);
    if (!entry) {
      res.json({ ok: true, missing: true });
      return;
    }
    activeDesktopExportStreams.delete(streamId);
    try {
      await entry.fh.sync().catch(() => {});
      await entry.fh.close();
      if (abort) {
        await fs.unlink(entry.targetPath).catch(() => {});
        res.json({ ok: true, aborted: true });
        return;
      }
      const stat = await fs.stat(entry.targetPath);
      res.json({ ok: true, targetPath: entry.targetPath, fileSize: stat.size });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed finalizing desktop export file',
      });
    }
  });

  app.post('/api/desktop/export-save-file', async (req: express.Request, res: express.Response) => {
    const fileName = sanitizeExportBaseName(getQueryString(req.query?.fileName, 'tdocut_export.mp4'));
    const customPathRaw = getQueryString(req.query?.customPath).trim();
    try {
      let targetPath = '';
      if (customPathRaw) {
        const approved = await resolveApprovedDesktopExportPath(customPathRaw, desktopPaths);
        if (!approved) {
          res.status(400).json({ ok: false, error: 'Unsupported or unsafe export file path.' });
          return;
        }
        targetPath = approved;
      } else {
        targetPath = await allocateUniqueDesktopPath(desktopPaths.exportsDir, fileName);
      }
      await fs.mkdir(path.dirname(targetPath), { recursive: true });

      try {
        await new Promise<void>((resolve, reject) => {
          const MAX_DESKTOP_EXPORT_BYTES = 4 * 1024 * 1024 * 1024;
          const ws = createWriteStream(targetPath);
          let written = 0;
          let abortedByLimit = false;
          req.on('data', (chunk: Buffer) => {
            written += chunk.length;
            if (written > MAX_DESKTOP_EXPORT_BYTES) {
              abortedByLimit = true;
              ws.destroy();
              req.unpipe(ws);
              req.resume();
              reject(new Error('Export file exceeds 4 GB limit'));
            }
          });
          req.on('error', (err) => {
            ws.destroy();
            reject(err);
          });
          req.on('aborted', () => {
            ws.destroy();
            reject(new Error('Upload aborted'));
          });
          ws.on('error', reject);
          ws.on('finish', () => {
            if (!abortedByLimit) resolve();
          });
          req.pipe(ws);
        });
      } catch (streamErr) {
        await fs.unlink(targetPath).catch(() => {});
        throw streamErr;
      }
      const st = await fs.stat(targetPath);
      res.json({ ok: true, targetPath, fileSize: st.size, exportsDir: desktopPaths.exportsDir });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed saving exported file on disk',
      });
    }
  });

  // ========================================================================
  // DESKTOP AUTO-UPDATE (GitHub Releases / Vercel Static Manifest + SHA-256)
  // ========================================================================
  const desktopUpdatesDir = path.join(desktopPaths.userDataDir, 'Updates');
  let cachedUpdateCheck: { result: DesktopUpdateCheckResult; cachedAt: number } | null = null;
  let desktopUpdateJob: {
    status: 'idle' | 'downloading' | 'verifying' | 'ready' | 'error';
    version: string | null;
    progressPct: number;
    downloadedBytes: number;
    totalBytes: number;
    installerPath: string | null;
    expectedSha256: string | null;
    error: string | null;
  } = {
    status: 'idle',
    version: null,
    progressPct: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    installerPath: null,
    expectedSha256: null,
    error: null,
  };

  async function fetchTrustedUpdateResponse(startUrl: string, timeoutMs = 10_000): Promise<globalThis.Response> {
    let currentUrl = startUrl;
    for (let hop = 0; hop < 6; hop += 1) {
      const safeFetchUrl = resolveTrustedDesktopUpdateUrl(currentUrl);
      if (!safeFetchUrl) {
        throw new Error('Blocked untrusted update URL host.');
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const resp = await fetch(safeFetchUrl, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': `TDOCUT-Desktop/${installedAppVersion}`,
            Accept: 'application/json, application/octet-stream',
          },
          signal: ctrl.signal,
        });
        if (resp.status >= 300 && resp.status < 400) {
          const location = resp.headers.get('location');
          try {
            await resp.body?.cancel();
          } catch {
            // Ignore cancel error
          }
          if (!location) throw new Error('Update redirect missing Location header.');
          const redirectedUrl = resolveTrustedDesktopUpdateUrl(new URL(location, safeFetchUrl).toString());
          if (!redirectedUrl) {
            throw new Error('Blocked untrusted redirect host during update fetch.');
          }
          currentUrl = redirectedUrl;
          continue;
        }
        return resp;
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error('Too many redirects while fetching desktop update.');
  }

  async function computeFileSha256Hex(filePath: string): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      const rs = createReadStream(filePath);
      rs.on('data', (chunk: Buffer | string) => hash.update(chunk));
      rs.on('error', reject);
      rs.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    });
  }

  app.get('/api/desktop/update/check', async (req: express.Request, res: express.Response) => {
    const forceRefresh = getQueryFlag(req.query?.force);
    const now = Date.now();
    if (!forceRefresh && cachedUpdateCheck && now - cachedUpdateCheck.cachedAt < 15 * 60 * 1000) {
      res.json({ ok: true, ...cachedUpdateCheck.result });
      return;
    }

    const candidates: Array<{
      url: string;
      source: 'github_manifest' | 'vercel_manifest';
    }> = [
      { url: DESKTOP_LATEST_MANIFEST_URL, source: 'github_manifest' },
      { url: DESKTOP_VERCEL_FALLBACK_MANIFEST_URL, source: 'vercel_manifest' },
    ];

    let pickedManifest: DesktopReleaseManifest | null = null;
    let pickedSource: DesktopUpdateCheckResult['source'] = 'none';
    let lastError: string | undefined;

    for (const candidate of candidates) {
      try {
        const resp = await fetchTrustedUpdateResponse(candidate.url, 6000);
        if (!resp.ok) continue;
        const json = await resp.json().catch(() => null);
        const parsed = parseDesktopReleaseManifest(json);
        if (!parsed) continue;
        if (
          !pickedManifest ||
          compareSemver(parsed.version, pickedManifest.version) > 0
        ) {
          pickedManifest = parsed;
          pickedSource = candidate.source;
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Update check failed';
      }
    }

    let releasePageUrl = DESKTOP_RELEASES_PAGE_URL;
    if (!pickedManifest || compareSemver(pickedManifest.version, installedAppVersion) <= 0) {
      try {
        const apiResp = await fetchTrustedUpdateResponse(DESKTOP_GITHUB_API_LATEST_URL, 6000);
        if (apiResp.ok) {
          const releaseJson = (await apiResp.json().catch(() => null)) as {
            tag_name?: string;
            html_url?: string;
            body?: string;
            published_at?: string;
          } | null;
          const tagVer = normalizeSemver(releaseJson?.tag_name || '');
          if (tagVer && (!pickedManifest || compareSemver(tagVer, pickedManifest.version) > 0)) {
            if (typeof releaseJson?.html_url === 'string' && isAllowedDesktopUpdateUrl(releaseJson.html_url)) {
              releasePageUrl = releaseJson.html_url;
            }
            const result: DesktopUpdateCheckResult = {
              currentVersion: installedAppVersion,
              latestVersion: tagVer,
              hasUpdate: compareSemver(tagVer, installedAppVersion) > 0,
              canAutoInstall: false,
              source: 'github_release_api',
              releasePageUrl,
              manifest: {
                version: tagVer,
                installerName: 'TDOCUT_Setup.exe',
                downloadUrl: releasePageUrl,
                sha256: '',
                publishedAt: releaseJson?.published_at,
                releaseNotesEn: releaseJson?.body?.slice(0, 1200),
                releaseNotesVi: releaseJson?.body?.slice(0, 1200),
              },
              checkedAt: new Date().toISOString(),
            };
            cachedUpdateCheck = { result, cachedAt: Date.now() };
            res.json({ ok: true, ...result });
            return;
          }
        }
      } catch (err) {
        lastError = lastError || (err instanceof Error ? err.message : 'Release API unavailable');
      }
    }

    const latestVersion = pickedManifest ? pickedManifest.version : installedAppVersion;
    const hasUpdate = Boolean(pickedManifest && compareSemver(pickedManifest.version, installedAppVersion) > 0);
    const result: DesktopUpdateCheckResult = {
      currentVersion: installedAppVersion,
      latestVersion,
      hasUpdate,
      canAutoInstall: hasUpdate && Boolean(pickedManifest),
      source: pickedSource,
      releasePageUrl,
      manifest: pickedManifest,
      checkedAt: new Date().toISOString(),
      ...(lastError && !pickedManifest ? { error: lastError } : {}),
    };
    cachedUpdateCheck = { result, cachedAt: Date.now() };
    res.json({ ok: true, ...result });
  });

  app.get('/api/desktop/update/status', (_req: express.Request, res: express.Response) => {
    res.json({ ok: true, ...desktopUpdateJob });
  });

  let desktopUpdateDownloadLocked = false;
  const MAX_DESKTOP_UPDATE_BYTES = 500 * 1024 * 1024;

  app.post('/api/desktop/update/download', async (req: express.Request, res: express.Response) => {
    const manifest = parseDesktopReleaseManifest(req.body?.manifest ?? req.body);
    if (!manifest) {
      res.status(400).json({ ok: false, error: 'Valid release manifest with SHA-256 and trusted HTTPS URL is required.' });
      return;
    }
    const trustedManifest = cachedUpdateCheck?.result?.manifest;
    if (
      !trustedManifest ||
      !cachedUpdateCheck?.result?.canAutoInstall ||
      trustedManifest.version !== manifest.version ||
      trustedManifest.sha256 !== manifest.sha256 ||
      trustedManifest.downloadUrl !== manifest.downloadUrl
    ) {
      res.status(403).json({
        ok: false,
        error: 'Update manifest must match the latest server-verified release check.',
      });
      return;
    }
    if (desktopUpdateDownloadLocked || desktopUpdateJob.status === 'downloading' || desktopUpdateJob.status === 'verifying') {
      res.json({ ok: true, alreadyRunning: true, ...desktopUpdateJob });
      return;
    }

    const safeFileName = sanitizeSafeInstallerFilename(trustedManifest.version);
    const targetPath = resolveContainedFilePath(desktopUpdatesDir, safeFileName);
    if (!targetPath) {
      res.status(400).json({ ok: false, error: 'Invalid installer filename.' });
      return;
    }

    desktopUpdateDownloadLocked = true;
    desktopUpdateJob = {
      status: 'downloading',
      version: trustedManifest.version,
      progressPct: 1,
      downloadedBytes: 0,
      totalBytes: trustedManifest.sizeBytes || 0,
      installerPath: null,
      expectedSha256: trustedManifest.sha256,
      error: null,
    };

    try {
      await fs.mkdir(desktopUpdatesDir, { recursive: true });
      // Reuse already-downloaded installer if its SHA-256 already matches
      try {
        const existingStat = await fs.stat(targetPath);
        if (existingStat.size > 1024 && existingStat.size <= MAX_DESKTOP_UPDATE_BYTES) {
          const existingHash = await computeFileSha256Hex(targetPath);
          if (existingHash === trustedManifest.sha256) {
            desktopUpdateJob = {
              status: 'ready',
              version: trustedManifest.version,
              progressPct: 100,
              downloadedBytes: existingStat.size,
              totalBytes: existingStat.size,
              installerPath: targetPath,
              expectedSha256: trustedManifest.sha256,
              error: null,
            };
            desktopUpdateDownloadLocked = false;
            res.json({ ok: true, cached: true, ...desktopUpdateJob });
            return;
          }
        }
      } catch {
        // Download fresh
      }
    } catch (prepErr) {
      desktopUpdateDownloadLocked = false;
      desktopUpdateJob = {
        ...desktopUpdateJob,
        status: 'error',
        error: prepErr instanceof Error ? prepErr.message : 'Failed preparing update directory',
      };
      res.status(500).json({ ok: false, error: desktopUpdateJob.error });
      return;
    }

    res.json({ ok: true, started: true, ...desktopUpdateJob });

    void (async () => {
      const tempPart = resolveContainedFilePath(desktopUpdatesDir, `${safeFileName}.part`);
      try {
        if (!tempPart) throw new Error('Invalid temporary update path');
        const trustedDownloadUrl = resolveTrustedDesktopUpdateUrl(trustedManifest.downloadUrl);
        if (!trustedDownloadUrl) {
          throw new Error('Blocked untrusted update download URL host.');
        }
        const resp = await fetchTrustedUpdateResponse(trustedDownloadUrl, 30_000);
        if (!resp.ok || !resp.body) {
          throw new Error(`HTTP ${resp.status} while downloading update installer`);
        }
        const headerBytes = Number(resp.headers.get('content-length') || 0);
        if (headerBytes > MAX_DESKTOP_UPDATE_BYTES) {
          try { await resp.body.cancel(); } catch { /* ignore */ }
          throw new Error('Update installer exceeds maximum allowed size (500 MB).');
        }
        const totalBytes = headerBytes > 0 ? headerBytes : trustedManifest.sizeBytes || 0;
        const hash = crypto.createHash('sha256');
        const ws = createWriteStream(tempPart);
        let downloadedBytes = 0;

        const reader = resp.body.getReader();
        const readWithIdleTimeout = async () => {
          let readTimer: ReturnType<typeof setTimeout> | null = null;
          try {
            return await Promise.race([
              reader.read(),
              new Promise<never>((_, reject) => {
                readTimer = setTimeout(() => reject(new Error('Update download timed out')), 45_000);
              }),
            ]);
          } finally {
            if (readTimer) clearTimeout(readTimer);
          }
        };
        try {
          while (true) {
            const { done, value } = await readWithIdleTimeout();
            if (done) break;
            if (!value || value.byteLength === 0) continue;
            const buf = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
            downloadedBytes += buf.byteLength;
            if (downloadedBytes > MAX_DESKTOP_UPDATE_BYTES) {
              throw new Error('Update installer exceeds maximum allowed size (500 MB).');
            }
            hash.update(buf);
            await new Promise<void>((resolve, reject) => {
              if (!ws.write(buf)) {
                const onDrain = () => {
                  ws.removeListener('error', onError);
                  resolve();
                };
                const onError = (e: Error) => {
                  ws.removeListener('drain', onDrain);
                  reject(e);
                };
                ws.once('drain', onDrain);
                ws.once('error', onError);
              } else {
                resolve();
              }
            });
            desktopUpdateJob.downloadedBytes = downloadedBytes;
            desktopUpdateJob.totalBytes = totalBytes;
            desktopUpdateJob.progressPct =
              totalBytes > 0
                ? Math.min(95, Math.max(2, Math.round((downloadedBytes / totalBytes) * 95)))
                : Math.min(90, Math.round(downloadedBytes / (1024 * 1024)));
          }
          await new Promise<void>((resolve, reject) => {
            const onFinish = () => {
              ws.removeListener('error', onError);
              resolve();
            };
            const onError = (e: Error) => {
              ws.removeListener('finish', onFinish);
              reject(e);
            };
            ws.once('finish', onFinish);
            ws.once('error', onError);
            ws.end();
          });
        } catch (streamErr) {
          try { await reader.cancel(); } catch { /* ignore */ }
          ws.destroy();
          await fs.unlink(tempPart).catch(() => {});
          throw streamErr;
        }

        desktopUpdateJob.status = 'verifying';
        desktopUpdateJob.progressPct = 97;
        const digestHex = hash.digest('hex').toLowerCase();
        if (digestHex !== trustedManifest.sha256) {
          await fs.unlink(tempPart).catch(() => {});
          throw new Error('SHA-256 verification failed for downloaded installer.');
        }

        await fs.rename(tempPart, targetPath).catch(async () => {
          await fs.copyFile(tempPart, targetPath);
          await fs.unlink(tempPart).catch(() => {});
        });

        desktopUpdateJob = {
          status: 'ready',
          version: trustedManifest.version,
          progressPct: 100,
          downloadedBytes,
          totalBytes: totalBytes || downloadedBytes,
          installerPath: targetPath,
          expectedSha256: manifest.sha256,
          error: null,
        };
      } catch (err) {
        if (tempPart) await fs.unlink(tempPart).catch(() => {});
        desktopUpdateJob = {
          ...desktopUpdateJob,
          status: 'error',
          installerPath: null,
          error: err instanceof Error ? err.message : 'Update download failed',
        };
      } finally {
        desktopUpdateDownloadLocked = false;
      }
    })();
  });

  app.post('/api/desktop/update/install', async (_req: express.Request, res: express.Response) => {
    if (desktopUpdateJob.status !== 'ready' || !desktopUpdateJob.installerPath || !desktopUpdateJob.expectedSha256) {
      res.status(400).json({ ok: false, error: 'No verified update installer is ready.' });
      return;
    }
    const containedInstaller = resolveContainedFilePath(
      desktopUpdatesDir,
      path.basename(desktopUpdateJob.installerPath)
    );
    if (!containedInstaller) {
      res.status(400).json({ ok: false, error: 'Invalid installer path.' });
      return;
    }
    try {
      const actualHash = await computeFileSha256Hex(containedInstaller);
      if (actualHash !== desktopUpdateJob.expectedSha256) {
        await fs.unlink(containedInstaller).catch(() => {});
        desktopUpdateJob = {
          ...desktopUpdateJob,
          status: 'error',
          installerPath: null,
          error: 'Staged installer failed SHA-256 re-verification.',
        };
        res.status(400).json({ ok: false, error: 'Staged installer failed SHA-256 re-verification.' });
        return;
      }
      if (desktopPaths.isDesktopApp) {
        res.json({ ok: true, delegateToHost: true, installerPath: containedInstaller });
        return;
      }
      const child = spawn(
        containedInstaller,
        ['/SILENT', '/CLOSEAPPLICATIONS', '/RESTARTAPPLICATIONS'],
        { detached: true, stdio: 'ignore', windowsHide: false }
      );
      child.on('error', () => {
        desktopUpdateJob = {
          ...desktopUpdateJob,
          status: 'error',
          error: 'Failed to launch update installer process.',
        };
      });
      child.unref();
      res.json({ ok: true, launched: true, installerPath: containedInstaller });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to launch update installer',
      });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ ok: false, error: 'API route not found' });
  });

  // Express JSON error handler (prevents malformed JSON payloads from returning HTML stack traces)
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status = Number(err?.status || err?.statusCode || 500);
    if (req.path?.startsWith('/api/')) {
      res.status(status >= 400 && status < 600 ? status : 500).json({
        ok: false,
        error: err?.type === 'entity.parse.failed' ? 'Invalid JSON payload' : err?.message || 'Internal server error',
      });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const packedAssets = loadPackedSeaAssets();
    if (packedAssets) {
      app.get('*', spaLimiter, (req: express.Request, res: express.Response) => {
        let cleanPath = '/';
        try {
          cleanPath = decodeURIComponent(req.path || '/');
        } catch {
          res.status(400).type('text/plain').send('Bad Request');
          return;
        }
        const asset =
          packedAssets.get(cleanPath) ||
          (cleanPath === '/' ? packedAssets.get('/index.html') : undefined) ||
          (!path.extname(cleanPath) ? packedAssets.get('/index.html') : undefined);
        if (!asset) {
          res.status(404).end();
          return;
        }
        res.setHeader('Content-Type', asset.mime);
        res.setHeader('ETag', asset.etag);
        if (cleanPath.startsWith('/assets/')) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.setHeader('Cache-Control', 'no-cache');
        }
        if (req.headers['if-none-match'] === asset.etag) {
          res.status(304).end();
          return;
        }
        res.status(200).send(asset.body);
      });
    } else {
      const cwdDist = path.join(process.cwd(), 'dist');
      const moduleDir =
        typeof import.meta?.url === 'string' && import.meta.url
          ? path.dirname(fileURLToPath(import.meta.url))
          : process.cwd();
      const localDist = path.resolve(moduleDir, 'dist');
      const distPath = fsSync.existsSync(cwdDist) ? cwdDist : localDist;
      app.use(express.static(distPath));
      app.get('*', spaLimiter, (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const closeOpenExportStreams = async () => {
    for (const [sid, entry] of Array.from(activeDesktopExportStreams.entries())) {
      activeDesktopExportStreams.delete(sid);
      await entry.fh.close().catch(() => {});
    }
    for (const [jid, job] of Array.from(exportJobs.entries())) {
      exportJobs.delete(jid);
      job.aborted = true;
      if (job.activeProc && !job.activeProc.killed) {
        try {
          job.activeProc.kill('SIGKILL');
        } catch {
          // Ignore kill error
        }
      }
      await cleanupFiles(job.allTempFiles);
    }
  };
  process.once('SIGINT', () => {
    void closeOpenExportStreams().finally(() => process.exit(0));
  });
  process.once('SIGTERM', () => {
    void closeOpenExportStreams().finally(() => process.exit(0));
  });

  const listenHost =
    (process.env.HOST || '').trim() ||
    (desktopPaths.isDesktopPersistent || process.platform === 'win32' ? '127.0.0.1' : '0.0.0.0');
  const actualPort = await startListening(httpServer, PORT, listenHost);
  if (desktopPaths.isDesktopPersistent) {
    await fs
      .writeFile(
        path.join(desktopPaths.userDataDir, 'runtime-port.json'),
        JSON.stringify(
          {
            port: actualPort,
            pid: process.pid,
            url: `http://127.0.0.1:${actualPort}`,
            startedAtUtc: new Date().toISOString(),
          },
          null,
          2
        ),
        'utf8'
      )
      .catch(() => {});
  }
  console.log(`TDOCUT Server running on http://localhost:${actualPort}`);
}

startServer();
