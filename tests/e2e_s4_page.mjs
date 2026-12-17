import {
  DirectionalLight, Mesh, MeshStandardMaterial, NativeRenderer,
  PerspectiveCamera, PlaneGeometry, PointLight, Scene, Vector3, GpuRaycaster,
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
window.__s4AllowPath = false;
const frames = (count) => new Promise((resolve) => {
  const step = () => --count <= 0 ? resolve() : requestAnimationFrame(step);
  requestAnimationFrame(step);
});
const finite = (value) => Number.isFinite(value);
let renderer;

function summarize(values, channels = 3) {
  const stride = values.length / 4;
  const means = [0, 0, 0];
  let nan = 0, inf = 0, nonzero = 0, square = 0;
  for (let i = 0; i < stride; i++) {
    const base = i * 4;
    for (let channel = 0; channel < channels; channel++) {
      const value = values[base + channel];
      if (Number.isNaN(value)) { nan++; continue; }
      if (!finite(value)) { inf++; continue; }
      means[channel] += value;
    }
    const value = values[base];
    square += value * value;
    if (value > 1e-5) nonzero++;
  }
  for (let channel = 0; channel < channels; channel++) means[channel] /= stride;
  const mean = means[0];
  return { mean, variance: Math.max(0, square / stride - mean * mean),
    nonzero, nan, inf, r: means[0], g: means[1], b: means[2] };
}

function meanAbsolute(left, right, channels = 3) {
  const stride = left.length / 4;
  let sum = 0;
  for (let i = 0; i < stride; i++) for (let c = 0; c < channels; c++)
    sum += Math.abs(left[i * 4 + c] - right[i * 4 + c]);
  return sum / (stride * channels);
}

try {
  const canvas = document.getElementById('c');
  renderer = new NativeRenderer({ canvas, width: 640, height: 480,
    pixelRatio: 1, clearColor: 0x05070a });
  const { device } = renderer;
  const bufferLabels = new Map();
  let tableUpload = null;
  let lightUpload = null;
  const createBuffer = device.createBuffer.bind(device);
  device.createBuffer = (descriptor) => {
    const resource = createBuffer(descriptor);
    bufferLabels.set(resource?.handle, descriptor?.label || '');
    return resource;
  };
  const writeBuffer = device.writeBuffer.bind(device);
  device.writeBuffer = (resource, offset, data) => {
    if (bufferLabels.get(resource?.handle) === 'RayTracingSceneTable')
      tableUpload = new Float32Array(data.buffer.slice(data.byteOffset,
        data.byteOffset + data.byteLength));
    if (bufferLabels.get(resource?.handle) === 'Scene lights')
      lightUpload = new Float32Array(data.buffer.slice(data.byteOffset,
        data.byteOffset + data.byteLength));
    return writeBuffer(resource, offset, data);
  };
  const scene = new Scene();
  const camera = new PerspectiveCamera(58, 640 / 480, 0.05, 40);
  camera.position.set(0, 0, 1.55);
  camera.lookAt(new Vector3(0, -0.05, -1.8));
  const material = (color, options = {}) => {
    return new MeshStandardMaterial({ color, roughness: 0.82,
      metalness: 0, ...options });
  };
  const wall = (name, width, height, position, rotation, color) => {
    const mesh = new Mesh(new PlaneGeometry(width, height), material(color));
    mesh.name = name;
    mesh.position.set(...position);
    mesh.rotation.set(...rotation);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  wall('white-back', 4.4, 3.2, [0,0,-2.2], [0,0,0], 0xe4e4e4);
  wall('white-floor', 4.4, 4.4, [0,-1.6,0], [-Math.PI/2,0,0], 0xe4e4e4);
  wall('white-ceiling', 4.4, 4.4, [0,1.6,0], [Math.PI/2,0,0], 0xe4e4e4);
  wall('red-left', 4.4, 3.2, [-2.2,0,0], [0,Math.PI/2,0], 0xd81820);
  wall('green-right', 4.4, 3.2, [2.2,0,0], [0,-Math.PI/2,0], 0x18d030);

  const mirror = new Mesh(new PlaneGeometry(0.8, 1.15),
    material(0xffffff, { roughness: 0.04, metalness: 0.98 }));
  mirror.name = 'mirror';
  mirror.position.set(1.15, 0.45, -0.9);
  mirror.rotation.y = -1.15;
  const caster = new Mesh(new PlaneGeometry(0.68, 0.68),
    material(0x777777));
  caster.name = 'caster';
  caster.position.set(0.15, -0.2, -0.35);
  const noCaster = new Mesh(new PlaneGeometry(0.68, 0.68),
    material(0x777777));
  noCaster.name = 'no-caster';
  noCaster.position.set(0.85, -0.45, -0.2);
  noCaster.castShadow = false;
  scene.add(mirror, caster, noCaster);

  const ktx = await new KTX2Loader(device).loadAsync(
    '/tests/fixtures/stained_glass_grill_alpha.ktx2');
  const compressedReady =
    device.getCompressedTextureState(ktx.gpuResource)?.ready === true;
  const cutout = new Mesh(new PlaneGeometry(0.75, 0.55), material(0xffffff, {
    map: ktx, alphaTest: 0.5, roughness: 0.75,
  }));
  cutout.name = 'alpha-cutout';
  cutout.position.set(0.35, 0.9, -0.85);
  scene.add(cutout);

  const key = new DirectionalLight(0xffffff, 0.08);
  key.position.set(5.5, 2.5, 7.97);
  key.target.position.set(0, 0, 0);
  scene.add(key, key.target);
  const points = [[-1.35,1.05,0.9,0xffffff,0.012],
    [1.35,1.05,0.9,0xffffff,0.01], [0,1.0,-1.2,0xffffff,0.01]];
  for (const [x, y, z, color, intensity] of points) {
    const light = new PointLight(color, intensity);
    light.position.set(x, y, z);
    scene.add(light);
  }

  const shadowRQ = new DXRShadowPass({ mode: 'rayquery',
    samplesPerPixel: 8, lightIndex: 0, bias: 0.15, lightRadius: 0.005,
    id: 'ShadowRayQuery' });
  const shadowRTP = new DXRShadowPass({ mode: 'rtpso',
    samplesPerPixel: 8, lightIndex: 0, bias: 0.15, lightRadius: 0.005,
    id: 'ShadowRTPSO' });
  const ao = new RTAOPass({ samplesPerPixel: 2, radius: 1.1,
    temporalBlend: 0.8, bias: 0.15 });
  const reflection =
    new DXRReflectionPass({ maxRoughness: 0.3, bias: 0.15 });
  const di = new ReSTIRDIPass({ bias: 0.15 });
  const gi = new ReSTIRGIPass({ maxDistance: 8, bias: 0.15 });
  const atrous = new ATrousDenoisePass({ iterations: 4, compose: true,
    restirGiPass: gi, restirDiPass: di, aoPass: ao,
    reflectionPass: reflection, shadowPass: shadowRQ });
  const passes = [shadowRQ, shadowRTP, ao, reflection, di, gi, atrous];
  for (const pass of passes)
    renderer.renderGraph.insertPassBefore('CompositePass', pass);
  window.__s4Stage = 'compile';
  await renderer.ready(scene);
  camera.updateMatrixWorld();
  const rayTargets = [['caster',caster.position],['no-caster',noCaster.position],
    ['mirror',mirror.position]];
  const rayHits = await new GpuRaycaster().intersectRaysAsync(renderer, scene,
    rayTargets.map(([, target]) => ({ origin: camera.position.clone(),
      direction: target.clone().sub(camera.position), near: 0.001, far: 100 })));
  const rayDiagnostics = rayTargets.map(([name], index) => ({
    target: name, hit: rayHits.find((entry) => entry.rayIndex === index)?.object?.name || null,
    instanceId: rayHits.find((entry) => entry.rayIndex === index)?.instanceId ?? null,
  }));

  const project = (source) => {
    const multiply = (matrix, vector) => [
      matrix[0] * vector[0] + matrix[4] * vector[1] +
        matrix[8] * vector[2] + matrix[12],
      matrix[1] * vector[0] + matrix[5] * vector[1] +
        matrix[9] * vector[2] + matrix[13],
      matrix[2] * vector[0] + matrix[6] * vector[1] +
        matrix[10] * vector[2] + matrix[14],
      matrix[3] * vector[0] + matrix[7] * vector[1] +
        matrix[11] * vector[2] + matrix[15]];
    const view = multiply(camera.matrixWorldInverse.elements, source);
    const clip = multiply(camera.projectionMatrix.elements, view);
    return [(clip[0] / clip[3] * 0.5 + 0.5) * 640,
      (0.5 + clip[1] / clip[3] * 0.5) * 480];
  };
  const region = (point, width, height = width) => {
    const [x, y] = project(point);
    const left = Math.max(0, Math.min(639 - width,
      Math.round(x - width / 2)));
    const top = Math.max(0, Math.min(479 - height,
      Math.round(y - height / 2)));
    return [left, top, width, height];
  };
  const regions = {
    direct: region([-1.6,1.1,-2.2], 15),
    caster: region([-1.13,-0.78,-2.2], 13),
    noShadow: region([-0.53,-1.08,-2.2], 13),
    noCasterObject: region([0.85,-0.45,-0.2], 15),
    cutout: region([-0.59,0.475,-2.2], 76, 56),
    mirror: region([1.15,0.45,-0.9], 17),
    aoCorner: region([-2.2,0.45,-2.16], 17),
    aoFlat: region([-1.6,1.1,-2.2], 17),
    redBleed: region([-1.7,-1.6,-1.7], 18),
    greenBleed: region([1.7,-1.6,-1.7], 18),
    redWall: region([-2.2,0.2,-2.12], 17),
    greenWall: region([2.2,0.2,-2.12], 17),
  };
  window.__s4Regions = regions;

  const probeCode = `
  cbuffer P : register(b0) { uint4 h; uint4 r; };
  [numthreads(8,8,1)] void ProbeMain(uint3 id:SV_DispatchThreadID){
    if(id.x>=32u||id.y>=32u)return;
    Texture2D<float4> source=ResourceDescriptorHeap[h.x];
    RWStructuredBuffer<float4> output=ResourceDescriptorHeap[h.y];
    uint2 p=uint2(r.x,r.y)+min((id.xy*r.zw)/32u,max(r.zw,1u)-1u);
    output[id.y*32u+id.x]=source.Load(int3(p,0));
  }
  [numthreads(8,8,1)] void ProbeScalarMain(uint3 id:SV_DispatchThreadID){
    if(id.x>=32u||id.y>=32u)return;
    Texture2D<float> source=ResourceDescriptorHeap[h.x];
    RWStructuredBuffer<float4> output=ResourceDescriptorHeap[h.y];
    uint2 p=uint2(r.x,r.y)+min((id.xy*r.zw)/32u,max(r.zw,1u)-1u);
    float value=source.Load(int3(p,0));
    output[id.y*32u+id.x]=float4(value,value,value,1.0f);
  }`;
  const shader = (entry, label) => device.createShaderModule({
    source: probeCode, stage: 'compute', entryPoint: entry, target: 'cs_6_6',
    label,
  });
  const probeShader = shader('ProbeMain', 'S4 float probe');
  const scalarShader = shader('ProbeScalarMain', 'S4 scalar probe');
  await device.waitForShader(probeShader, { maxFrames: 120 });
  await device.waitForShader(scalarShader, { maxFrames: 120 });
  const probePipeline =
    device.createComputePipeline({ shader: probeShader, bindless: true });
  const scalarPipeline =
    device.createComputePipeline({ shader: scalarShader, bindless: true });
  const probeBuffer = device.createBuffer({ sizeBytes: 32 * 32 * 16,
    usage: BufferUsage.STORAGE | BufferUsage.COPY_SRC, structureStride: 16,
    bindless: true, label: 'S4 float probe' });
  for (const pipeline of [probePipeline, scalarPipeline]) {
    const warm = new Uint32Array(8);
    warm.set([device.getDescriptorIndex(renderer._frameTarget, 'srv'),
      device.getDescriptorIndex(probeBuffer, 'uav'), 0, 0, 0, 0, 32, 32]);
    for (let pass = 0; pass < 3; pass++) {
      const encoder = device.createCommandEncoder();
      encoder.dispatchCompute({ pipeline, workgroups: [4,4,1],
        constants: warm });
      encoder.submit(true);
      await frames(2);
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 50));
  const worldShader = device.createShaderModule({
    source: `cbuffer W:register(b0){uint4 h;uint4 r;float4x4 inv;};
      [numthreads(1,1,1)] void WorldMain(uint3 id:SV_DispatchThreadID){
        if(any(id.xy))return;
        Texture2D<float> source=ResourceDescriptorHeap[h.x];
        RWStructuredBuffer<float4> output=ResourceDescriptorHeap[h.y];
        float2 uv=(float2(r.xy)+0.5f)/float2(r.zw);
        float depth=source.Load(int3(r.xy,0));
        float4 worldPoint=mul(inv,float4(uv.x*2-1,1-uv.y*2,depth,1));
        output[0]=float4(worldPoint.xyz/worldPoint.w,depth);
      }`, stage: 'compute', entryPoint: 'WorldMain', target: 'cs_6_6',
  });
  await device.waitForShader(worldShader, { maxFrames: 120 });
  const worldPipeline =
    device.createComputePipeline({ shader: worldShader, bindless: true });
  const worldReflection = device.getShaderReflection(worldShader);
  const worldAt = async ([x, y, width, height]) => {
    const constants = new Uint32Array(64);
    const floats = new Float32Array(constants.buffer);
    constants.set([device.getDescriptorIndex(renderer.gBuffer.depth, 'srv'),
      device.getDescriptorIndex(probeBuffer, 'uav'), 0, 0,
      Math.floor(x + width / 2), Math.floor(y + height / 2), 640, 480]);
    floats.set(renderer.gBufferPipeline._viewProjectionInverse, 8);
    for (let pass = 0; pass < 2; pass++) {
      const encoder = device.createCommandEncoder();
      encoder.dispatchCompute({ pipeline: worldPipeline,
        workgroups: [1,1,1], constants });
      encoder.submit(true);
      await frames(2);
      await new Promise((resolve) => setTimeout(resolve, 12));
      await device.readbackBufferAsync(probeBuffer, 0, 16);
    }
    const bytes = await device.readbackBufferAsync(probeBuffer, 0, 16);
    return Array.from(new Float32Array(bytes.buffer.slice(bytes.byteOffset,
      bytes.byteOffset + 16)));
  };
  const probe = async (texture, roi, scalar = false) => {
    const constants = new Uint32Array(8);
    constants.set([device.getDescriptorIndex(texture, 'srv'),
      device.getDescriptorIndex(probeBuffer, 'uav'), 0, 0, ...roi]);
    let bytes;
    for (let pass = 0; pass < 2; pass++) {
      const encoder = device.createCommandEncoder();
      encoder.dispatchCompute({ pipeline: scalar ? scalarPipeline : probePipeline,
        workgroups: [4, 4, 1], constants });
      if (!encoder.submit(true)) throw new Error('probe submit failed');
      await frames(2);
      await new Promise((resolve) => setTimeout(resolve, 12));
      bytes = await device.readbackBufferAsync(probeBuffer, 0, 32 * 32 * 16);
    }
    return new Float32Array(bytes.buffer.slice(bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength));
  };
  const read = async (texture, roi, scalar = false) =>
    summarize(await probe(texture, roi, scalar), scalar ? 1 : 3);
  const draw = async (count = 1) => {
    for (let i = 0; i < count; i++) {
      renderer.render(scene, camera);
      await frames(1);
    }
  };
  const resetVisual = (items = passes) => {
    for (const pass of items) {
      pass._frame = 0;
      pass._signature = '';
      pass._historyValid = false;
      pass.sampleCount = 0;
      pass._reservoirIndex = 0;
    }
  };
  await probe(renderer._frameTarget, [0,0,1,1]);

  window.__s4Stage = 'restir-first';
  await draw();
  resetVisual();
  await draw();
  const depthGrid = await probe(renderer.gBuffer.depth, [0,0,640,480], true);
  const albedoGrid = await probe(renderer.gBuffer.albedoMetallic, [0,0,640,480]);
  const normalGrid = await probe(renderer.gBuffer.normalRoughness, [0,0,640,480]);
  const diagnosticRows = [];
  for (let y = 0; y < 32; y++) {
    let row = '';
    for (let x = 0; x < 32; x++) {
      const at = (y * 32 + x) * 4;
      const d = depthGrid[at], r = albedoGrid[at],
        g = albedoGrid[at + 1], b = albedoGrid[at + 2];
      if (d <= 1e-4) row += '.';
      else if (r > 0.4 && g < r * 0.55) row += 'R';
      else if (g > 0.4 && r < g * 0.55) row += 'G';
      else if (r > 0.75 && g > 0.75 && normalGrid[at] < 0.7) row += 'B';
      else if (r > 0.75 && g > 0.75 && normalGrid[at + 1] < 0.7) row += 'F';
      else if (r > 0.75 && g > 0.75) row += 'C';
      else if (r > 0.08 || g > 0.08 || b > 0.08) row += 'D';
      else row += '?';
    }
    diagnosticRows.push(row);
  }
  const diFirst = await read(di.outputResource, regions.direct);
  const giFirst = await read(gi.outputResource, regions.direct);
  await draw(7);
  const diEighth = await read(di.outputResource, regions.direct);
  const giEighth = await read(gi.outputResource, regions.direct);
  const metrics = {
    depth: await read(renderer.gBuffer.depth, [0,0,640,480], true),
    depthCenter: await read(renderer.gBuffer.depth, [315,235,10,10], true),
    normal: await read(renderer.gBuffer.normalRoughness, [0,0,640,480]),
    albedo: await read(renderer.gBuffer.albedoMetallic, [0,0,640,480]),
  };
  const surfaces = {};
  for (const [name, roi] of Object.entries(regions)) surfaces[name] = {
    depth: await read(renderer.gBuffer.depth, roi, true),
    normal: await read(renderer.gBuffer.normalRoughness, roi),
    albedo: await read(renderer.gBuffer.albedoMetallic, roi),
  };
  const worlds = {};
  await worldAt(regions.direct);
  for (const name of ['direct','caster','cutout','noShadow','aoCorner','aoFlat',
    'mirror','noCasterObject','redWall','greenWall'])
    worlds[name] = await worldAt(regions[name]);
  window.__s4Stage = 'shadow-ao-reflection';
  for (const [name, pass] of [['shadowRayQuery', shadowRQ],
    ['shadowRTPSO', shadowRTP]]) {
    metrics[`${name}Direct`] = await read(pass.outputResource, regions.direct);
    metrics[`${name}Caster`] = await read(pass.outputResource, regions.caster);
    metrics[`${name}Cutout`] = await read(pass.outputResource, regions.cutout);
    metrics[`${name}NoShadow`] = await read(pass.outputResource, regions.noShadow);
  }
  const shadowGrid = await probe(shadowRQ.outputResource, [0,0,640,480]);
  const shadowRows = [];
  for (let y = 0; y < 32; y++) {
    let row = '';
    for (let x = 0; x < 32; x++)
      row += shadowGrid[(y * 32 + x) * 4] > 0.5 ? '#' : '.';
    shadowRows.push(row);
  }
  const materialGrid =
    await probe(renderer.gBuffer.albedoMetallic, [0,0,640,480]);
  const cellRGB = (x, y) => {
    const at = (y * 32 + x) * 4;
    return [materialGrid[at], materialGrid[at + 1],
      materialGrid[at + 2], materialGrid[at + 3]];
  };
  const categories = {
    red: (c) => c[0] > 0.5 && c[1] < c[0] * 0.55,
    green: (c) => c[1] > 0.5 && c[0] < c[1] * 0.55,
    metal: (c) => c[0] > 0.8 && c[3] > 0.8,
    gray: (c) => c[0] > 0.15 && c[0] < 0.7 &&
      Math.abs(c[0] - c[1]) < 0.08 && c[3] < 0.2,
  };
  const pickCell = (kind, choose) => {
    for (let radius = 1; radius >= 0; radius--) {
      const cells = [];
      for (let y = radius; y < 32 - radius; y++)
        for (let x = radius; x < 32 - radius; x++) {
          let stable = true;
          for (let dy = -radius; dy <= radius; dy++)
            for (let dx = -radius; dx <= radius; dx++)
              stable &&= categories[kind](cellRGB(x + dx, y + dy));
          if (stable) cells.push({ x, y });
        }
      if (cells.length) return choose(cells);
    }
    throw new Error(`No G-Buffer material cell for ${kind}`);
  };
  const cellRegion = (cell) => [cell.x * 20 + 3, cell.y * 15 + 1, 14, 13];
  const nearest = (cells, x, y) => cells.sort((a, b) =>
    (a.x - x) ** 2 + (a.y - y) ** 2 -
    ((b.x - x) ** 2 + (b.y - y) ** 2))[0];
  regions.redWall = cellRegion(pickCell('red', (cells) => nearest(cells, 3, 18)));
  regions.greenWall =
    cellRegion(pickCell('green', (cells) => nearest(cells, 29, 18)));
  regions.mirror =
    cellRegion(pickCell('metal', (cells) => nearest(cells, 26, 22)));
  regions.noCasterObject =
    cellRegion(pickCell('gray', (cells) => cells.reduce((a, b) =>
      b.x > a.x ? b : a)));
  metrics.noCasterDepth = await read(renderer.gBuffer.depth,
    regions.noCasterObject, true);
  metrics.reflection = await read(reflection.outputResource, regions.mirror);
  metrics.aoCorner = await read(ao.outputResource, regions.aoCorner);
  metrics.aoFlat = await read(ao.outputResource, regions.aoFlat);
  metrics.redBleed = await read(gi.outputResource, regions.redBleed);
  metrics.greenBleed = await read(gi.outputResource, regions.greenBleed);
  const rawGi = await read(gi.outputResource, regions.redBleed);
  const denoised = await read(atrous.outputResource, regions.redBleed);

  window.__s4Stage = 'reflection-toggle';
  resetVisual();
  await draw(2);
  const initialFrame = await probe(renderer._frameTarget, regions.mirror);
  reflection.enabled = false;
  resetVisual();
  await draw(2);
  const reflectionOff = await probe(renderer._frameTarget, regions.mirror);
  reflection.enabled = true;
  resetVisual();
  await draw(2);
  const reflectionRestored = await probe(renderer._frameTarget, regions.mirror);
  const reflectionDelta = {
    off: meanAbsolute(initialFrame, reflectionOff),
    restored: meanAbsolute(initialFrame, reflectionRestored),
  };
  const frame = {
    redWall: await read(renderer._frameTarget, regions.redWall),
    greenWall: await read(renderer._frameTarget, regions.greenWall),
    direct: await read(renderer._frameTarget, regions.direct),
    caster: await read(renderer._frameTarget, regions.caster),
  };
  const acceleration = renderer.accelerationStructures.get(scene)?.instances || [];
  const flags = {};
  for (const entry of acceleration) flags[entry.object?.name] = {
    mask: entry.mask, flags: entry.flags,
  };
  const lightInfo = renderer._createLights(scene);
  window.__s4Stage = 'atrous-bmp';
  while (!window.__s4AllowPath) await draw();

  window.__s4Stage = 'path-compile';
  for (const pass of passes) renderer.renderGraph.setPassEnabled(pass, false);
  for (const pass of passes) pass.enabled = false;
  const path = new PathTracingPass({ maxBounces: 4, samplesPerFrame: 2,
    takeover: true, fireflyClamp: 4, bias: 0.15 });
  renderer.renderGraph.insertPassBefore('CompositePass', path);
  await renderer.ready(scene);
  window.__s4Stage = 'path-render';
  await draw();
  resetVisual([path]);
  await draw();
  const pathFirst = await read(path.outputResource, regions.direct);
  await draw(15);
  const pathFinal = await read(path.outputResource, regions.direct);
  const pathAll = await read(path.outputResource, [0,0,640,480]);
  const pathRed = await read(path.outputResource, regions.redWall);
  const pathGreen = await read(path.outputResource, regions.greenWall);
  const stableCount = path.sampleCount;
  const order = renderer.renderGraph.inspect().lastRecorded
    .map((entry) => entry.name);
  window.__s4Stage = 'path-bmp';
  window.__s4AllowReset = false;
  while (!window.__s4AllowReset) await draw();
  window.__s4Stage = 'path-reset';
  camera.position.x += 0.4;
  camera.updateMatrixWorld();
  await draw();
  const reset = path.sampleCount === 1 && path.lastRecord?.reset === true;
  const lastError = device.getLastError();
  const shadowOK = ['shadowRayQuery', 'shadowRTPSO'].every((name) =>
    metrics[`${name}Direct`].mean > 0.85 &&
    metrics[`${name}Caster`].mean < 0.20 &&
    metrics[`${name}Cutout`].mean > 0.10 &&
    metrics[`${name}Cutout`].mean < 0.90 &&
    metrics[`${name}Cutout`].variance > 0.01 &&
    metrics[`${name}NoShadow`].mean > 0.85);
  const allMetrics = Object.values(metrics);
  const pass = compressedReady && ktx.gpuResource?.handle > 0 &&
    flags.caster?.mask === 0xff && flags['no-caster']?.mask === 0xfd &&
    flags['alpha-cutout']?.flags === 1 &&
    metrics.depth.nonzero > 800 && metrics.depthCenter.mean > 0.1 &&
    allMetrics.every((value) => value.nan === 0 && value.inf === 0) &&
    shadowOK && metrics.noCasterDepth.mean > 0.1 &&
    metrics.reflection.mean > 0.03 &&
    metrics.reflection.r > metrics.reflection.g * 1.3 &&
    metrics.aoFlat.mean - metrics.aoCorner.mean >= 0.08 &&
    diEighth.variance < diFirst.variance &&
    giEighth.variance < giFirst.variance &&
    metrics.redBleed.r > metrics.redBleed.g * 1.15 &&
    metrics.redBleed.r > metrics.redBleed.b * 1.15 &&
    metrics.greenBleed.g > metrics.greenBleed.r * 1.15 &&
    metrics.greenBleed.g > metrics.greenBleed.b * 1.15 &&
    denoised.variance < rawGi.variance &&
    reflectionDelta.off > 0.02 && reflectionDelta.restored < 0.01 &&
    order.join('>') ===
      'OpaqueForwardPass>TransparentForwardPass>PathTracingPass>CompositePass' &&
    pathFirst.nan === 0 && pathFirst.inf === 0 &&
    pathFinal.nan === 0 && pathFinal.inf === 0 &&
    pathAll.nan === 0 && pathAll.inf === 0 &&
    pathAll.mean > 0.03 && pathAll.mean < 0.85 &&
    pathFinal.variance < pathFirst.variance &&
    pathRed.r > pathRed.g * 1.25 &&
    pathGreen.g > pathGreen.r * 1.25 &&
    stableCount >= 16 && reset && lastError.seq === 0 &&
    lightInfo.count === 4;
  window.__s4Result = { running: false, pass, compressedReady, metrics, flags,
    regions, lightCount: lightInfo.count, restir: { diFirst, diEighth,
      giFirst, giEighth }, reflectionDelta, denoise:
      { rawVariance: rawGi.variance, denoiseVariance: denoised.variance },
    surfaces, worlds, worldReflection, inverse: Array.from(
      renderer.gBufferPipeline._viewProjectionInverse || []),
    tableBaseColors: tableUpload ? Array.from({ length:
      Math.floor(tableUpload.length / 60) }, (_, index) => Array.from(
      tableUpload.subarray((index * 60) + 20, (index * 60) + 24))) : [],
    lightUpload: lightUpload ? Array.from(lightUpload.slice(0, 64)) : [],
    frame, diagnosticRows, shadowRows, rayDiagnostics,
    path: { first: pathFirst, final: pathFinal, all: pathAll, red: pathRed,
      green: pathGreen, stableCount, reset }, order, lastError,
    shadowRTP: { sampleCount: shadowRTP.sampleCount,
      output: shadowRTP.outputResource?.handle || 0,
      lastConstants: Array.from(shadowRTP.lastConstants || []) } };
  window.__s4Stage = 'done';
} catch (error) {
  window.__s4Result = { running: false, pass: false,
    error: String(error?.stack || error), stage: window.__s4Stage,
    lastError: renderer?.device.getLastError?.() };
}
