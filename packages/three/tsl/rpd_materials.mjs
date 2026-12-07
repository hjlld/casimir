import {
  attribute,
  bindlessTexture,
  discardIf,
  dot,
  float,
  hlslFn,
  int,
  mix,
  normalize,
  rayQueryReflect,
  saturate,
  select,
  uint,
  vec2,
  vec3,
  vec4,
  waveActiveSum,
} from './hlsl_node_builder.mjs';
import { local, output, stage } from './hlsl_node_builder.mjs';

export const RPD_INPUT_FIELDS = Object.freeze([
  { name: 'position', type: 'vec4', semantic: 'SV_Position' },
  { name: 'worldPosition', type: 'vec3', semantic: 'TEXCOORD0' },
  { name: 'worldNormal', type: 'vec3', semantic: 'TEXCOORD1' },
  { name: 'worldTangent', type: 'vec4', semantic: 'TEXCOORD2' },
  { name: 'uv0', type: 'vec2', semantic: 'TEXCOORD3' },
  { name: 'motionVector', type: 'vec2', semantic: 'TEXCOORD4' },
  { name: 'materialIndex', type: 'uint', semantic: 'TEXCOORD5' },
  { name: 'meshletId', type: 'uint', semantic: 'TEXCOORD6' },
]);

const G_BUFFER_OUTPUTS = Object.freeze([
  { name: 'rt0', type: 'vec4', semantic: 'SV_Target0' },
  { name: 'rt1', type: 'vec4', semantic: 'SV_Target1' },
  { name: 'rt2', type: 'vec4', semantic: 'SV_Target2' },
  { name: 'rt3', type: 'vec4', semantic: 'SV_Target3' },
]);

function materialTableSrv() {
  return hlslFn(
    `uint CasimirMaterialTableSrv() {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  return frame.Load(292);
}`,
    [],
    'uint',
    { name: 'CasimirMaterialTableSrv', wgslFallback: uint(0) },
  );
}

function loadMaterialGroup(group, fallback) {
  const name = `CasimirLoadMaterialGroup${group}`;
  return (tableSrv, materialIndex) => hlslFn(
    `float4 ${name}(uint tableSrv, uint materialIndex) {
  ByteAddressBuffer table = ResourceDescriptorHeap[NonUniformResourceIndex(tableSrv)];
  return asfloat(table.Load4(materialIndex * 64 + ${group * 16}));
}`,
    [tableSrv, materialIndex],
    'vec4',
    { name, wgslFallback: vec4(...fallback) },
  );
}

const loadMaterial0 = loadMaterialGroup(0, [1, 1, 1, 1]);
const loadMaterial1 = loadMaterialGroup(1, [0, 0, 0, 1]);
const loadMaterial2 = loadMaterialGroup(2, [1, 1, 0.5, 0]);

function loadMaterialSrv(slot) {
  const name = `CasimirLoadMaterialSrv${slot}`;
  return (tableSrv, materialIndex) => hlslFn(
    `uint ${name}(uint tableSrv, uint materialIndex) {
  ByteAddressBuffer table = ResourceDescriptorHeap[NonUniformResourceIndex(tableSrv)];
  return table.Load(materialIndex * 64u + ${48 + slot * 4}u);
}`,
    [tableSrv, materialIndex],
    'uint',
    { name, wgslFallback: uint(1) },
  );
}

const loadMaterialSrv0 = loadMaterialSrv(0);
const loadMaterialSrv1 = loadMaterialSrv(1);
const loadMaterialSrv2 = loadMaterialSrv(2);
const loadMaterialSrv3 = loadMaterialSrv(3);

function loadMaterialFlags(tableSrv, materialIndex) {
  return hlslFn(
    `uint CasimirLoadMaterialFlags(uint tableSrv, uint materialIndex) {
  ByteAddressBuffer table = ResourceDescriptorHeap[NonUniformResourceIndex(tableSrv)];
  return table.Load(materialIndex * 64 + 44);
}`,
    [tableSrv, materialIndex],
    'uint',
    { name: 'CasimirLoadMaterialFlags', wgslFallback: uint(0) },
  );
}

function flagTest(name, mask, expected) {
  return (flags) => hlslFn(
    `bool ${name}(uint flags) { return ((flags & ${mask}u) == ${expected}u); }`,
    [flags],
    'bool',
    { name, wgslFallback: false },
  );
}

