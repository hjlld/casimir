import {
  CasimirD3D12Renderer,
  CasimirMeshletAsset,
  CasimirThreePipeline,
  BinaryFrameCommandWriter,
  ChromeUnlimitedThreeAdapter,
  DirectStorageLoader,
  SceneSyncBridge,
  validateCasimirAssetUri,
  type CasimirDeformationMotionDiagnostics,
  type CasimirPresentationBackend,
  type CasimirRendererStats,
  type ThreeCameraLike,
  type ThreeRendererLike,
  type ThreeSceneLike,
} from './index.js';

const scene: ThreeSceneLike = { children: [] };
const camera: ThreeCameraLike = {
  position: { x: 0, y: 1, z: 4 },
  matrixWorldInverse: { elements: new Float32Array(16) },
  projectionMatrix: { elements: new Float32Array(16) },
};
const canvas = document.createElement('canvas');
const renderer = new CasimirD3D12Renderer({
  canvas,
  width: 1280,
  height: 720,
  presentationContext: 'auto',
  giMode: 'auto',
});
const initPromise: Promise<CasimirD3D12Renderer> = renderer.init();
const backend: CasimirPresentationBackend = renderer.presentationBackend;
void initPromise;
void backend;
renderer.setSize(640, 360);
renderer.setRenderMode('whitebox');
renderer.setDebugView('normal');
renderer.setGiMode('custom');
renderer.registerCustomGiPass((frame) => frame.lightCount > 0);
renderer.render(scene, camera);
const stats: CasimirRendererStats = renderer.getStats();
const motionRequestId: number =
  renderer.requestDeformationMotionDiagnostics();
const motionDiagnostics =
  renderer.getDeformationMotionDiagnostics();
if (motionDiagnostics && 'checkedVertexCount' in motionDiagnostics) {
  const completed: CasimirDeformationMotionDiagnostics =
    motionDiagnostics;
  const checkedVertices: number = completed.checkedVertexCount;
  const nonzeroVertices: number =
    completed.nonzeroDeformedVertexCount;
  void checkedVertices;
  void nonzeroVertices;
}
const morphMeshCount: number = stats.morphMeshCount;
const deformedMeshCount: number = stats.deformedMeshCount;
const deformedVertexSlotCount: number =
  stats.deformedVertexSlotCount;
const deformedBlasCount: number = stats.deformedBlasCount;
const staticOffsetSrv: number =
  stats.staticDeformedVertexOffsetSrv;
const dynamicOffsetSrv: number =
  stats.dynamicDeformedVertexOffsetSrv;
const blasUpdateCount: number =
  stats.blasUpdateEnabledGeometryCount;
void motionRequestId;
void morphMeshCount;
void deformedMeshCount;
void deformedVertexSlotCount;
void deformedBlasCount;
void staticOffsetSrv;
void dynamicOffsetSrv;
void blasUpdateCount;
const statsBackend: CasimirPresentationBackend = stats.presentationBackend;
void stats;
void statsBackend;

const bridge = new SceneSyncBridge();
bridge.sync(scene, camera);
bridge.dispose();

const loader = new DirectStorageLoader(null, {
  texturesPerBatch: 32,
  maxMipsPerBatch: 256,
  buildRayTracingBlas: true,
  onProgress: (progress) => {
    const loaded: number = progress.texturesLoaded;
    void loaded;
  },
});
const uri = validateCasimirAssetUri(
  'casimir-asset://demo-pack/main.scene.json',
);
const pendingAsset: Promise<CasimirMeshletAsset> = loader.loadScene(uri);
void pendingAsset;

const writer = new BinaryFrameCommandWriter();
writer.createBlas({
  handle: 10,
  vertexBuffer: 11,
  vertexCount: 3,
  indexBuffer: 12,
  indexCount: 3,
  allowUpdate: true,
});
writer.updateBlas({
  handle: 10,
  vertexBuffer: 11,
  vertexCount: 3,
  indexBuffer: 12,
  indexCount: 3,
  geometryFlags: 0,
});

const adapter = new ChromeUnlimitedThreeAdapter();
void adapter.isNative;

const rendererLike: ThreeRendererLike = renderer;
const pipeline = new CasimirThreePipeline(rendererLike, scene, camera);
pipeline.enableHybridGI({ ao: true, bounceGI: true, reflections: true });
void pipeline.mode;

// @ts-expect-error Only the documented render modes are accepted.
renderer.setRenderMode('wireframe');
// @ts-expect-error Filesystem URIs are rejected by the public contract.
void loader.loadScene('file:///assets/scene.json');
