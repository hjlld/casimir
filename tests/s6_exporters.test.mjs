import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVisemeEnvelopeFromWav, sampleVisemeWeights,
} from '../packages/three/addons/exporters/AudioLipsync.mjs';
import {
  OfflineExporter,
} from '../packages/three/addons/exporters/OfflineExporter.mjs';

function makeWav(durationSec = 0.2, sampleRate = 8000) {
  const samples = Math.floor(durationSec * sampleRate);
  const bytes = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(bytes);
  const write = (offset, text) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, 'RIFF'); view.setUint32(4, 36 + samples * 2, true);
  write(8, 'WAVE'); write(12, 'fmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, 'data'); view.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i++) {
    const envelope = Math.sin(Math.PI * i / samples);
    const sample = Math.sin(2 * Math.PI * 180 * i / sampleRate);
    view.setInt16(44 + i * 2, Math.round(sample * envelope * 24000), true);
  }
  return bytes;
}

function makeHarness({ rejectRecord = false, rejectLease = false } = {}) {
  const events = [];
  let framesExecuted = 0;
  const stats = {
    valid: false, backend: '', zeroCopyInput: true, cpuPixelReadback: false,
    encodedFrames: 0, droppedFrames: 0, audioTrackCount: 0,
    avgEncodeMs: 0.5, codec: 'h264', hdr10Bit: false,
  };
  let recorder = null;
  let recorderPolls = 0;
  let pendingAudio = 0;
  let pendingFrames = 0;
  let pendingFinalize = false;
  let gpuError = { seq: 0, code: 'OK', message: '' };
  const gpu = {
    isNative: true,
    pumpFrame() {
      framesExecuted++;
      events.push(['pump', framesExecuted]);
      if (!recorder) return;
      if (stats.valid === false && ++recorderPolls >= 2) {
        stats.valid = true;
        stats.backend = rejectLease ? '' : 'nvenc';
      }
      if (pendingAudio) {
        stats.audioTrackCount += pendingAudio;
        recorder.audioTrackCount = stats.audioTrackCount;
        pendingAudio = 0;
      }
      if (pendingFrames) {
        stats.encodedFrames += pendingFrames;
        pendingFrames = 0;
      }
      if (pendingFinalize) {
        pendingFinalize = false;
        recorder.finalized = true;
        events.push(['finalized', stats.encodedFrames]);
      }
    },
    getAdapterInfo: () => ({ framesExecuted }),
    getLastError: () => ({ ...gpuError }),
    createHardwareRecorder(desc) {
      events.push(['create', desc]);
      if (rejectLease) {
        gpuError = { seq: 1, code: 'E_MOUNT', message: 'mount write unauthorized' };
      }
      recorder = {
        handle: 7, desc, destroyed: false, audioTrackCount: 0,
        getStats: () => ({ ...stats }),
        destroy() { this.destroyed = true; },
      };
      return recorder;
    },
    addRecorderAudioTrack(target, desc) {
      events.push(['audio', target.handle, desc]);
      pendingAudio++;
      return true;
    },
    recordTexture(target, texture, index) {
      events.push(['record', target.handle, texture.handle, index]);
      if (rejectRecord) {
        recorder.rejected = true;
        stats.interfaceRejected = 1;
      } else {
        pendingFrames++;
      }
      return !rejectRecord;
    },
    finishHardwareRecorder(target) {
      events.push(['finish', target.handle]);
      pendingFinalize = true;
      return true;
    },
  };
  const originalProjection = Array.from({ length: 16 }, (_, i) => i + 0.25);
  const camera = {
    aspect: 4 / 3, projectionMatrix: { elements: originalProjection.slice() },
    updates: 0, updateProjectionMatrix() {
      this.updates++;
      const f = 1.5;
      this.projectionMatrix.elements.fill(0);
      this.projectionMatrix.elements[0] = f / this.aspect;
      this.projectionMatrix.elements[5] = f;
      this.projectionMatrix.elements[10] = -1;
      this.projectionMatrix.elements[15] = 1;
    },
  };
  const renderer = {
    isNative: true, width: 800, height: 600, pixelRatio: 1.5, renderScale: 0.75,
    device: gpu,
    setPixelRatio(ratio) {
      this.pixelRatio = ratio;
      this.setSize(this.width, this.height, false);
    },
    setSize(width, height) {
      this.width = width; this.height = height;
      this.physicalSize = [Math.floor(width * this.pixelRatio),
        Math.floor(height * this.pixelRatio)];
    },
    setRenderScale(scale) { this.renderScale = scale; },
    getRecordTarget() { return { handle: 99, width: this.physicalSize?.[0] }; },
    async ready() { return true; },
    render() {
      gpu.pumpFrame();
      events.push(['render', this.width, this.height]);
    },
  };
  const scene = {};
  return { gpu, renderer, camera, scene, events, originalProjection,
    getRecorder: () => recorder, stats, getFramesExecuted: () => framesExecuted };
}

