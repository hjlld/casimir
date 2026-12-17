import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Scene } from '@casimir-gpu/three';
import { DirectorStage } from '@casimir-gpu/three/addons/director/DirectorStage';
import { analyzeFrame, executeTool, handleJsonRpcMessage, TOOLS } from '../packages/mcp-server/index.mjs';

function physicsStub() {
  return {
    bodies: [], isNative: true,
    addBody(object, options) { const entry = { object, motionName: options.motionType ?? 'dynamic' }; this.bodies.push(entry); return entry; },
    removeBody(entry) { this.bodies = this.bodies.filter((value) => value !== entry); return true; },
    step() { return { syncedBodies: this.bodies.length }; },
    raycast() { return null; },
  };
}

test('DirectorStage spawns real objects and keeps deterministic telemetry', () => {
  const physics = physicsStub();
  const stage = new DirectorStage({
    scene: new Scene(), camera: new PerspectiveCamera(), physicsWorld: physics, exposeGlobal: false,
  });
  const hero = stage.spawnEntity({ id: 'hero', asset: 'character', position: [0, -0.5, 0] });
  assert.equal(hero.id, 'hero');
  stage.attachJoltBody('hero', { motionType: 'character' });
  stage.setAnimPose('hero', { pose: 'wave', time: 0.25, amount: 0.7 });
  stage.setLookAt('hero', [0, 1, 2]);
  stage.setCameraShot({ name: 'medium', subject: [0, 1, 0] });
  stage.step(1 / 60);
  assert.equal(stage.entityCount, 1);
  assert.equal(stage.getEntity('hero').hasPhysics, true);
  assert.ok(stage.listAssets().length >= 4);
  assert.match(stage.computeStateHash(), /^fnv1a32:[0-9a-f]{8}$/);
  assert.equal(stage.getTelemetry().schemaVersion, '2.0.0');
  stage.dispose();
});

test('MCP exposes v2 scene and Director tools and handles JSON-RPC', async () => {
  const names = TOOLS.map((tool) => tool.name);
  for (const name of ['casimir_open_scene', 'casimir_capture_frame', 'casimir_get_diagnostics',
    'casimir_set_graphics', 'casimir_list_mounted_assets', 'casimir_render_video',
    'casimir_director_spawn_entity', 'casimir_director_get_telemetry']) {
    assert.ok(names.includes(name), name);
  }
  const client = { async evaluate() { return { ok: true, schemaVersion: '2.0.0' }; } };
  const response = await executeTool('casimir_director_get_telemetry', {}, { client });
  assert.equal(response.isError, false);
  assert.equal(JSON.parse(response.content[0].text).ok, true);
  const list = await handleJsonRpcMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.equal(list.result.tools.length, TOOLS.length);
});

test('MCP frame metrics are numeric and digest-bound', () => {
  const pixels = new Uint8Array(4 * 2 * 2).fill(128);
  const first = analyzeFrame({ width: 2, height: 2, channels: 4, pixels });
  pixels[0] = 200;
  const second = analyzeFrame({ width: 2, height: 2, channels: 4, pixels });
  assert.ok(first.luminance > 0.1 && first.luminance < 1);
  assert.equal(first.nanCount, 0);
  assert.match(first.digest, /^sha256:[0-9a-f]{64}$/);
  assert.notEqual(first.digest, second.digest);
});
