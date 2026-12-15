import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const moduleUrl = (relative) => pathToFileURL(path.join(root, relative)).href;

const {
  CasimirHLSLMaterial,
  CasimirNodeMaterial,
  NativeMaterialBridge,
} = await import(moduleUrl('packages/three/materials/index.mjs'));
const tsl = await import(moduleUrl('packages/three/tsl/index.mjs'));
const { isCustomMaterialForGbuffer } = await import(
  moduleUrl('packages/three/scene_sync_bridge.mjs')
);
const { packGeometry, packVertexColors } = await import(
  moduleUrl('packages/three/sync/geometry_packer.mjs')
);

const fragment = `float4 PSMain(CasimirPSInput input) : SV_Target0 {
  return tint.rgba * exposure;
}`;

function createdGeometry() {
  const position = {
    count: 3,
    itemSize: 3,
    array: new Float32Array([
      0, 0, 0,
      1, 0, 0,
      0, 1, 0,
    ]),
  };
  return {
    attributes: {
      position,
      normal: {
        count: 3,
        itemSize: 3,
        array: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      },
      uv: {
        count: 3,
        itemSize: 2,
        array: new Float32Array([0, 0, 1, 0, 0, 1]),
      },
      color: {
        count: 3,
        itemSize: 4,
        array: new Float32Array([
          1, 0.25, 0, 1,
          0, 1, 0.5, 1,
          0.25, 0, 1, 1,
        ]),
      },
    },
    index: { count: 3, array: new Uint16Array([0, 1, 2]) },
    getIndex() { return this.index; },
    version: 1,
  };
}

function camera() {
  return {
    position: { x: 0, y: 0, z: 5 },
    matrixWorld: {
      elements: new Float32Array([
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        0, 0, 5, 1,
      ]),
    },
    matrixWorldInverse: {
      elements: new Float32Array([
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, -1, 0,
        0, 0, -5, 1,
      ]),
    },
    projectionMatrix: {
      elements: new Float32Array([
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, -11 / 9, -1,
        0, 0, -20 / 9, 0,
      ]),
    },
  };
}

test('CasimirHLSLMaterial packs uniforms, injects a preamble, and keeps raw HLSL unchanged', () => {
  const material = new CasimirHLSLMaterial({
    uniforms: {
      tint: { type: 'vec4', value: [0.2, 0.4, 0.6, 1] },
      exposure: 2.5,
      bias: { type: 'vec3', value: [0.1, 0.2, 0.3] },
    },
    textures: { albedo: { handle: 41 } },
    fragmentHLSL: fragment,
  });
  const layout = material.buildUniformLayout();
  assert.equal(layout.byteLength, 48);
  assert.deepEqual(
    layout.slots.map(({ name, offset }) => [name, offset]),
    [['bias', 0], ['exposure', 12], ['tint', 16]],
  );
  assert.equal(layout.textureSlots[0].offset, 32);
  assert.equal(layout.byteLength, 48);
  const data = new DataView(layout.bytes.buffer);
  assert.equal(data.getFloat32(12, true), 2.5);
  assert.deepEqual(
    Array.from(layout.bytes.slice(0, 12)).length,
    12,
  );
  const fragmentSource = material.buildFragmentHLSL();
  assert.match(fragmentSource, /cbuffer CasimirFrameUniforms : register\(b0\)/);
  assert.match(fragmentSource, /gViewProj/);
  assert.match(fragmentSource, /gModel/);
  assert.match(fragmentSource, /gNormalMatrix/);
  assert.match(fragmentSource, /gCameraPos/);
  assert.match(fragmentSource, /float gTime;/);
  assert.match(fragmentSource, /gTlasSrv/);
  assert.match(fragmentSource, /float4 tint;/);
  assert.match(fragmentSource, /Texture2D<float4> get_albedo\(\)/);
  assert.match(fragmentSource, /ResourceDescriptorHeap\[NonUniformResourceIndex\(albedoDescriptor\)\]/);

  const raw = new CasimirHLSLMaterial({
    raw: true,
    vertexHLSL: 'VS',
    fragmentHLSL: 'PS',
  });
  assert.equal(raw.buildVertexHLSL(), 'VS');
  assert.equal(raw.buildFragmentHLSL(), 'PS');
  assert.equal(raw.buildUniformLayout().byteLength, 0);
});

