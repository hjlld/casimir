export const EXPECTED_PASSES = Object.freeze([
  'GBuffer',
  'Opaque',
  'Transparent',
  'DXRShadow',
  'DXRReflection',
  'RTAO',
  'ReSTIRDI',
  'ReSTIRGI',
  'ATrousDenoise',
  'PathTracing',
  'DLSS',
  'FSR3',
  'MetalFX',
  'TAA',
  'FXAA',
  'AutoExposure',
  'Bloom',
  'DepthOfField',
  'MotionBlur',
  'ToneMapping',
  'HLSLPost',
  'ComputePass',
  'RayTracingPass',
]);

export const LEGACY_PASS_ALIASES = Object.freeze({
  Skinning: 'ComputePass',
  'BLAS/TLAS Update': 'RayTracingPass',
  MeshGBuffer: 'GBuffer',
  LightCluster: 'ComputePass',
  Lighting3A: 'Opaque',
  ReSTIR: 'ReSTIRDI',
  DenoiseComposite: 'ATrousDenoise',
  Upscaler: 'DLSS',
  PostAgX: 'ToneMapping',
});

const EXACT_V2 = new Map(EXPECTED_PASSES.map((name) => [name.toLowerCase(), name]));

export function normalizeName(name) {
  return String(name || '').toLowerCase().replace(/[\s_.:/-]+/g, '');
}

export function canonicalPassName(name) {
  const original = String(name || '').trim();
  const exact = EXACT_V2.get(original.toLowerCase());
  if (exact) return exact;
  const normalized = normalizeName(original);
  if (!normalized) return null;
  if (normalized.includes('directstats')) return 'DirectStatsProbe';
  if (normalized.includes('skinning') || normalized.includes('lightcluster')) return 'ComputePass';
  if (normalized.includes('blastlas') || normalized.includes('accelerationstructure')) {
    return 'RayTracingPass';
  }
  if (normalized.includes('dxrshadow') || normalized.includes('rayqueryshadow')) {
    return 'DXRShadow';
  }
  if (normalized.includes('dxrreflection') || normalized.includes('rayqueryreflection')) {
    return 'DXRReflection';
  }
  if (normalized.includes('rtao') || normalized.includes('rayqueryao')) return 'RTAO';
  if (normalized.includes('restirdi')) return 'ReSTIRDI';
  if (normalized.includes('restirgi')) return 'ReSTIRGI';
  if (normalized.includes('restir')) return 'ReSTIRDI';
  if (normalized.includes('atrous') || normalized.includes('denoise')) return 'ATrousDenoise';
  if (normalized.includes('pathtrac')) return 'PathTracing';
  if (normalized.includes('metal')) return 'MetalFX';
  if (normalized.includes('dlss')) return 'DLSS';
  if (normalized.includes('fsr')) return 'FSR3';
  if (normalized.includes('taa')) return 'TAA';
  if (normalized.includes('fxaa')) return 'FXAA';
  if (normalized.includes('autoexposure')) return 'AutoExposure';
  if (normalized.includes('depthoffield') || normalized.includes('dof')) return 'DepthOfField';
  if (normalized.includes('motionblur')) return 'MotionBlur';
  if (normalized.includes('tonemapping') || normalized.includes('postagx')) return 'ToneMapping';
  if (normalized.includes('bloom')) return 'Bloom';
  if (normalized.includes('hlslpost')) return 'HLSLPost';
  if (normalized.includes('meshgbuffer') || normalized === 'gbuffer') return 'GBuffer';
  if (normalized.includes('opaque') || normalized.includes('lighting3a')) return 'Opaque';
  if (normalized.includes('transparent')) return 'Transparent';
  if (normalized.includes('raytracing')) return 'RayTracingPass';
  if (normalized.includes('compute')) return 'ComputePass';
  if (normalized.includes('upscal')) return 'DLSS';
  return null;
}

export function isExpectedPass(name) {
  return EXPECTED_PASSES.includes(canonicalPassName(name));
}
