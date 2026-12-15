// Declarative pipeline configuration and preset resolution for CasimirD3D12Renderer.

export const CASIMIR_RENDER_PRESETS = Object.freeze({
  cinematic: Object.freeze({
    renderMode: 'pbr',
    gi: 'auto',
    upscaler: 'auto',
    upscalerQuality: 'quality',
    frameGen: 'off',
    renderProfile: 'A',
    bloom: Object.freeze({ enabled: true, strength: 0.08, threshold: 1.0, radius: 1.0 }),
  }),
  balanced: Object.freeze({
    renderMode: 'pbr',
    gi: 'auto',
    upscaler: 'auto',
    upscalerQuality: 'balanced',
    frameGen: 'off',
    renderProfile: 'B',
    bloom: Object.freeze({ enabled: true, strength: 0.06, threshold: 1.1, radius: 0.9 }),
  }),
  performance: Object.freeze({
    renderMode: 'pbr',
    gi: 'off',
    upscaler: 'auto',
    upscalerQuality: 'performance',
    frameGen: 'auto',
    renderProfile: 'C',
    bloom: Object.freeze({ enabled: false }),
  }),
  pathtrace: Object.freeze({
    renderMode: 'pbr',
    gi: 'pathtrace',
    upscaler: 'dlss_rr',
    upscalerQuality: 'quality',
    frameGen: 'off',
    renderProfile: 'A',
  }),
  native: Object.freeze({
    renderMode: 'pbr',
    gi: 'off',
    upscaler: 'off',
    upscalerQuality: 'native',
    frameGen: 'off',
    renderProfile: 'A',
  }),
});

function shallowEqual(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

/**
 * Applies a declarative configuration patch (with optional named preset) onto a
 * CasimirD3D12Renderer while avoiding redundant state updates that would reset
 * temporal accumulation history unnecessarily.
 */
export function applyRendererConfiguration(renderer, config = {}) {
  if (!renderer || !config || typeof config !== 'object') {
    return renderer?._lastDeclaredConfig ?? {};
  }
  const presetName = typeof config.preset === 'string'
    ? config.preset.toLowerCase()
    : null;
  const presetBase = presetName && Object.hasOwn(CASIMIR_RENDER_PRESETS, presetName)
    ? CASIMIR_RENDER_PRESETS[presetName]
    : null;
  const merged = presetBase ? { ...presetBase, ...config } : { ...config };
  const prev = renderer._lastDeclaredConfig ?? {};
  const applied = { ...prev };

  if (merged.renderMode !== undefined && merged.renderMode !== prev.renderMode) {
    renderer.setRenderMode?.(merged.renderMode);
    applied.renderMode = merged.renderMode;
  }
  if (merged.debugView !== undefined && merged.debugView !== prev.debugView) {
    renderer.setDebugView?.(merged.debugView);
    applied.debugView = merged.debugView;
  }
  if (merged.gi !== undefined && merged.gi !== prev.gi) {
    renderer.setGiMode?.(merged.gi);
    applied.gi = merged.gi;
  }
  if (merged.upscaler !== undefined || merged.upscalerQuality !== undefined) {
    const nextUpscaler = merged.upscaler ?? prev.upscaler ?? 'auto';
    const nextQuality = merged.upscalerQuality ?? prev.upscalerQuality ?? 'auto';
    if (nextUpscaler !== prev.upscaler || nextQuality !== prev.upscalerQuality) {
      renderer.setUpscaler?.(nextUpscaler, nextQuality);
      applied.upscaler = nextUpscaler;
      applied.upscalerQuality = nextQuality;
    }
  }
  if (merged.frameGen !== undefined && merged.frameGen !== prev.frameGen) {
    renderer.setFrameGeneration?.(merged.frameGen);
    applied.frameGen = merged.frameGen;
  }
  if (merged.renderProfile !== undefined && merged.renderProfile !== prev.renderProfile) {
    renderer.setRenderProfile?.(merged.renderProfile, 'configure');
    applied.renderProfile = merged.renderProfile;
  }
  if (Number.isFinite(Number(merged.toneMapping))) {
    renderer.toneMapping = Number(merged.toneMapping);
    applied.toneMapping = renderer.toneMapping;
  }
  if (Number.isFinite(Number(merged.toneMappingExposure))) {
    renderer.toneMappingExposure = Number(merged.toneMappingExposure);
    applied.toneMappingExposure = renderer.toneMappingExposure;
  }
  if (merged.outputColorSpace === 'srgb' || merged.outputColorSpace === 'srgb-linear') {
    renderer.outputColorSpace = merged.outputColorSpace;
    applied.outputColorSpace = merged.outputColorSpace;
  }
  if (merged.bloom && typeof merged.bloom === 'object' &&
      !shallowEqual(merged.bloom, prev.bloom)) {
    renderer.setBloom?.(merged.bloom);
    applied.bloom = { ...merged.bloom };
  }
  if (merged.postProcess && typeof merged.postProcess === 'object' &&
      !shallowEqual(merged.postProcess, prev.postProcess)) {
    renderer.setPostProcess?.(merged.postProcess);
    applied.postProcess = { ...merged.postProcess };
  }
  if (merged.colorGrading && typeof merged.colorGrading === 'object' &&
      !shallowEqual(merged.colorGrading, prev.colorGrading)) {
    renderer.setColorGrading?.(merged.colorGrading);
    applied.colorGrading = { ...merged.colorGrading };
  }
  if (merged.atmosphere && typeof merged.atmosphere === 'object' &&
      !shallowEqual(merged.atmosphere, prev.atmosphere)) {
    renderer.setAtmosphere?.(merged.atmosphere);
    applied.atmosphere = { ...merged.atmosphere };
  }
  if (presetName) {
    applied.preset = presetName;
  }

  renderer._lastDeclaredConfig = applied;
  return { ...applied };
}