test('WAV viseme envelope is deterministic and peaks during speech', () => {
  const bytes = makeWav();
  const first = buildVisemeEnvelopeFromWav(bytes, { fps: 24 });
  const second = buildVisemeEnvelopeFromWav(bytes, { fps: 24 });
  assert.equal(first.frameCount, 5);
  let peak = 0;
  for (const value of first.energy) peak = Math.max(peak, value);
  assert.ok(peak > 0.2);
  assert.deepEqual(Array.from(first.jawOpen), Array.from(second.jawOpen));
  const pose = sampleVisemeWeights(first, 0.06);
  assert.ok(pose.jawOpen > 0);
  assert.ok(pose.visemeAa > 0);
  assert.equal(sampleVisemeWeights(first, 1).energy, 0);
  assert.throws(() => buildVisemeEnvelopeFromWav(new Uint8Array(64)), /RIFF/);
});

test('OfflineExporter records zero-copy frames and restores camera/renderer', async () => {
  const h = makeHarness();
  const exporter = new OfflineExporter(h.renderer, h.scene, h.camera, {
    width: 640, height: 360, fps: 24, codec: 'h264', warmupFrames: 1,
    fileName: 'gate.mp4',
    audioTracks: [{ uri: './tone.wav', volume: 0.8 }],
    gpu: h.gpu, showProgressOverlay: false, pausePageRaf: false,
  });
  await exporter.start();
  assert.equal(h.camera.aspect, 16 / 9);
  assert.equal(h.renderer.width, 640);
  assert.equal(h.renderer.pixelRatio, 1);
  assert.equal(h.renderer.renderScale, 1);
  const result = await exporter.renderRange({ frames: 3 });
  assert.equal(result.recordedFrames, 3);
  assert.equal(result.zeroCopyInput, true);
  assert.equal(result.cpuPixelReadback, false);
  assert.equal(result.audioTrackCount, 1);
  assert.equal(result.fileName, 'gate.mp4');
  assert.equal(exporter.fileName, 'gate.mp4');
  assert.equal(h.getRecorder().finalized, true);
  const audioEvent = h.events.findIndex((event) => event[0] === 'audio');
  const renderAfterAudio = h.events.findIndex((event, index) =>
    index > audioEvent && event[0] === 'render');
  assert.ok(h.events.slice(audioEvent + 1, renderAfterAudio).some((event) =>
    event[0] === 'pump'), 'audio registration must be pumped before rendering');
  const finishEvent = h.events.findIndex((event) => event[0] === 'finish');
  const finalizedEvent = h.events.findIndex((event) => event[0] === 'finalized');
  assert.ok(h.events.slice(finishEvent + 1, finalizedEvent).some((event) =>
    event[0] === 'pump'), 'finish requires a non-recorded finalize frame');
  assert.equal(h.getRecorder().destroyed, false);
  assert.equal(h.camera.aspect, 4 / 3);
  assert.deepEqual(h.camera.projectionMatrix.elements, h.originalProjection);
  assert.equal(h.renderer.width, 800);
  assert.equal(h.renderer.height, 600);
  assert.equal(h.renderer.pixelRatio, 1.5);
  assert.equal(h.renderer.renderScale, 0.75);
  assert.deepEqual(h.events.filter((event) => event[0] === 'record'),
    [['record', 7, 99, 0], ['record', 7, 99, 1], ['record', 7, 99, 2]]);
  await exporter.dispose();
  assert.equal(h.getRecorder().destroyed, true);
});

