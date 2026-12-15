import {
  CasimirD3D12Renderer,
  CasimirDirectorStage,
  CasimirComputePass,
  CasimirHLSLMaterial,
  CasimirMeshletAsset,
  CasimirMeshletMesh,
  CasimirNodeMaterial,
  CasimirRaycaster,
  CasimirStorageBuffer,
  NativeMaterialBridge,
  CasimirOfflineExporter,
  CasimirPhysicsWorld,
  CasimirThreePipeline,
  CasimirVideoTexture,
  BinaryFrameCommandWriter,
  ChromeUnlimitedThreeAdapter,
  DirectStorageLoader,
  SceneSyncBridge,
  applyDeclarativeInstanceFlags,
  applyDeclarativeMaterialFlags,
  buildVisemeEnvelopeFromWav,
  CASIMIR_RENDER_PRESETS,
  createCasimirRenderer,
  cameraPosition,
  fresnel,
  getRuntimeHealth,
  isCasimirNativeRuntime,
  normalLocal,
  normalWorld,
  positionLocal,
  positionWorld,
  sampleVisemeWeights,
  texture2D,
  time,
  uv,
  vec4,
  validateCasimirAssetUri,
  type CasimirRendererCapabilities,
  type CasimirRendererInfo,
  type CasimirRenderConfiguration,
  type CasimirDeclarativeInstanceOptions,
  type CasimirDeclarativeMaterialOptions,
  type CreateCasimirRendererOptions,
  type HLSLUniformLayout,
  type NativeMaterialDrawDescriptor,
  type CasimirDeformationMotionDiagnostics,
  type CasimirMeshletStats,
  type CasimirRaycastHit,
  type CasimirDirectorAsset,
  type CasimirDirectorAnchor,
  type CasimirDirectorEntity,
  type CasimirDirectorExportResult,
  type CasimirDirectorTelemetry,
  type CasimirOfflineExportResult,
  type CasimirOfflineStepResult,
  type CasimirVisemeEnvelope,
  type CasimirVisemeWeights,
  type CasimirPresentationBackend,
  type CasimirRendererStats,
  type CasimirRuntimeHealth,
  type ThreeCameraLike,
  type ThreeMaterialLike,
  type ThreeObjectLike,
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
const storageBuffer = new CasimirStorageBuffer(
  new Float32Array(64),
  { itemSize: 4, vertex: true, label: 'simulation state' },
);
const computePass = new CasimirComputePass({
  hlsl: '[numthreads(1, 1, 1)] void CSMain() {}',
  entryPoint: 'CSMain',
  target: 'cs_6_6',
  workgroups: [8, 1, 1],
  constants: new Uint32Array([1, 2, 3]),
  uavs: [storageBuffer],
});
computePass.setBindings({ uavs: [storageBuffer] });
const computeQueued: boolean = renderer.compute(computePass);
const computeQueuedAsync: boolean = renderer.computeAsync(computePass, {
  workgroups: [4, 1, 1],
});
const videoTexture = new CasimirVideoTexture(
  'casimir-asset://media/screen.mp4',
  { loop: true, autoplay: true, muted: true, name: 'screen video' },
);
const videoDescriptorIndex: number = videoTexture.getDescriptorIndex();
void computeQueued;
void computeQueuedAsync;
void videoDescriptorIndex;
const initPromise: Promise<CasimirD3D12Renderer> = renderer.init();
const backend: CasimirPresentationBackend = renderer.presentationBackend;
void initPromise;
void backend;
const runtimeHealth: CasimirRuntimeHealth = renderer.getRuntimeHealth();
const unifiedRuntimeHealth: CasimirRuntimeHealth = getRuntimeHealth();
const topLevelNative: boolean | undefined = window.casimir?.isNative;
const gpuLevelNative: boolean | undefined = window.casimir?.gpu?.isNative;
void runtimeHealth.activeDxrPasses;
void unifiedRuntimeHealth.rendererErrorSeq;
void topLevelNative;
void gpuLevelNative;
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

const nativeRuntime: boolean = isCasimirNativeRuntime();
const cinematicPreset: Readonly<CasimirRenderConfiguration> =
  CASIMIR_RENDER_PRESETS.cinematic;
const appliedConfiguration: CasimirRenderConfiguration = renderer.configure({
  preset: 'cinematic',
  upscalerQuality: 'quality',
});
const currentConfiguration: CasimirRenderConfiguration =
  renderer.getConfiguration();
const rendererInfo: CasimirRendererInfo = renderer.info;
const rendererCapabilities: CasimirRendererCapabilities =
  renderer.capabilities;
renderer.autoClear = false;
renderer.clear(true, true, false);
const vectorTarget = {
  x: 0,
  y: 0,
  set(x: number, y: number) {
    this.x = x;
    this.y = y;
  },
};
const sameVectorTarget: typeof vectorTarget = renderer.getSize(vectorTarget);
const drawingBufferTarget: typeof vectorTarget =
  renderer.getDrawingBufferSize(vectorTarget);
const pixelRatio: number = renderer.getPixelRatio();
const renderedAsynchronously: Promise<unknown> =
  renderer.renderAsync(scene, camera);
renderer.setAnimationLoop((_time: number, _frame?: unknown) => {});
renderer.setAnimationLoop(null);

const materialOptions: CasimirDeclarativeMaterialOptions = {
  doubleSided: true,
  unlit: true,
};
const instanceOptions: CasimirDeclarativeInstanceOptions = {
  dynamicReceiver: true,
  selfShadow: false,
};
const declarativeMaterial: ThreeMaterialLike = {
  casimir: { ...materialOptions, ...instanceOptions },
};
const declarativeObject: ThreeObjectLike = {
  casimir: instanceOptions,
};
const materialFlags: number =
  applyDeclarativeMaterialFlags(declarativeMaterial, 0);
const instanceFlags: number = applyDeclarativeInstanceFlags(
  declarativeObject,
  declarativeMaterial,
  0,
);

const fallbackRenderer: ThreeRendererLike = {};
const factoryOptions: CreateCasimirRendererOptions<ThreeRendererLike> = {
  canvas,
  fallback: () => fallbackRenderer,
};
const createdRenderer: Promise<
  CasimirD3D12Renderer | ThreeRendererLike
> = createCasimirRenderer(factoryOptions);
void nativeRuntime;
void cinematicPreset;
void appliedConfiguration;
void currentConfiguration;
void rendererInfo;
void rendererCapabilities;
void sameVectorTarget;
void drawingBufferTarget;
void pixelRatio;
void renderedAsynchronously;
void materialFlags;
void instanceFlags;
void createdRenderer;

const bridge = new SceneSyncBridge();
const syncFrame = bridge.sync(scene, camera);
const syncedMeshlets: readonly (CasimirMeshletAsset | CasimirMeshletMesh)[] =
  syncFrame.meshletAssets;
const primaryMeshlet: CasimirMeshletAsset | CasimirMeshletMesh | null =
  syncFrame.meshletAsset;
void syncedMeshlets;
void primaryMeshlet;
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
const meshlet = new CasimirMeshletMesh({
  meshletCount: 12,
  triangleCount: 640,
  position: { x: 1, y: 2, z: 3 },
  lodErrorThreshold: 0.5,
});
meshlet.add(new CasimirMeshletMesh());
meshlet.updateMatrix();
meshlet.updateMatrixWorld(true);
const meshletStats: CasimirMeshletStats = meshlet.getMeshletStats();
const pendingMeshlet: Promise<CasimirMeshletMesh> = loader.loadMeshlet(uri, {
  name: 'native meshlet',
  position: { x: 1 },
  rotation: { y: 0.5 },
  scale: { x: 2, y: 2, z: 2 },
  lodErrorThreshold: 0.75,
  frustumCulled: true,
  hiZCulling: true,
});
void pendingAsset;
void meshletStats;
void pendingMeshlet;

const raycaster = new CasimirRaycaster(
  { x: 0, y: 1, z: 4 },
  { x: 0, y: 0, z: -1 },
  0.1,
  100,
);
const raycasterHits: CasimirRaycastHit[] = raycaster.intersectObject(
  { isMesh: true },
  true,
);
const batchHits: CasimirRaycastHit[][] = raycaster.raycastBatch([
  {
    origin: { x: 0, y: 1, z: 4 },
    direction: { x: 0, y: 0, z: -1 },
    near: 0.1,
    far: 100,
  },
]);
void raycasterHits;
void batchHits;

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

const physics = new CasimirPhysicsWorld({
  maxBodies: 1024,
  maxRays: 256,
  maxContactEvents: 1024,
  gravity: [0, -9.81, 0],
});
raycaster.setPhysicsWorld(physics);
const physicsNative: boolean = physics.isNative;
const physicsBodyCount: number = physics.bodyCount;
void physicsNative;
void physicsBodyCount;
const director = new CasimirDirectorStage({
  renderer,
  scene,
  camera,
  physicsWorld: physics,
  gravity: [0, -9.81, 0],
});
const directorAssets: CasimirDirectorAsset[] = director.listAssets();
const directorAnchors: CasimirDirectorAnchor[] = director.queryAnchors({
  tag: 'standard',
  near: [0, 1, 0],
  limit: 8,
});
const directorEntity: CasimirDirectorEntity = director.spawnEntity({
  assetId: 'character_actor',
  anchorId: 'center_stage',
  offset: [0, 0, 0],
});
director.setAnimPose(directorEntity.entityId, {
  action: 'walk',
  expression: 'focused',
  walkTo: [1, 0, 0],
  speed: 1,
});
director.setAnimPose(directorEntity.entityId, {
  action: 'talk',
  additive: true,
});
director.setLookAt(directorEntity.entityId, 'camera', { weight: 1 });
director.setCameraShot({
  preset: 'dolly',
  targetEntityId: directorEntity.entityId,
  dollyEnd: [5, 3, 5],
  durationSec: 3,
});
const directorTelemetry: CasimirDirectorTelemetry =
  director.getTelemetry();
const directorHash: string = director.computeStateHash();
const directorExport: Promise<
  CasimirDirectorExportResult | { unsupported: true }
> = director.renderOffscreen({
  outputPath: 'casimir-asset://exports/director.mp4',
  totalFrames: 180,
  fps: 60,
  width: 1920,
  height: 1080,
});
void directorAssets;
void directorAnchors;
void directorTelemetry;
void directorHash;
void directorExport;
const offlineExporter = new CasimirOfflineExporter(renderer, scene, camera, {
  width: 1920,
  height: 1080,
  fps: 60,
  codec: 'hevc10',
  warmupFrames: 12,
  outputPath: 'casimir-asset://exports/test.mp4',
  physicsWorld: physics,
  audioTracks: [
    {
      uri: 'casimir-asset://exports/voice.wav',
      startSec: 0.25,
      volume: 1,
    },
    {
      uri: 'casimir-asset://exports/bgm.mp3',
      volume: 0.35,
      loop: true,
    },
  ],
  onStep: (context) => {
    const deterministicTime: number = context.timeSec;
    const deterministicDt: number = context.dt;
    void deterministicTime;
    void deterministicDt;
  },
});
const offlineStep: CasimirOfflineStepResult =
  offlineExporter.stepFrame(1 / 60);
void offlineStep.physicsStepMs;
const offlineRange: Promise<CasimirOfflineExportResult> =
  offlineExporter.renderRange({
    totalFrames: 180,
    onProgress: (progress) => {
      const completed: number = progress.completedFrames;
      void completed;
    },
  });
void offlineRange;
const visemeEnvelope: CasimirVisemeEnvelope =
  buildVisemeEnvelopeFromWav(new ArrayBuffer(0), { fps: 60 });
const visemePose: CasimirVisemeWeights =
  sampleVisemeWeights(visemeEnvelope, 1 / 60);
void visemePose.jawOpen;
const physicsCapacity: number = physics.maxBodies;
const rayScratchCapacity: number = physics.raycastScratch.origins.length;
void physicsCapacity;
void rayScratchCapacity;
const physicsMesh = {
  position: { x: 0, y: 0, z: 0 },
  quaternion: { x: 0, y: 0, z: 0, w: 1 },
  matrixWorld: { elements: new Float32Array(16) },
  updateMatrixWorld() {},
};
const physicsBody = physics.addBody({
  shapeType: 'box',
  motionType: 'dynamic',
  halfExtents: [0.5, 0.5, 0.5],
  position: [0, 2, 0],
  rotation: [0, 0, 0, 1],
}, physicsMesh);
if (!physicsBody) throw new Error('native body unavailable');
physics.applyImpulse(physicsBody, [1, 0, 0]);
physics.applyForce(physicsBody, [0, 1, 0]);
const physicsShape = physics.createShape({
  shapeType: 'sphere',
  radius: 0.25,
});
physics.destroyShape(physicsShape);
const rayOrigins = new Float32Array([0, 3, 0]);
const rayDirections = new Float32Array([0, -1, 0]);
const rayDistances = new Float32Array([5]);
const rayHits: number = physics.raycastBatch(
  rayOrigins,
  rayDirections,
  rayDistances,
);
void rayHits;
const physicsHit = physics.shapeCast({
  shapeType: 'sphere',
  radius: 0.25,
  position: [0, 3, 0],
  direction: [0, -5, 0],
});
void physicsHit;
physics.drainContactEvents();
const hinge = physics.addConstraint({
  type: 1,
  bodyA: 0,
  bodyB: physicsBody,
  pointA: [0, 2, 0],
  pointB: [0, 2, 0],
  axis: [0, 0, 1],
});
physics.removeConstraint(hinge);
const character = physics.createCharacter({
  radius: 0.3,
  halfHeight: 0.45,
  position: [0, 0.1, 0],
  stepUpHeight: 0.35,
}, physicsMesh);
physics.updateCharacter(character, 1 / 60, [1, 0, 0]);
physics.destroyCharacter(character);
physics.step(1 / 60);
const activeTransforms: number = physics.syncTransforms();
void activeTransforms;
physics.dispose();

const rendererLike: ThreeRendererLike = renderer;
const pipeline = new CasimirThreePipeline(rendererLike, scene, camera);
pipeline.enableHybridGI({ ao: true, bounceGI: true, reflections: true });
void pipeline.mode;

// @ts-expect-error Only the documented render modes are accepted.
renderer.setRenderMode('wireframe');
// @ts-expect-error Filesystem URIs are rejected by the public contract.
void loader.loadScene('file:///assets/scene.json');

const nodeMaterial = new CasimirNodeMaterial({
  color: [0.8, 0.3, 0.1],
  roughnessNode: time().mul(0.1),
  normalNode: normalWorld(),
  colorNode: texture2D(1, uv()).mix(
    vec4(0, 0, 0, 1),
    fresnel(4, normalWorld(), positionWorld().normalize()),
  ),
  positionNode: normalLocal().mul(0.01),
});
const nodeProgram = nodeMaterial.compileHLSL();
const nodeUniforms: HLSLUniformLayout = nodeProgram.uniformLayout;
const wgslProgram = nodeMaterial.compileWGSL();
void nodeUniforms;
void wgslProgram.fragmentWGSL;
const hlslMaterial = new CasimirHLSLMaterial({
  fragmentHLSL: 'float4 PSMain(CasimirPSInput input) : SV_Target0 { return float4(1.0, 1.0, 1.0, 1.0); }',
  uniforms: {
    tint: [0.2, 0.4, 0.8, 1],
    exposure: { type: 'float', value: 1 },
  },
  textures: { albedo: null },
});
hlslMaterial.setUniform('exposure', 2);
const hlslLayout = hlslMaterial.buildUniformLayout();
void hlslLayout.bytes;
void cameraPosition().xyz;
void positionLocal().xyz;
declare const nativeMaterialDraw: NativeMaterialDrawDescriptor;
void nativeMaterialDraw.cbvHandles;
void NativeMaterialBridge;

// @ts-expect-error Uniform declarations are restricted to HLSL primitive types.
new CasimirHLSLMaterial({ uniforms: { invalid: { type: 'sampler', value: 0 } } });
// @ts-expect-error Camera helpers return TSL values, not raw numbers.
const invalidCameraNode: number = cameraPosition();
void invalidCameraNode;