test('CasimirHLSLMaterial updates bindings, hashes structure, clones, and disposes', () => {
  const texture = { id: 'texture-a' };
  const material = new CasimirHLSLMaterial({
    uniforms: { exposure: 1, tint: [1, 0.5, 0.25, 1] },
    textures: { albedo: texture },
    fragmentHLSL: fragment,
  });
  const key = material.getCacheKey();
  assert.equal(key, material.getCacheKey());
  material.setUniform('exposure', 4);
  assert.equal(material.getUniform('exposure'), 4);
  assert.equal(material.getCacheKey(), key);
  material.setTexture('detail', { id: 'texture-b' });
  assert.equal(material.getTexture('detail').id, 'texture-b');
  assert.notEqual(material.getCacheKey(), key);

  const clone = material.clone();
  assert.notEqual(clone, material);
  assert.notEqual(clone.uuid, material.uuid);
  assert.equal(clone.getUniform('exposure'), 4);
  clone.setUniform('exposure', 7);
  assert.equal(material.getUniform('exposure'), 4);
  clone.setTexture('albedo', null);
  assert.equal(material.getTexture('albedo'), texture);
  material.dispose();
  assert.equal(material.needsUpdate, false);
});

test('CasimirNodeMaterial compiles scene nodes to Reversed-Z HLSL and WGSL fallbacks', () => {
  const tlas = tsl.uniform('gTlasSrv', 'uint', 0);
  const color = tsl.vec3(0.1, 0.25, 0.8).mix(
    tsl.vec3(0.9, 0.3, 0.1),
    tsl.fresnel().mul(tsl.time().mul(0.2).add(0.4).saturate()),
  ).add(
    tsl.rayQueryReflect(
      tlas,
      tsl.positionWorld(),
      tsl.vec3(0, 0, -1).normalize(),
      tsl.float(12),
    ).rgb.mul(0.1),
  ).mul(tsl.texture2D(tsl.uint(9), tsl.uv()).rgb);
  const material = new CasimirNodeMaterial({
    colorNode: color,
    roughnessNode: tsl.time().mul(0.05).add(0.25),
    metalnessNode: tsl.fresnel(3).mul(0.5),
    emissiveNode: tsl.fresnel().mul(tsl.vec3(0.02, 0.1, 0.3)),
    positionNode: tsl.normalWorld().mul(tsl.fresnel(2).mul(0.02)),
  });
  const hlsl = material.compileHLSL();
  assert.match(hlsl.vertexHLSL, /output\.position = mul\(gViewProj, worldPosition\)/);
  assert.match(hlsl.vertexHLSL, /Reversed-Z \[1\.0 -> 0\.0\]/);
  assert.match(hlsl.vertexHLSL, /input\.localPosition|input\.position \+/);
  assert.match(hlsl.fragmentHLSL, /CasimirRayQueryReflect\(gTlasSrv/);
  assert.match(hlsl.fragmentHLSL, /CasimirSampleAniso16/);
  assert.match(hlsl.fragmentHLSL, /gCameraPos\.xyz/);
  assert.match(hlsl.fragmentHLSL, /float4 PSMain\(CasimirPSInput input\)/);
  assert.doesNotMatch(hlsl.fragmentHLSL, /pow\([^;]+2\.2\)/);
  assert.equal(hlsl.vertexTarget, 'vs_6_6');
  assert.equal(hlsl.fragmentTarget, 'ps_6_6');

  const wgsl = material.compileWGSL();
  assert.match(wgsl.fragmentWGSL, /@fragment\s+fn PSMain/);
  assert.match(wgsl.fragmentWGSL, /vec4<f32>\(-1\.0, 0\.0, 0\.0, 0\.0\)/);
  assert.doesNotMatch(wgsl.fragmentWGSL, /ResourceDescriptorHeap|cbuffer\s/);
  assert.equal(wgsl, material.compileWGSL());
});

test('CasimirNodeMaterial content-hash caching is stable across equivalent instances', () => {
  const make = () => new CasimirNodeMaterial({
    colorNode: tsl.fresnel(4).mul(tsl.vec3(0.2, 0.5, 0.8)),
    roughnessNode: tsl.time().saturate(),
  });
  const first = make();
  const second = make();
  assert.equal(first.getCacheKey(), second.getCacheKey());
  assert.equal(first.compileHLSL(), second.compileHLSL());
  second.colorNode = tsl.fresnel(5).mul(tsl.vec3(0.2, 0.5, 0.8));
  assert.notEqual(first.getCacheKey(), second.getCacheKey());
  const clone = first.clone();
  assert.notEqual(clone, first);
  assert.equal(clone.getCacheKey(), first.getCacheKey());
  first.dispose();
  assert.equal(first.needsUpdate, false);
});

test('NativeMaterialBridge caches native HLSL PSOs, writes uniforms, and owns teardown', () => {
  const events = {
    shaders: [],
    pipelines: [],
    buffers: [],
    writes: [],
    descriptors: [],
    destroyed: [],
  };
  let nextHandle = 100;
  const gpu = {
    createShaderModule(descriptor) {
      events.shaders.push(descriptor);
      return { handle: ++nextHandle, kind: 'shader' };
    },
    createGraphicsPipeline(descriptor) {
      events.pipelines.push(descriptor);
      return { handle: ++nextHandle, kind: 'pipeline' };
    },
    createBuffer(descriptor) {
      const resource = { handle: ++nextHandle, kind: 'buffer', descriptor };
      events.buffers.push(resource);
      return resource;
    },
    writeBuffer(resource, offset, data) {
      events.writes.push({ resource, offset, data: new Uint8Array(
        data.buffer,
        data.byteOffset,
        data.byteLength,
      ) });
      return true;
    },
    getDescriptorIndex(resource, viewType) {
      events.descriptors.push([resource, viewType]);
      return 700 + Number(resource.handle || resource);
    },
    destroy(resource) {
      events.destroyed.push(resource);
      return true;
    },
    getLastShaderDiag() {
      return { message: 'mock diagnostic' };
    },
  };
  const material = new CasimirHLSLMaterial({
    uniforms: {
      tint: [0.2, 0.4, 0.8, 1],
      exposure: 1,
    },
    textures: { albedo: { id: 'source-texture' } },
    fragmentHLSL: fragment,
  });
  const geometry = createdGeometry();
  const object = {
    geometry,
    matrixWorld: { elements: new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      2, 0, 0, 1,
    ]) },
    isInstancedMesh: false,
    renderOrder: 0,
  };
  const viewCamera = camera();
  viewCamera.matrixWorldInverse.elements.set([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
  const bridge = new NativeMaterialBridge(gpu, {
    textureCache: {
      resolveColorTexture() {
        return { srv: 91 };
      },
    },
  });
  const draw = bridge.beginDraw(material, object, viewCamera, {
    time: 3.5,
    tlasSrv: 55,
  });
  assert.ok(draw);
  assert.equal(events.shaders.length, 2);
  assert.equal(events.shaders[0].target, 'vs_6_6');
  assert.equal(events.shaders[1].target, 'ps_6_6');
  assert.equal(events.shaders[0].entryPoint, 'VSMain');
  assert.equal(events.shaders[1].entryPoint, 'PSMain');
  assert.equal(events.pipelines.length, 1);
  const pipeline = events.pipelines[0];
  assert.equal(pipeline.colorFormat, 'rgba16float');
  assert.equal(pipeline.depthFormat, 'depth32float');
  assert.equal(pipeline.frontCounterClockwise, true);
  assert.equal(pipeline.depthCompare, 'greater-equal');
  assert.equal(pipeline.depthWrite, true);
  assert.equal(pipeline.inputStreams.length, 5);
  assert.equal(draw.pipeline, draw.pipeline);
  assert.equal(draw.vertexBuffers.length, 5);
  assert.deepEqual(draw.vertexBufferStrides, [12, 12, 8, 16, 16]);
  assert.equal(draw.indexOrVertexCount, 3);
  assert.equal(draw.indexFormat, 0);
  assert.equal(draw.cbvHandles.length, 8);
  assert.equal(draw.cbvHandles[0], draw.cbvHandles[4]);
  assert.equal(draw.cbvHandles[1], draw.cbvHandles[5]);
  assert.equal(events.writes.length, 2);
  const frameBytes = events.writes[0].data;
  const frameView = new DataView(frameBytes.buffer, frameBytes.byteOffset);
  const nearClipZ = frameView.getFloat32(40, true) * -1 +
    frameView.getFloat32(56, true);
  const nearClipW = frameView.getFloat32(44, true) * -1 +
    frameView.getFloat32(60, true);
  const farClipZ = frameView.getFloat32(40, true) * -10 +
    frameView.getFloat32(56, true);
  const farClipW = frameView.getFloat32(44, true) * -10 +
    frameView.getFloat32(60, true);
  assert.ok(Math.abs(nearClipZ / nearClipW - 1) < 1e-6);
  assert.ok(Math.abs(farClipZ / farClipW) < 1e-6);
  assert.equal(
    frameView.getFloat32(208, true),
    3.5,
  );
  assert.equal(
    frameView.getUint32(212, true),
    55,
  );
  const materialBytes = events.writes[1].data;
  assert.equal(
    new DataView(materialBytes.buffer, materialBytes.byteOffset).getUint32(32, true),
    91,
  );
  const second = bridge.beginDraw(material, object, viewCamera, {
    time: 3.5,
    tlasSrv: 55,
  });
  assert.ok(second);
  assert.equal(events.shaders.length, 2);
  assert.equal(events.pipelines.length, 1);
  assert.equal(events.writes.length, 2);
  material.setUniform('exposure', 4);
  bridge.beginDraw(material, object, viewCamera, { time: 3.5, tlasSrv: 55 });
  assert.equal(events.writes.length, 3);
  const ownedHandles = new Set(events.buffers.map(({ handle }) => handle));
  assert.equal(ownedHandles.size, events.buffers.length);
  bridge.dispose();
  assert.equal(events.destroyed.length, 11);
  assert.equal(bridge.beginDraw(material, object, viewCamera), null);
});

test('SceneSyncBridge material classification skips both native custom material families', () => {
  const node = new CasimirNodeMaterial({ colorNode: tsl.vec3(1, 0, 0) });
  const hlsl = new CasimirHLSLMaterial({
    raw: true,
    vertexHLSL: 'VS',
    fragmentHLSL: 'PS',
  });
  assert.equal(isCustomMaterialForGbuffer(node), true);
  assert.equal(isCustomMaterialForGbuffer(hlsl), true);
  assert.equal(isCustomMaterialForGbuffer({ isMeshBasicMaterial: true }), false);
});

test('geometry_packer preserves packed geometry and vertex color behavior', () => {
  const geometry = createdGeometry();
  const packed = packGeometry(geometry);
  assert.equal(packed.vertexCount, 3);
  assert.equal(packed.vertexBytes.byteLength, 3 * 48);
  assert.equal(packed.indices.length, 3);
  assert.equal(packed.meshletCount, 1);
  assert.deepEqual(Array.from(packed.boundingSphere.slice(0, 3)), [0.5, 0.5, 0]);
  const colors = packVertexColors(geometry.attributes.color, 3);
  assert.equal(colors[0], 0xff0040ff);
  assert.equal(colors[2], 0xffff0040);
});

test('all materials, TSL, and sync ESM modules import cleanly', async () => {
  const directories = ['materials', 'tsl', 'sync'];
  let imported = 0;
  for (const directory of directories) {
    const absolute = path.join(root, 'packages/three', directory);
    for (const file of readdirSync(absolute).filter((name) => name.endsWith('.mjs'))) {
      const namespace = await import(pathToFileURL(path.join(absolute, file)).href);
      assert.equal(typeof namespace, 'object');
      imported++;
    }
  }
  assert.ok(imported >= 10);
});
