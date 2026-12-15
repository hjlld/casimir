// @casimir-gpu/three — native DirectX 12 bridge for structural Three.js scenes.
export {
  CasimirThreeAdapter,
  CasimirThreePipeline,
  ChromeUnlimitedThreeAdapter,
} from './compat_pipeline.mjs';
export {
  SceneSyncBridge,
  isCustomMaterialForGbuffer,
  validateCasimirAssetUri,
} from './scene_sync_bridge.mjs';
export * from './meshlet/index.mjs';
export * from './raytracing/index.mjs';
export * from './compute/index.mjs';
export * from './video/index.mjs';
export { DirectStorageLoader } from './direct_storage_loader.mjs';
export { BinaryFrameCommandWriter } from './binary_frame_writer.mjs';
export {
  CasimirD3D12Renderer,
  CasimirD3D12Renderer as CasimirRenderer,
  createCasimirRenderer,
} from './casimir_d3d12_renderer.mjs';
export { isCasimirNativeRuntime } from './renderer/three_parity.mjs';
export { CASIMIR_RENDER_PRESETS } from './renderer/declarative_config.mjs';
export {
  applyDeclarativeInstanceFlags,
  applyDeclarativeMaterialFlags,
} from './sync/material_declarative.mjs';
export { CustomShaderBridge } from './custom_shader_bridge.mjs';
export {
  CasimirHLSLMaterial,
  CasimirNodeMaterial,
  NativeMaterialBridge,
} from './materials/index.mjs';
export * from './tsl/index.mjs';
export { CasimirPMREMGenerator } from './pmrem_generator.mjs';
export {
  SHADER_TRANSPILER_SECURITY,
  ShaderTranspilerBridge,
  createShaderTranspilerBridge,
  extractThreeShaderProgram,
  normalizeShaderSecurityOptions,
} from './shader_transpiler_bridge.mjs';
export {
  PMREM_HLSL,
  PMREM_CUBE_FACE_COUNT,
  PMREM_ROUGHNESS_LODS,
  createPmremDispatchPlan,
} from './passes/pmrem_compute_pass.mjs';
export {
  installThreeHijack,
  ThreeHijackController,
  THREE_HIJACK_CAPTURE_CHANNELS,
  THREE_HIJACK_MODES,
} from './three_hijack_runtime.mjs';
export {
  ThreeDialectExtractor,
  classifyThreeSupport,
  extractMaterialTextures,
  extractThreeCamera,
  extractThreeLight,
  extractThreeMaterial,
  extractThreeObject,
  materialFamily,
  parseThreeRevision,
  WEBGL_MIN_REVISION,
  WEBGPU_MIN_REVISION,
} from './three_dialect_extractor.mjs';
export {
  CasimirFpsWatchdog,
  PROFILE_CONFIG,
  RENDER_PROFILE,
  THREE_BUILTIN_MATERIALS,
  THREE_CAMERA_TYPES,
  THREE_LIGHT_TYPES,
  THREE_NODE_MATERIALS,
  THREE_POST_PASS_TYPES,
  THREE_RENDER_OBJECTS,
  THREE_TONE_MAPPING,
  createReversedZOrthographicProjection,
  getThreeParityManifest,
} from './three_parity.mjs';
export {
  CasimirEffectComposer,
  EffectComposer,
  FXAAPass,
  OutputPass,
  RenderPass,
  SMAAPass,
  UnrealBloomPass,
} from './post_processing.mjs';
export {
  getRuntimeHealth,
  publishRuntimeHealth,
} from '../sdk/index.mjs';
export {
  GBUFFER_FEATURE,
  EXT_FLAG,
  INSTANCE_FLAG,
  MATERIAL_FLAG,
  encodeGBufferFeatureFlags,
} from './material_flags.mjs';
export { CasimirPhysicsWorld } from './physics_bridge.mjs';
export { CasimirGpuParticleSystem } from './gpu_particle_system.mjs';
export { CasimirOfflineExporter } from './offline_exporter.mjs';
export {
  buildVisemeEnvelopeFromWav,
  sampleVisemeWeights,
} from './audio_lipsync.mjs';
export {
  CasimirDirectorStage,
} from './director_stage.mjs';