const isNormalNone = flagTest('CasimirNormalModeNone', 0xC0, 0x00);
const isNormalNrmr = flagTest('CasimirNormalModeNrmr', 0xC0, 0x80);
const isNormalBc5 = flagTest('CasimirNormalModeBc5', 0xC0, 0xC0);
const isMetalScalar = flagTest('CasimirMetalModeScalar', 0x300, 0x000);
const isMetalRe2Albma = flagTest('CasimirMetalModeAlbma', 0x300, 0x200);
const isMetalRe2Atos = flagTest('CasimirMetalModeAtos', 0x300, 0x300);
const isGreenFlip = (flags) => hlslFn(
  `bool CasimirNormalGreenFlip(uint flags) { return (flags & 0x20u) != 0u; }`,
  [flags],
  'bool',
  { name: 'CasimirNormalGreenFlip', wgslFallback: false },
);

function decodeOctahedral(oct) {
  return hlslFn(
    `float3 CasimirDecodeOctahedral(float2 encoded) {
  float2 f = encoded * 2.0 - 1.0;
  float3 n = float3(f, 1.0 - abs(f.x) - abs(f.y));
  float2 signs = float2(f.x >= 0.0 ? 1.0 : -1.0, f.y >= 0.0 ? 1.0 : -1.0);
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * signs;
  return normalize(n);
}`,
    [oct],
    'vec3',
    { name: 'CasimirDecodeOctahedral', wgslFallback: vec3(0, 0, 1) },
  );
}

function encodeOctahedral(normal) {
  return hlslFn(
    `float2 CasimirEncodeOctahedral(float3 n) {
  float2 e = n.xy / max(abs(n.x) + abs(n.y) + abs(n.z), 1e-6);
  float2 signs = float2(e.x >= 0.0 ? 1.0 : -1.0, e.y >= 0.0 ? 1.0 : -1.0);
  float2 oct = n.z < 0.0 ? (1.0 - abs(e.yx)) * signs : e;
  return oct * 0.5 + 0.5;
}`,
    [normal],
    'vec2',
    { name: 'CasimirEncodeOctahedral', wgslFallback: normal.xy },
  );
}

function alphaDiscard(albedo, cutoff, flags) {
  return hlslFn(
    `bool CasimirAlphaMaskDiscard(float alpha, float cutoff, uint flags) {
  return ((flags >> 2u) & 3u) == 1u && alpha < cutoff;
}`,
    [albedo, cutoff, flags],
    'bool',
    { name: 'CasimirAlphaMaskDiscard', wgslFallback: false },
  );
}

function reflectedIsHit(reflection) {
  return hlslFn(
    `float CasimirReflectionHit(float4 reflection) {
  return saturate(reflection.w);
}`,
    [reflection],
    'float',
    { name: 'CasimirReflectionHit', wgslFallback: float(0) },
  );
}

function isMeshletDebugView() {
  return hlslFn(
    `bool CasimirIsMeshletDebugView() {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  return frame.Load(256) == 6u;
}`,
    [],
    'bool',
    { name: 'CasimirIsMeshletDebugView', wgslFallback: false },
  );
}

function meshletColor(meshletId) {
  return hlslFn(
    `float3 CasimirMeshletColor(uint meshletId) {
  float3 p = frac(float3(meshletId, meshletId, meshletId) *
                  float3(0.1031, 0.11369, 0.13787));
  p += dot(p, p.yzx + 33.33);
  return frac((p.xxy + p.yzz) * p.zyx);
}`,
    [meshletId],
    'vec3',
    { name: 'CasimirMeshletColor', wgslFallback: vec3(0.5) },
  );
}

