import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const packageRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../packages/three',
);
const sdkRoot = path.resolve(packageRoot, '../..');
const moduleUrl = (...segments) =>
  pathToFileURL(path.join(packageRoot, ...segments)).href;
const importModule = (...segments) => import(moduleUrl(...segments));
const THREE = await import(pathToFileURL(
  path.join(sdkRoot, 'node_modules/three/build/three.module.js'),
).href);

const {
  CasimirMeshletAsset,
  CasimirMeshletMesh,
} = await importModule('meshlet/index.mjs');
const { SceneSyncBridge } = await importModule('scene_sync_bridge.mjs');
const { DirectStorageLoader } = await importModule(
  'direct_storage_loader.mjs',
);
const { CasimirRaycaster } = await importModule('raytracing/index.mjs');
const {
  collectBatchedMeshEntries,
} = await importModule('sync/batched_mesh_collector.mjs');
const {
  LIGHT_STRIDE,
  extractLightParameters,
  lightPropertySignature,
  packLight,
  packLights,
} = await importModule('sync/light_collector.mjs');
const sdk = await importModule('index.mjs');

function near(actual, expected, tolerance = 1e-5) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected}`,
  );
}

function triangleMesh(options = {}) {
  const positions = options.positions ?? [
    -1, -1, 0,
    1, -1, 0,
    0, 1, 0,
  ];
  return {
    isMesh: true,
    visible: true,
    parent: null,
    children: [],
    material: options.material ?? {},
    matrixWorld: {
      elements: options.world ?? new Float32Array([
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1,
      ]),
    },
    geometry: {
      attributes: {
        position: {
          array: new Float32Array(positions),
          itemSize: 3,
          count: positions.length / 3,
          version: 0,
          getX(index) { return this.array[index * 3]; },
          getY(index) { return this.array[index * 3 + 1]; },
          getZ(index) { return this.array[index * 3 + 2]; },
          getComponent(index, component) {
            return this.array[index * 3 + component];
          },
        },
      },
      ...(options.index
        ? {
            index: {
              array: new Uint16Array(options.index),
              itemSize: 1,
              count: options.index.length,
            },
          }
        : {}),
      ...(options.boundingSphere
        ? { boundingSphere: options.boundingSphere }
        : {}),
    },
    updateMatrixWorld() {},
  };
}

test('CasimirMeshletMesh composes TRS and updates nested world matrices', () => {
  const root = new CasimirMeshletMesh({
    meshletCount: 24,
    triangleCount: 1200,
    textureCount: 4,
    instanceCount: 2,
    allTexturesReady: true,
    lodErrorThreshold: 0.7,
  });
  const child = new CasimirMeshletMesh({
    meshletCount: 8,
    triangleCount: 300,
    textureCount: 1,
  });
  root.add(child);
  root.position.set(10, 2, -3);
  root.rotation.set(0, 0, Math.PI / 2);
  root.scale.set(2, 2, 2);
  child.position.set(1, 0, 0);
  child.scale.set(0.5, 0.5, 0.5);

  root.updateMatrix();
  const local = root.matrix.elements;
  near(local[0], 0);
  near(local[1], 2);
  near(local[4], -2);
  near(local[5], 0);
  near(local[12], 10);
  near(local[13], 2);
  near(local[14], -3);

  root.assetDirty = false;
  child.assetDirty = false;
  root.updateMatrixWorld();
  assert.equal(root.assetDirty, true, 'the moved root must be dirty');
  assert.equal(child.assetDirty, true, 'a changed parent dirties its child');
  near(child.matrixWorld.elements[12], 10);
  near(child.matrixWorld.elements[13], 4);
  near(child.matrixWorld.elements[14], -3);
  near(child.matrixWorld.elements[0], 0);
  near(child.matrixWorld.elements[1], 1);

  root.assetDirty = false;
  child.assetDirty = false;
  root.updateMatrixWorld();
  assert.equal(root.assetDirty, false, 'unchanged frames stay clean');
  assert.equal(child.assetDirty, false, 'unchanged children stay clean');

  child.position.x = 2;
  root.updateMatrixWorld();
  assert.equal(root.assetDirty, false);
  assert.equal(child.assetDirty, true);
  near(child.matrixWorld.elements[13], 6);

  assert.deepEqual(root.getMeshletStats(), {
    meshletCount: 24,
    triangleCount: 1200,
    instanceCount: 2,
    textureCount: 4,
    lodErrorThreshold: 0.7,
    allTexturesReady: true,
  });
  assert.equal(root.frustumCulled, true);
  assert.equal(root.hiZCulling, true);
  assert.equal(root.castShadow, true);
  assert.equal(root.receiveShadow, true);
  assert.equal(root.type, 'CasimirMeshletMesh');
  assert.equal(root.isCasimirMeshletMesh, true);
  assert.equal(root.isCasimirMeshletAsset, true);

  const cloned = root.clone();
  assert.notEqual(cloned, root);
  assert.equal(cloned.type, 'CasimirMeshletMesh');
  assert.equal(cloned.children.length, 1);
  assert.notEqual(cloned.children[0], child);
  assert.equal(cloned.children[0].parent, cloned);
  cloned.position.x = 99;
  assert.equal(root.position.x, 10);
  cloned.lodErrorThreshold = 0.2;
  assert.equal(root.lodErrorThreshold, 0.7);
});

test('CasimirMeshletMesh dispose is idempotent', () => {
  let disposed = 0;
  const mesh = new CasimirMeshletMesh({
    resources: {
      dispose() {
        disposed++;
      },
    },
  });
  mesh.dispose();
  mesh.dispose();
  assert.equal(disposed, 1);
});

test('SceneSyncBridge collects nested meshlets and excludes hidden ancestors', () => {
  const scene = new THREE.Scene();
  const visibleGroup = new THREE.Group();
  const hiddenGroup = new THREE.Group();
  hiddenGroup.visible = false;
  const first = new CasimirMeshletMesh({ name: 'first' });
  const nested = new CasimirMeshletMesh({ name: 'nested' });
  const hidden = new CasimirMeshletMesh({ name: 'hidden' });
  visibleGroup.position.set(3, 0, 0);
  first.position.set(1, 0, 0);
  visibleGroup.add(first, nested);
  hiddenGroup.add(hidden);
  scene.add(visibleGroup, hiddenGroup);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.z = 5;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);

  const bridge = new SceneSyncBridge();
  const frame = bridge.sync(scene, camera);
  assert.deepEqual(frame.meshletAssets, [first, nested]);
  assert.deepEqual(frame.staticAssets, [first, nested]);
  assert.equal(frame.meshletAsset, first);
  near(first.matrixWorld.elements[12], 4);
  assert.equal(hidden.assetDirty, true);
  assert.equal(frame.meshletAssets.includes(hidden), false);

  visibleGroup.visible = false;
  const hiddenFrame = bridge.sync(scene, camera);
  assert.deepEqual(hiddenFrame.meshletAssets, []);
  assert.equal(hiddenFrame.meshletAsset, null);
  bridge.dispose();
});

test('renderer table adapters preserve the full meshletAssets array', () => {
  const renderer = new sdk.CasimirD3D12Renderer();
  try {
    const first = new CasimirMeshletMesh();
    const second = new CasimirMeshletMesh();
    const assets = [first, second];
    const tableState = {
      vertexSrv: 1,
      materialSrv: 2,
      instanceSrv: 3,
      drawTableSrv: 4,
      lightSrv: 5,
      drawCount: 1,
      instanceCount: 1,
      lightCount: 1,
    };
    const frame = {
      meshletAsset: first,
      meshletAssets: assets,
      tableState,
    };
    const active = renderer._activeTables(frame);
    const dynamic = renderer._dynamicTables(frame);
    const merged = renderer._prepareMergedRayTracing(
      frame,
      active,
      dynamic,
    );
    assert.equal(active.meshletAsset, first);
    assert.equal(active.meshletAssets, assets);
    assert.equal(dynamic.meshletAssets, assets);
    assert.equal(merged.meshletAssets, assets);
  } finally {
    renderer.dispose();
  }
});

test('DirectStorageLoader.loadMeshlet wraps loadScene with transform and LOD options', async () => {
  const loader = new DirectStorageLoader();
  const uri = 'casimir-asset://samples/meshlet.scene.json';
  const loaded = await loader.loadMeshlet(uri, {
    name: 'loaded meshlet',
    position: { x: 2, y: 3, z: 4 },
    rotation: { x: 0.1, y: 0.2, z: 0.3 },
    scale: { x: 2, y: 3, z: 4 },
    lodErrorThreshold: 1.75,
    frustumCulled: false,
    hiZCulling: false,
  });
  assert.ok(loaded instanceof CasimirMeshletMesh);
  assert.ok(loaded instanceof CasimirMeshletAsset);
  assert.equal(loaded.name, 'loaded meshlet');
  assert.deepEqual(
    { x: loaded.position.x, y: loaded.position.y, z: loaded.position.z },
    { x: 2, y: 3, z: 4 },
  );
  assert.deepEqual(
    { x: loaded.scale.x, y: loaded.scale.y, z: loaded.scale.z },
    { x: 2, y: 3, z: 4 },
  );
  assert.equal(loaded.lodErrorThreshold, 1.75);
  assert.equal(loaded.frustumCulled, false);
  assert.equal(loaded.hiZCulling, false);
  near(loaded.matrixWorld.elements[12], 2);
  near(loaded.matrixWorld.elements[13], 3);
  near(loaded.matrixWorld.elements[14], 4);
});

test('CasimirRaycaster set and setFromCamera support perspective and ortho cameras', () => {
  const raycaster = new CasimirRaycaster();
  raycaster.set({ x: 2, y: 3, z: 4 }, { x: 0, y: 0, z: -4 });
  assert.deepEqual(
    [raycaster.ray.origin.x, raycaster.ray.origin.y, raycaster.ray.origin.z],
    [2, 3, 4],
  );
  near(raycaster.ray.direction.z, -1);

  const perspective = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  perspective.position.set(0, 2, 5);
  perspective.lookAt(0, 2, 0);
  perspective.updateProjectionMatrix();
  perspective.updateMatrixWorld(true);
  raycaster.setFromCamera({ x: 0, y: 0 }, perspective);
  assert.equal(raycaster.camera, perspective);
  near(raycaster.ray.origin.x, 0);
  near(raycaster.ray.origin.y, 2);
  near(raycaster.ray.origin.z, 5);
  near(raycaster.ray.direction.z, -1);

  const ortho = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
  ortho.position.set(1, 0, 5);
  ortho.updateProjectionMatrix();
  ortho.updateMatrixWorld(true);
  raycaster.setFromCamera({ x: 0.5, y: -0.5 }, ortho);
  near(raycaster.ray.origin.x, 2);
  near(raycaster.ray.origin.y, -1);
  near(raycaster.ray.direction.z, -1);
});

test('CasimirRaycaster native path returns Jolt hits bound to target meshes', () => {
  const target = { visible: true, name: 'physics target' };
  const ignored = { visible: true, name: 'not requested' };
  const calls = [];
  const physicsWorld = {
    isNative: true,
    bodyCount: 2,
    raycastBatch(origins, directions, maxDistances, bodyIds, hits) {
      calls.push({
        origin: Array.from(origins),
        direction: Array.from(directions),
        maxDistance: maxDistances[0],
      });
      bodyIds[0] = 41;
      hits.set([1, 0.5, 0, 0, -5, 0, 0, 1], 0);
      return 1;
    },
    getBoundMesh(bodyId) {
      return bodyId === 41 ? target : ignored;
    },
  };
  const raycaster = new CasimirRaycaster(
    { x: 0, y: 0, z: 4 },
    { x: 0, y: 0, z: -1 },
    0,
    10,
    { physicsWorld },
  );
  const hits = raycaster.intersectObject(target);
  assert.equal(calls.length, 1);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].object, target);
  assert.equal(hits[0].bodyId, 41);
  assert.equal(hits[0].backend, 'jolt-bvh');
  near(hits[0].distance, 5);
  near(hits[0].point.z, -5);
  near(hits[0].normal.z, 1);

  raycaster.near = 6;
  assert.deepEqual(raycaster.intersectObject(target), []);
  raycaster.near = 0;
  assert.deepEqual(raycaster.intersectObject(ignored), [], 'target filtering');
});

test('CasimirRaycaster CPU fallback intersects indexed and instanced triangles', () => {
  const geometryVertices = [
    -1, -1, 0,
    1, -1, 0,
    1, 1, 0,
    -1, 1, 0,
  ];
  const mesh = triangleMesh({
    positions: geometryVertices,
    index: [0, 1, 2, 0, 2, 3],
  });
  const raycaster = new CasimirRaycaster(
    { x: 0, y: 0, z: 5 },
    { x: 0, y: 0, z: -1 },
  );
  const hits = raycaster.intersectObject(mesh);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].backend, 'cpu-bvh');
  near(hits[0].distance, 5);
  near(hits[0].normal.z, 1);
  assert.equal(hits[0].faceIndex, 0);

  const instanced = triangleMesh({ positions: geometryVertices });
  instanced.isInstancedMesh = true;
  instanced.count = 1;
  instanced.instanceMatrix = {
    count: 1,
    array: new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      2, 0, 0, 1,
    ]),
  };
  const instancedHits = new CasimirRaycaster(
    { x: 2, y: 0, z: 5 },
    { x: 0, y: 0, z: -1 },
  ).intersectObject(instanced);
  assert.equal(instancedHits.length, 1);
  assert.equal(instancedHits[0].instanceId, 0);
  near(instancedHits[0].point.x, 2);

  mesh.visible = false;
  assert.deepEqual(raycaster.intersectObject(mesh), []);
});

test('CasimirRaycaster sorts distances and enforces near/far windows', () => {
  const nearMesh = triangleMesh();
  const farMesh = triangleMesh({
    world: new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, -2, 1,
    ]),
  });
  const raycaster = new CasimirRaycaster(
    { x: 0, y: 0, z: 5 },
    { x: 0, y: 0, z: -1 },
  );
  const target = [];
  const sorted = raycaster.intersectObjects(
    [farMesh, nearMesh],
    true,
    target,
  );
  assert.equal(sorted, target);
  assert.deepEqual(sorted.map((hit) => hit.distance), [5, 7]);

  raycaster.near = 5.5;
  raycaster.far = 8;
  const filtered = raycaster.intersectObjects([nearMesh, farMesh]);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].object, farMesh);
  near(filtered[0].distance, 7);
});

test('CasimirRaycaster delegates visual fallback and batch uses one native call', () => {
  let fallbackCalls = 0;
  const fallbackRaycaster = {
    set() {},
    intersectObjects(objects) {
      fallbackCalls++;
      return [{
        distance: 3,
        point: { x: 0, y: 0, z: 2 },
        normal: { x: 0, y: 0, z: 1 },
        object: objects[0],
      }];
    },
  };
  const visual = { visible: true, name: 'visual-only' };
  const delegated = new CasimirRaycaster(
    { x: 0, y: 0, z: 5 },
    { x: 0, y: 0, z: -1 },
    0,
    10,
    { fallbackRaycaster },
  ).intersectObject(visual);
  assert.equal(fallbackCalls, 1);
  assert.equal(delegated[0].backend, 'cpu-bvh');

  const bodyA = { visible: true, name: 'A' };
  const bodyB = { visible: true, name: 'B' };
  let batchCalls = 0;
  const physicsWorld = {
    isNative: true,
    bodyCount: 2,
    getBoundMesh(id) {
      return id === 11 ? bodyA : id === 12 ? bodyB : null;
    },
    raycastBatch(origins, directions, maxDistances, bodyIds, hits) {
      batchCalls++;
      assert.equal(origins.length, 6);
      assert.equal(maxDistances[1], 20);
      bodyIds[0] = 12;
      bodyIds[1] = 11;
      hits.set([1, 0.25, 0, 0, -5, 0, 0, 1], 0);
      hits.set([1, 0.5, 1, 0, -6, 0, 0, 1], 8);
      return 2;
    },
  };
  const raycaster = new CasimirRaycaster(
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: -1 },
    0,
    30,
    { physicsWorld },
  );
  const results = raycaster.raycastBatch([
    {
      origin: { x: 0, y: 0, z: 0 },
      direction: { x: 0, y: 0, z: -1 },
      near: 0,
      far: 20,
    },
    {
      origin: { x: 1, y: 0, z: 0 },
      direction: { x: 0, y: 0, z: -2 },
      near: 1,
      far: 20,
    },
  ], { objects: [bodyA, bodyB] });
  assert.equal(batchCalls, 1);
  assert.equal(results[0].length, 1);
  assert.equal(results[0][0].object, bodyB);
  assert.equal(results[0][0].backend, 'jolt-bvh');
  near(results[0][0].distance, 5);
  assert.equal(results[1].length, 1);
  assert.equal(results[1][0].object, bodyA);
  near(results[1][0].distance, 10);
});

function createBatchOwner() {
  let handle = 1;
  let created = 0;
  const writes = [];
  return {
    owner: {
      gpu: {
        isNative: true,
        createBuffer(description) {
          created++;
          return { handle: handle++, description };
        },
        getDescriptorIndex(buffer) {
          return buffer.handle;
        },
        writeBuffer(buffer, offset, data, length) {
          writes.push({ handle: buffer.handle, offset, data, length });
        },
        destroy() {},
      },
      _resources: [],
      _batchedMeshCache: new WeakMap(),
      _geometry(geometry, object) {
        return { geometry, object };
      },
    },
    stats: () => ({ created, writes }),
  };
}

test('batched mesh collector caches unchanged native batches and invalidates dirty state', () => {
  const { owner, stats } = createBatchOwner();
  const matrices = new Float32Array(32);
  matrices.set([
    1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
    1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1,
  ]);
  const colors = new Float32Array(8);
  colors.fill(0.5);
  const sliceGeometry = { attributes: {}, index: null, groups: [] };
  let geometryRequests = 0;
  const object = {
    isBatchedMesh: true,
    visible: true,
    matrixWorld: { elements: new Float32Array([
      1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
    ]) },
    count: 2,
    instanceCount: 2,
    material: [{ name: 'batch material' }],
    _matricesTexture: { image: { data: matrices }, version: 1 },
    _colorsTexture: { image: { data: colors }, version: 1 },
    _instanceInfo: [{ active: true }, { active: true }],
    getGeometryIdAt(index) { return index; },
    getGeometryAt(index) {
      geometryRequests++;
      return { ...sliceGeometry, geometryId: index };
    },
    getVisibleAt() { return true; },
  };
  const entries = [];
  const addEntry = (entry) => {
    const result = { ...entry, instanceIndex: entries.length };
    entries.push(result);
    return result;
  };
  const updates = [];

  collectBatchedMeshEntries(owner, object, addEntry, updates, entries);
  assert.equal(entries.length, 2);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].count, 2);
  assert.equal(updates[0].idleSkip, false);
  assert.equal(geometryRequests, 2);
  const initialCreated = stats().created;
  const initialWrites = stats().writes.length;
  const initialEntries = entries.slice();

  entries.length = 0;
  updates.length = 0;
  collectBatchedMeshEntries(owner, object, addEntry, updates, entries);
  assert.deepEqual(entries, initialEntries);
  assert.equal(entries[0], initialEntries[0], 'entries are reused');
  assert.equal(geometryRequests, 2, 'unchanged matrices are not re-gathered');
  assert.equal(stats().created, initialCreated, 'buffers are reused');
  assert.equal(stats().writes.length, initialWrites);

  entries.length = 0;
  updates.length = 0;
  collectBatchedMeshEntries(owner, object, addEntry, updates, entries);
  assert.equal(updates[0].idleSkip, true);
  assert.equal(stats().created, initialCreated);

  object._visibilityChanged = true;
  entries.length = 0;
  updates.length = 0;
  collectBatchedMeshEntries(owner, object, addEntry, updates, entries);
  assert.equal(geometryRequests, 4, 'a dirty visibility revision rebuilds entries');
  assert.equal(stats().created, initialCreated, 'capacity is still reused');
});

test('light collector packs all light families and exposes shadow parameters', () => {
  const lights = [
    {
      isPointLight: true,
      position: { x: 1, y: 2, z: 3 },
      color: { r: 1, g: 0.5, b: 0.25 },
      intensity: 2,
      distance: 12,
      radius: 0.1,
      decay: 2,
    },
    {
      isSpotLight: true,
      position: { x: 0, y: 4, z: 0 },
      target: { position: { x: 0, y: 0, z: 0 } },
      intensity: 4,
      angle: 0.4,
      distance: 20,
      volumetricScatter: 0.5,
    },
    {
      isDirectionalLight: true,
      position: { x: -2, y: 5, z: 1 },
      target: { position: { x: 0, y: 0, z: 0 } },
      intensity: 1.2,
      castShadow: true,
      shadow: {
        bias: -0.0002,
        normalBias: 0.03,
        radius: 2,
        mapSize: { x: 2048, y: 1024 },
      },
    },
    {
      isRectAreaLight: true,
      width: 3,
      height: 1,
      intensity: 5,
      position: { x: 0, y: 2, z: 0 },
    },
    {
      isIesLight: true,
      iesLobe: 'vertical-bicone',
      intensity: 6,
      position: { x: 0, y: 1, z: 0 },
    },
  ];
  const packed = packLights(lights, { legacyLightCompensation: 2 });
  assert.equal(packed.stride, LIGHT_STRIDE);
  assert.equal(packed.count, 5);
  assert.equal(packed.bytes.byteLength, 5 * LIGHT_STRIDE);
  const view = new DataView(packed.bytes.buffer);
  assert.deepEqual(
    Array.from({ length: 5 }, (_, index) =>
      view.getFloat32(index * LIGHT_STRIDE + 12, true)
    ),
    [0, 1, 2, 3, 4],
  );
  near(view.getFloat32(44, true), 4, 1e-6);
  assert.equal(
    view.getUint32(2 * LIGHT_STRIDE + 60, true) & 0xffff,
    62 << 8,
  );

  const area = extractLightParameters(lights[3]);
  near(area.radius, 1.5);
  const shadow = extractLightParameters(lights[2]).shadow;
  assert.equal(shadow.castShadow, true);
  assert.equal(shadow.width, 2048);
  assert.equal(shadow.height, 1024);
  near(shadow.bias, -0.0002);
  near(shadow.normalBias, 0.03);
  assert.equal(packLight(lights[0]).byteLength, LIGHT_STRIDE);
  assert.notEqual(
    lightPropertySignature(lights[0]),
    lightPropertySignature({ ...lights[0], intensity: 3 }),
  );
});

test('meshlet modules, package subpaths, and root SDK exports import cleanly', async () => {
  const modules = [];
  for (const directory of ['meshlet', 'raytracing', 'sync']) {
    const absolute = path.join(packageRoot, directory);
    for (const filename of readdirSync(absolute)) {
      if (filename.endsWith('.mjs')) modules.push(path.join(absolute, filename));
    }
  }
  for (const filename of modules) {
    const loaded = await import(pathToFileURL(filename).href);
    assert.ok(Object.keys(loaded).length > 0, `${filename} exports cleanly`);
  }
  assert.equal(sdk.CasimirMeshletMesh, CasimirMeshletMesh);
  assert.equal(sdk.CasimirMeshletAsset, CasimirMeshletAsset);
  assert.equal(sdk.CasimirRaycaster, CasimirRaycaster);
  assert.equal(typeof sdk.DirectStorageLoader.prototype.loadMeshlet, 'function');
  const { default: packageJson } = await import(
    pathToFileURL(path.join(packageRoot, 'package.json')).href,
    { with: { type: 'json' } },
  );
  assert.equal(packageJson.exports['./meshlet'].default, './meshlet/index.mjs');
  assert.equal(packageJson.exports['./raytracing'].default, './raytracing/index.mjs');
  for (const pattern of [
    'meshlet/*.mjs',
    'meshlet/*.d.ts',
    'raytracing/*.mjs',
    'raytracing/*.d.ts',
  ]) {
    assert.ok(packageJson.files.includes(pattern));
  }
});
