import {
  BoxGeometry, DirectionalLight, Mesh, MeshStandardMaterial, PerspectiveCamera,
  PlaneGeometry, PointLight, Scene, Vector3,
} from '@casimir-gpu/three';
import { BufferUsage as GpuBufferUsage } from '@casimir-gpu/gpu';
import KTX2Loader from '@casimir-gpu/three/addons/loaders/KTX2Loader';

export const WIDTH = 640, HEIGHT = 480, PROBE_BYTES = 32 * 32 * 16;

const probeSource = `
cbuffer Probe : register(b0) { uint4 h; uint4 r; uint4 q; };
[numthreads(8,8,1)] void ProbeMain(uint3 id:SV_DispatchThreadID){
  if(id.x>=32u||id.y>=32u)return;
  Texture2D<float4> source=ResourceDescriptorHeap[h.x];
  RWStructuredBuffer<float4> output=ResourceDescriptorHeap[h.y];
  uint2 p=uint2(r.x,r.y)+min((id.xy*r.zw)/32u,max(r.zw,1u)-1u);
  output[q.x+id.y*32u+id.x]=source.Load(int3(p,0));
}
[numthreads(8,8,1)] void ScalarMain(uint3 id:SV_DispatchThreadID){
  if(id.x>=32u||id.y>=32u)return;
  Texture2D<float> source=ResourceDescriptorHeap[h.x];
  RWStructuredBuffer<float4> output=ResourceDescriptorHeap[h.y];
  uint2 p=uint2(r.x,r.y)+min((id.xy*r.zw)/32u,max(r.zw,1u)-1u);
  float value=source.Load(int3(p,0));
  output[q.x+id.y*32u+id.x]=float4(value,value,value,1.0f);
}`;

export class S4ProbePass {
  constructor(device, slots = 16) {
    this.id = this.name = 'S4ProbePass';
    this.dependencies = ['TransparentForwardPass'];
    this.isRenderPass = true;
    this.device = device;
    this.queue = [];
    this.slotVectors = 32 * 32;
    this.buffer = device.createBuffer({ sizeBytes: slots * PROBE_BYTES,
      usage: GpuBufferUsage.STORAGE | GpuBufferUsage.COPY_SRC,
      structureStride: 16, bindless: true, label: 'S4 same-frame probes' });
  }

  async compile(device) {
    if (this._pipelines) return this;
    const make = async (entry) => {
      const shader = device.createShaderModule({ source: probeSource,
        stage: 'compute', entryPoint: entry, target: 'cs_6_6' });
      await device.waitForShader(shader, { label: `S4 probe ${entry}`,
        maxFrames: 120 });
      return device.createComputePipeline({ shader, bindless: true });
    };
    this._pipelines = { float: await make('ProbeMain'),
      scalar: await make('ScalarMain') };
    return this;
  }

  record(encoder) {
    for (const item of this.queue.splice(0)) {
      const texture = typeof item.texture === 'function' ?
        item.texture() : item.texture;
      if (!texture?.handle) throw new Error(`S4 probe missing ${item.label}`);
      const constants = new Uint32Array(12);
      constants.set([this.device.getDescriptorIndex(texture, 'srv'),
        this.device.getDescriptorIndex(this.buffer, 'uav'), 0, 0,
        ...item.roi, item.slot * this.slotVectors]);
      encoder.dispatchCompute({ pipeline: this._pipelines[
        item.scalar ? 'scalar' : 'float'], workgroups: [4,4,1], constants });
    }
  }

  async read(slot) {
    const bytes = await this.device.readbackBufferAsync(this.buffer,
      slot * PROBE_BYTES, PROBE_BYTES);
    return new Float32Array(bytes.buffer.slice(bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength));
  }
}

export function summarize(values, channels = 3) {
  const stride = values.length / 4, means = [0, 0, 0, 0];
  let nan = 0, inf = 0, nonzero = 0, square = 0;
  for (let i = 0; i < stride; i++) {
    const base = i * 4;
    for (let c = 0; c < channels; c++) {
      const value = values[base + c];
      if (Number.isNaN(value)) nan++;
      else if (!Number.isFinite(value)) inf++;
      else means[c] += value;
    }
    const value = values[base];
    if (Number.isFinite(values[base + 3])) means[3] += values[base + 3];
    square += value * value;
    if (value > 1e-5) nonzero++;
  }
  for (let c = 0; c < channels; c++) means[c] /= stride;
  return { mean: means[0], variance: Math.max(0,
    square / stride - means[0] * means[0]), nonzero, nan, inf,
  r: means[0], g: means[1], b: means[2], a: means[3] / stride };
}

