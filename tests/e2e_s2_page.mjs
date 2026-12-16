import {
  AmbientLight, BufferGeometry, ComputePass, DataTexture, DirectionalLight, Float32BufferAttribute,
  HLSLMaterial, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, NativeRenderer,
  PerspectiveCamera, PlaneGeometry, PointLight, Scene, StorageBuffer, Vector3,
  ClampToEdgeWrapping, LinearFilter, RGBAFormat, UnsignedByteType,
} from '@casimir-gpu/three';
import { BufferUsage, TextureUsage } from '@casimir-gpu/gpu';

const frames = (count) => new Promise((resolve) => {
  const step = () => --count <= 0 ? resolve() : requestAnimationFrame(step);
  requestAnimationFrame(step);
});
const assert = (value, message) => { if (!value) throw new Error(message); };
window.__s2Result = { running: true };
let activeRenderer = null;

try {
  const canvas = document.getElementById('c');
  const renderer = new NativeRenderer({ canvas, width: 640, height: 480, pixelRatio: 1, clearColor: 0x0c1626 });
  activeRenderer = renderer;
  const { device } = renderer;
  assert(device.isNative && renderer.isNative, 'native device unavailable');
  await renderer.ready();

  const initialPositions = new Float32Array([
    -0.32, -0.60, 0, 1, 0.32, -0.60, 0, 1, 0, 0.05, 0, 1,
  ]);
  const commonUsage = BufferUsage.STORAGE | BufferUsage.COPY_DST | BufferUsage.COPY_SRC;
  const basePositions = new StorageBuffer(initialPositions, { device, stride: 16, itemSize: 4, usage: commonUsage, label: 'base positions' });
  const deformedPositions = new StorageBuffer(new Float32Array(initialPositions.length), {
    device, stride: 16, itemSize: 4, usage: commonUsage | BufferUsage.VERTEX, label: 'deformed positions' });
  basePositions.ensure(device); deformedPositions.ensure(device);
  const updateSource = `
    cbuffer Update : register(b0) { uint sourceIndex; uint outputIndex; };
    [numthreads(4,1,1)] void UpdatePositions(uint id : SV_DispatchThreadID) {
      if (id >= 3u) return;
      StructuredBuffer<float4> source = ResourceDescriptorHeap[sourceIndex];
      RWStructuredBuffer<float4> output = ResourceDescriptorHeap[outputIndex];
      output[id] = source[id] + float4(0.0f, 0.25f, 0.0f, 0.0f);
    }`;
  const update = new ComputePass({ name: 'AsyncPositionUpdate', hlslSource: updateSource,
    entryPoint: 'UpdatePositions', asyncCompute: true, workgroups: [1, 1, 1],
    pushConstants: [basePositions.srvIndex, deformedPositions.uavIndex] });
  await update.compile(device, renderer.cache);
  renderer.renderGraph.insertPassBefore('OpaqueForwardPass', update);
  renderer.renderGraph.setPassDependencies('OpaqueForwardPass', ['AsyncPositionUpdate']);

  const scene = new Scene();
  scene.add(new AmbientLight(0x40495a, 0.7));
  const sun = new DirectionalLight(0xfff1d8, 3.0); sun.position.set(-2, 3, 4); sun.target.position.set(0, 0, 0);
  scene.add(sun, sun.target);
  const point = new PointLight(0x6ba7ff, 8, 8, 2); point.position.set(1.5, 1.5, 1.5); scene.add(point);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', deformedPositions.asBufferAttribute(4, 0, 16));
  geometry.setAttribute('normal', new Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1], 3));
  geometry.setIndex([0, 1, 2]);
  const physical = new Mesh(geometry, new MeshStandardMaterial({ color: 0xe55a27, roughness: 0.48, metalness: 0.08 }));
  physical.position.set(0.35, 0, 0); scene.add(physical);

  const instances = new InstancedMesh(new PlaneGeometry(0.55, 0.55), new MeshStandardMaterial({
    color: 0x4d8ecf, roughness: 0.35, metalness: 0.2,
  }), 2);
  const matrix = new Matrix4();
  instances.setMatrixAt(0, matrix.clone().makeTranslation(-0.25, -0.1, -0.2));
  instances.setMatrixAt(1, matrix.clone().makeTranslation(0.9, -0.15, -0.1));
  scene.add(instances);

  const texture = new DataTexture(new Uint8Array([51,204,102,255, 51,204,102,255, 51,204,102,255, 51,204,102,255]),
    2, 2, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping; texture.magFilter = texture.minFilter = LinearFilter;
  const custom = new HLSLMaterial({
    name: 'GeneratedColorTile', defines: { CUSTOM_TAG: 7 },
    vertexSource: `
      cbuffer Custom : register(b0) { float4 tint; uint textureIndex; float4x4 mvp; };
      struct Input { float3 position : POSITION; float2 uv : TEXCOORD0; };
      float4 VSMain(Input input) : SV_POSITION { return float4(input.position.xy, 0.35f, 1.0f); }`,
    fragmentSource: `
      cbuffer Custom : register(b0) { float4 tint; uint textureIndex; float4x4 mvp; };
      float4 PSMain() : SV_TARGET {
        Texture2D<float4> color = ResourceDescriptorHeap[NonUniformResourceIndex(textureIndex)];
        return tint * color.Load(int3(1, 1, 0));
      }`,
    uniforms: { tint: [0.35, 1, 0.55, 1], textureIndex: texture, mvp: new Matrix4().toArray() },
  });
  custom.depthTest = false; custom.depthWrite = false; custom.side = 2;
  const leftGeometry = new BufferGeometry();
  leftGeometry.setAttribute('position', new Float32BufferAttribute([-0.88,-0.72,0, -0.38,-0.72,0, -0.63,-0.20,0], 3));
  leftGeometry.setAttribute('normal', new Float32BufferAttribute([0,0,1,0,0,1,0,0,1], 3));
  leftGeometry.setAttribute('uv', new Float32BufferAttribute([0,0,1,0,.5,1], 2));
  leftGeometry.setIndex([0, 1, 2]);
  const customMesh = new Mesh(leftGeometry, custom); scene.add(customMesh);

  const camera = new PerspectiveCamera(52, 640 / 480, 0.1, 50);
  camera.position.set(0, 0, 3); camera.lookAt(new Vector3(0, 0, 0));
  await renderer.ready(scene);
  let renderError = null;
  const renderOnce = () => {
    try { renderer.render(scene, camera); } catch (error) { renderError ||= String(error?.stack || error); }
  };
  for (let frame = 0; frame < 3; frame++) {
    renderOnce();
    await frames(1);
  }
  const raw = await deformedPositions.readbackAsync();
  const values = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const expected = [[-0.32,-0.35], [0.32,-0.35], [0,0.30]];
  let mismatches = 0;
  for (let i = 0; i < expected.length; i++) for (let c = 0; c < 2; c++) {
    if (Math.abs(values[i * 4 + c] - expected[i][c]) > 1e-5) mismatches++;
  }
  const draw = () => {
    renderOnce();
    requestAnimationFrame(draw);
  };
  draw();
  await frames(4);
  const inspection = renderer.renderGraph.inspect();
  const passNames = inspection.lastRecorded.map((pass) => pass.name);
  const graphPasses = passNames.includes('AsyncPositionUpdate') && passNames.includes('OpaqueForwardPass') &&
    passNames.includes('TransparentForwardPass') && passNames.includes('CompositePass');
  const asyncPass = inspection.lastRecorded.find((pass) => pass.name === 'AsyncPositionUpdate');
  const fenceValue = asyncPass?.fenceValue ?? 0;
  const timings = inspection.timings;
  const lastError = device.getLastError();
  window.__s2Result = { running: false,
    pass: mismatches === 0 && graphPasses && asyncPass?.asyncCompute === true && fenceValue >= 3 && !renderError && lastError.seq === 0,
    storage: { mismatches, values: Array.from(values) },
    graph: { passNames, graphPasses, asyncCompute: asyncPass?.asyncCompute === true, fenceValue, timings },
    renderer: { backend: renderer.backend, renderCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles, frames: renderer.info.render.frame },
    lastError, renderError,
    handles: { basePositions: basePositions.buffer?.handle, deformedPositions: deformedPositions.buffer?.handle, frame: renderer._frameTarget?.handle },
  };
} catch (error) {
  window.__s2Result = { running: false, pass: false, error: String(error?.stack || error),
    shaderDiagnostic: error?.diagnostic ?? activeRenderer?.device.getLastShaderDiag?.() ?? null };
}
