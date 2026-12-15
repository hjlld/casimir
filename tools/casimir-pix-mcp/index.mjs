#!/usr/bin/env node

import fs from 'node:fs/promises';
import { existsSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const SERVER_INFO = Object.freeze({
  name: 'casimir-pix-mcp',
  version: '1.0.0',
});
const PROTOCOL_VERSION = '2024-11-05';
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = process.env.CASIMIR_ROOT
  ? path.resolve(process.env.CASIMIR_ROOT)
  : path.resolve(MODULE_DIR, '../../..');
const CAPTURE_DIR = process.env.CASIMIR_CAPTURE_DIR
  ? path.resolve(process.env.CASIMIR_CAPTURE_DIR)
  : path.join(REPOSITORY_ROOT, 'captures', 'pix');
const EXPECTED_PASSES = Object.freeze([
  'Skinning',
  'BLAS/TLAS Update',
  'MeshGBuffer',
  'LightCluster',
  'Lighting3A',
  'ReSTIR',
  'DenoiseComposite',
  'Upscaler',
  'PostAgX',
  'DirectStatsProbe',
]);

const TOOLS = [
  {
    name: 'pix_check_environment',
    description:
      'Detect the standard Microsoft PIX installation, pixtool.exe, GPU/timing capturer DLLs, PixStorage.dll, and 64-bit SQLite exports. Returns explicit human installation steps when PIX is unavailable.',
    inputSchema: {
      type: 'object',
      properties: {
        installDir: {
          type: 'string',
          description:
            'Optional PIX root or version directory override. Defaults to PIX_INSTALL_DIR and the standard Program Files locations.',
        },
      },
    },
  },
  {
    name: 'pix_capture_timing',
    description:
      'Attach pixtool.exe to the running CEF GPU subprocess, or launch a host with --pix-capture, and save a real .wpix Timing Capture. A live capture can trigger a Windows UAC confirmation. Never reads image or texture exports.',
    inputSchema: {
      type: 'object',
      properties: {
        processId: {
          type: 'integer',
          minimum: 1,
          description:
            'CEF GPU-process PID (the process whose command line contains --type=gpu-process), not the browser main-process PID. A live capture can trigger a Windows UAC confirmation.',
        },
        hostPath: {
          type: 'string',
          description:
            'Optional host executable path for launch mode. Standard Casimir output paths are discovered automatically.',
        },
        url: {
          type: 'string',
          description: 'Optional URL passed to a launched host.',
        },
        workingDirectory: {
          type: 'string',
          description: 'Optional host working directory.',
        },
        durationMs: {
          type: 'integer',
          minimum: 50,
          maximum: 600000,
          default: 1500,
        },
        output: {
          type: 'string',
          description:
            'Output .wpix path. Relative paths resolve under the Casimir PIX capture directory.',
        },
        timeoutMs: {
          type: 'integer',
          minimum: 1000,
          maximum: 900000,
          default: 90000,
        },
      },
    },
  },
  {
    name: 'pix_query_timing_passes',
    description:
      'Offline-read .wpix Timing Capture SQLite with no UAC and no Developer Mode requirement. PixCpuMarkerRange records CPU command-recording spans; parent and child scopes are nested and must not be added as exclusive costs. Use the Casimir built-in three-frame GPU Timestamp Ring for authoritative GPU pass durations.',
    inputSchema: {
      type: 'object',
      properties: {
        capturePath: {
          type: 'string',
          description: 'Existing .wpix Timing Capture path.',
        },
        outputCsv: {
          type: 'string',
          description:
            'Optional event-list CSV path. Relative paths resolve under the Casimir PIX capture directory.',
        },
        timeoutMs: {
          type: 'integer',
          minimum: 1000,
          maximum: 900000,
          default: 120000,
        },
      },
      required: ['capturePath'],
    },
  },
  {
    name: 'pix_capture_gpu_events',
    description:
      'Capture one real .wpix GPU frame through pixtool.exe and export a structured Pass event summary. Windows Developer Mode is required only for the event-tree export; a live capture can trigger a Windows UAC confirmation. No screenshots or texture images are read or produced.',
    inputSchema: {
      type: 'object',
      properties: {
        processId: {
          type: 'integer',
          minimum: 1,
          description:
            'CEF GPU-process PID (the process whose command line contains --type=gpu-process), not the browser main-process PID. A live capture can trigger a Windows UAC confirmation.',
        },
        hostPath: {
          type: 'string',
          description:
            'Optional host executable path for launch mode. Standard Casimir output paths are discovered automatically.',
        },
        url: {
          type: 'string',
          description: 'Optional URL passed to a launched host.',
        },
        workingDirectory: {
          type: 'string',
          description: 'Optional host working directory.',
        },
        frames: {
          type: 'integer',
          minimum: 1,
          maximum: 32,
          default: 1,
        },
        output: {
          type: 'string',
          description:
            'Output .wpix path. Relative paths resolve under the Casimir PIX capture directory.',
        },
        timeoutMs: {
          type: 'integer',
          minimum: 1000,
          maximum: 900000,
          default: 90000,
        },
      },
    },
  },
];

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function safeFileStem(value) {
  return String(value)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'capture';
}

function timestampStem() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function isPathWithin(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === '' || (
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

function assertPathWithinCaptureDirectory(candidate, label) {
  if (!isPathWithin(CAPTURE_DIR, candidate)) {
    throw new RangeError(
      `${label} must stay within CAPTURE_DIR (${CAPTURE_DIR}): ${candidate}`,
    );
  }
  return candidate;
}

export function resolveOutputPath(value, fallbackName, extension) {
  const candidate = value
    ? path.resolve(CAPTURE_DIR, String(value))
    : path.join(CAPTURE_DIR, `${fallbackName}_${timestampStem()}${extension}`);
  const output = path.extname(candidate).toLowerCase() !== extension
    ? `${candidate}${extension}`
    : candidate;
  return assertPathWithinCaptureDirectory(output, 'Output path');
}

export function resolveCaptureInputPath(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError('capturePath must be a non-empty path');
  }
  return assertPathWithinCaptureDirectory(
    path.resolve(CAPTURE_DIR, value),
    'capturePath',
  );
}

async function assertCanonicalCaptureContainment(candidate, label) {
  assertPathWithinCaptureDirectory(candidate, label);
  const root = await fs.realpath(CAPTURE_DIR);
  let existing = path.resolve(candidate);
  while (!existsSync(existing)) {
    const parent = path.dirname(existing);
    if (parent === existing) break;
    existing = parent;
  }
  const resolvedExisting = await fs.realpath(existing);
  const canonical = path.resolve(
    resolvedExisting,
    path.relative(existing, path.resolve(candidate)),
  );
  if (!isPathWithin(root, canonical)) {
    throw new RangeError(
      `${label} resolves outside CAPTURE_DIR (${CAPTURE_DIR}): ${candidate}`,
    );
  }
}

async function findEntryCaseInsensitive(directory, expectedName) {
  try {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    const match = entries.find(
      (entry) => entry.name.toLowerCase() === expectedName.toLowerCase(),
    );
    return match ? path.join(directory, match.name) : null;
  } catch {
    return null;
  }
}

function compareVersionDirectories(left, right) {
  const parse = (value) =>
    value.split(/[^0-9]+/).filter(Boolean).map((part) => Number(part));
  const leftParts = parse(left);
  const rightParts = parse(right);
  const count = Math.max(leftParts.length, rightParts.length);
  for (let index = 0; index < count; index++) {
    const difference = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (difference !== 0) return difference;
  }
  return left.localeCompare(right);
}

async function enumeratePixVersionDirectories(root) {
  if (!root) return [];
  try {
    const entries = await fs.readdir(root, { withFileTypes: true });
    const directories = entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(root, entry.name))
      .sort(compareVersionDirectories)
      .reverse();
    return directories;
  } catch {
    return [];
  }
}

function readNullTerminatedString(buffer, offset) {
  if (!Number.isInteger(offset) || offset < 0 || offset >= buffer.length) {
    return '';
  }
  let end = offset;
  while (end < buffer.length && buffer[end] !== 0) end++;
  return buffer.toString('ascii', offset, end);
}

function peExports(fileBuffer) {
  try {
    if (fileBuffer.length < 0x40 || fileBuffer.toString('ascii', 0, 2) !== 'MZ') {
      return { machine: null, names: [] };
    }
    const peOffset = fileBuffer.readUInt32LE(0x3c);
    if (
      peOffset + 24 > fileBuffer.length ||
      fileBuffer.readUInt32LE(peOffset) !== 0x00004550
    ) {
      return { machine: null, names: [] };
    }
    const machine = fileBuffer.readUInt16LE(peOffset + 4);
    const sectionCount = fileBuffer.readUInt16LE(peOffset + 6);
    const optionalHeaderSize = fileBuffer.readUInt16LE(peOffset + 20);
    const optionalOffset = peOffset + 24;
    if (optionalOffset + optionalHeaderSize > fileBuffer.length) {
      return { machine, names: [] };
    }
    const optionalMagic = fileBuffer.readUInt16LE(optionalOffset);
    const directoryOffset =
      optionalMagic === 0x20b ? optionalOffset + 112 : optionalOffset + 96;
    if (directoryOffset + 8 > optionalOffset + optionalHeaderSize) {
      return { machine, names: [] };
    }
    const exportRva = fileBuffer.readUInt32LE(directoryOffset);
    const exportSize = fileBuffer.readUInt32LE(directoryOffset + 4);
    if (!exportRva || !exportSize) return { machine, names: [] };

    const sectionOffset = optionalOffset + optionalHeaderSize;
    let exportFileOffset = -1;
    for (let index = 0; index < sectionCount; index++) {
      const header = sectionOffset + index * 40;
      if (header + 40 > fileBuffer.length) break;
      const virtualSize = fileBuffer.readUInt32LE(header + 8);
      const virtualAddress = fileBuffer.readUInt32LE(header + 12);
      const rawSize = fileBuffer.readUInt32LE(header + 16);
      const rawOffset = fileBuffer.readUInt32LE(header + 20);
      const span = Math.max(virtualSize, rawSize);
      if (exportRva >= virtualAddress && exportRva < virtualAddress + span) {
        exportFileOffset = rawOffset + (exportRva - virtualAddress);
        break;
      }
    }
    if (exportFileOffset < 0 || exportFileOffset + 40 > fileBuffer.length) {
      return { machine, names: [] };
    }
    const nameCount = fileBuffer.readUInt32LE(exportFileOffset + 24);
    const nameTableRva = fileBuffer.readUInt32LE(exportFileOffset + 32);

    let nameTableOffset = -1;
    for (let index = 0; index < sectionCount; index++) {
      const header = sectionOffset + index * 40;
      const virtualSize = fileBuffer.readUInt32LE(header + 8);
      const virtualAddress = fileBuffer.readUInt32LE(header + 12);
      const rawSize = fileBuffer.readUInt32LE(header + 16);
      const rawOffset = fileBuffer.readUInt32LE(header + 20);
      const span = Math.max(virtualSize, rawSize);
      if (nameTableRva >= virtualAddress && nameTableRva < virtualAddress + span) {
        nameTableOffset = rawOffset + (nameTableRva - virtualAddress);
        break;
      }
    }
    if (nameTableOffset < 0) return { machine, names: [] };

    const names = [];
    for (let index = 0; index < Math.min(nameCount, 100000); index++) {
      const pointerOffset = nameTableOffset + index * 4;
      if (pointerOffset + 4 > fileBuffer.length) break;
      const nameRva = fileBuffer.readUInt32LE(pointerOffset);
      let stringOffset = -1;
      for (let section = 0; section < sectionCount; section++) {
        const header = sectionOffset + section * 40;
        const virtualSize = fileBuffer.readUInt32LE(header + 8);
        const virtualAddress = fileBuffer.readUInt32LE(header + 12);
        const rawSize = fileBuffer.readUInt32LE(header + 16);
        const rawOffset = fileBuffer.readUInt32LE(header + 20);
        const span = Math.max(virtualSize, rawSize);
        if (nameRva >= virtualAddress && nameRva < virtualAddress + span) {
          stringOffset = rawOffset + (nameRva - virtualAddress);
          break;
        }
      }
      if (stringOffset >= 0) {
        const name = readNullTerminatedString(fileBuffer, stringOffset);
        if (name) names.push(name);
      }
    }
    return { machine, names };
  } catch {
    return { machine: null, names: [] };
  }
}

async function inspectSqliteAvailability(pixStoragePath) {
  if (!pixStoragePath) {
    return {
      available: false,
      architecture64: false,
      exportFound: false,
      reason: 'PixStorage.dll not found',
    };
  }
  try {
    const buffer = await fs.readFile(pixStoragePath);
    const exports = peExports(buffer);
    const normalized = exports.names.map((name) => name.toLowerCase());
    const exportFound = normalized.includes('sqlite3_batchexpand_init');
    return {
      available: exports.machine === 0x8664 && exportFound,
      architecture64: exports.machine === 0x8664,
      machine: `0x${(exports.machine || 0).toString(16)}`,
      exportFound,
      exportName: 'sqlite3_batchexpand_init',
      pixStoragePath,
    };
  } catch (error) {
    return {
      available: false,
      architecture64: false,
      exportFound: false,
      reason: error.message,
      pixStoragePath,
    };
  }
}

async function inspectPixVersionDirectory(directory) {
  const pixtool = await findEntryCaseInsensitive(directory, 'pixtool.exe');
  const gpuCapturer =
    await findEntryCaseInsensitive(directory, 'WinPixGpuCapturer.dll');
  const timingCapturer =
    await findEntryCaseInsensitive(directory, 'WinPixTimingCapturer.dll');
  const pixStorage =
    await findEntryCaseInsensitive(directory, 'PixStorage.dll');
  const expected = {
    pixtool,
    gpuCapturer,
    timingCapturer,
    pixStorage,
  };
  const missing = Object.entries(expected)
    .filter(([, value]) => !value)
    .map(([name]) => name);
  return {
    installDir: directory,
    version: path.basename(directory),
    ...expected,
    missing,
    ready: missing.length === 0,
    sqlite: await inspectSqliteAvailability(pixStorage),
  };
}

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

export function runProcess(executable, args, options = {}) {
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
    path.join(repositoryParent, 'out', 'Release_GN_x64'),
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
  if (basename !== 'casimir.exe' && basename !== 'cu_browser.exe') {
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

export function discoverHostPath(explicitPath = '') {
  const roots = allowedHostRoots();
  if (explicitPath) {
    return approvedHostExecutable(path.resolve(String(explicitPath)), roots);
  }
  const candidates = [
    process.env.CASIMIR_HOST_PATH,
    ...roots.flatMap((root) => [
      path.join(root, 'Casimir.exe'),
      path.join(root, 'cu_browser.exe'),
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

async function captureTiming(args) {
  const environment = await discoverPixEnvironment();
  if (!environment.ok) {
    return { isError: true, content: [{ type: 'text', text: JSON.stringify(environment, null, 2) }] };
  }
  await ensureCaptureDirectory();
  const output = resolveOutputPath(args.output, 'casimir_timing', '.wpix');
  await assertCanonicalCaptureContainment(output, 'Output path');
  await fs.mkdir(path.dirname(output), { recursive: true });
  const pixtool = environment.selected.pixtool;
  const commands = ['--log=off'];
  let workingDirectory = args.workingDirectory;

  if (args.processId) {
    commands.push('attach', String(args.processId));
  } else {
    const hostPath = discoverHostPath(args.hostPath);
    if (!hostPath) {
      return {
        isError: true,
        content: [{
          type: 'text',
          text: JSON.stringify({
            ok: false,
            error: 'Casimir host executable not found',
            humanActionRequired: true,
            nextStep: 'Start Casimir, then call pix_capture_timing with processId.',
          }, null, 2),
        }],
      };
    }
    workingDirectory ||= path.dirname(hostPath);
    commands.push('launch', hostPath, '--timing');
  }
  commands.push(
    'take-new-timing-capture',
    output,
    `--duration=${Math.max(50, Number(args.durationMs) || 1500)}`,
    '--no-gpu-memory',
  );
  const result = await runProcess(pixtool, commands, {
    cwd: workingDirectory || REPOSITORY_ROOT,
    timeoutMs: Math.max(1000, Number(args.timeoutMs) || 90000),
    env: {
      ...process.env,
      CASIMIR_PIX_CAPTURE: '1',
      ...(args.url ? { CASIMIR_START_URL: String(args.url) } : {}),
    },
  });
  const capture = await validateCaptureFile(output);
  const ok = result.exitCode === 0 && capture.exists && capture.bytes > 0;
  return {
    isError: !ok,
    content: [{
      type: 'text',
      text: JSON.stringify({
        ok,
        kind: 'timing',
        capturePath: output,
        capture,
        pixtool: result,
        passMarkersExpected: EXPECTED_PASSES,
      }, null, 2),
    }],
  };
}

async function captureGpuEvents(args) {
  const environment = await discoverPixEnvironment();
  if (!environment.ok) {
    return { isError: true, content: [{ type: 'text', text: JSON.stringify(environment, null, 2) }] };
  }
  await ensureCaptureDirectory();
  const output = resolveOutputPath(args.output, 'casimir_gpu', '.wpix');
  await assertCanonicalCaptureContainment(output, 'Output path');
  await fs.mkdir(path.dirname(output), { recursive: true });
  const pixtool = environment.selected.pixtool;
  const commands = ['--log=off'];
  let workingDirectory = args.workingDirectory;

  if (args.processId) {
    commands.push('attach', String(args.processId));
  } else {
    const hostPath = discoverHostPath(args.hostPath);
    if (!hostPath) {
      return {
        isError: true,
        content: [{
          type: 'text',
          text: JSON.stringify({
            ok: false,
            error: 'Casimir host executable not found',
            humanActionRequired: true,
            nextStep: 'Start Casimir, then call pix_capture_gpu_events with processId.',
          }, null, 2),
        }],
      };
    }
    workingDirectory ||= path.dirname(hostPath);
    commands.push('launch', hostPath);
  }
  commands.push(
    'set-gpu-capture-parameters',
    `--frames=${Math.max(1, Number(args.frames) || 1)}`,
    'take-capture',
    'save-capture',
    output,
  );
  const result = await runProcess(pixtool, commands, {
    cwd: workingDirectory || REPOSITORY_ROOT,
    timeoutMs: Math.max(1000, Number(args.timeoutMs) || 90000),
    env: {
      ...process.env,
      CASIMIR_PIX_CAPTURE: '1',
      ...(args.url ? { CASIMIR_START_URL: String(args.url) } : {}),
    },
  });
  const capture = await validateCaptureFile(output);
  if (result.exitCode !== 0 || !capture.exists || capture.bytes === 0) {
    return {
      isError: true,
      content: [{
        type: 'text',
        text: JSON.stringify({
          ok: false,
          kind: 'gpu',
          capturePath: output,
          capture,
          pixtool: result,
        }, null, 2),
      }],
    };
  }
  const eventSummary = await exportAndSummarizeEvents({
    capturePath: output,
    pixtool,
    kind: 'gpu',
    timeoutMs: Math.max(1000, Number(args.timeoutMs) || 90000),
  });
  return {
    isError: !eventSummary.ok,
    content: [{
      type: 'text',
      text: JSON.stringify({
        ok: eventSummary.ok,
        kind: 'gpu',
        capturePath: output,
        capture,
        pixtool: result,
        eventSummary,
      }, null, 2),
    }],
  };
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index++;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\n') {
      row.push(field.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ''));
    rows.push(row);
  }
  if (rows.length === 0) return [];
  const headers = rows.shift().map((header) => header.trim());
  return rows
    .filter((values) => values.some((value) => value.trim()))
    .map((values) => Object.fromEntries(
      headers.map((header, index) => [header, values[index] ?? '']),
    ));
}

function normalizeName(name) {
  return String(name || '').toLowerCase().replace(/[\s_.:/-]+/g, '');
}

function canonicalPassName(name) {
  const normalized = normalizeName(name);
  if (normalized.includes('skinning')) return 'Skinning';
  if (normalized.includes('blastlas') || normalized.includes('accelerationstructure')) {
    return 'BLAS/TLAS Update';
  }
  if (normalized.includes('meshgbuffer') || normalized === 'gbuffer') {
    return 'MeshGBuffer';
  }
  if (normalized.includes('lightcluster')) return 'LightCluster';
  if (normalized.includes('lighting3a') || normalized.includes('raytracinglighting')) {
    return 'Lighting3A';
  }
  if (normalized.includes('restir')) return 'ReSTIR';
  if (normalized.includes('denoise') || normalized.includes('atrous')) {
    return 'DenoiseComposite';
  }
  if (normalized.includes('upscal')) return 'Upscaler';
  if (normalized.includes('postagx') || normalized.includes('bloompostagx')) {
    return 'PostAgX';
  }
  if (normalized.includes('directstats')) return 'DirectStatsProbe';
  return null;
}

function parseMilliseconds(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const text = String(value ?? '').trim();
  if (!text) return null;
  const match = text.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/i);
  if (!match) return null;
  const numeric = Number(match[0]);
  if (!Number.isFinite(numeric)) return null;
  const unit = text.toLowerCase();
  if (unit.includes('µs') || unit.includes('us')) return numeric / 1000;
  if (unit.includes('ns')) return numeric / 1_000_000;
  if (unit.includes('sec') || /(?:^|[^a-z])s(?:$|[^a-z])/.test(unit)) {
    return numeric * 1000;
  }
  return numeric;
}

function percentile(sorted, ratio) {
  if (sorted.length === 0) return null;
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(sorted.length * ratio) - 1),
  );
  return sorted[index];
}

function round(value) {
  return Number.isFinite(value) ? Math.round(value * 1000) / 1000 : null;
}

function timingHeaders(headers) {
  return headers.filter((header) => {
    const normalized = normalizeName(header);
    return (
      normalized.includes('duration') ||
      normalized.includes('gputime') ||
      normalized.includes('cputime')
    ) && !normalized.includes('id');
  });
}

function summarizeRows(rows) {
  if (rows.length === 0) {
    return {
      headers: [],
      passCounts: {},
      passMetrics: [],
      recognizedPasses: [],
      missingExpectedPasses: EXPECTED_PASSES,
    };
  }
  const headers = Object.keys(rows[0]);
  const nameHeader =
    headers.find((header) => /^(name|event name|event)$/i.test(header.trim())) ||
    headers.find((header) => normalizeName(header).includes('name'));
  const durationColumns = timingHeaders(headers);
  const groups = new Map();
  const passCounts = {};

  for (const row of rows) {
    const canonical = canonicalPassName(nameHeader ? row[nameHeader] : '');
    if (!canonical) continue;
    passCounts[canonical] = (passCounts[canonical] || 0) + 1;
    if (!groups.has(canonical)) groups.set(canonical, new Map());
    for (const column of durationColumns) {
      const milliseconds = parseMilliseconds(row[column]);
      if (milliseconds === null) continue;
      const bucket = groups.get(canonical);
      if (!bucket.has(column)) bucket.set(column, []);
      bucket.get(column).push(milliseconds);
    }
  }

  const passMetrics = [];
  for (const [pass, counters] of groups) {
    for (const [counter, values] of counters) {
      const sorted = [...values].sort((left, right) => left - right);
      const total = sorted.reduce((sum, value) => sum + value, 0);
      passMetrics.push({
        pass,
        counter,
        samples: sorted.length,
        minMs: round(sorted[0]),
        avgMs: round(total / Math.max(1, sorted.length)),
        medianMs: round(percentile(sorted, 0.5)),
        p95Ms: round(percentile(sorted, 0.95)),
        maxMs: round(sorted[sorted.length - 1]),
        totalMs: round(total),
      });
    }
  }
  passMetrics.sort((left, right) => {
    const passOrder =
      EXPECTED_PASSES.indexOf(left.pass) - EXPECTED_PASSES.indexOf(right.pass);
    if (passOrder !== 0) return passOrder;
    return (right.totalMs || 0) - (left.totalMs || 0);
  });

  const recognizedPasses = EXPECTED_PASSES.filter((pass) => passCounts[pass]);
  return {
    headers,
    nameHeader,
    durationColumns,
    rowCount: rows.length,
    passCounts,
    passMetrics,
    recognizedPasses,
    missingExpectedPasses: EXPECTED_PASSES.filter(
      (pass) => !passCounts[pass],
    ),
  };
}

async function exportEventRows(capturePath, pixtool, csvPath, timeoutMs) {
  const exportCommands = [
    ['--log=off', 'open-capture', capturePath, 'save-event-list', csvPath, '--counters=*'],
    ['--log=off', 'open-capture', capturePath, 'save-event-list', csvPath, '--counter-groups=D3D:*'],
  ];
  let lastResult = null;
  for (const commands of exportCommands) {
    lastResult = await runProcess(pixtool, commands, { timeoutMs });
    try {
      const stats = await fs.stat(csvPath);
      if (stats.isFile() && stats.size > 0) {
        const text = await fs.readFile(csvPath, 'utf8');
        const rows = parseCsv(text);
        if (rows.length > 0) {
          return { ok: true, rows, pixtool: lastResult, csvPath };
        }
      }
    } catch {}
  }
  return {
    ok: false,
    rows: [],
    pixtool: lastResult,
    csvPath,
    error: 'pixtool did not produce a non-empty event-list CSV',
  };
}

async function exportAndSummarizeEvents({ capturePath, pixtool, kind, timeoutMs }) {
  const stem = safeFileStem(path.basename(capturePath, path.extname(capturePath)));
  const csvPath = path.join(
    CAPTURE_DIR,
    `${stem}_${kind}_events_${timestampStem()}.csv`,
  );
  await ensureCaptureDirectory();
  const exported = await exportEventRows(
    capturePath,
    pixtool,
    csvPath,
    timeoutMs,
  );
  const summary = summarizeRows(exported.rows);
  const maxPreviewEvents = 200;
  const flattenedEvents = exported.rows.slice(0, maxPreviewEvents).map((row) => {
    const limited = {};
    for (const [key, value] of Object.entries(row)) {
      if (/^(name|event name|queue|global id|start|end|duration)/i.test(key.trim())) {
        limited[key] = value;
      }
    }
    return limited;
  });
  return {
    ok: exported.ok,
    capturePath,
    eventCsvPath: csvPath,
    export: exported.pixtool,
    hierarchy: 'flattened pixtool event-list export',
    ...summary,
    previewEventCount: flattenedEvents.length,
    events: flattenedEvents,
    blockingReason:
      exported.ok
        ? null
        : String(exported.pixtool?.stdout || '').includes(
            'E_PIX_FEATURE_REQUIRES_DEVELOPER_MODE',
          )
          ? 'Windows Developer Mode is disabled; pixtool event-list export requires it.'
          : exported.error || 'pixtool event-list export failed.',
    humanActionRequired: !exported.ok,
    nextStep:
      exported.ok
        ? null
        : 'Enable Windows Developer Mode manually, restart PIX, and retry pix_capture_gpu_events.',
    note:
      summary.missingExpectedPasses.length > 0
        ? 'Some pass markers were absent because their corresponding render features did not execute in the captured frames.'
        : 'All expected Casimir pass markers were found.',
  };
}

export function computeMarkerDurationMetrics(database, markerDefinitions) {
  const endMarker = markerDefinitions.find((marker) =>
    /^\$END GPU EVENT$/i.test(String(marker.name || '').trim()),
  );
  const endMarkerId = Number(endMarker?.id || 14);
  const events = [];
  try {
    const ranges = database
      .prepare(
        'select ThreadId as threadId, Markers as markers ' +
        'from PixCpuMarkerRange where Count > 0',
      )
      .all();
    for (const range of ranges) {
      if (!range.markers) continue;
      const buffer = Buffer.from(range.markers);
      // PIX marker records are 21 bytes: u32 markerInfoId, padding,
      // u64 timestampNs, u32 depth/data, u8 action.
      for (let offset = 0; offset + 21 <= buffer.length; offset += 21) {
        events.push({
          threadId: String(range.threadId ?? 'unknown'),
          markerId: buffer.readUInt32LE(offset),
          timestampNs: buffer.readBigUInt64LE(offset + 8),
        });
      }
    }
  } catch {
    return {
      passCounts: {},
      passMetrics: [],
      markerDurationsAvailable: false,
      markerOpenScopeCount: 0,
    };
  }

  events.sort((left, right) => (
    left.timestampNs < right.timestampNs ? -1 :
      left.timestampNs > right.timestampNs ? 1 : 0
  ));
  const definitions = new Map(
    markerDefinitions.map((marker) => [
      Number(marker.id),
      String(marker.name || ''),
    ]),
  );
  const openScopesByThread = new Map();
  const durationsByPass = new Map();
  for (const event of events) {
    let openScopes = openScopesByThread.get(event.threadId);
    if (!openScopes) {
      openScopes = [];
      openScopesByThread.set(event.threadId, openScopes);
    }
    if (event.markerId === endMarkerId) {
      const scope = openScopes.pop();
      if (!scope) continue;
      const pass = canonicalPassName(definitions.get(scope.markerId));
      if (!pass) continue;
      const durationNs = event.timestampNs - scope.timestampNs;
      if (durationNs < 0n) continue;
      const milliseconds = Number(durationNs) / 1_000_000;
      if (!Number.isFinite(milliseconds) || milliseconds < 0) continue;
      if (!durationsByPass.has(pass)) durationsByPass.set(pass, []);
      durationsByPass.get(pass).push(milliseconds);
    } else {
      openScopes.push(event);
    }
  }

  const passCounts = {};
  const passMetrics = [];
  for (const pass of EXPECTED_PASSES) {
    const values = durationsByPass.get(pass);
    if (!values || values.length === 0) continue;
    const sorted = [...values].sort((left, right) => left - right);
    const total = sorted.reduce((sum, value) => sum + value, 0);
    passCounts[pass] = sorted.length;
    passMetrics.push({
      pass,
      counter: 'PIX marker span',
      samples: sorted.length,
      minMs: round(sorted[0]),
      avgMs: round(total / sorted.length),
      medianMs: round(percentile(sorted, 0.5)),
      p95Ms: round(percentile(sorted, 0.95)),
      maxMs: round(sorted[sorted.length - 1]),
      totalMs: round(total),
    });
  }
  return {
    passCounts,
    passMetrics,
    markerDurationsAvailable: passMetrics.length > 0,
    markerOpenScopeCount: [...openScopesByThread.values()].reduce(
      (total, scopes) => total + scopes.length,
      0,
    ),
  };
}

function readTimingSqlite(capturePath, pixStoragePath) {
  const database = new DatabaseSync(capturePath, {
    readOnly: true,
    allowExtension: true,
  });
  let extensionLoaded = false;
  let extensionError = null;
  try {
    if (pixStoragePath && existsSync(pixStoragePath)) {
      database.enableLoadExtension(true);
      database.loadExtension(
        pixStoragePath,
        'sqlite3_batchexpand_init',
      );
      extensionLoaded = true;
    }
  } catch (error) {
    extensionError = error.message;
  }

  try {
    const hasTable = (name) =>
      Boolean(
        database
          .prepare(
            "select 1 as present from sqlite_master where type='table' and lower(name)=lower(?) limit 1",
          )
          .get(name),
      );
    const count = (table) =>
      hasTable(table)
        ? Number(database.prepare(`select count(*) as count from "${table}"`).get().count)
        : 0;
    const queryRows = (sql) => {
      try {
        return database.prepare(sql).all();
      } catch {
        return [];
      }
    };

    const facts = queryRows(
      'select Id as id, Value as value from CaptureFacts order by Id',
    );
    const eventDefinitions = queryRows(`
      select e.Id as id,
             s.Value as name,
             e.Count as count,
             e.GpuCount as gpuCount,
             e.MinCpuLevel as minCpuLevel,
             e.MinGpuLevel as minGpuLevel
      from PixEventInfo e
      left join Strings s on s.Id = e.NameId
      order by s.Value
    `);
    const markerDefinitions = queryRows(`
      select m.Id as id,
             s.Value as name,
             m.CpuCount as cpuCount,
             m.GpuCount as gpuCount
      from PixMarkerInfo m
      left join Strings s on s.Id = m.NameId
      order by s.Value
    `);
    const durationSummary = computeMarkerDurationMetrics(
      database,
      markerDefinitions,
    );
    const { passCounts, passMetrics } = durationSummary;
    return {
      ok: true,
      format: 'SQLite Timing Capture',
      extensionLoaded,
      extensionError,
      facts,
      eventDefinitions,
      markerDefinitions,
      passCounts,
      passMetrics,
      recognizedPasses: EXPECTED_PASSES.filter((pass) => passCounts[pass]),
      missingExpectedPasses: EXPECTED_PASSES.filter(
        (pass) => !passCounts[pass],
      ),
      counts: {
        apiQueues: count('ApiCommandQueue'),
        gpuWorkItems: count('GpuWorkRange'),
        gpuFrames: count('GpuFrame'),
        pixEventDefinitions: count('PixEventInfo'),
        pixMarkerDefinitions: count('PixMarkerInfo'),
        cpuMarkerRanges: count('PixCpuMarkerRange'),
        gpuMarkers: count('PixGpuMarker'),
        pixExecutionRanges: count('PixExecutionRange'),
      },
      durationsAvailable: durationSummary.markerDurationsAvailable,
      markerOpenScopeCount: durationSummary.markerOpenScopeCount,
      durationSemantics:
        'Nested PIX marker scopes use the capture marker end events; parent scopes include child time and must not be summed as exclusive pass costs.',
      note:
        Object.keys(passCounts).length > 0
          ? 'Pass counts and marker-span distributions were read from the Timing Capture SQLite database.'
          : 'The capture contains GPU work but no PIX Event Runtime pass definitions. Pass names cannot be inferred from raw GPU work items.',
    };
  } finally {
    database.close();
  }
}

async function queryTimingPasses(args) {
  const environment = await discoverPixEnvironment();
  if (!environment.ok) {
    return { isError: true, content: [{ type: 'text', text: JSON.stringify(environment, null, 2) }] };
  }
  await ensureCaptureDirectory();
  const capturePath = resolveCaptureInputPath(args.capturePath);
  await assertCanonicalCaptureContainment(capturePath, 'capturePath');
  const capture = await validateCaptureFile(capturePath);
  if (!capture.exists || capture.bytes === 0) {
    return {
      isError: true,
      content: [{
        type: 'text',
        text: JSON.stringify({
          ok: false,
          error: 'Timing Capture file not found or empty',
          capturePath,
        }, null, 2),
      }],
    };
  }

  const captureFormat = await isSqliteCapture(capturePath);
  if (captureFormat.sqlite) {
    const summary = readTimingSqlite(
      capturePath,
      environment.selected.pixStorage,
    );
    return {
      isError: false,
      content: [{
        type: 'text',
        text: JSON.stringify({
          ok: true,
          kind: 'timing-query',
          capturePath,
          environment: environment.selected,
          sqlite: captureFormat,
          passTimingSource: 'Microsoft PIX Timing Capture SQLite',
          ...summary,
        }, null, 2),
      }],
    };
  }

  const stem = safeFileStem(path.basename(capturePath, path.extname(capturePath)));
  const csvPath = args.outputCsv
    ? resolveOutputPath(args.outputCsv, `${stem}_timing_events`, '.csv')
    : path.join(CAPTURE_DIR, `${stem}_timing_events_${timestampStem()}.csv`);
  await assertCanonicalCaptureContainment(csvPath, 'outputCsv');
  await fs.mkdir(path.dirname(csvPath), { recursive: true });
  const timeoutMs = Math.max(1000, Number(args.timeoutMs) || 120000);
  const exported = await exportEventRows(
    capturePath,
    environment.selected.pixtool,
    csvPath,
    timeoutMs,
  );
  const summary = summarizeRows(exported.rows);
  return {
    isError: !exported.ok,
    content: [{
      type: 'text',
      text: JSON.stringify({
        ok: exported.ok,
        kind: 'timing-query',
        capturePath,
        eventCsvPath: csvPath,
        environment: environment.selected,
        export: exported.pixtool,
        expectedPasses: EXPECTED_PASSES,
        ...summary,
      }, null, 2),
    }],
  };
}

async function checkEnvironment(args) {
  const environment = await discoverPixEnvironment(args.installDir);
  if (environment.ok) {
    const sqlite = environment.selected.sqlite;
    if (!sqlite.available) {
      environment.humanActionRequired = true;
      environment.warning =
        'PIX is installed, but the 64-bit PixStorage SQLite export was not verified. pixtool.exe event-list export remains available.';
    }
  }
  return {
    isError: !environment.ok,
    content: [{ type: 'text', text: JSON.stringify(environment, null, 2) }],
  };
}

export async function executeTool(name, args = {}) {
  switch (name) {
    case 'pix_check_environment':
      return checkEnvironment(args);
    case 'pix_capture_timing':
      return captureTiming(args);
    case 'pix_query_timing_passes':
      return queryTimingPasses(args);
    case 'pix_capture_gpu_events':
      return captureGpuEvents(args);
    default:
      throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32601 });
  }
}

