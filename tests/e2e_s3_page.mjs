import {
  AmbientLight, BufferAttribute, BufferGeometry, DirectionalLight, GpuRaycaster,
  DataTexture, Float32BufferAttribute, HLSLMaterial, Mesh, MeshBasicMaterial, MeshletAsset, MeshletMesh,
  MeshStandardMaterial, NativeRenderer, PerspectiveCamera, RayTracingBlitPass,
  RayTracingPass, Scene, SphereGeometry, StorageBuffer, Vector3,
} from '@casimir-gpu/three';
import { BufferUsage, TextureUsage } from '@casimir-gpu/gpu';
import DirectAssetLoader from '@casimir-gpu/three/addons/loaders/DirectAssetLoader';
import GLTFLoader from '@casimir-gpu/three/addons/loaders/GLTFLoader';
import KTX2Loader from '@casimir-gpu/three/addons/loaders/KTX2Loader';

const frames = (count) => new Promise((resolve) => {
  const step = () => --count <= 0 ? resolve() : requestAnimationFrame(step);
  requestAnimationFrame(step);
});
const assert = (value, message) => { if (!value) throw new Error(message); };
function padded(bytes) {
  const out = new Uint8Array(Math.ceil(bytes.length / 4) * 4); out.set(bytes); return out;
}
function makeGlb(ktxBytes) {
  const parts = [], views = [];
  const add = (bytes, stride) => {
    const data = padded(bytes), offset = parts.reduce((sum, part) => sum + part.length, 0);
    parts.push(data);
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(stride ? { byteStride: stride } : {}) });
    return views.length - 1;
  };
  const vertices = new Float32Array([
    -0.425,-0.50,0,1, 0,0,1,0, 0,0, 0,0,
     0.425,-0.50,0,1, 0,0,1,0, 1,0, 0,0,
     0.425, 0.50,0,1, 0,0,1,0, 1,1, 0,0,
    -0.425, 0.50,0,1, 0,0,1,0, 0,1, 0,0,
  ]);
  const vertexView = add(new Uint8Array(vertices.buffer), 48);
  const indexView = add(new Uint8Array(new Uint16Array([0,1,2,0,2,3]).buffer));
  const imageView = add(ktxBytes);
  const json = {
    asset: { version: '2.0', generator: 'OpenSDK S3 e2e' }, scene: 0, scenes: [{ nodes: [0] }],
    buffers: [{ byteLength: parts.reduce((sum, part) => sum + part.length, 0) }], bufferViews: views,
    accessors: [
      { bufferView: vertexView, byteOffset: 0, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: vertexView, byteOffset: 12, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: vertexView, byteOffset: 24, componentType: 5126, count: 4, type: 'VEC2' },
      { bufferView: indexView, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
    nodes: [{ name: 'NativePbrTile', mesh: 0, translation: [-0.95, 0.08, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{ name: 'NativeKtxPbr', pbrMetallicRoughness: {
      baseColorFactor: [1,1,1,1], metallicFactor: 0.05, roughnessFactor: 0.55,
      baseColorTexture: { index: 0 },
    } }],
    textures: [{ source: 0 }], images: [{ bufferView: imageView, mimeType: 'image/ktx2' }],
  };
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = Math.ceil(text.length / 4) * 4;
  const bin = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let cursor = 0; for (const part of parts) { bin.set(part, cursor); cursor += part.length; }
  const glb = new Uint8Array(12 + 8 + jsonLength + 8 + bin.length), view = new DataView(glb.buffer);
  view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, glb.length, true);
  view.setUint32(12, jsonLength, true); view.setUint32(16, 0x4e4f534a, true);
  glb.fill(32, 20, 20 + jsonLength); glb.set(text, 20);
  const binOffset = 20 + jsonLength;
  view.setUint32(binOffset, bin.length, true); view.setUint32(binOffset + 4, 0x004e4942, true); glb.set(bin, binOffset + 8);
  return glb;
}

window.__s3Result = { running: true };
let activeRenderer = null;
try {
  const renderer = new NativeRenderer({
    canvas: document.getElementById('c'), width: 640, height: 480,
    pixelRatio: 1, clearColor: 0x0a1428,
  });
  activeRenderer = renderer;
  const { device } = renderer;
  assert(device.isNative && renderer.isNative, 'native D3D12 device unavailable');
  const ktxLoader = new KTX2Loader(device);
  const ktxBytes = new Uint8Array(
    await (await fetch('/fixtures/stained_glass_grill_alpha.ktx2')).arrayBuffer(),
  );
  const gltf = await new GLTFLoader({ device, ktx2Loader: ktxLoader }).parseAsync(makeGlb(ktxBytes));
  const gltfMesh = gltf.nodes[0];
  assert(gltfMesh?.isMesh && gltfMesh.material?.map?.isCompressedTexture,
    'GLTFLoader did not link the native KTX2 texture');
  const direct = new DirectAssetLoader(device);
  const directBytes = new Uint8Array(await (await fetch('/fixtures/direct.bin')).arrayBuffer());
  const directResults = { rawByteExact: false, gdeflateByteExact: false,
    textureCreated: false, errors: [], rawValues: [], gdeflateBytes: 0 };
  let directMesh = null, directTextureMesh = null;
  try {
    const directBuffer = direct.loadToStorageBuffer('casimir-asset://s3-direct/s3_direct.bin', {
      sizeBytes: directBytes.length, structureStride: 16, bindless: true,
      usage: BufferUsage.STORAGE | BufferUsage.VERTEX | BufferUsage.COPY_DST | BufferUsage.COPY_SRC,
      label: 'S3 DirectAsset mesh',
    });
    await frames(3);
    const directReadback = new Float32Array(
      (await device.readbackBufferAsync(directBuffer, 0, directBytes.length)).buffer,
    );
    directResults.rawValues = Array.from(directReadback);
    let directError = 0;
    for (let index = 0; index < directReadback.length; index++) {
      directError = Math.max(directError, Math.abs(directReadback[index] - new Float32Array(directBytes.buffer)[index]));
    }
    if (directError >= 1e-6) throw new Error(`DirectStorage buffer mismatch ${directError}`);
    directResults.rawByteExact = true;
    const directAttribute = new BufferAttribute(new Float32Array(0), 4);
    directAttribute.count = 3; directAttribute.byteOffset = 0; directAttribute.byteStride = 16;
    directAttribute.gpuBuffer = { isStorageBuffer: true, stride: 16, ensure: () => directBuffer };
    const directGeometry = new BufferGeometry();
    directGeometry.setAttribute('position', directAttribute);
    directGeometry.setAttribute('normal', new Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1], 3));
    directGeometry.setIndex([0,1,2]);
    directMesh = new Mesh(directGeometry, new MeshBasicMaterial({ color: 0xf0c040 }));
    directMesh.position.set(0, -0.98, 0); directMesh.renderOrder = -1;
  } catch (error) {
    directResults.errors.push(`raw: ${error?.message || error}`);
  }
  try {
    const uncompressedSize = 1024 * 1024;
    const gdeflateBuffer = direct.loadToStorageBuffer('casimir-asset://s3-direct/s3_gdeflate.bin', {
      compression: 'gdeflate', byteSize: 10984, uncompressedSize, sizeBytes: uncompressedSize,
      usage: BufferUsage.STORAGE | BufferUsage.COPY_DST | BufferUsage.COPY_SRC,
      bindless: true, label: 'S3 DirectAsset GDeflate',
    });
    await frames(8);
    const output = new Uint8Array(uncompressedSize);
    for (let offset = 0; offset < uncompressedSize; offset += 65536) {
      output.set(await device.readbackBufferAsync(
        gdeflateBuffer, offset, Math.min(65536, uncompressedSize - offset),
      ), offset);
    }
    directResults.gdeflateBytes = output.byteLength;
    let mismatches = 0;
    for (let index = 0; index < uncompressedSize; index++) {
      const expected = (index * 37 + (index >> 11)) & 0xff;
      if (output[index] !== expected) mismatches++;
    }
    if (mismatches) throw new Error(`GDeflate mismatch count ${mismatches}`);
    directResults.gdeflateByteExact = true;
  } catch (error) {
    directResults.errors.push(`gdeflate: ${error?.message || error}`);
  }
  try {
    const directTexture = direct.loadToTexture('casimir-asset://s3-direct/s3_texture.rgba', {
      width: 256, height: 256, format: 'rgba8unorm', bindless: true,
      usage: TextureUsage.SAMPLED | TextureUsage.COPY_DST, label: 'S3 Direct texture',
    }, { byteSize: 256 * 256 * 4, bytesPerRow: 1024 });
    const textureView = new DataTexture(new Uint8Array(0), 256, 256);
    textureView.gpuResource = directTexture;
    const textureGeometry = new BufferGeometry();
    textureGeometry.setAttribute('position', new Float32BufferAttribute([
      -0.17,-0.17,0, 0.17,-0.17,0, 0.17,0.17,0, -0.17,0.17,0,
    ], 3));
    textureGeometry.setAttribute('normal', new Float32BufferAttribute([
      0,0,1, 0,0,1, 0,0,1, 0,0,1,
    ], 3));
    textureGeometry.setAttribute('uv', new Float32BufferAttribute([
      0,1, 1,1, 1,0, 0,0,
    ], 2));
    textureGeometry.setIndex([0,1,2,0,2,3]);
    directTextureMesh = new Mesh(textureGeometry, new MeshBasicMaterial({
      color: 0xffffff, map: textureView,
    }));
    directTextureMesh.position.set(0.05, -0.68, 0);
    directResults.textureCreated = directTexture?.handle > 0;
  } catch (error) {
    directResults.errors.push(`texture: ${error?.message || error}`);
  }

  const scene = new Scene();
  scene.add(gltf.scene);
  if (directMesh) scene.add(directMesh);
  if (directTextureMesh) scene.add(directTextureMesh);
  scene.add(new AmbientLight(0x405070, 0.55));
  const sun = new DirectionalLight(0xffe8d0, 3.1);
  sun.position.set(-2, 3, 4); sun.target.position.set(0, 0, 0); scene.add(sun, sun.target);
  const meshletGeometry = new SphereGeometry(0.56, 36, 24);
  const asset = MeshletAsset.fromGeometry(meshletGeometry);
  const meshlet = new MeshletMesh(asset, new MeshStandardMaterial({
    color: 0xe55b30, roughness: 0.4, metalness: 0.08,
  }));
  meshlet.position.set(0.55, -0.25, 0);
  meshlet.rotation.set(0.31, 0.57, -0.19);
  scene.add(meshlet);
  const indirectAsset = MeshletAsset.fromGeometry(new SphereGeometry(0.22, 14, 10));
  const indirectGroups = Math.ceil(indirectAsset.meshletCount / 32);
  const indirectArgs = device.createBuffer({
    sizeBytes: 12, usage: BufferUsage.INDIRECT_ARGUMENT | BufferUsage.STORAGE | BufferUsage.COPY_DST,
    label: 'S3 meshlet indirect args',
  });
  device.writeBuffer(indirectArgs, 0, new Uint32Array([indirectGroups, 1, 1]));
  const customPixel = `
    cbuffer MeshUniforms : register(b0) {
      float4x4 model; float4x4 viewProj; float4 cameraPos; float4 baseColor;
      float4 materialParams; float4 emissive; float4 ambient;
    };
    struct PixelInput {
      float4 position : SV_POSITION; float3 worldPosition : TEXCOORD0;
      float3 worldNormal : TEXCOORD1; float2 uv : TEXCOORD2; float4 color : COLOR0;
    };
    float4 CustomPixel(PixelInput input) : SV_TARGET {
      return float4(0.08f, 0.28f, 0.95f, 1.0f);
    }`;
  const customMaterial = new HLSLMaterial({
    pixelSource: customPixel, pixelEntry: 'CustomPixel',
  });
  const indirectMeshlet = new MeshletMesh(indirectAsset, customMaterial, {
    indirectArgsBuffer: indirectArgs, indirectMaxCommandCount: 1,
  });
  indirectMeshlet.position.set(0.12, 0.55, 0);
  indirectMeshlet.rotation.set(-0.2, 0.35, 0.1);
  scene.add(indirectMeshlet);
  const dynamicInitial = new Float32Array([
    -0.10,-0.08,0, 0.10,-0.08,0, 0,0.10,0,
  ]);
  const dynamicPositions = new StorageBuffer(dynamicInitial, {
    device, stride: 12, itemSize: 3, bindless: true,
    usage: BufferUsage.STORAGE | BufferUsage.VERTEX | BufferUsage.COPY_DST | BufferUsage.COPY_SRC,
    label: 'S3 dynamic BLAS vertices',
  });
  const dynamicGeometry = new BufferGeometry();
  dynamicGeometry.setAttribute('position', dynamicPositions.asBufferAttribute(3, 0, 12));
  dynamicGeometry.setAttribute('normal', new Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1], 3));
  dynamicGeometry.setIndex([0,1,2]);
  dynamicGeometry.userData.allowUpdate = true;
  const dynamicMesh = new Mesh(dynamicGeometry, new MeshBasicMaterial({ color: 0x39c6dd }));
  dynamicMesh.name = 'DynamicBlasMesh';
  dynamicMesh.position.set(0.15, 0.55, 0);
  scene.add(dynamicMesh);
  const camera = new PerspectiveCamera(50, 640 / 480, 0.1, 50);
  camera.position.set(0, 0, 4); camera.lookAt(new Vector3(0, 0, 0));
  await renderer.ready(scene);
  meshlet.resetStatistics();
  indirectMeshlet.resetStatistics();
  await frames(2);
  renderer.render(scene, camera);
  await frames(2);
  const statistics = await meshlet.readStatisticsAsync();
  const indirectStatistics = await indirectMeshlet.readStatisticsAsync();
  const measureCulling = async (object) => {
    object.resetStatistics();
    await frames(2);
    renderer.render(scene, camera);
    await frames(2);
    return object.readStatisticsAsync();
  };
  meshlet.coneCulling = false;
  const withoutCone = await measureCulling(meshlet);
  meshlet.coneCulling = true;
  meshlet.position.x = 20;
  const outsideFrustum = await measureCulling(meshlet);
  meshlet.frustumCulled = false;
  const withoutFrustum = await measureCulling(meshlet);
  meshlet.frustumCulled = true;
  meshlet.position.x = 0.55;

  const raycaster = new GpuRaycaster();
  const rays = [
    { origin: new Vector3(-0.95, 0.08, 4), direction: new Vector3(0, 0, -1), near: 0.01, far: 20 },
    { origin: new Vector3(0.55, -0.25, 4), direction: new Vector3(0, 0, -1), near: 0.01, far: 20 },
    { origin: new Vector3(-2.1, 1.25, 4), direction: new Vector3(0, 0, -1), near: 0.01, far: 20 },
    { origin: new Vector3(-0.8, 0.02, 4), direction: new Vector3(0, 0, -1), near: 0.01, far: 20 },
  ];
  const hits = await raycaster.intersectRaysAsync(renderer, scene, rays);
  const dynamicBefore = { ...renderer.accelerationStructures.stats };
  const deformed = new Float32Array(dynamicInitial);
  for (let vertex = 0; vertex < 3; vertex++) deformed[vertex * 3 + 1] += 0.10;
  dynamicPositions.write(deformed);
  dynamicMesh.position.x = 0.50;
  const updateEncoder = device.createCommandEncoder();
  renderer.updateRayTracingScene(scene, { encoder: updateEncoder });
  assert(updateEncoder.submit(true), 'dynamic acceleration update submit failed');
  await frames(3);
  const dynamicAfter = { ...renderer.accelerationStructures.stats };
  raycaster.set(new Vector3(0.50, 0.6567, 4), new Vector3(0, 0, -1));
  const dynamicHit = await raycaster.intersectSceneAsync(renderer, scene);

  const tracing = new RayTracingPass({ id: 'RayTracingPass', width: 180, height: 120, mode: 'rtpso' });
  renderer.renderGraph.insertPassBefore('CompositePass', tracing);
  const blit = new RayTracingBlitPass(tracing, renderer._frameTarget, { margin: 8 });
  renderer.renderGraph.insertPassBefore('CompositePass', blit);
  const rtBuffer = new StorageBuffer(180 * 120 * 32, {
    device, stride: 32, itemSize: 8, bindless: true,
    usage: BufferUsage.STORAGE | BufferUsage.COPY_SRC, label: 'RTPSO StorageBuffer output',
  });
  const rayQueryBuffer = new StorageBuffer(180 * 120 * 32, {
    device, stride: 32, itemSize: 8, bindless: true,
    usage: BufferUsage.STORAGE | BufferUsage.COPY_SRC, label: 'RayQuery async output',
  });
  const rtBufferPass = new RayTracingPass({
    id: 'RayTracingBufferPass', width: 180, height: 120, mode: 'rtpso', output: rtBuffer,
  });
  const asyncQueryPass = new RayTracingPass({
    id: 'RayQueryAsyncPass', width: 180, height: 120, mode: 'rayquery',
    asyncCompute: true, output: rayQueryBuffer,
  });
  renderer.renderGraph.insertPassBefore('CompositePass', rtBufferPass);
  renderer.renderGraph.insertPassBefore('CompositePass', asyncQueryPass);
  renderer.renderGraph.setPassDependencies('RayTracingBlit', ['RayTracingPass']);
  renderer.renderGraph.setPassDependencies('CompositePass', [
    'TransparentForwardPass', 'RayTracingBlit', 'RayTracingBufferPass', 'RayQueryAsyncPass',
  ]);
  await renderer.ready(scene);
  for (let index = 0; index < 3; index++) { renderer.render(scene, camera); await frames(1); }
  const countHits = (bytes) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let hits = 0;
    for (let index = 0; index < 180 * 120; index++) {
      if (view.getUint32(index * 32, true) !== 0) hits++;
    }
    return { pixels: 180 * 120, hits, misses: 180 * 120 - hits };
  };
  const readAll = async (storage, total) => {
    const bytes = new Uint8Array(total);
    const resource = storage.ensure(device);
    for (let offset = 0; offset < total; offset += 65536) {
      const length = Math.min(65536, total - offset);
      bytes.set(await device.readbackBufferAsync(resource, offset, length), offset);
    }
    return bytes;
  };
  const rtBufferStats = countHits(await readAll(rtBuffer, 180 * 120 * 32));
  const rayQueryStats = countHits(await readAll(rayQueryBuffer, 180 * 120 * 32));
  const draw = () => { renderer.render(scene, camera); requestAnimationFrame(draw); };
  requestAnimationFrame(draw);
  const ktxState = device.getCompressedTextureState(gltfMesh.material.map.gpuResource);
  const lastError = device.getLastError();
  const cameraUpdateDelta = {
    blas: dynamicAfter.updateBLAS - dynamicBefore.updateBLAS,
    tlas: dynamicAfter.updateTLAS - dynamicBefore.updateTLAS,
  };
  const s4ShaderErrors = {};
  const s4Modules = [
    ['DXRShadowPass', '/open_sdk/packages/three/addons/passes/DXRShadowPass.mjs'],
    ['DXRReflectionPass', '/open_sdk/packages/three/addons/passes/DXRReflectionPass.mjs'],
    ['RTAOPass', '/open_sdk/packages/three/addons/passes/RTAOPass.mjs'],
    ['ReSTIRDIPass', '/open_sdk/packages/three/addons/passes/ReSTIRDIPass.mjs'],
    ['ReSTIRGIPass', '/open_sdk/packages/three/addons/passes/ReSTIRGIPass.mjs'],
    ['ATrousDenoisePass', '/open_sdk/packages/three/addons/passes/ATrousDenoisePass.mjs'],
    ['PathTracingPass', '/open_sdk/packages/three/addons/passes/PathTracingPass.mjs'],
  ];
  try {
    await renderer.gBufferPipeline.compile();
  } catch (error) {
    s4ShaderErrors.GBufferPipeline = String(error?.diagnostic?.message || error);
  }
  for (const [name, modulePath] of s4Modules) {
    let pass;
    try {
      const module = await import(modulePath);
      pass = new module[name]({ width: 64, height: 64,
        ...(name === 'DXRShadowPass' ? { mode: 'rtpso' } : {}) });
      await pass.compile(device, renderer);
    } catch (error) {
      s4ShaderErrors[name] = String(error?.diagnostic?.message || error);
    } finally {
      pass?.dispose();
    }
  }
  window.__s3Result = {
    running: false, pass: directResults.rawByteExact && directResults.gdeflateByteExact &&
      directResults.textureCreated && directResults.errors.length === 0 && lastError.seq === 0 &&
      ktxState?.ready === true && statistics.surviving > 0 && statistics.surviving < statistics.total &&
      withoutCone.surviving >= statistics.surviving &&
      outsideFrustum.surviving === 0 && withoutFrustum.surviving > outsideFrustum.surviving &&
      indirectStatistics.surviving > 0 && hits.length === 3 && dynamicHit?.object === dynamicMesh &&
      cameraUpdateDelta.blas >= 1 && cameraUpdateDelta.tlas >= 1 &&
      rtBufferStats.hits > 0 && rtBufferStats.misses > 0 &&
      rayQueryStats.hits > 0 && rayQueryStats.misses > 0 &&
      Object.keys(s4ShaderErrors).length === 0,
    meshlets: { total: statistics.total, surviving: statistics.surviving, triangles: asset.triangleCount },
    indirectMeshlet: { ...indirectStatistics, objectName: indirectMeshlet.name,
      material: indirectMeshlet.material.type },
    cullingFlags: { baseline: statistics, withoutCone, outsideFrustum, withoutFrustum },
    dynamicAcceleration: { before: dynamicBefore, after: dynamicAfter, delta: cameraUpdateDelta,
      hit: dynamicHit ? { distance: dynamicHit.distance, point: dynamicHit.point.toArray(),
        objectName: dynamicHit.object.name } : null },
    rayTracingBuffers: { rtpso: rtBufferStats, rayqueryAsync: rayQueryStats },
    raycaster: hits.map((hit) => ({ distance: hit.distance, point: hit.point.toArray(),
      instanceId: hit.instanceId, faceIndex: hit.faceIndex, barycentrics: hit.barycentrics,
      objectName: hit.object.name, objectType: hit.object.type })),
    raycasterRaw: raycaster.lastGpuHits,
    ktx2: { width: gltfMesh.material.map.width, height: gltfMesh.material.map.height,
      format: gltfMesh.material.map.format, gpuHandle: gltfMesh.material.map.gpuResource?.handle,
      state: ktxState },
    directAsset: { bytes: directBytes.length, ...directResults },
    gltf: { nodes: gltf.nodes.length, material: gltfMesh.material.type,
      geometryTriangles: gltfMesh.geometry.index.count / 3, texture: gltfMesh.material.map.isCompressedTexture,
      positions: Array.from(gltfMesh.geometry.attributes.position.array),
      matrixWorld: Array.from(gltfMesh.matrixWorld.elements) },
    graph: renderer.renderGraph.inspect().lastRecorded.map((pass) => pass.name),
    renderer: { backend: renderer.backend, calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles, frames: renderer.info.render.frame },
    lastError, adapter: device.getAdapterInfo(),
    s4ShaderErrors,
  };
} catch (error) {
  window.__s3Result = {
    running: false, pass: false, error: String(error?.stack || error),
    shaderDiagnostic: error?.diagnostic ?? activeRenderer?.device.getLastShaderDiag?.(),
    lastError: activeRenderer?.device.getLastError?.(),
  };
}
