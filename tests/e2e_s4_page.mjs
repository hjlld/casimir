import {
  AmbientLight, BufferGeometry, DirectionalLight, Float32BufferAttribute,
  GpuRaycaster, Mesh, MeshStandardMaterial, NativeRenderer, PerspectiveCamera,
  PointLight, Scene, Vector3,
} from '@casimir-gpu/three';
import { BufferUsage } from '@casimir-gpu/gpu';
import { DXRShadowPass } from '@casimir-gpu/three/addons/passes/DXRShadowPass';
import { DXRReflectionPass } from '@casimir-gpu/three/addons/passes/DXRReflectionPass';
import { RTAOPass } from '@casimir-gpu/three/addons/passes/RTAOPass';
import { ReSTIRDIPass } from '@casimir-gpu/three/addons/passes/ReSTIRDIPass';
import { ReSTIRGIPass } from '@casimir-gpu/three/addons/passes/ReSTIRGIPass';
import { ATrousDenoisePass } from '@casimir-gpu/three/addons/passes/ATrousDenoisePass';
import { PathTracingPass } from '@casimir-gpu/three/addons/passes/PathTracingPass';
import KTX2Loader from '@casimir-gpu/three/addons/loaders/KTX2Loader';

window.__s4Result = { running: true };
window.__s4Stage = 'init';
const frames = (count) => new Promise((resolve) => {
  const step = () => --count <= 0 ? resolve() : requestAnimationFrame(step);
  requestAnimationFrame(step);
});
let renderer;
try {
  const canvas = document.getElementById('c');
  renderer = new NativeRenderer({ canvas, width: 640, height: 480,
    clearColor: 0x05070a });
  const { device } = renderer;
  const missingDescriptors = [];
  const resourceLabels = new Map();
  const destroyedResources = [];
  const createBuffer = device.createBuffer.bind(device);
  device.createBuffer = (descriptor) => {
    const resource = createBuffer(descriptor);
    resourceLabels.set(resource?.handle, descriptor?.label || 'buffer');
    return resource;
  };
  const createTexture = device.createTexture.bind(device);
  device.createTexture = (descriptor) => {
    const resource = createTexture(descriptor);
    resourceLabels.set(resource?.handle, descriptor?.label || 'texture');
    return resource;
  };
  const destroyResource = device.destroy.bind(device);
  device.destroy = (resource) => {
    if (resource?.handle) destroyedResources.push({
      handle: resource.handle, label: resourceLabels.get(resource.handle) || '' });
    return destroyResource(resource);
  };
  const descriptorIndex = device.getDescriptorIndex.bind(device);
  device.getDescriptorIndex = (resource, view) => {
    const before = device.getLastError().seq;
    const index = descriptorIndex(resource, view);
    const after = device.getLastError();
    if ((!index || after.seq > before) && resource?.handle) missingDescriptors.push({
      handle: resource.handle, kind: resource.kind, view,
      label: resourceLabels.get(resource.handle) || '',
      message: after.message });
    return index;
  };
  const scene = new Scene();
  const camera = new PerspectiveCamera(52, 640 / 480, 0.1, 80);
  camera.position.set(0, 0, 5.2);
  camera.lookAt(new Vector3(0, 0, 0));
  scene.add(new AmbientLight(0xffffff, 0.12));
  const key = new DirectionalLight(0xffffff, 2.4);
  key.position.set(-2.5, 3, 4);
  key.target.position.set(0, 0, 0);
  scene.add(key, key.target);
  for (const [x, color] of [[-2.1, 0xff2030], [2.1, 0x20ff40]])
    scene.add(Object.assign(new PointLight(color, 5), {
      position: new Vector3(x, 1.2, 2.4),
    }));
  const addPanel = (name, width, height, x, y, z, color, extra = {}) => {
    const material = new MeshStandardMaterial({ color, roughness: 0.75,
      metalness: 0, ...extra });
    const hw = width / 2, hh = height / 2;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([
      x-hw,y-hh,z, x+hw,y-hh,z, x+hw,y+hh,z,
      x-hw,y-hh,z, x+hw,y+hh,z, x-hw,y+hh,z,
    ], 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(
      Array(6).fill([0, 0, 1]).flat(), 3));
    geometry.setAttribute('uv', new Float32BufferAttribute([
      0,0, 1,0, 1,1, 0,0, 1,1, 0,1,
    ], 2));
    const mesh = new Mesh(geometry, material);
    mesh.name = name; scene.add(mesh);
    return mesh;
  };
  addPanel('white-backdrop', 12, 9, 0, 0, -0.4, 0xe8e8e8);
  addPanel('red-wall', 1.8, 3.7, -2.45, 0, 0, 0xd01822);
  addPanel('green-wall', 1.8, 3.7, 2.45, 0, 0, 0x18c838);
  addPanel('mirror', 1.7, 1.35, 0, 0.15, 0.25, 0xf2f2f2,
    { roughness: 0.06, metalness: 0.95 });
  addPanel('caster', 0.65, 1.3, -1.15, 0.35, 1.0, 0x202020);
  addPanel('no-caster', 0.65, 1.3, 1.15, 0.35, 1.0, 0x202020)
    .castShadow = false;
  const alphaMaterial = new MeshStandardMaterial({ color: 0xffffff,
    alphaTest: 0.5, roughness: 0.6 });
  const cutoutGeometry = new BufferGeometry();
  cutoutGeometry.setAttribute('position', new Float32BufferAttribute([
    -0.75,-1.7,1.2, 0.75,-1.7,1.2, 0.75,-0.5,1.2,
    -0.75,-1.7,1.2, 0.75,-0.5,1.2, -0.75,-0.5,1.2,
  ], 3));
  cutoutGeometry.setAttribute('normal', new Float32BufferAttribute(
    Array(6).fill([0,0,1]).flat(), 3));
  cutoutGeometry.setAttribute('uv', new Float32BufferAttribute([
    0,0,1,0,1,1,0,0,1,1,0,1],2));
  const cutout = new Mesh(cutoutGeometry, alphaMaterial);
  cutout.name = 'alpha-cutout'; scene.add(cutout);
  for (let i = 0; i < 24; i++) {
    const light = new PointLight(i % 2 ? 0xff6040 : 0x40a0ff, 0.12);
    light.position.set(-2 + (i % 6), -1 + Math.floor(i / 6), 1.5);
    scene.add(light);
  }
  const shadow = new DXRShadowPass({ mode: 'rtpso', samplesPerPixel: 2 });
  const ao = new RTAOPass({ samplesPerPixel: 2 });
  const reflection = new DXRReflectionPass();
  const di = new ReSTIRDIPass();
  const gi = new ReSTIRGIPass({ maxDistance: 12 });
  const atrous = new ATrousDenoisePass({
    iterations: 4, restirGiPass: gi, restirDiPass: di, aoPass: ao,
    reflectionPass: reflection, shadowPass: shadow,
  });
  for (const pass of [shadow, ao, reflection, di, gi, atrous])
    renderer.renderGraph.insertPassBefore('CompositePass', pass);
  window.__s4Stage = 'ready-passes';
  await renderer.ready(scene);
  window.__s4Stage = 'probe';
  const raycaster = new GpuRaycaster();
  raycaster.set(new Vector3(0, 0, 5.2), new Vector3(0, 0, -1));
  const centerRay = await raycaster.intersectSceneAsync(renderer, scene);

  const probeCode = `
  cbuffer P : register(b0) { uint4 h; uint4 r; };
  [numthreads(8,8,1)] void ProbeMain(uint3 id:SV_DispatchThreadID){
    if(id.x>=32u||id.y>=32u)return;
    Texture2D<float4> source=ResourceDescriptorHeap[h.x];
    RWStructuredBuffer<float4> output=ResourceDescriptorHeap[h.y];
    uint2 p=uint2(r.x,r.y)+min((id.xy*r.zw)/32u,
        max(r.zw,1u)-1u);
    output[id.y*32u+id.x]=source.Load(int3(p,0));
  }
  [numthreads(8,8,1)] void ProbeScalarMain(uint3 id:SV_DispatchThreadID){
    if(id.x>=32u||id.y>=32u)return;
    Texture2D<float> source=ResourceDescriptorHeap[h.x];
    RWStructuredBuffer<float4> output=ResourceDescriptorHeap[h.y];
    uint2 p=uint2(r.x,r.y)+min((id.xy*r.zw)/32u,
        max(r.zw,1u)-1u);
    float value=source.Load(int3(p,0));
    output[id.y*32u+id.x]=float4(value,value,value,1.0f);
  }`;
  const probeShader = device.createShaderModule({ source: probeCode,
    stage: 'compute', entryPoint: 'ProbeMain', target: 'cs_6_6' });
  await device.waitForShader(probeShader,
    { label: 'S4 float probe', maxFrames: 120 });
  const probePipeline = device.createComputePipeline({ shader: probeShader, bindless: true });
  const scalarShader = device.createShaderModule({ source: probeCode,
    stage: 'compute', entryPoint: 'ProbeScalarMain', target: 'cs_6_6' });
  await device.waitForShader(scalarShader,
    { label: 'S4 scalar probe', maxFrames: 120 });
  const scalarPipeline = device.createComputePipeline({ shader: scalarShader, bindless: true });
  await frames(2);
  const probeDiagnostic = device.getLastShaderDiag?.() || null;
  const probeBuffer = device.createBuffer({ sizeBytes: 32 * 32 * 16,
    usage: BufferUsage.STORAGE | BufferUsage.COPY_SRC, structureStride: 16,
    bindless: true, label: 'S4 float probe' });
  device.writeBuffer(probeBuffer, 0, new Float32Array(32 * 32 * 4).fill(7));
  const probe = async (texture, x = 0, y = 0, w = 640, h = 480, scalar = false) => {
    const encoder = device.createCommandEncoder();
    encoder.dispatchCompute({ pipeline: scalar ? scalarPipeline : probePipeline,
      workgroups: [4, 4, 1],
      constants: [device.getDescriptorIndex(texture, 'srv'),
        device.getDescriptorIndex(probeBuffer, 'uav'), 0, 0, x, y, w, h] });
    if (!encoder.submit(true)) throw new Error('probe submit failed');
    await frames(2);
    const bytes = await device.readbackBufferAsync(probeBuffer, 0, 32 * 32 * 16);
    return new Float32Array(bytes.buffer.slice(bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength));
  };
  const metric = (values) => {
    let sum = 0, square = 0, nan = 0, inf = 0, nonzero = 0;
    const stride = values.length / 4;
    for (let i = 0; i < values.length; i++) {
      if (Number.isNaN(values[i])) { nan++; continue; }
      if (!Number.isFinite(values[i])) { inf++; continue; }
    }
    for (let i = 0; i < stride; i++) {
      const value = (values[i * 4] + values[i * 4 + 1] + values[i * 4 + 2]) / 3;
      sum += value; square += value * value; if (value > 1e-5) nonzero++;
    }
    const mean = sum / stride;
    return { mean, variance: square / stride - mean * mean, nan, inf, nonzero };
  };
  for (let i = 0; i < 5; i++) { renderer.render(scene, camera); await frames(1); }
  window.__s4Stage = 'read-passes';
  const handles = {
    depth: renderer.gBuffer?.depth?.handle,
    normal: renderer.gBuffer?.normalRoughness?.handle,
    ao: ao.outputResource?.handle, reflection: reflection.outputResource?.handle,
    di: di.outputResource?.handle, gi: gi.outputResource?.handle,
    denoised: atrous.outputResource?.handle, probe: probeBuffer?.handle,
  };
  const errorAfterPasses = device.getLastError();
  const reservoirBytes = await device.readbackBufferAsync(
    di._reservoirs[1 - di._reservoirIndex], (240 * 640 + 320) * 32, 32);
  const diReservoirSample = Array.from(new Float32Array(
    reservoirBytes.buffer.slice(reservoirBytes.byteOffset,
      reservoirBytes.byteOffset + 32)));
  const diReservoirScan = [];
  for (const buffer of di._reservoirs) {
    const bytes = await device.readbackBufferAsync(buffer, 0, 1024);
    const values = new Float32Array(bytes.buffer.slice(bytes.byteOffset,
      bytes.byteOffset + 1024));
    const centerBytes = await device.readbackBufferAsync(buffer,
      (240 * 640 + 320) * 32, 32);
    diReservoirScan.push({ nonzero: values.filter((value) =>
      Number.isFinite(value) && value !== 0).length,
    first: Array.from(values.slice(0, 12)),
    center: Array.from(new Float32Array(centerBytes.buffer.slice(
      centerBytes.byteOffset, centerBytes.byteOffset + 32))) });
  }
  const sceneDebug = {
    lights: renderer._createLights(scene),
    centerRay: centerRay ? { distance: centerRay.distance,
      object: centerRay.object?.name, point: centerRay.point?.toArray?.() } : null,
    acceleration: renderer.accelerationStructures.get(scene)?.instances?.map(
      (entry) => ({ mask: entry.mask, flags: entry.flags,
        object: entry.object?.name, transform: entry.transform })) || [],
    gBufferActive: renderer.gBufferPipeline.active,
    cameraWorld: Array.from(camera.matrixWorld?.elements || []),
    projection: Array.from(camera.projectionMatrix?.elements || []),
    inverse: Array.from(renderer.gBufferPipeline._viewProjectionInverse || []),
    viewProjection: Array.from(renderer.gBufferPipeline._lastViewProj || []),
    gBufferBasis: Array.from(new Float32Array(
      renderer.gBufferPipeline._lastConstants?.buffer || new ArrayBuffer(0))
      .slice(8, 24)),
    diConstants: Array.from(di.lastConstants || []).slice(0, 16),
  };
  const probeDescriptorDebug = {
    source: device.getDescriptorIndex(renderer.gBuffer.depth, 'srv'),
    output: device.getDescriptorIndex(probeBuffer, 'uav'),
  };
  const metrics = {
    depth: metric(await probe(renderer.gBuffer.depth, 0, 0, 640, 480, true)),
    depthCenter: metric(await probe(renderer.gBuffer.depth, 320, 240, 1, 1, true)),
    normal: metric(await probe(renderer.gBuffer.normalRoughness)),
    albedo: metric(await probe(renderer.gBuffer.albedoMetallic)),
    ao: metric(await probe(ao.outputResource)),
    reflection: metric(await probe(reflection.outputResource)),
    di: metric(await probe(di.outputResource)),
    gi: metric(await probe(gi.outputResource)),
    denoised: metric(await probe(atrous.outputResource)),
  };
  const shade = { ...gi, restirGiPass: null, restirDiPass: null,
    aoPass: null, reflectionPass: null, shadowPass: null, compose: false };
  for (const pass of [shadow, ao, reflection, di, gi, atrous]) renderer.renderGraph.setPassEnabled(pass, false);
  const path = new PathTracingPass({ maxBounces: 4, samplesPerFrame: 2,
    takeover: true, samples: 2 });
  renderer.renderGraph.insertPassBefore('CompositePass', path);
  await renderer.ready(scene);
  window.__s4Stage = 'path';
  renderer.render(scene, camera); await frames(1);
  const first = metric(await probe(path.outputResource));
  for (let i = 1; i < 16; i++) { renderer.render(scene, camera); await frames(1); }
  const final = metric(await probe(path.outputResource));
  const stableCount = path.sampleCount;
  camera.position.x += 0.4; camera.updateMatrixWorld();
  renderer.render(scene, camera); await frames(1);
  const reset = path.sampleCount === 1 && path.lastRecord?.reset === true;
  const draw = () => {
    renderer.render(scene, camera);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  window.__s4Stage = 'done';
  const lastError = device.getLastError();
  const numeric = Object.values(metrics).every((m) => m.nan === 0 && m.inf === 0);
  window.__s4Result = {
    running: false,
    pass: numeric && lastError.seq === 0 && metrics.depth.nonzero > 20 &&
      metrics.ao.nonzero > 0 && metrics.reflection.nonzero > 0 &&
      metrics.di.nonzero > 10 && metrics.gi.nonzero > 10 &&
      stableCount >= 16 && reset && final.nan === 0 && final.inf === 0 &&
      final.mean > 0.0001 && final.variance < first.variance,
    metrics, path: { first, final, stableCount, reset }, lastError,
    handles, errorAfterPasses,
    diReservoirSample,
    diReservoirScan,
    sceneDebug,
    missingDescriptors, probeDiagnostic,
    destroyedResources,
    probeDescriptorDebug,
    graph: renderer.renderGraph.inspect().lastRecorded.map((entry) => entry.name),
  };
} catch (error) {
  window.__s4Result = { running: false, pass: false,
    error: String(error?.stack || error), lastError: renderer?.device.getLastError?.() };
}
