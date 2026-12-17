import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BinaryCommandEncoder,
  FrameOpcode,
  requestNativeDevice,
} from '@casimir-gpu/gpu';

const read = (bytes) => new DataView(
  bytes.buffer, bytes.byteOffset, bytes.byteLength,
);
const encode = (build) => {
  const encoder = new BinaryCommandEncoder(() => true);
  build(encoder);
  return encoder.finish();
};

test('S5 binary opcodes and Reflex payload use the native ABI', () => {
  const cases = [
    ['off', 0], ['on', 1], ['boost', 2], [0, 0], [1, 1], [2, 2],
  ];
  for (const [mode, numeric] of cases) {
    const bytes = encode((encoder) => encoder.setReflexMode(mode));
    assert.equal(bytes.byteLength, 16);
    assert.equal(read(bytes).getUint32(0, true), FrameOpcode.SET_REFLEX_MODE);
    assert.equal(read(bytes).getUint32(4, true), 16);
    assert.equal(read(bytes).getUint32(8, true), numeric);
    assert.equal(read(bytes).getUint32(12, true), 0);
  }
  assert.throws(() => encode((encoder) => encoder.setReflexMode(3)), TypeError);
  assert.throws(() => encode((encoder) => encoder.setReflexMode('invalid')), TypeError);
});

test('stepVideoTexture preserves handle, frame, loop and playback time', () => {
  const bytes = encode((encoder) => encoder.stepVideoTexture(
    { handle: 91 },
    { frameIndex: 13, loop: true, playbackTimeSec: 0.433 }),
  );
  const view = read(bytes);
  assert.equal(view.getUint32(0, true), FrameOpcode.STEP_VIDEO_TEXTURE);
  assert.equal(view.getUint32(4, true), 24);
  assert.equal(view.getUint32(8, true), 91);
  assert.equal(view.getUint32(12, true), 13);
  assert.equal(view.getUint32(16, true), 1);
  assert.ok(Math.abs(view.getFloat32(20, true) - 0.433) < 1e-6);
});

test('fallback adapter advertises honest S5 support and empty vendor versions', () => {
  const info = requestNativeDevice().getAdapterInfo();
  assert.equal(info.features.dlssFrameGen, false);
  assert.equal(info.features.reflex, false);
  assert.deepEqual(info.vendor, {
    slVersion: '',
    dlssVersion: '',
    dlssRrVersion: '',
    fsrUpscaleVersion: '',
    fsrFrameGenVersion: '',
    reflexMode: 0,
    dlssSrEvaluated: false,
    dlssRrEvaluated: false,
    fsr3Evaluated: false,
  });
});

test('GPU JavaScript modules stay below the 500-line gate', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'packages/gpu');
  const files = [];
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.mjs')) files.push(full);
    }
  };
  walk(root);
  const oversized = files.map((file) => ({
    file: path.relative(root, file),
    lines: fs.readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\r\n]*/g, '')
      .split(/\r?\n/)
      .filter((line) => line.trim()).length,
  })).filter(({ lines }) => lines >= 500);
  assert.deepEqual(oversized, []);
});
