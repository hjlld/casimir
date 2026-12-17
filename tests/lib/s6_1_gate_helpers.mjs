import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { callCasimirPipe } from '../../../scripts/lib/casimir_pipe_client.mjs';

export const SDK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const CORE = path.resolve(SDK, '..');
export const MOUNT_ID = 's6-export';
export const MOUNT_PATH = path.join(CORE, 'captures', 's6_export_mount');

export function writeSpeechWav(file, sampleRate = 24000, seconds = 1) {
  const samples = Math.floor(sampleRate * seconds);
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + samples * 2, 4);
  buffer.write('WAVEfmt ', 8, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(samples * 2, 40);
  for (let index = 0; index < samples; index++) {
    const time = index / sampleRate;
    const burst = time > 0.2 && time < 0.8 ? 1 : 0;
    const carrier = Math.sin(time * Math.PI * 2 * 180) * 0.55 +
      Math.sin(time * Math.PI * 2 * 360) * 0.25;
    buffer.writeInt16LE(Math.round(carrier * burst * 24000), 44 + index * 2);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buffer);
  return { file, bytes: buffer.length, sampleRate, samples, seconds };
}

export async function prepareMount(value) {
  const origin = typeof value === 'string' ? value : value?.origin;
  fs.mkdirSync(MOUNT_PATH, { recursive: true });
  await callCasimirPipe({ method: 'mounts_remove', id: MOUNT_ID }, 5000).catch(() => null);
  const added = await callCasimirPipe({
    method: 'mounts_add', id: MOUNT_ID, label: 'S6.1 release gates',
    format: 'captures', path: MOUNT_PATH,
  }, 15000);
  if (!added.ok) throw new Error(`mounts_add failed: ${JSON.stringify(added)}`);
  const granted = await callCasimirPipe({
    method: 'mounts_grant', id: MOUNT_ID, origin,
  }, 15000);
  if (!granted.ok) throw new Error(`mounts_grant failed: ${JSON.stringify(granted)}`);
  // Native NVENC commands originate from the GPU helper frame rather than the
  // page's renderer frame. Scope the temporary dedicated capture mount to that
  // helper as well; the filesystem root remains isolated to s6_export_mount.
  const helperGrant = await callCasimirPipe({
    method: 'mounts_grant', id: MOUNT_ID, origin: '*',
  }, 15000);
  if (!helperGrant.ok) throw new Error(`mounts_grant helper failed: ${JSON.stringify(helperGrant)}`);
}

export function parseMp4(file) {
  const data = fs.readFileSync(file);
  const boxes = [];
  for (let offset = 0; offset + 8 <= data.length;) {
    let size = data.readUInt32BE(offset);
    const type = data.subarray(offset + 4, offset + 8).toString('ascii');
    let header = 8;
    if (size === 1 && offset + 16 <= data.length) {
      size = Number(data.readBigUInt64BE(offset + 8)); header = 16;
    } else if (size === 0) size = data.length - offset;
    if (size < header || offset + size > data.length) break;
    boxes.push({ type, offset, size });
    offset += size;
  }
  const moov = boxes.find((box) => box.type === 'moov');
  const moovBytes = moov ? data.subarray(moov.offset, moov.offset + moov.size) : Buffer.alloc(0);
  const occurrences = (needle) => {
    let count = 0;
    for (let offset = moovBytes.indexOf(needle); offset >= 0;
      offset = moovBytes.indexOf(needle, offset + 1)) count++;
    return count;
  };
  return {
    file, sizeBytes: data.length, boxes,
    types: boxes.map((box) => box.type),
    hasFtyp: boxes.some((box) => box.type === 'ftyp'),
    hasMoov: boxes.some((box) => box.type === 'moov'),
    hasMdat: boxes.some((box) => box.type === 'mdat'),
    videoTracks: occurrences('vide'), audioTracks: occurrences('soun'),
    tracks: occurrences('trak'),
    videoSampleEntries: occurrences('hvc1') + occurrences('hev1'),
  };
}