export async function handleJsonRpcMessage(message) {
  if (!message || message.jsonrpc !== '2.0' || !message.method) {
    return {
      jsonrpc: '2.0',
      id: message?.id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
    };
  }
  const isNotification = message.id === undefined;
  try {
    switch (message.method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id: message.id,
          result: {
            protocolVersion:
              message.params?.protocolVersion || PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: SERVER_INFO,
          },
        };
      case 'notifications/initialized':
      case 'initialized':
      case 'notifications/cancelled':
        return null;
      case 'ping':
        return { jsonrpc: '2.0', id: message.id, result: {} };
      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id: message.id,
          result: { tools: TOOLS },
        };
      case 'tools/call': {
        const result = await executeTool(
          message.params?.name,
          message.params?.arguments || {},
        );
        return { jsonrpc: '2.0', id: message.id, result };
      }
      default:
        if (isNotification) return null;
        return {
          jsonrpc: '2.0',
          id: message.id,
          error: {
            code: -32601,
            message: `Method not found: ${message.method}`,
          },
        };
    }
  } catch (error) {
    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id: message.id,
      error: {
        code: error.code || -32000,
        message: error.message || String(error),
      },
    };
  }
}

export function startStdioServer() {
  let input = '';
  let queue = Promise.resolve();
  process.stdin.setEncoding('utf8');
  const handleLine = async (line) => {
    let request;
    try {
      request = JSON.parse(line);
    } catch {
      process.stdout.write(`${JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      })}\n`);
      return;
    }
    const response = await handleJsonRpcMessage(request);
    if (response) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  };
  process.stdin.on('data', (chunk) => {
    input += chunk;
    let newline;
    while ((newline = input.indexOf('\n')) >= 0) {
      const line = input.slice(0, newline).trim();
      input = input.slice(newline + 1);
      if (!line) continue;
      queue = queue.then(() => handleLine(line)).catch((error) => {
        process.stderr.write(
          `[casimir-pix-mcp] ${error?.stack || error}\n`,
        );
      });
    }
  });
}

async function selfTest() {
  const environment = await discoverPixEnvironment();
  const result = {
    server: SERVER_INFO,
    node: process.version,
    platform: process.platform,
    architecture: process.arch,
    captureDir: CAPTURE_DIR,
    toolCount: TOOLS.length,
    environment,
  };
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (!environment.ok) process.exitCode = 1;
}

const invokedDirectly =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  if (process.argv.includes('--self-test')) {
    await selfTest();
  } else {
    startStdioServer();
  }
}
