import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PerspectiveCamera, Scene } from '@casimir-gpu/three';
import { DirectorStage } from '../packages/three/addons/director/DirectorStage.mjs';
import {
  DIRECTOR_TOOL_NAMES, TOOLS, captureNumericFrame, executeTool,
  readBmpNumericBuffer,
} from '../packages/mcp-server/index.mjs';

function writeBmp(file, width, height, bits, fill) {
  const bytes = bits / 8;
  const stride = Math.ceil(width * bits / 32) * 4;
  const data = Buffer.alloc(54 + stride * height);
  data.write('BM', 0, 2, 'ascii'); data.writeUInt32LE(data.length, 2);
  data.writeUInt32LE(54, 10); data.writeUInt32LE(40, 14);
  data.writeInt32LE(width, 18); data.writeInt32LE(height, 22);
  data.writeUInt16LE(1, 26); data.writeUInt16LE(bits, 28);
  data.writeUInt32LE(stride * height, 34);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const [r, g, b] = fill(x, y);
    const at = 54 + (height - 1 - y) * stride + x * bytes;
    data[at] = b; data[at + 1] = g; data[at + 2] = r;
  }
  fs.writeFileSync(file, data);
}

test('BMP readback parses bottom-up 24-bit rows, padding and RGB order', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'casimir-bmp-'));
  try {
    const file = path.join(directory, 'frame.bmp');
    writeBmp(file, 2, 2, 24, (x, y) => y === 0
      ? (x === 0 ? [255, 0, 0] : [0, 255, 0]) : [0, 0, 255]);
    const result = readBmpNumericBuffer(file);
    assert.equal(result.width, 2); assert.equal(result.height, 2);
    assert.equal(result.channels, 3); assert.equal(result.nanCount, 0);
    assert.ok(result.luminance > 0 && result.luminance < 1);
    assert.match(result.digest, /^sha256:[0-9a-f]{64}$/);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('hardware capture falls back to pipe dump and removes temporary BMPs', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'casimir-dump-'));
  const prefix = path.join(directory, 'capture');
  writeBmp(`${prefix}_out.bmp`, 3, 2, 24, () => [40, 80, 120]);
  writeBmp(`${prefix}_orig.bmp`, 3, 2, 24, () => [0, 0, 0]);
  let evaluations = 0;
  const client = { async evaluate() {
    if (++evaluations === 1) throw new Error('no page readback hook');
    return { framesExecuted: 7, errorSeq: 0 };
  } };
  try {
    const result = await captureNumericFrame(client, {}, {
      pipe: async () => ({ ok: true, prefix }),
      now: () => 0, sleep: async () => {},
    });
    assert.equal(result.ok, true); assert.equal(result.captureSource, 'host-pipe');
    assert.equal(result.width, 3); assert.equal(result.height, 2);
    assert.equal(fs.existsSync(`${prefix}_out.bmp`), false);
    assert.equal(fs.existsSync(`${prefix}_orig.bmp`), false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('MCP registers bare and prefixed Director names and dispatches both', async () => {
  const names = TOOLS.map((tool) => tool.name);
  for (const name of DIRECTOR_TOOL_NAMES) {
    assert.ok(names.includes(name), name);
    assert.ok(names.includes(`casimir_director_${name}`), name);
  }
  const methods = [];
  const client = { async evaluate(_source, values) {
    methods.push(values?.[0]);
    return { ok: true, result: { method: values?.[0] ?? 'capture' } };
  } };
  const bare = await executeTool('get_telemetry', {}, { client });
  const prefixed = await executeTool('casimir_director_get_telemetry', {}, { client });
  assert.equal(bare.isError, false); assert.equal(prefixed.isError, false);
  assert.deepEqual(methods, ['getTelemetry', 'getTelemetry']);
});

test('Director warmup is side-effect free and offscreen step is not doubled', async () => {
  let physicsSteps = 0;
  const physics = {
    bodies: [], isNative: true,
    addBody(object, options) { const entry = { object, motionName: options.motionType ?? 'dynamic' }; this.bodies.push(entry); return entry; },
    removeBody() { return true; }, syncTransforms() {},
    step() { physicsSteps++; return { syncedBodies: 0 }; }, raycast() { return null; },
  };
  const camera = new PerspectiveCamera(42, 4 / 3, 0.05, 2000);
  const stage = new DirectorStage({ scene: new Scene(), camera, physicsWorld: physics, exposeGlobal: false });
  stage.spawnEntity({ id: 'speaker', asset: 'character', position: [0, -0.5, 0] });
  const envelope = { durationSec: 1, fps: 24, energy: new Float32Array([1]) };
  await stage.addAudioLipsync({
    entityId: 'speaker', uri: './assets/speech.wav', envelope,
    sampleVisemeWeights: () => ({ jawOpen: 0.5, visemeAa: 0.5, visemeEe: 0, visemeOo: 0, energy: 0.5 }),
  });
  const before = { time: stage.timeSec, frame: stage.frame };
  const warmed = stage.step(1 / 24, stage.timeSec, { isWarmup: true });
  assert.equal(warmed.warmup, true); assert.equal(physicsSteps, 0);
  assert.equal(stage.timeSec, before.time); assert.equal(stage.frame, before.frame);
  stage.step(1 / 24, stage.timeSec + 1 / 24, { stepPhysics: false });
  assert.equal(physicsSteps, 0); assert.equal(stage.frame, 1);

  let framesExecuted = 0; let pendingFrames = 0; let audioTracks = 0; let finishFrame = 0;
  let finalized = false;
  const stats = { valid: true, backend: 'nvenc', zeroCopyInput: true, cpuPixelReadback: false,
    encodedFrames: 0, droppedFrames: 0, audioTrackCount: 0, avgEncodeMs: 0.2, codec: 'h264', hdr10Bit: false };
  const gpu = {
    isNative: true, pumpFrame() {}, getLastError: () => ({ seq: 0 }),
    getAdapterInfo: () => ({ framesExecuted }),
    createHardwareRecorder(desc) {
      return { handle: 1, desc, audioTrackCount: 0, getStats: () => ({ ...stats }),
        destroy() {} };
    },
    addRecorderAudioTrack(_recorder, desc) { audioTracks++; stats.audioTrackCount++; return desc; },
    recordTexture() { pendingFrames++; return true; },
    finishHardwareRecorder() { finishFrame = framesExecuted; return true; },
  };
  const renderer = {
    isNative: true, device: gpu, width: 800, height: 600, pixelRatio: 1, renderScale: 1,
    setPixelRatio(value) { this.pixelRatio = value; }, setSize(width, height) { this.width = width; this.height = height; },
    setRenderScale(value) { this.renderScale = value; }, getRecordTarget() { return { handle: 9 }; },
    async ready() { return true; },
    render() {
      framesExecuted++;
      if (pendingFrames) { stats.encodedFrames += pendingFrames; pendingFrames = 0; }
      if (finishFrame && framesExecuted > finishFrame) finalized = true;
    },
  };
  stage.renderer = renderer;
  const stepsBeforeExport = physicsSteps;
  const result = await stage.renderOffscreen({
    width: 640, height: 360, fps: 24, frames: 3, warmupFrames: 1,
    codec: 'h264', fileName: 'director.mp4',
    gpu, showProgressOverlay: false, pausePageRaf: false,
  });
  assert.equal(result.recordedFrames, 3);
  assert.equal(result.fileName, 'director.mp4');
  assert.equal(audioTracks, 1);
  assert.equal(finalized, true);
  assert.ok(physicsSteps > stepsBeforeExport);
  assert.equal(camera.aspect, 4 / 3);
  assert.equal(renderer.width, 800); assert.equal(renderer.height, 600);
  stage.dispose();
});
