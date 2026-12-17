import fs from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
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

function resolveOutputPath(value, fallbackName, extension) {
  const candidate = value
    ? path.resolve(CAPTURE_DIR, String(value))
    : path.join(CAPTURE_DIR, `${fallbackName}_${timestampStem()}${extension}`);
  const output = path.extname(candidate).toLowerCase() !== extension
    ? `${candidate}${extension}`
    : candidate;
  return assertPathWithinCaptureDirectory(output, 'Output path');
}

function resolveCaptureInputPath(value) {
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

export { sleep, safeFileStem, timestampStem, isPathWithin, assertPathWithinCaptureDirectory, resolveOutputPath, resolveCaptureInputPath, assertCanonicalCaptureContainment, findEntryCaseInsensitive, compareVersionDirectories, enumeratePixVersionDirectories, readNullTerminatedString, peExports, inspectSqliteAvailability, inspectPixVersionDirectory };
