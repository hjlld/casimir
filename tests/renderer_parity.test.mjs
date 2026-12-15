import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  CASIMIR_RENDER_PRESETS,
  CasimirD3D12Renderer,
  INSTANCE_FLAG,
  MATERIAL_FLAG,
  applyDeclarativeInstanceFlags,
  applyDeclarativeMaterialFlags,
  createCasimirRenderer,
} from '../packages/three/index.mjs';

function createRenderer(options = {}) {
  return new CasimirD3D12Renderer({
    width: 640,
    height: 360,
    ...options,
  });
}

test('setAnimationLoop starts, ticks, stops, validates, and disposes cleanly', () => {
  const originalRequest = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;
  const queue = new Map();
  let sequence = 0;
  globalThis.requestAnimationFrame = (callback) => {
    const id = ++sequence;
    queue.set(id, callback);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => queue.delete(id);

  const renderer = createRenderer();
  try {
    assert.throws(
      () => renderer.setAnimationLoop('not-a-function'),
      TypeError,
    );

    const ticks = [];
    renderer.setAnimationLoop((time, frame) => ticks.push([time, frame]));
    assert.equal(queue.size, 1);
    const [[firstId, firstFrame]] = queue;
    queue.delete(firstId);
    firstFrame(16, null);
    assert.deepEqual(ticks, [[16, null]]);
    assert.equal(queue.size, 1);

    renderer.setAnimationLoop(null);
    assert.equal(queue.size, 0);

    renderer.setAnimationLoop(() => {});
    assert.equal(queue.size, 1);
    renderer.dispose();
    assert.equal(queue.size, 0);
  } finally {
    if (originalRequest === undefined) delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame = originalRequest;
    if (originalCancel === undefined) delete globalThis.cancelAnimationFrame;
    else globalThis.cancelAnimationFrame = originalCancel;
  }
});

test('size, pixel ratio, and drawing buffer helpers follow Three.js shapes', () => {
  const renderer = createRenderer();
  try {
    renderer.setSize(800, 450);
    renderer.setPixelRatio(1.5);
    assert.deepEqual(renderer.getSize(), { x: 800, y: 450 });
    assert.equal(renderer.getPixelRatio(), 1.5);
    assert.deepEqual(renderer.getDrawingBufferSize(), {
      x: 1200,
      y: 675,
    });

    const objectTarget = { x: 0, y: 0 };
    assert.equal(renderer.getSize(objectTarget), objectTarget);
    assert.deepEqual(objectTarget, { x: 800, y: 450 });
    assert.equal(renderer.getDrawingBufferSize(objectTarget), objectTarget);
    assert.deepEqual(objectTarget, { x: 1200, y: 675 });

    const writes = [];
    const vectorTarget = {
      set(x, y) {
        writes.push([x, y]);
        return this;
      },
    };
    assert.equal(renderer.getSize(vectorTarget), vectorTarget);
    assert.equal(renderer.getDrawingBufferSize(vectorTarget), vectorTarget);
    assert.deepEqual(writes, [[800, 450], [1200, 675]]);
  } finally {
    renderer.dispose();
  }
});

test('renderer parity exposes info, capabilities, clear, and renderAsync', async () => {
  const renderer = createRenderer();
  try {
    renderer._frameIndex = 12;
    renderer._stats = {
      drawCalls: 7,
      triangles: 42,
      pointCount: 3,
      lineCount: 2,
      meshCount: 4,
      textureCount: 5,
    };
    assert.deepEqual(renderer.info, {
      render: {
        frame: 12,
        calls: 7,
        triangles: 42,
        points: 3,
        lines: 2,
      },
      memory: { geometries: 4, textures: 5 },
      programs: null,
    });
    assert.equal(renderer.capabilities.isWebGL2, false);
    assert.equal(renderer.capabilities.isCasimirD3D12, false);
    assert.equal(renderer.capabilities.casimir.isNative, false);
    assert.equal(renderer.autoClear, true);

    renderer.clear(false, true, false);
    assert.deepEqual(renderer._pendingClear, {
      color: false,
      depth: true,
      stencil: false,
    });
    renderer.clear();
    assert.deepEqual(renderer._pendingClear, {
      color: true,
      depth: true,
      stencil: true,
    });

    const calls = [];
    renderer._initialized = false;
    renderer.init = async () => {
      calls.push('init');
      return renderer;
    };
    renderer.render = (scene, camera) => {
      calls.push(['render', scene, camera]);
      return 'rendered';
    };
    const scene = {};
    const camera = {};
    const pending = renderer.renderAsync(scene, camera);
    assert.equal(pending instanceof Promise, true);
    assert.equal(await pending, 'rendered');
    assert.deepEqual(calls, ['init', ['render', scene, camera]]);
  } finally {
    renderer.dispose();
  }
});

test('configure resolves presets and suppresses identical setter calls', () => {
  const renderer = createRenderer();
  try {
    const calls = [];
    for (const method of [
      'setRenderMode',
      'setGiMode',
      'setUpscaler',
      'setFrameGeneration',
      'setRenderProfile',
      'setBloom',
    ]) {
      renderer[method] = (...args) => calls.push([method, ...args]);
    }

    const config = {
      preset: 'cinematic',
      upscalerQuality: 'quality',
    };
    const first = renderer.configure(config);
    assert.equal(first.preset, 'cinematic');
    assert.equal(first.renderMode, CASIMIR_RENDER_PRESETS.cinematic.renderMode);
    assert.equal(first.upscalerQuality, 'quality');
    assert.ok(calls.some(([method]) => method === 'setUpscaler'));
    assert.ok(calls.some(([method]) => method === 'setGiMode'));

    calls.length = 0;
    const second = renderer.configure(config);
    assert.deepEqual(second, first);
    assert.deepEqual(calls, []);
    assert.deepEqual(renderer.getConfiguration(), first);
    assert.notEqual(renderer.getConfiguration(), renderer._lastDeclaredConfig);
  } finally {
    renderer.dispose();
  }
});

test('createCasimirRenderer uses an explicit non-native fallback or native class', async () => {
  const renderer = await createCasimirRenderer({
    width: 320,
    height: 180,
  });
  try {
    assert.equal(renderer instanceof CasimirD3D12Renderer, true);
    assert.equal(renderer.isNative, false);
  } finally {
    renderer.dispose();
  }

  const sentinel = { kind: 'webgl-fallback' };
  let receivedOptions = null;
  const fallback = await createCasimirRenderer({
    width: 1024,
    fallback(options) {
      receivedOptions = options;
      return sentinel;
    },
  });
  assert.equal(fallback, sentinel);
  assert.equal(receivedOptions.width, 1024);
  assert.equal(Object.hasOwn(receivedOptions, 'fallback'), false);
});

test('declarative material and instance flags preserve raw bitmask behavior', () => {
  const rawMaterial = MATERIAL_FLAG.DIFFUSE_WRAP | MATERIAL_FLAG.WIREFRAME;
  assert.equal(applyDeclarativeMaterialFlags({}, rawMaterial), rawMaterial);
  assert.equal(
    applyDeclarativeMaterialFlags({ casimir: {} }, rawMaterial),
    rawMaterial,
  );

  const material = applyDeclarativeMaterialFlags({
    casimir: {
      unlit: true,
      doubleSided: true,
      wireframe: false,
      depthTest: false,
    },
  }, rawMaterial);
  assert.equal(Boolean(material & MATERIAL_FLAG.UNLIT), true);
  assert.equal(Boolean(material & MATERIAL_FLAG.DOUBLE_SIDED), true);
  assert.equal(Boolean(material & MATERIAL_FLAG.WIREFRAME), false);
  assert.equal(Boolean(material & MATERIAL_FLAG.DIFFUSE_WRAP), true);
  assert.equal(Boolean(material & MATERIAL_FLAG.DEPTH_TEST_DISABLED), true);

  const userDataMaterial = applyDeclarativeMaterialFlags({
    userData: {
      casimir: {
        flatShading: true,
        normalXFlip: true,
      },
    },
  }, 0);
  assert.equal(Boolean(userDataMaterial & MATERIAL_FLAG.FLAT_SHADING), true);
  assert.equal(Boolean(userDataMaterial & MATERIAL_FLAG.NORMAL_X_FLIP), true);

  const rawInstance = INSTANCE_FLAG.DYNAMIC_RECEIVER;
  assert.equal(
    applyDeclarativeInstanceFlags({}, {}, rawInstance),
    rawInstance,
  );
  const materialInstance = applyDeclarativeInstanceFlags(
    {},
    { casimir: { dynamicReceiver: true, depthTest: false } },
    rawInstance,
  );
  assert.equal(
    Boolean(materialInstance & INSTANCE_FLAG.DYNAMIC_RECEIVER),
    true,
  );
  assert.equal(
    Boolean(materialInstance & INSTANCE_FLAG.DEPTH_TEST_DISABLED),
    true,
  );

  const objectInstance = applyDeclarativeInstanceFlags(
    {
      userData: {
        casimir: {
          dynamicReceiver: false,
          selfShadow: false,
        },
      },
    },
    { casimir: { dynamicReceiver: true } },
    rawInstance,
  );
  assert.equal(
    Boolean(objectInstance & INSTANCE_FLAG.DYNAMIC_RECEIVER),
    false,
  );
  assert.equal(
    Boolean(objectInstance & INSTANCE_FLAG.DISABLE_DYNAMIC_SELF_SHADOW),
    true,
  );
});

test('package entry point and renderer/sync modules load as clean ESM', async () => {
  const packageRoot = fileURLToPath(new URL('../packages/three', import.meta.url));
  const files = [path.join(packageRoot, 'index.mjs')];
  for (const directory of ['renderer', 'sync']) {
    for (const name of readdirSync(path.join(packageRoot, directory))) {
      if (name.endsWith('.mjs')) {
        files.push(path.join(packageRoot, directory, name));
      }
    }
  }
  for (const file of files) {
    const module = await import(pathToFileURL(file).href);
    assert.equal(typeof module, 'object', file);
  }
});
