import {
  BoxGeometry, Camera, Color, ComputePass, DataTexture, Group, HLSLMaterial, InstancedMesh,
  Matrix4, Mesh, MeshStandardMaterial, NativeRenderer, PerspectiveCamera, PlaneGeometry,
  Quaternion, RenderGraph, Scene, StorageBuffer, Vector3,
} from '@casimir-gpu/three';
import DirectAssetLoader from '@casimir-gpu/three/addons/loaders/DirectAssetLoader';
import GLTFLoader from '@casimir-gpu/three/addons/loaders/GLTFLoader';
import KTX2Loader from '@casimir-gpu/three/addons/loaders/KTX2Loader';
import { DXRShadowPass } from '@casimir-gpu/three/addons/passes/DXRShadowPass';
import { DXRReflectionPass } from '@casimir-gpu/three/addons/passes/DXRReflectionPass';
import { RTAOPass } from '@casimir-gpu/three/addons/passes/RTAOPass';
import { ReSTIRDIPass } from '@casimir-gpu/three/addons/passes/ReSTIRDIPass';
import { ReSTIRGIPass } from '@casimir-gpu/three/addons/passes/ReSTIRGIPass';
import { ATrousDenoisePass } from '@casimir-gpu/three/addons/passes/ATrousDenoisePass';
import { PathTracingPass } from '@casimir-gpu/three/addons/passes/PathTracingPass';

const scene = new Scene();
const group = new Group();
const geometry = new PlaneGeometry(2, 2);
const material = new MeshStandardMaterial({ color: 0x336699, roughness: 0.4 });
const mesh = new Mesh(geometry, material);
const instances = new InstancedMesh(new BoxGeometry(), material, 4);
instances.setMatrixAt(0, new Matrix4());
group.add(mesh, instances); scene.add(group);
const camera: Camera = new PerspectiveCamera(60, 4 / 3, 0.1, 100);
const bytes = new StorageBuffer(256, { stride: 16, itemSize: 4 });
const attribute = bytes.asBufferAttribute();
attribute.gpuBuffer = bytes;
const texture = new DataTexture(new Uint8Array(4), 1, 1);
const custom = new HLSLMaterial({
  vertexSource: 'float4 VSMain(float3 p : POSITION) : SV_POSITION { return float4(p, 1); }',
  fragmentSource: 'float4 PSMain() : SV_TARGET { return 1; }',
  uniforms: { color: new Color(1, 0, 0), model: new Matrix4(), tint: new Vector3(1, 1, 1), map: texture, positions: bytes },
});
const renderer = new NativeRenderer({ width: 640, height: 480, clearColor: 0x102030 });
void renderer.ready(scene).then(() => renderer.render(scene, camera));
const graph: RenderGraph = renderer.renderGraph;
const compute = new ComputePass({ hlslSource: '[numthreads(8,1,1)] void CSMain() {}', asyncCompute: true });
graph.insertPassBefore('OpaqueForwardPass', compute);
graph.setPassDependencies('OpaqueForwardPass', ['ComputePass']);
const summary: readonly string[] = graph.inspect().passes.map((pass) => pass.name);
void [summary, custom, material, mesh, Quaternion];

const directLoader = new DirectAssetLoader(renderer.device);
const ktx2Loader = new KTX2Loader(renderer.device);
const gltfLoader = new GLTFLoader({ device: renderer.device, ktx2Loader, useMeshlets: true });
void [directLoader, gltfLoader, ktx2Loader];
const shadowPass = new DXRShadowPass({ mode: 'rtpso', lightRadius: 0.02 });
const passes = [
  shadowPass, new DXRReflectionPass(), new RTAOPass(),
  new ReSTIRDIPass(), new ReSTIRGIPass(),
  new ATrousDenoisePass({ shadowPass }), new PathTracingPass(),
];
for (const pass of passes) graph.addPass(pass);
void renderer.setJitter(0.25, -0.25).clearJitter();
