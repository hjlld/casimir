import fs from 'node:fs/promises';
import { existsSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { CAPTURE_DIR, REPOSITORY_ROOT } from './constants.mjs';
import { assertCanonicalCaptureContainment, enumeratePixVersionDirectories, inspectPixVersionDirectory, resolveOutputPath, safeFileStem, sleep, timestampStem } from './env-detector.mjs';
async function discoverPixEnvironment(installDirOverride = '') {
  const roots = [];
  if (installDirOverride) roots.push(path.resolve(installDirOverride));
  if (process.env.PIX_INSTALL_DIR) {
    roots.push(path.resolve(process.env.PIX_INSTALL_DIR));
  }
  if (process.env.ProgramFiles) {
    roots.push(path.join(process.env.ProgramFiles, 'Microsoft PIX'));
  }
  if (process.env['ProgramFiles(x86)']) {
    roots.push(path.join(process.env['ProgramFiles(x86)'], 'Microsoft PIX'));
  }

  const versionDirectories = [];
  for (const root of [...new Set(roots)]) {
    if (!root || !existsSync(root)) continue;
    versionDirectories.push(
      ...(await enumeratePixVersionDirectories(root)),
    );
  }
  for (const directory of versionDirectories) {
    const inspected = await inspectPixVersionDirectory(directory);
    if (inspected.ready) {
      return {
        ok: true,
        installed: true,
        selected: inspected,
        inspectedVersions: versionDirectories.map((value) => path.basename(value)),
      };
    }
  }
  return {
    ok: false,
    installed: versionDirectories.length > 0,
    selected: null,
    roots: [...new Set(roots)],
    inspectedVersions: versionDirectories.map((value) => path.basename(value)),
    missing: [
      'A complete Microsoft PIX installation containing pixtool.exe, WinPixGpuCapturer.dll, WinPixTimingCapturer.dll, and PixStorage.dll',
    ],
    humanActionRequired: true,
    installationSteps: [
      'Run: winget install microsoft.pix',
      'Or install from the official Microsoft PIX download page.',
      'Restart the terminal and run pix_check_environment again.',
    ],
  };
}

function runProcess(executable, args, options = {}) {
  const timeoutMs = options.timeoutMs ?? 90000;
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let timedOut = false;
    let completed = null;
    let killer = null;
    let settled = false;
    const settle = async () => {
      if (settled || !completed) return;
      if (killer) await killer;
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const { error, stdout, stderr } = completed;
      resolve({
        executable,
        args,
        exitCode: error
          ? (typeof error.code === 'number' ? error.code : 1)
          : 0,
        signal: error?.signal || null,
        timedOut,
        durationMs: Date.now() - startedAt,
        stdout: String(stdout || ''),
        stderr: String(stderr || '') || (error?.message || ''),
      });
    };
    const child = execFile(
      executable,
      args,
      {
        cwd: options.cwd || REPOSITORY_ROOT,
        windowsHide: true,
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
        env: options.env || process.env,
      },
      (error, stdout, stderr) => {
        completed = { error, stdout, stderr };
        settle();
      },
    );
    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform === 'win32' && child.pid) {
        killer = new Promise((killed) => {
          execFile(
            'taskkill.exe',
            ['/PID', String(child.pid), '/T', '/F'],
            { windowsHide: true },
            () => {
              child.kill();
              killed();
            },
          );
        });
      } else {
        child.kill('SIGKILL');
      }
      settle();
    }, timeoutMs);
    timer.unref?.();
  });
}

async function ensureCaptureDirectory() {
  await fs.mkdir(CAPTURE_DIR, { recursive: true });
}

function allowedHostRoots() {
  const repositoryParent = path.dirname(REPOSITORY_ROOT);
  const roots = [
    REPOSITORY_ROOT,
    path.join(REPOSITORY_ROOT, 'bin'),
    repositoryParent,
    path.join(repositoryParent, 'bin'),
  ];
  if (process.env.LOCALAPPDATA) {
    roots.push(
      path.join(process.env.LOCALAPPDATA, 'Casimir'),
      path.join(process.env.LOCALAPPDATA, 'Programs', 'Casimir'),
    );
  }
  for (const programFiles of [
    process.env.ProgramFiles,
    process.env.ProgramW6432,
    process.env['ProgramFiles(x86)'],
  ]) {
    if (programFiles) roots.push(path.join(programFiles, 'Casimir'));
  }
  return roots;
}

function approvedHostExecutable(candidate, roots) {
  const basename = path.basename(candidate).toLowerCase();
  if (basename !== 'casimir.exe') {
    return null;
  }
  try {
    const resolved = realpathSync(candidate);
    if (!statSync(resolved).isFile()) return null;
    const allowed = roots.some((root) => {
      if (!existsSync(root)) return false;
      return isPathWithin(realpathSync(root), resolved);
    });
    return allowed ? resolved : null;
  } catch {
    return null;
  }
}

function discoverHostPath(explicitPath = '') {
  const roots = allowedHostRoots();
  if (explicitPath) {
    return approvedHostExecutable(path.resolve(String(explicitPath)), roots);
  }
  const candidates = [
    process.env.CASIMIR_HOST_PATH,
    ...roots.flatMap((root) => [
      path.join(root, 'Casimir.exe'),
    ]),
  ].filter(Boolean);
  for (const candidate of candidates) {
    const approved = approvedHostExecutable(path.resolve(candidate), roots);
    if (approved) return approved;
  }
  return null;
}

async function validateCaptureFile(capturePath) {
  try {
    const stats = await fs.stat(capturePath);
    return {
      exists: stats.isFile(),
      bytes: stats.size,
    };
  } catch {
    return { exists: false, bytes: 0 };
  }
}

async function isSqliteCapture(capturePath) {
  const handle = await fs.open(capturePath, 'r');
  try {
    const prefix = Buffer.alloc(16);
    const { bytesRead } = await handle.read(prefix, 0, prefix.length, 0);
    return {
      sqlite:
        bytesRead === prefix.length &&
        prefix.toString('ascii') === 'SQLite format 3\u0000',
      prefixHex: prefix.subarray(0, Math.min(16, bytesRead)).toString('hex'),
    };
  } finally {
    await handle.close();
  }
}

export { runProcess, discoverPixEnvironment, ensureCaptureDirectory, allowedHostRoots, approvedHostExecutable, discoverHostPath, validateCaptureFile, isSqliteCapture };