function decodeNormal(normalRough, worldNormal, worldTangent, flags) {
  const nx = normalRough.a.mul(2).sub(1);
  const nyRaw = normalRough.g.mul(2).sub(1);
  const ny = select(
    isGreenFlip(flags),
    nyRaw.mul(-1),
    nyRaw,
  );
  const nz = saturate(float(1).sub(nx.mul(nx)).sub(ny.mul(ny))).sqrt();
  const nrmr = vec3(nx, ny, nz);
  const bc5 = vec3(
    normalRough.r.mul(2).sub(1),
    ny,
    saturate(float(1).sub(
      normalRough.r.mul(2).sub(1).mul(normalRough.r.mul(2).sub(1)),
    ).sub(ny.mul(ny))).sqrt(),
  );
  const standard = vec3(
    normalRough.r.mul(2).sub(1),
    ny,
    normalRough.b.mul(2).sub(1),
  );
  const tangentNormal = select(
    isNormalNone(flags),
    vec3(0, 0, 1),
    select(isNormalNrmr(flags), nrmr, select(isNormalBc5(flags), bc5, standard)),
  );
  return hlslFn(
    `float3 CasimirApplyTangentNormal(float3 normal, float4 tangent, float3 value) {
  float3 n = normalize(normal);
  float3 t = tangent.xyz - n * dot(n, tangent.xyz);
  if (length(t) < 1e-5) {
    float3 axis = abs(n.y) < 0.9 ? float3(0, 1, 0) : float3(1, 0, 0);
    t = cross(axis, n);
  }
  t = normalize(t);
  float3 b = normalize(cross(n, t) * tangent.w);
  return normalize(t * value.x + b * value.y + n * value.z);
}`,
    [worldNormal, worldTangent, tangentNormal],
    'vec3',
    {
      name: 'CasimirApplyTangentNormal',
      wgslFallback: normalize(worldNormal),
    },
  );
}

function materialCommon() {
  const materialIndex = attribute('input.materialIndex', 'uint');
  const uv = attribute('input.uv0', 'vec2');
  const worldPosition = attribute('input.worldPosition', 'vec3');
  const worldNormal = attribute('input.worldNormal', 'vec3');
  const worldTangent = attribute('input.worldTangent', 'vec4');
  const motion = attribute('input.motionVector', 'vec2');
  const meshletId = attribute('input.meshletId', 'uint');
  const frameMaterialSrv = materialTableSrv();
  const fragment = { materialIndex };
  const group0 = loadMaterial0(frameMaterialSrv, materialIndex);
  const group1 = loadMaterial1(frameMaterialSrv, materialIndex);
  const group2 = loadMaterial2(frameMaterialSrv, materialIndex);
  const baseColorSrv = loadMaterialSrv0(frameMaterialSrv, materialIndex);
  const normalRoughSrv = loadMaterialSrv1(frameMaterialSrv, materialIndex);
  const metallicAoSrv = loadMaterialSrv2(frameMaterialSrv, materialIndex);
  const emissiveSrv = loadMaterialSrv3(frameMaterialSrv, materialIndex);
  const flags = loadMaterialFlags(frameMaterialSrv, materialIndex);
  const albedoTex = bindlessTexture(
    baseColorSrv,
    uv,
    { sampler: 'aniso16', fallback: vec4(1, 1, 1, 1) },
  );
  const normalTex = bindlessTexture(
    normalRoughSrv,
    uv,
    { sampler: 'aniso16', fallback: vec4(0.5, 0.5, 1, 0.5) },
  );
  const metallicTex = bindlessTexture(
    metallicAoSrv,
    uv,
    { sampler: 'aniso16', fallback: vec4(1, 0, 1, 1) },
  );
  const emissiveTex = bindlessTexture(
    emissiveSrv,
    uv,
    { sampler: 'aniso16', fallback: vec4(0, 0, 0, 1) },
  );
  const albedo = group0.mul(albedoTex);
  const worldNormalDecoded = decodeNormal(normalTex, worldNormal, worldTangent, flags);
  const metallic = select(
    isMetalScalar(flags),
    group2.y,
    select(
      isMetalRe2Albma(flags),
      albedoTex.a.mul(group2.y),
      select(
        isMetalRe2Atos(flags),
        albedoTex.a.mul(group2.y),
        metallicTex.g.mul(group2.y),
      ),
    ),
  );
  const ao = select(
    isMetalScalar(flags),
    float(1),
    select(
      isMetalRe2Albma(flags),
      float(1),
      select(isMetalRe2Atos(flags), metallicTex.b, metallicTex.b),
    ),
  );
  const roughness = select(
    isNormalNrmr(flags),
    normalTex.r.mul(group2.x),
    select(isNormalBc5(flags), normalTex.b.mul(group2.x), normalTex.b.mul(group2.x)),
  );
  const emissive = group1.xyz.mul(emissiveTex.rgb).mul(group1.w);
  const maskAlpha = select(
    isMetalRe2Atos(flags),
    metallicTex.r,
    albedoTex.a,
  );
  Object.assign(fragment, {
    uv,
    worldPosition,
    worldNormal,
    worldTangent,
    motion,
    meshletId,
    frameMaterialSrv,
    group0,
    group1,
    group2,
    baseColorSrv,
    normalRoughSrv,
    metallicAoSrv,
    emissiveSrv,
    flags,
    albedoTex,
    normalTex,
    metallicTex,
    emissiveTex,
    albedo,
    worldNormalDecoded,
    metallic,
    ao,
    roughness,
    emissive,
    maskAlpha,
  });
  return fragment;
}