test('OfflineExporter fails an unauthorized recorder lease without waiting', async () => {
  const h = makeHarness({ rejectLease: true });
  const exporter = new OfflineExporter(h.renderer, h.scene, h.camera, {
    width: 640, height: 360, fps: 24, codec: 'h264', warmupFrames: 0,
    fileName: 'unauthorized.mp4', gpu: h.gpu,
    showProgressOverlay: false, pausePageRaf: false,
  });
  const started = Date.now();
  await assert.rejects(exporter.start(), /mount write unauthorized/);
  assert.ok(Date.now() - started < 1000);
  assert.equal(h.events.some((event) => event[0] === 'render'), false);
  assert.equal(h.camera.aspect, 4 / 3);
  assert.equal(h.renderer.width, 800);
  assert.equal(h.renderer.height, 600);
  assert.equal(h.renderer.renderScale, 0.75);
});

test('OfflineExporter unwinds renderer/camera state after record failure', async () => {
  const h = makeHarness({ rejectRecord: true });
  const exporter = new OfflineExporter(h.renderer, h.scene, h.camera, {
    width: 640, height: 360, fps: 24, codec: 'hevc-10bit', warmupFrames: 0,
    fileName: 'fail.mp4', gpu: h.gpu,
    showProgressOverlay: false, pausePageRaf: false,
  });
  await exporter.start();
  await assert.rejects(exporter.renderRange({ frames: 1 }), /submission failed/);
  assert.equal(h.camera.aspect, 4 / 3);
  assert.deepEqual(h.camera.projectionMatrix.elements, h.originalProjection);
  assert.equal(h.renderer.width, 800);
  assert.equal(h.renderer.height, 600);
  assert.equal(h.renderer.pixelRatio, 1.5);
  assert.equal(h.getRecorder().destroyed, true);
});

test('OfflineExporter accepts only safe managed export filenames', () => {
  const h = makeHarness();
  const make = (fileName) => new OfflineExporter(h.renderer, h.scene, h.camera, {
    width: 640, height: 360, codec: 'h264', fileName, gpu: h.gpu,
    showProgressOverlay: false, pausePageRaf: false,
  });
  assert.throws(() => make('../escape.mp4'), /safe/);
  assert.throws(() => make('file:///C:/escape.mp4'), /safe/);
  assert.throws(() => make('output.exe'), /safe/);
  assert.throws(() => make('C:\\escape.mp4'), /safe/);
  assert.equal(make('capture.mkv').fileName, 'capture.mkv');
});

test('OfflineExporter validates portable relative and HTTP(S) audio URLs', () => {
  const h = makeHarness();
  const make = (uri) => new OfflineExporter(h.renderer, h.scene, h.camera, {
    width: 640, height: 360, codec: 'h264', fileName: 'audio.mp4', gpu: h.gpu,
    audioTracks: [{ uri }], showProgressOverlay: false, pausePageRaf: false,
  });
  assert.deepEqual(make('./assets/tone.wav').audioTracks[0].assetUri, './assets/tone.wav');
  assert.deepEqual(
    make('https://assets.example/tone.mp3?version=2').audioTracks[0].assetUri,
    'https://assets.example/tone.mp3?version=2',
  );
  assert.equal(
    make('casimir-asset://RE2-MOD/bgm/theme.wav').audioTracks[0].assetUri,
    'casimir-asset://re2-mod/bgm/theme.wav',
  );
  assert.throws(() => make('file:///C:/tone.wav'), /HTTP or HTTPS/);
  assert.throws(() => make('../tone.wav'), /traverse/);
  assert.throws(() => make('./tone.ogg'), /end in/);
  assert.throws(() => make('casimir-asset://re2-mod/../theme.wav'), /casimir-asset/);
  assert.throws(() => make('casimir-asset://re2-mod/theme.ogg'), /end in/);
});