export async function createS4Scene(device) {
  const scene = new Scene();
  const camera = new PerspectiveCamera(58, WIDTH / HEIGHT, 0.05, 40);
  camera.position.set(0, 0, 1.55);
  camera.lookAt(new Vector3(0, -0.05, -1.8));
  camera.updateMatrixWorld();
  const material = (color, extra = {}) =>
    new MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...extra });
  const wall = (name, width, height, position, rotation, color) => {
    const mesh = new Mesh(new PlaneGeometry(width, height), material(color));
    mesh.name = name; mesh.position.set(...position);
    mesh.rotation.set(...rotation);
    mesh.castShadow = false; mesh.receiveShadow = true;
    scene.add(mesh); return mesh;
  };
  wall('white-back', 4.4, 3.2, [0,0,-2.2], [0,0,0], 0xe4e4e4);
  wall('white-floor', 4.4, 4.4, [0,-1.6,0], [-Math.PI/2,0,0], 0xe4e4e4);
  wall('white-ceiling', 4.4, 4.4, [0,1.6,0], [Math.PI/2,0,0], 0xe4e4e4);
  wall('red-left', 4.4, 3.2, [-2.2,0,0], [0,Math.PI/2,0], 0xd81820);
  wall('green-right', 4.4, 3.2, [2.2,0,0], [0,-Math.PI/2,0], 0x18d030);
  const add = (name, mesh, position, rotation = [0,0,0]) => {
    mesh.name = name; mesh.position.set(...position);
    mesh.rotation.set(...rotation); scene.add(mesh); return mesh;
  };
  const mirror = add('mirror', new Mesh(new PlaneGeometry(0.8,1.1),
    material(0xffffff, { roughness: 0.04, metalness: 0.98 })),
  [1.15,0.25,-1.05], [0,-0.95,0]);
  const caster = add('caster', new Mesh(new BoxGeometry(0.32,0.5,0.28),
    material(0x777777)), [-0.85,-0.25,-1.35]);
  const noCaster = add('no-caster', new Mesh(new BoxGeometry(0.32,0.5,0.28),
    material(0x777777)), [0.9,0.15,-1.2]);
  noCaster.castShadow = false;
  const ktx = await new KTX2Loader(device).loadAsync(
    '/tests/fixtures/stained_glass_grill_alpha.ktx2');
  const compressedReady =
    device.getCompressedTextureState(ktx.gpuResource)?.ready === true;
  add('alpha-cutout', new Mesh(new PlaneGeometry(0.65,0.48),
    material(0xffffff, { map: ktx, alphaTest: 0.5, roughness: 0.75 })),
  [0.1,0.65,-1.25]);

  const key = new DirectionalLight(0xffffff, 1.2);
  key.position.set(2.4,2.6,3.6); key.target.position.set(0,0,0);
  scene.add(key,key.target);
  const greenKey = new DirectionalLight(0xffffff, 1.9);
  greenKey.position.set(-5.0,1.0,0.0);
  greenKey.target.position.set(0,0,0);
  scene.add(greenKey,greenKey.target);
  for (const [x,y,z,intensity] of [[-1.3,1.0,0.8,1.4],
    [1.9,0.3,-1.1,2.0], [0,0.9,-1.0,1.4]]) {
    const light = new PointLight(0xffffff, intensity);
    light.position.set(x,y,z); scene.add(light);
  }
  camera.updateMatrixWorld();
  const project = (point) => {
    const source = Array.isArray(point) ? point :
      [point.x, point.y, point.z];
    const multiply = (m,v) => [m[0]*v[0]+m[4]*v[1]+m[8]*v[2]+m[12],
      m[1]*v[0]+m[5]*v[1]+m[9]*v[2]+m[13],
      m[2]*v[0]+m[6]*v[1]+m[10]*v[2]+m[14],
      m[3]*v[0]+m[7]*v[1]+m[11]*v[2]+m[15]];
    const clip = multiply(camera.projectionMatrix.elements,
      multiply(camera.matrixWorldInverse.elements, source));
    return [(clip[0]/clip[3]*0.5+0.5)*WIDTH,
      (0.5-clip[1]/clip[3]*0.5)*HEIGHT];
  };
  const region = (point, width=15, height=width) => {
    const [x,y] = project(point);
    return [Math.max(0,Math.min(WIDTH-width,Math.round(x-width/2))),
      Math.max(0,Math.min(HEIGHT-height,Math.round(y-height/2))),width,height];
  };
  const lightDirection = key.position.clone().normalize();
  const shadowOnBack = (position) => {
    const t = (position.z + 2.2) / lightDirection.z;
    return new Vector3(position.x - lightDirection.x*t,
      position.y - lightDirection.y*t, -2.2).toArray();
  };
  const casterShadow = shadowOnBack(caster.position);
  const noShadow = shadowOnBack(noCaster.position);
  const cutoutShadow = shadowOnBack(scene.getObjectByName(
    'alpha-cutout').position);
  const regions = {
    direct: region(casterShadow,15),
    caster: region([-1.5,1.0,-2.2],13),
    noShadow: region(noShadow,13),
    noCasterObject: region(noCaster.position,13),
    cutout: region(cutoutShadow,76,56),
    mirror: region(mirror.position,17),
    aoCorner: region([-2.2,0.4,-2.15],17),
    aoFlat: region([-1.5,1.0,-2.2],17),
    redBleed: region([-1.85,-1.6,-1.2],18),
    greenBleed: region([1.7,-1.6,-1.2],18),
    redWall: region([-2.2,0.4,-1.4],17),
    greenWall: region([2.2,0.4,-1.4],17),
  };
  return { scene, camera, regions, compressedReady, key, project, region,
    caster, noCaster, ktx };
}

export async function settle(device, count = 3) {
  for (let i = 0; i < count; i++) {
    device.pumpFrame?.();
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}