export function buildRpdPbrGBufferPixelShader() {
  return {
    name: 'rpd-pbr-gbuffer',
    buildHLSL(builder) {
      const m = materialCommon();
      const oct = encodeOctahedral(m.worldNormalDecoded);
      const clusterColor = meshletColor(m.meshletId);
      const meshletDebug = isMeshletDebugView();
      return builder._buildStage({
        entryPoint: 'PSMain',
        inputs: RPD_INPUT_FIELDS,
        outputs: G_BUFFER_OUTPUTS,
        statements: [
          local('matSrv', 'uint', m.frameMaterialSrv),
          local('m0', 'vec4', m.group0),
          local('m1', 'vec4', m.group1),
          local('m2', 'vec4', m.group2),
          local('matFlags', 'uint', m.flags),
          local('albedoSample', 'vec4', m.albedoTex),
          local('normalSample', 'vec4', m.normalTex),
          local('metalSample', 'vec4', m.metallicTex),
          local('emissiveSample', 'vec4', m.emissiveTex),
          local('albedo', 'vec4', m.albedo),
          local('worldN', 'vec3', m.worldNormalDecoded),
          local('metallic', 'float', m.metallic),
          local('ambientOcclusion', 'float', m.ao),
          local('roughness', 'float', m.roughness),
          local('emissive', 'vec3', m.emissive),
          local('octNormal', 'vec2', oct),
          local('clusterColor', 'vec3', clusterColor),
          discardIf(alphaDiscard(m.maskAlpha, m.group2.z, m.flags)),
          output('output.rt0', select(
            meshletDebug,
            vec4(clusterColor, 1),
            vec4(m.albedo.x, m.albedo.y, m.albedo.z, m.metallic),
          )),
          output('output.rt1', vec4(oct.x, oct.y, m.roughness, m.flags)),
          output('output.rt2', vec4(m.emissive.x, m.emissive.y, m.emissive.z, m.ao)),
          output('output.rt3', vec4(m.motion.x, m.motion.y, 0, 1)),
        ],
      }, 'hlsl');
    },
    buildWGSL(builder) {
      const m = materialCommon();
      const oct = encodeOctahedral(m.worldNormalDecoded);
      const clusterColor = meshletColor(m.meshletId);
      const meshletDebug = isMeshletDebugView();
      return builder._buildStage({
        entryPoint: 'main',
        inputs: RPD_INPUT_FIELDS,
        outputs: G_BUFFER_OUTPUTS,
        statements: [
          local('albedo', 'vec4', m.albedo),
          local('worldN', 'vec3', m.worldNormalDecoded),
          local('metallic', 'float', m.metallic),
          local('ambientOcclusion', 'float', m.ao),
          local('roughness', 'float', m.roughness),
          local('emissiveSample', 'vec4', m.emissiveTex),
          local('octNormal', 'vec2', oct),
          local('clusterColor', 'vec3', clusterColor),
          discardIf(alphaDiscard(m.maskAlpha, m.group2.z, m.flags)),
          output('output.rt0', select(
            meshletDebug,
            vec4(clusterColor, 1),
            vec4(m.albedo.x, m.albedo.y, m.albedo.z, m.metallic),
          )),
          output('output.rt1', vec4(oct.x, oct.y, m.roughness, m.flags)),
          output('output.rt2', vec4(m.emissive.x, m.emissive.y, m.emissive.z, m.ao)),
          output('output.rt3', vec4(m.motion.x, m.motion.y, 0, 1)),
        ],
      }, 'wgsl');
    },
  };
}

