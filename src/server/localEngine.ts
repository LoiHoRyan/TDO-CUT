import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export interface LocalEngineCapabilities {
  selfHosted: boolean;
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  pythonAvailable: boolean;
  pythonVersion: string | null;
  pythonCommand: string | null;
  csharpHostAvailable: boolean;
  csharpHostMode: 'exe' | 'dll' | 'none';
  gpu: {
    encoders: string[];
    nvidiaGpu: string | null;
    cudaReady: boolean;
    preferredH264: string;
    preferredHevc: string;
  };
  packages: {
    faster_whisper: boolean;
    scenedetect: boolean;
    edge_tts: boolean;
    numpy: boolean;
    cv2: boolean;
    torch: boolean;
    rembg: boolean;
    PyQt6: boolean;
    yt_dlp: boolean;
  };
  features: {
    sceneCut: boolean;
    beatDetect: boolean;
    silenceDetect: boolean;
    contactSheet: boolean;
    fasterWhisper: boolean;
    edgeTts: boolean;
    gpuExport: boolean;
    csharpAudit: boolean;
  };
  checkedAt: string;
}

interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
}

function runCommandAsync(
  command: string,
  args: string[],
  timeoutMs = 120_000,
  stdinText?: string
): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const proc = spawn(command, args, {
      cwd: process.cwd(),
      windowsHide: true,
      stdio: [stdinText !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        proc.kill('SIGKILL');
      } catch {
        // Ignore kill error
      }
      reject(new Error(`Command timed out after ${Math.round(timeoutMs / 1000)}s: ${command}`));
    }, timeoutMs);

    proc.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    if (stdinText !== undefined && proc.stdin) {
      proc.stdin.write(stdinText);
      proc.stdin.end();
    }
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: typeof code === 'number' ? code : 1, stdout, stderr });
    });
  });
}

let cachedPythonCmd: { bin: string; prefixArgs: string[] } | null = null;
let cachedCapabilities: LocalEngineCapabilities | null = null;
let cachedCapabilitiesAt = 0;
const CAPABILITIES_TTL_MS = 30_000;

