import {
  AmbientLight, BufferAttribute, BufferGeometry, DirectionalLight, GpuRaycaster,
  Float32BufferAttribute, Mesh, MeshBasicMaterial, MeshletAsset, MeshletMesh,
  MeshStandardMaterial, NativeRenderer, PerspectiveCamera, RayTracingBlitPass,
  RayTracingPass, Scene, SphereGeometry, StorageBuffer, Vector3,
} from '@casimir-gpu/three';
import { BufferUsage } from '@casimir-gpu/gpu';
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
  let directReadback = new Float32Array(directBytes.length / 4);
  const directSkipped = new URL(location.href).searchParams.get('skip-direct') === '1';
  let directAssetError = directSkipped ? 'skipped after confirmed E_ASSET_BROKER_UNAVAILABLE' : null;
  let directMesh = null;
  if (!directSkipped) try {
    const directBuffer = direct.loadToStorageBuffer('casimir-asset://debug-static/s3_direct.bin', {
      sizeBytes: directBytes.length, structureStride: 16, bindless: true,
      usage: BufferUsage.STORAGE | BufferUsage.COPY_DST | BufferUsage.COPY_SRC,
      label: 'S3 DirectAsset mesh',
    });
    await frames(3);
    directReadback = new Float32Array((await device.readbackBufferAsync(directBuffer, 0, directBytes.length)).buffer);
    let directError = 0;
    for (let index = 0; index < directReadback.length; index++) {
      directError = Math.max(directError, Math.abs(directReadback[index] - new Float32Array(directBytes.buffer)[index]));
    }
    if (directError >= 1e-6) throw new Error(`DirectStorage buffer mismatch ${directError}`);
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
    directAssetError = String(error?.message || error);
  }

  const scene = new Scene();
  scene.add(gltf.scene);
  if (directMesh) scene.add(directMesh);
  scene.add(new AmbientLight(0x405070, 0.55));
  const sun = new DirectionalLight(0xffe8d0, 3.1);
  sun.position.set(-2, 3, 4); sun.target.position.set(0, 0, 0); scene.add(sun, sun.target);
  const meshletGeometry = new SphereGeometry(0.56, 36, 24);
  const asset = MeshletAsset.fromGeometry(meshletGeometry);
  const meshlet = new MeshletMesh(asset, new MeshStandardMaterial({
    color: 0xe55b30, roughness: 0.4, metalness: 0.08,
  }));
  meshlet.position.set(0.55, -0.25, 0);
  scene.add(meshlet);
  const camera = new PerspectiveCamera(50, 640 / 480, 0.1, 50);
  camera.position.set(0, 0, 4); camera.lookAt(new Vector3(0, 0, 0));
  await renderer.ready(scene);
  renderer.render(scene, camera);
  await frames(2);
  const statistics = await meshlet.readStatisticsAsync();

  const raycaster = new GpuRaycaster();
  const rays = [
    { origin: new Vector3(-0.95, 0.08, 4), direction: new Vector3(0, 0, -1), near: 0.01, far: 20 },
    { origin: new Vector3(0.55, -0.25, 4), direction: new Vector3(0, 0, -1), near: 0.01, far: 20 },
    { origin: new Vector3(-2.1, 1.25, 4), direction: new Vector3(0, 0, -1), near: 0.01, far: 20 },
    { origin: new Vector3(-0.8, 0.02, 4), direction: new Vector3(0, 0, -1), near: 0.01, far: 20 },
  ];
  const hits = await raycaster.intersectRaysAsync(renderer, scene, rays);

  const tracing = new RayTracingPass({ id: 'RayTracingPass', width: 180, height: 120, mode: 'rtpso' });
  renderer.renderGraph.insertPassBefore('CompositePass', tracing);
  const blit = new RayTracingBlitPass(tracing, renderer._frameTarget, { margin: 8 });
  renderer.renderGraph.insertPassBefore('CompositePass', blit);
  renderer.renderGraph.setPassDependencies('RayTracingBlit', ['RayTracingPass']);
  renderer.renderGraph.setPassDependencies('CompositePass', ['TransparentForwardPass', 'RayTracingBlit']);
  await renderer.ready(scene);
  for (let index = 0; index < 3; index++) { renderer.render(scene, camera); await frames(1); }
  const draw = () => { renderer.render(scene, camera); requestAnimationFrame(draw); };
  requestAnimationFrame(draw);
  const ktxState = device.getCompressedTextureState(gltfMesh.material.map.gpuResource);
  const lastError = device.getLastError();
  window.__s3Result = {
    running: false, pass: !directSkipped && !directAssetError && lastError.seq === 0 && ktxState?.ready === true &&
      statistics.surviving > 0 && statistics.surviving < statistics.total && hits.length === 3,
    meshlets: { total: statistics.total, surviving: statistics.surviving, triangles: asset.triangleCount },
    raycaster: hits.map((hit) => ({ distance: hit.distance, point: hit.point.toArray(),
      instanceId: hit.instanceId, faceIndex: hit.faceIndex, barycentrics: hit.barycentrics,
      objectName: hit.object.name, objectType: hit.object.type })),
    raycasterRaw: raycaster.lastGpuHits,
    ktx2: { width: gltfMesh.material.map.width, height: gltfMesh.material.map.height,
      format: gltfMesh.material.map.format, gpuHandle: gltfMesh.material.map.gpuResource?.handle,
      state: ktxState },
    directAsset: { available: !directSkipped && !directAssetError, skipped: directSkipped, error: directAssetError,
      bytes: directBytes.length, values: Array.from(directReadback) },
    gltf: { nodes: gltf.nodes.length, material: gltfMesh.material.type,
      geometryTriangles: gltfMesh.geometry.index.count / 3, texture: gltfMesh.material.map.isCompressedTexture,
      positions: Array.from(gltfMesh.geometry.attributes.position.array),
      matrixWorld: Array.from(gltfMesh.matrixWorld.elements) },
    graph: renderer.renderGraph.inspect().lastRecorded.map((pass) => pass.name),
    renderer: { backend: renderer.backend, calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles, frames: renderer.info.render.frame },
    lastError, adapter: device.getAdapterInfo(),
  };
} catch (error) {
  window.__s3Result = {
    running: false, pass: false, error: String(error?.stack || error),
    shaderDiagnostic: error?.diagnostic ?? activeRenderer?.device.getLastShaderDiag?.(),
    lastError: activeRenderer?.device.getLastError?.(),
  };
}