export function buildRpdEmissiveGBufferPixelShader() {
  return {
    name: 'rpd-emissive-gbuffer',
    buildHLSL(builder) {
      const m = materialCommon();
      return builder._buildStage({
        entryPoint: 'PSMain',
        inputs: RPD_INPUT_FIELDS,
        outputs: G_BUFFER_OUTPUTS,
        statements: [
          local('emissive', 'vec3', m.emissive.mul(float(1.8))),
          output('output.rt0', vec4(0, 0, 0, 0)),
          output('output.rt1', vec4(encodeOctahedral(normalize(m.worldNormal)).x,
            encodeOctahedral(normalize(m.worldNormal)).y, 1, m.flags)),
          output('output.rt2', vec4(m.emissive.x, m.emissive.y, m.emissive.z, 1)),
          output('output.rt3', vec4(m.motion.x, m.motion.y, 0, 1)),
        ],
      }, 'hlsl');
    },
    buildWGSL(builder) {
      const m = materialCommon();
      const emissive = m.emissive.mul(float(1.8));
      return builder._buildStage({
        entryPoint: 'main',
        inputs: RPD_INPUT_FIELDS,
        outputs: G_BUFFER_OUTPUTS,
        statements: [
          output('output.rt0', vec4(0, 0, 0, 0)),
          output('output.rt1', vec4(normalize(m.worldNormal).x,
            normalize(m.worldNormal).y, 1, m.flags)),
          output('output.rt2', vec4(emissive.x, emissive.y, emissive.z, 1)),
          output('output.rt3', vec4(m.motion.x, m.motion.y, 0, 1)),
        ],
      }, 'wgsl');
    },
  };
}

function cameraPosition() {
  return hlslFn(
    `float3 CasimirCameraPosition() {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  return asfloat(frame.Load3(192));
}`,
    [],
    'vec3',
    { name: 'CasimirCameraPosition', wgslFallback: vec3(0, 0, 6) },
  );
}

function tlasSrv() {
  return hlslFn(
    `uint CasimirTlasSrv() {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  return frame.Load(272);
}`,
    [],
    'uint',
    { name: 'CasimirTlasSrv', wgslFallback: uint(0) },
  );
}

export function buildRpdGlassForwardPixelShader() {
  return {
    name: 'rpd-glass-forward',
    buildHLSL(builder) {
      const m = materialCommon();
      const camera = cameraPosition();
      const tlas = tlasSrv();
      const view = normalize(camera.sub(m.worldPosition));
      const facing = saturate(dot(view, normalize(m.worldNormal)));
      const fresnel = float(1).sub(facing).pow(5).saturate();
      const rayOrigin = m.worldPosition.add(normalize(m.worldNormal).mul(0.002));
      const rayDirection = view.mul(-1).reflect(normalize(m.worldNormal));
      const reflection = rayQueryReflect(
        tlas,
        rayOrigin,
        rayDirection,
        float(100),
        { fallback: vec4(-1, 0, 0, 0) },
      );
      const hit = reflectedIsHit(reflection);
      const roughHighlight = m.roughness.mul(hit).mul(0.15);
      const glassColor = mix(
        m.albedo.rgb,
        m.albedo.rgb.add(float(1).sub(m.albedo.rgb).mul(fresnel)),
        float(0.55).add(roughHighlight),
      );
      const alpha = saturate(m.maskAlpha.mul(float(0.32).add(fresnel.mul(0.55))));
      return builder._buildStage({
        entryPoint: 'PSMain',
        inputs: RPD_INPUT_FIELDS,
        outputs: [{ name: 'color', type: 'vec4', semantic: 'SV_Target' }],
        statements: [
          local('ray', 'vec4', reflection),
          local('glassColor', 'vec3', glassColor),
          local('alpha', 'float', alpha),
          output('output.color', vec4(glassColor.x, glassColor.y, glassColor.z, alpha)),
        ],
      }, 'hlsl');
    },
    buildWGSL(builder) {
      const m = materialCommon();
      const view = normalize(vec3(0, 0, 6).sub(m.worldPosition));
      const facing = saturate(dot(view, normalize(m.worldNormal)));
      const fresnel = float(1).sub(facing).pow(5).saturate();
      const roughHighlight = m.roughness.mul(0.15);
      const glassColor = mix(
        m.albedo.rgb,
        m.albedo.rgb.add(float(1).sub(m.albedo.rgb).mul(fresnel)),
        float(0.55).add(roughHighlight),
      );
      const alpha = saturate(m.maskAlpha.mul(float(0.32).add(fresnel.mul(0.55))));
      return builder._buildStage({
        entryPoint: 'main',
        inputs: RPD_INPUT_FIELDS,
        outputs: [{ name: 'color', type: 'vec4', semantic: 'SV_Target' }],
        statements: [
          local('glassColor', 'vec3', glassColor),
          output('output.color', vec4(glassColor.x, glassColor.y, glassColor.z, alpha)),
        ],
      }, 'wgsl');
    },
  };
}