export async function resolvePythonRunner(): Promise<{ bin: string; prefixArgs: string[] } | null> {
  if (cachedPythonCmd) return cachedPythonCmd;

  const root = process.cwd();
  const candidates: Array<{ bin: string; prefixArgs: string[] }> = [];
  if (process.env.TDOCUT_PYTHON_BIN) {
    candidates.push({ bin: process.env.TDOCUT_PYTHON_BIN, prefixArgs: [] });
  }
  const bundledWinPy = path.join(root, 'python', 'python.exe');
  if (existsSync(bundledWinPy)) candidates.push({ bin: bundledWinPy, prefixArgs: [] });
  const venvWin = path.join(root, '.venv', 'Scripts', 'python.exe');
  const venvPosix = path.join(root, '.venv', 'bin', 'python');
  if (existsSync(venvWin)) candidates.push({ bin: venvWin, prefixArgs: [] });
  if (existsSync(venvPosix)) candidates.push({ bin: venvPosix, prefixArgs: [] });
  candidates.push({ bin: 'python3', prefixArgs: [] });
  candidates.push({ bin: 'python', prefixArgs: [] });
  if (process.platform === 'win32') {
    candidates.push({ bin: 'py', prefixArgs: ['-3'] });
  }

  for (const cand of candidates) {
    try {
      const res = await runCommandAsync(cand.bin, [...cand.prefixArgs, '--version'], 4000);
      if (res.code === 0 && /Python\s+3\./i.test(res.stdout + res.stderr)) {
        cachedPythonCmd = cand;
        return cand;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export function resolveCsharpHostInvocation(): {
  bin: string;
  prefixArgs: string[];
  mode: 'exe' | 'dll';
} | null {
  const root = process.cwd();
  const bundledExe = path.join(root, 'TdoCutHost.exe');
  if (existsSync(bundledExe)) {
    return { bin: bundledExe, prefixArgs: [], mode: 'exe' };
  }
  const relExe = path.join(root, 'native', 'csharp', 'bin', 'Release', 'net11.0', 'TdoCutHost.exe');
  const dbgExe = path.join(root, 'native', 'csharp', 'bin', 'Debug', 'net11.0', 'TdoCutHost.exe');
  if (existsSync(relExe)) {
    return { bin: relExe, prefixArgs: [], mode: 'exe' };
  }
  if (existsSync(dbgExe)) {
    return { bin: dbgExe, prefixArgs: [], mode: 'exe' };
  }
  const relDll = path.join(root, 'native', 'csharp', 'bin', 'Release', 'net11.0', 'TdoCutHost.dll');
  const dbgDll = path.join(root, 'native', 'csharp', 'bin', 'Debug', 'net11.0', 'TdoCutHost.dll');
  if (existsSync(relDll)) {
    return { bin: 'dotnet', prefixArgs: ['exec', relDll], mode: 'dll' };
  }
  if (existsSync(dbgDll)) {
    return { bin: 'dotnet', prefixArgs: ['exec', dbgDll], mode: 'dll' };
  }
  return null;
}

export async function runPythonStudioBridge<T = any>(
  bridgeArgs: string[],
  timeoutMs = 180_000
): Promise<T> {
  const runner = await resolvePythonRunner();
  if (!runner) {
    throw new Error('Python 3 runtime not found on this machine.');
  }
  const scriptPath = path.join(process.cwd(), 'python_src', 'studio_cli_bridge.py');
  if (!existsSync(scriptPath)) {
    throw new Error('Missing python_src/studio_cli_bridge.py');
  }

  const res = await runCommandAsync(
    runner.bin,
    [...runner.prefixArgs, scriptPath, ...bridgeArgs],
    timeoutMs
  );

  const rawOut = (res.stdout || '').trim();
  if (!rawOut) {
    throw new Error(
      `Python bridge exited (${res.code}) with empty output: ${(res.stderr || '').slice(-350)}`
    );
  }
  let parsed: {
    ok?: boolean;
    data?: T;
    error?: { code?: string; message?: string; details?: Record<string, any> } | null;
  };
  try {
    parsed = JSON.parse(rawOut);
  } catch {
    throw new Error(`Python bridge invalid JSON (${res.code}): ${rawOut.slice(0, 300)}`);
  }
  if (!parsed.ok) {
    const err = new Error(parsed.error?.message || `Python bridge error (exit ${res.code})`) as Error & {
      code?: string;
      details?: Record<string, any>;
    };
    err.code = parsed.error?.code;
    err.details = parsed.error?.details;
    throw err;
  }
  return parsed.data as T;
}

export async function runCsharpHostCli(
  cliArgs: string[],
  timeoutMs = 30_000
): Promise<{ stdout: string; stderr: string; mode: 'exe' | 'dll' }> {
  const inv = resolveCsharpHostInvocation();
  if (!inv) {
    throw new Error('Compiled C# TdoCutHost binary not found (run: dotnet build native/csharp/TdoCutHost.csproj -c Release).');
  }
  const res = await runCommandAsync(inv.bin, [...inv.prefixArgs, ...cliArgs], timeoutMs);
  if (res.code !== 0) {
    throw new Error((res.stderr || res.stdout || `TdoCutHost exited with code ${res.code}`).trim());
  }
  return { stdout: res.stdout, stderr: res.stderr, mode: inv.mode };
}

const SAFE_TEMP_MEDIA_SUFFIXES = new Map<string, string>([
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
  ['mp3', '.mp3'],
  ['wav', '.wav'],
  ['m4a', '.m4a'],
  ['aac', '.aac'],
  ['flac', '.flac'],
  ['ogg', '.ogg'],
  ['opus', '.opus'],
  ['json', '.json'],
  ['png', '.png'],
  ['jpg', '.jpg'],
  ['jpeg', '.jpeg'],
  ['webp', '.webp'],
  ['srt', '.srt'],
]);

export async function withTempBinaryFile<T>(
  buf: Buffer,
  ext: string,
  fn: (tempFilePath: string) => Promise<T>
): Promise<T> {
  const extKey = typeof ext === 'string' ? ext.trim().toLowerCase().replace(/^\.+/, '') : '';
  const suffix = SAFE_TEMP_MEDIA_SUFFIXES.get(extKey) ?? '.bin';
  const tmpFile = path.join(
    os.tmpdir(),
    `tdocut_local_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${suffix}`
  );
  await fs.writeFile(tmpFile, buf);
  try {
    return await fn(tmpFile);
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
}

export async function probeLocalEngineCapabilities(
  forceRefresh = false
): Promise<LocalEngineCapabilities> {
  if (!forceRefresh && cachedCapabilities && Date.now() - cachedCapabilitiesAt < CAPABILITIES_TTL_MS) {
    return cachedCapabilities;
  }

  const pyRunner = await resolvePythonRunner();
  const csharpInv = resolveCsharpHostInvocation();
  let csharpHostAvailable = false;
  if (csharpInv) {
    try {
      const check = await runCommandAsync(csharpInv.bin, [...csharpInv.prefixArgs, '--help'], 4000);
      csharpHostAvailable = check.code === 0;
    } catch {
      csharpHostAvailable = false;
    }
  }

  let ffmpegAvailable = false;
  let ffprobeAvailable = false;
  let pythonVersion: string | null = null;
  let pythonCommand: string | null = pyRunner
    ? `${pyRunner.bin}${pyRunner.prefixArgs.length ? ' ' + pyRunner.prefixArgs.join(' ') : ''}`
    : null;
  let gpu = {
    encoders: [] as string[],
    nvidiaGpu: null as string | null,
    cudaReady: false,
    preferredH264: 'libx264',
    preferredHevc: 'libx265',
  };
  const packages = {
    faster_whisper: false,
    scenedetect: false,
    edge_tts: false,
    numpy: false,
    cv2: false,
    torch: false,
    rembg: false,
    PyQt6: false,
    yt_dlp: false,
  };

  if (pyRunner) {
    try {
      const cap = await runPythonStudioBridge<{
        python_version?: string;
        python_executable?: string;
        ffmpeg_available?: boolean;
        ffprobe_available?: boolean;
        gpu?: {
          encoders?: string[];
          nvidia_gpu?: string | null;
          cuda_ready?: boolean;
          preferred_h264?: string;
          preferred_hevc?: string;
        };
        packages?: Record<string, boolean>;
      }>(['capabilities'], 12_000);

      pythonVersion = cap.python_version || null;
      if (cap.python_executable) pythonCommand = cap.python_executable;
      ffmpegAvailable = Boolean(cap.ffmpeg_available);
      ffprobeAvailable = Boolean(cap.ffprobe_available);
      if (cap.gpu) {
        gpu = {
          encoders: Array.isArray(cap.gpu.encoders) ? cap.gpu.encoders : [],
          nvidiaGpu: cap.gpu.nvidia_gpu || null,
          cudaReady: Boolean(cap.gpu.cuda_ready),
          preferredH264: cap.gpu.preferred_h264 || 'libx264',
          preferredHevc: cap.gpu.preferred_hevc || 'libx265',
        };
      }
      if (cap.packages) {
        for (const key of Object.keys(packages) as Array<keyof typeof packages>) {
          packages[key] = Boolean(cap.packages[key]);
        }
      }
    } catch {
      // Fallback probe directly via ffmpeg
    }
  }

  if (!ffmpegAvailable) {
    try {
      const ff = await runCommandAsync('ffmpeg', ['-version'], 4000);
      ffmpegAvailable = ff.code === 0;
    } catch {
      ffmpegAvailable = false;
    }
  }
  if (!ffprobeAvailable) {
    try {
      const fp = await runCommandAsync('ffprobe', ['-version'], 4000);
      ffprobeAvailable = fp.code === 0;
    } catch {
      ffprobeAvailable = false;
    }
  }

  const gpuExport =
    ffmpegAvailable &&
    gpu.encoders.some((e) =>
      ['h264_nvenc', 'hevc_nvenc', 'h264_qsv', 'hevc_qsv', 'h264_amf', 'hevc_amf'].includes(e)
    );

  const result: LocalEngineCapabilities = {
    selfHosted: true,
    ffmpegAvailable,
    ffprobeAvailable,
    pythonAvailable: Boolean(pyRunner),
    pythonVersion,
    pythonCommand,
    csharpHostAvailable,
    csharpHostMode: csharpHostAvailable && csharpInv ? csharpInv.mode : 'none',
    gpu,
    packages,
    features: {
      sceneCut: ffmpegAvailable && Boolean(pyRunner),
      beatDetect: ffmpegAvailable && Boolean(pyRunner),
      silenceDetect: ffmpegAvailable && Boolean(pyRunner),
      contactSheet: ffmpegAvailable && Boolean(pyRunner),
      fasterWhisper: Boolean(pyRunner) && packages.faster_whisper,
      edgeTts: Boolean(pyRunner) && packages.edge_tts,
      gpuExport,
      csharpAudit: csharpHostAvailable,
    },
    checkedAt: new Date().toISOString(),
  };

  cachedCapabilities = result;
  cachedCapabilitiesAt = Date.now();
  return result;
}

export function sanitizeCapCutFolderSlug(rawSlug: unknown): string {
  const cleaned = String(rawSlug || 'TDOCUT_Draft')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || 'TDOCUT_Draft';
}

export function resolveCapCutProjectsRoot(): string | null {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const winRoot = path.join(localAppData, 'CapCut', 'User Data', 'Projects', 'com.lveditor.draft');
    if (existsSync(winRoot)) return path.resolve(winRoot);
    return null;
  }
  if (process.platform === 'darwin') {
    const macRoot = path.join(os.homedir(), 'Movies', 'CapCut', 'User Data', 'Projects', 'com.lveditor.draft');
    if (existsSync(macRoot)) return path.resolve(macRoot);
    return null;
  }
  return null;
}

export async function writeCapCutDraftBundleToDesktop(payload: {
  folderSlug: string;
  draftContent: Record<string, unknown>;
  draftMetaInfo: Record<string, unknown>;
}): Promise<{ ok: true; draftDir: string; contentPath: string; metaPath: string } | { ok: false; capcutNotInstalled: true; error: string }> {
  const capcutRoot = resolveCapCutProjectsRoot();
  if (!capcutRoot) {
    return {
      ok: false,
      capcutNotInstalled: true,
      error: 'CapCut Desktop projects folder was not found on this machine.',
    };
  }
  const safeSlug = sanitizeCapCutFolderSlug(payload.folderSlug);
  const resolvedRoot = path.resolve(capcutRoot);
  const draftDir = path.resolve(resolvedRoot, `${safeSlug}_${Date.now().toString(36)}`);
  if (!draftDir.startsWith(resolvedRoot + path.sep)) {
    throw new Error('Invalid CapCut destination directory.');
  }
  await fs.mkdir(draftDir, { recursive: true });
  const metaCopy = {
    ...payload.draftMetaInfo,
    draft_fold_path: draftDir,
    draft_root_path: resolvedRoot,
  };
  const contentPath = path.join(draftDir, 'draft_content.json');
  const metaPath = path.join(draftDir, 'draft_meta_info.json');
  await fs.writeFile(contentPath, JSON.stringify(payload.draftContent, null, 2), 'utf8');
  await fs.writeFile(metaPath, JSON.stringify(metaCopy, null, 2), 'utf8');
  return { ok: true, draftDir, contentPath, metaPath };
}
