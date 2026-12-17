import test from 'node:test';
import assert from 'node:assert/strict';
import { installResourceBindings } from '../packages/gpu/src/resource-bindings.mjs';
import { resolveAssetUrl } from '../packages/gpu/index.mjs';
import { DirectorStage } from '../packages/three/addons/director/DirectorStage.mjs';
import { JoltPhysics } from '../packages/jolt-physics/index.mjs';

test('DirectorStage.seek drives public timeline, viseme, camera, and hash state', async () => {
  const stage = new DirectorStage({ exposeGlobal: false });
  const character = stage.spawnEntity({ asset: 'character' });
  await stage.addAudioLipsync({
    entityId: character.id,
    envelope: { durationSec: 1 },
    sampleVisemeWeights: () => ({ jawOpen: 0.75, visemeAa: 0.25 }),
  });
  const first = stage.seek(0.45, { fps: 30 }).computeStateHash();
  assert.equal(stage.timeSec, 0.45);
  assert.equal(stage.frame, 14);
  assert.equal(stage.getEntity(character.id).visemeWeights.jawOpen, 0.75);
  assert.equal(stage.seek(0.45, { fps: 30 }).computeStateHash(), first);
  assert.throws(() => stage.seek(-1), /non-negative/);
  assert.throws(() => stage.seek(Number.NaN), /finite/);
  assert.throws(() => stage.seek(1, { fps: 0 }), /positive/);
  stage.dispose();
});

test('Jolt character states expose readable ground classifications', () => {
  const names = ['on_ground', 'on_steep_ground', 'not_supported', 'in_air'];
  for (const groundState of [0, 1, 2, 3]) {
    const native = {
      getCaps: () => null,
      getLastError: () => ({ seq: 0 }),
      createWorld: () => 1,
      createCharacter: () => 2,
      updateCharacter: () => ({
        position: [0, 0, 0], velocity: [0, 0, 0],
        groundNormal: [0, 1, 0], groundState, groundBodyId: 0,
      }),
      destroyCharacter() {},
      destroyWorld() {},
    };
    const world = new JoltPhysics(native).createWorld();
    const state = world.updateCharacter(
      world.createCharacter({}), 1 / 60, [0, 0, 0],
    );
    assert.equal(state.groundStateName, names[groundState]);
    world.destroy();
  }
});

test('GPU bindings resolve browser URLs and enforce managed recorder names', () => {
  const previousLocation = globalThis.location;
  globalThis.location = { href: 'http://127.0.0.1:8123/examples/lesson.html' };
  let recorderDescriptor;
  let audioDescriptor;
  const raw = {
    createHardwareRecorder(descriptor) {
      recorderDescriptor = descriptor;
      return 7;
    },
    addRecorderAudioTrack(_handle, descriptor) {
      audioDescriptor = descriptor;
      return true;
    },
    destroy: () => true,
  };
  try {
    const device = {};
    installResourceBindings(device, { raw });
    const recorder = device.createHardwareRecorder({
      width: 640, height: 360, fps: 30, codec: 'h264', fileName: 'capture.mp4',
    });
    assert.equal(recorderDescriptor.fileName, 'capture.mp4');
    assert.equal(recorderDescriptor.outputUri, 'capture.mp4');
    assert.equal(recorder.fileName, 'capture.mp4');
    assert.equal(device.addRecorderAudioTrack(recorder, { assetUri: './assets/tone.wav' }), true);
    assert.equal(audioDescriptor.assetUri, 'http://127.0.0.1:8123/examples/assets/tone.wav');
    assert.equal(resolveAssetUrl('/examples/assets/gate.mp4'), 'http://127.0.0.1:8123/examples/assets/gate.mp4');
    for (const value of ['file:///C:/capture.mp4', 'C:\\capture.mp4', '../capture.mp4']) {
      assert.throws(() => resolveAssetUrl(value), /Asset URI/);
    }
    for (const fileName of ['../capture.mp4', 'C:\\capture.mp4', 'capture.exe', 'a..mp4']) {
      assert.throws(() => device.createHardwareRecorder({
        width: 640, height: 360, fps: 30, codec: 'h264', fileName,
      }), /fileName/);
    }
  } finally {
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
  }
});
