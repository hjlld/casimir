import {
  CASIMIR_GPU_USAGE,
  CASIMIR_TEXTURE_USAGE,
  requestCasimirGpuDevice,
} from '../gpu/index.mjs';
import { BinaryFrameCommandWriter } from './binary_frame_writer.mjs';
import { CustomShaderBridge } from './custom_shader_bridge.mjs';
import { NativeMaterialBridge } from './materials/native_material_bridge.mjs';
import { SceneSyncBridge } from './scene_sync_bridge.mjs';
import {
  registerTslNodeBuilder,
  uniformLocalEulerRotation,
} from './sync/tsl_lowering.mjs';
import {
  CasimirHLSLNodeBuilder,
  buildDecalForwardShader,
  buildEmissiveGBufferShader,
  buildGlassForwardShader,
  buildSurfaceDecalShader,
  buildStandardPbrGBufferShader,
  buildWireframeForwardShader,
} from './tsl/index.mjs';
import {
  CASIMIR_LEVEL,
  createCasimirClient,
  getRuntimeHealth as collectRuntimeHealth,
  publishRuntimeHealth,
} from '../sdk/index.mjs';
import { PBR_COMMON_HLSL } from './passes/pbr_common_hlsl.mjs';
import { RT_HIT_EVAL_HLSL } from './passes/rt_hit_eval_hlsl.mjs';
import { RESTIR_DI_HLSL, RESTIR_DI_STRIDE } from './passes/restir_di_pass.mjs';
import { RESTIR_GI_HLSL } from './passes/restir_gi_pass.mjs';
import { RT_REFLECTION_HLSL } from './passes/rt_reflection_pass.mjs';
import { POST_AGX_HLSL } from './passes/post_agx_pass.mjs';
import { VOLUMETRIC_FOG_HLSL } from './passes/volumetric_fog_pass.mjs';
import {
  ATROUS_DENOISE_HLSL,
  LIGHTING_COMPOSITE_HLSL,
} from './passes/atrous_denoise_pass.mjs';
import { LIGHT_CLUSTER_HLSL } from './passes/light_cluster_pass.mjs';
import { DLSS_RR_GUIDE_HLSL } from './passes/dlss_rr_guide_pass.mjs';
import { SKINNING_PASS_HLSL } from './passes/skinning_pass.mjs';
import { DIRECT_STATS_HLSL } from './passes/direct_stats_pass.mjs';
import { PARTICLE_MS_HLSL } from './passes/particle_pass.mjs';
import { LINE_MS_HLSL } from './passes/line_pass.mjs';
import { DUAL_KAWASE_BLOOM_HLSL } from './passes/bloom_pass.mjs';
import { GPU_PARTICLE_SIM_HLSL } from './passes/gpu_particle_pass.mjs';
import { CasimirPMREMGenerator } from './pmrem_generator.mjs';
import {
  findThreeSkyObject,
  isThreeSkyObject,
} from './three_sky.mjs';
import { materialFamily } from './three_dialect_extractor.mjs';
import { createDfgLutBytes } from './dfg_lut_data.mjs';
import {
  CasimirFpsWatchdog,
  PROFILE_CONFIG,
  RENDER_PROFILE,
} from './three_parity.mjs';

import {
  redactHostPaths,
  DEBUG_VIEWS,
  RENDER_MODES,
  ENHANCE_TIERS,
  LAYER2_DEFAULTS,
  LAYER2_FLAG,
  ZERO_INDIRECT_ARGS,
  MAX_VISIBLE_ARGS_CAPACITY,
  CUBE_FACE_COUNT,
  CUBE_FACE_MASK_ALL,
  transformColumnMajorPoint,
  maxWorldScale,
  extractReversedZFrustumPlanes,
  sphereIntersectsPlanes,
  normalizeEnhanceTier,
  normalizeLayer2,
  layer2Bits,
  DIRECT_STATS_MAGIC,
  DIRECT_STATS_BINS,
  DIRECT_STATS_INSTANCE_BINS,
  DIRECT_MATERIAL_STATS_COUNT,
  DIRECT_MATERIAL_STATS_STRIDE_WORDS,
  DIRECT_MATERIAL_ROUGHNESS_BINS,
  DIRECT_MATERIAL_NDV_BINS,
  DIRECT_MATERIAL_ALBEDO_BINS,
  DIRECT_MATERIAL_COLOR_BINS,
  DIRECT_MATERIAL_STATS_OFFSET,
  DIRECT_MATERIAL_ROUGHNESS_OFFSET,
  DIRECT_MATERIAL_NDV_OFFSET,
  DIRECT_MATERIAL_ALBEDO_OFFSET,
  DIRECT_MATERIAL_COLOR_OFFSET,
  DIRECT_MATERIAL_STATS_BYTES,
  DIRECT_PAIR_OFFSET,
  DIRECT_PAIR_COUNT,
  DIRECT_PAIR_HALF_WORDS,
  DIRECT_PAIR_WORDS,
  DIRECT_PAIR_NORMAL_DOT_OFFSET,
  DIRECT_EDGE_STATS_OFFSET,
  DIRECT_NDV_STATS_OFFSET,
  DIRECT_NDV_HISTOGRAM_BINS,
  DIRECT_NDV_HISTOGRAM_OFFSET,
  DIRECT_PAIR_NORMAL_DIAG_OFFSET,
  DIRECT_PAIR_NORMAL_DIAG_WORDS,
  DIRECT_PAIR_NORMAL_DIAG_STRIDE,
  DIRECT_STATS_BYTE_LENGTH,
  DIAGNOSTICS_HISTORY_LIMIT,
  DIAGNOSTICS_VERSION,
  FRAME_OFFSET,
  FRAME_UNIFORM_BYTES,
  FRAME_UNIFORM_SLOT_COUNT,
  RENDER_FLAG_PRESERVE_COLOR,
  ARRAY_CAMERA_FRAME_SLOT_BASE,
  ARRAY_CAMERA_MAX,
  LIGHT_CLUSTER_DIMENSIONS,
  LIGHT_CLUSTER_STRIDE,
  UPSCALER_QUALITY_SCALE,
  UPSCALER_QUALITY_VALUES,
  handleOf,
  getElements,
} from './renderer/constants.mjs';
import {
  buildRendererStats,
  getCubeCaptureDiagnostics,
  getDeformationMotionDiagnostics,
  getDirectDiagnosticState,
  getDirectDiagnostics,
  publishDiagnosticsSnapshot,
  requestCubeCaptureDiagnostics,
  requestDeformationMotionDiagnostics,
  requestDirectDiagnostics,
  requestDirectPairDetails,
  warnDegraded,
} from './renderer/diagnostics.mjs';
import {
  cancelOffscreenDryRun,
  dryRunContentSignature,
  ensureDryRunValidator,
  renderOffscreenDryRun,
} from './renderer/dry_run_validator.mjs';
import {
  bindDynamicCubeCameraTexture,
  ensureDynamicCubeCaptureResources,
  recordCubeCaptureProbe,
  recordDynamicCubeCameraPrepass,
} from './renderer/cube_camera_pass.mjs';
import { CasimirAnimationLoop } from './renderer/animation_loop.mjs';
import { applyRendererConfiguration } from './renderer/declarative_config.mjs';
import {
  buildRendererCapabilities,
  buildRendererInfo,
  createCasimirRendererWithClass,
  writeVector2,
} from './renderer/three_parity.mjs';

function readRectTuple(values, fallbackWidth, fallbackHeight) {
  if (Array.isArray(values) || ArrayBuffer.isView(values)) {
    if (values.length >= 4) {
      return [
        Number(values[0]) || 0,
        Number(values[1]) || 0,
        Number(values[2]) || 0,
        Number(values[3]) || 0,
      ];
    }
  } else if (values && typeof values === 'object') {
    return [
      Number(values.x) || 0,
      Number(values.y) || 0,
      Number(values.width ?? values.z) || 0,
      Number(values.height ?? values.w) || 0,
    ];
  }
  return [0, 0, fallbackWidth, fallbackHeight];
}

function getMeshletAssets(frame) {
  if (Array.isArray(frame?.meshletAssets)) return frame.meshletAssets;
  return frame?.meshletAsset ? [frame.meshletAsset] : [];
}

function buildMeshletShaderSource({ amplification = false } = {}) {
  return `
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

struct MeshletDesc {
  uint vertexOffset;
  uint triangleOffset;
  uint vertexCount;
  uint triangleCount;
};

struct VertexOut {
  float4 position : SV_Position;
  float3 worldPosition : TEXCOORD0;
  float3 worldNormal : TEXCOORD1;
  float4 worldTangent : TEXCOORD2;
  float2 uv0 : TEXCOORD3;
  float2 motionVector : TEXCOORD4;
  uint materialIndex : TEXCOORD5;
  uint meshletId : TEXCOORD6;
  uint instanceFlags : TEXCOORD7;
  float4 instanceColor : TEXCOORD8;
  uint clipProfileIndex : TEXCOORD9;
};

struct CasimirMeshPayload {
  uint instanceIndex;
  uint meshletIds[32];
};

float4x4 LoadMatrix(ByteAddressBuffer data, uint offset) {
  return float4x4(
    asfloat(data.Load4(offset + 0)),
    asfloat(data.Load4(offset + 16)),
    asfloat(data.Load4(offset + 32)),
    asfloat(data.Load4(offset + 48)));
}

float4 TransformColumnMajor(float4 value, float4 c0, float4 c1, float4 c2, float4 c3) {
  return c0 * value.x + c1 * value.y + c2 * value.z + c3 * value.w;
}

uint LoadU8(ByteAddressBuffer buffer, uint byteAddress) {
  uint word = buffer.Load(byteAddress & ~3u);
  return (word >> ((byteAddress & 3u) * 8u)) & 0xFFu;
}

float4 UnpackColorRgba8(uint packed) {
  return float4(
      (float)(packed & 0xFFu),
      (float)((packed >> 8u) & 0xFFu),
      (float)((packed >> 16u) & 0xFFu),
      (float)((packed >> 24u) & 0xFFu)) * (1.0 / 255.0);
}

${amplification ? `
[outputtopology("triangle")]
[numthreads(32, 1, 1)]
void MSMain(in uint3 groupId : SV_GroupID,
            in uint3 groupThread : SV_GroupThreadID,
            in payload CasimirMeshPayload payload,
            out vertices VertexOut vertices[64],
            out indices uint3 triangles[124]) {
  uint instanceIndex = payload.instanceIndex;
  uint meshletIndex = payload.meshletIds[groupId.x];
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame =
      ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  bool inBounds = true;
  uint vertexOffset = 0u;
  uint triangleOffset = 0u;
  uint vertexCount = 0u;
  uint triangleCount = 0u;
` : `
[outputtopology("triangle")]
[numthreads(32, 1, 1)]
void MSMain(in uint3 groupId : SV_GroupID,
            in uint3 groupThread : SV_GroupThreadID,
            out vertices VertexOut vertices[64],
            out indices uint3 triangles[124]) {
  uint frameSrv = gParams[0].x;
  uint visibleSrv = gParams[0].y;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  ByteAddressBuffer visible =
      ResourceDescriptorHeap[NonUniformResourceIndex(visibleSrv)];
  uint visibleCount = visible.Load(12u);
  uint visibleIndex =
      groupId.y * 65535u + groupId.x + gParams[1].z;
  bool inBounds = (visibleCount == 0u) || (visibleIndex < visibleCount);
  uint2 pair = inBounds ? visible.Load2(16u + visibleIndex * 8u) : uint2(0u, 0u);
  uint vertexOffset = 0u;
  uint triangleOffset = 0u;
  uint vertexCount = 0u;
  uint triangleCount = 0u;
  uint instanceIndex = pair.x;
  uint meshletIndex = pair.y;
`}
  ByteAddressBuffer instances =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(296))];
  uint instanceOffset = instanceIndex * 240u;
  float4 world0 = float4(1.0, 0.0, 0.0, 0.0);
  float4 world1 = float4(0.0, 1.0, 0.0, 0.0);
  float4 world2 = float4(0.0, 0.0, 1.0, 0.0);
  float4 world3 = float4(0.0, 0.0, 0.0, 1.0);
  float4 inverse0 = world0;
  float4 inverse1 = world1;
  float4 inverse2 = world2;
  float4 inverse3 = world3;
  uint materialIndex = 0u;
  uint flags = 0u;
  uint clipProfileIndex = 0u;
  if (inBounds) {
    ByteAddressBuffer descriptors =
        ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(280))];
    uint4 counts = descriptors.Load4(meshletIndex * 60u);
    vertexOffset = counts.x;
    triangleOffset = counts.y;
    vertexCount = counts.z;
    triangleCount = counts.w;
    world0 = asfloat(instances.Load4(instanceOffset + 0u));
    world1 = asfloat(instances.Load4(instanceOffset + 16u));
    world2 = asfloat(instances.Load4(instanceOffset + 32u));
    world3 = asfloat(instances.Load4(instanceOffset + 48u));
    inverse0 = asfloat(instances.Load4(instanceOffset + 64u));
    inverse1 = asfloat(instances.Load4(instanceOffset + 80u));
    inverse2 = asfloat(instances.Load4(instanceOffset + 96u));
    inverse3 = asfloat(instances.Load4(instanceOffset + 112u));
    materialIndex = instances.Load(instanceOffset + 168u);
    flags = instances.Load(instanceOffset + 172u);
    clipProfileIndex = instances.Load(instanceOffset + 160u);
  }
  uint depthFilter = gParams[1].x;
  float clipDepthScale = asfloat(gParams[1].y);
  bool noDepth = (flags & 8u) != 0u;
  bool filteredOut = !inBounds ||
      (depthFilter == 0u && noDepth) ||
      (depthFilter == 1u && !noDepth);
  bool hasGeometry = vertexCount != 0u && triangleCount != 0u;
  uint outputVertexCount = filteredOut || !hasGeometry ? 0u : vertexCount;
  uint outputTriangleCount =
      filteredOut || !hasGeometry ? 0u : triangleCount;
  SetMeshOutputCounts(outputVertexCount, outputTriangleCount);
  if (outputVertexCount == 0u) return;
  uint instanceColorSrv = frame.Load(1088u);
  float4 instanceColor = float4(1.0, 1.0, 1.0, 1.0);
  if (instanceColorSrv != 0u) {
    ByteAddressBuffer instanceColors = ResourceDescriptorHeap[
        NonUniformResourceIndex(instanceColorSrv)];
    instanceColor =
        UnpackColorRgba8(instanceColors.Load(instanceIndex * 4u));
  }
  uint vertexColorSrv = frame.Load(1108u);
  uint materialExtSrv = frame.Load(1104u);
  uint materialExtFlags = 0u;
  bool useVertexColors = false;
  if (materialExtSrv != 0u) {
    ByteAddressBuffer materialExtensions = ResourceDescriptorHeap[
        NonUniformResourceIndex(materialExtSrv)];
    materialExtFlags =
        materialExtensions.Load(materialIndex * 64u + 48u);
    useVertexColors =
        vertexColorSrv != 0u && (materialExtFlags & 4u) != 0u;
  }
  uint deformedVertexOffsetSrv = frame.Load(984);
  uint deformedVertexOffset = 0u;
  if (deformedVertexOffsetSrv != 0u) {
    ByteAddressBuffer deformedVertexOffsets =
        ResourceDescriptorHeap[
            NonUniformResourceIndex(deformedVertexOffsetSrv)];
    deformedVertexOffset =
        deformedVertexOffsets.Load(instanceIndex * 4u);
  }

  ByteAddressBuffer meshletVertices =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(284))];
  ByteAddressBuffer meshletTriangles =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(288))];
  ByteAddressBuffer packedVertices =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(276))];
  uint previousVertexSrv = frame.Load(980);
  if (previousVertexSrv == 0u) previousVertexSrv = frame.Load(276);
  ByteAddressBuffer previousPackedVertices =
      ResourceDescriptorHeap[NonUniformResourceIndex(previousVertexSrv)];
  float4 vp0 = asfloat(frame.Load4(0u));
  float4 vp1 = asfloat(frame.Load4(16u));
  float4 vp2 = asfloat(frame.Load4(32u));
  float4 vp3 = asfloat(frame.Load4(48u));
  float4 unjit0 = asfloat(frame.Load4(512u));
  float4 unjit1 = asfloat(frame.Load4(528u));
  float4 unjit2 = asfloat(frame.Load4(544u));
  float4 unjit3 = asfloat(frame.Load4(560u));
  float4 prevUnjit0 = asfloat(frame.Load4(576u));
  float4 prevUnjit1 = asfloat(frame.Load4(592u));
  float4 prevUnjit2 = asfloat(frame.Load4(608u));
  float4 prevUnjit3 = asfloat(frame.Load4(624u));
  float4 prevWorld0 = asfloat(instances.Load4(instanceOffset + 176u));
  float4 prevWorld1 = asfloat(instances.Load4(instanceOffset + 192u));
  float4 prevWorld2 = asfloat(instances.Load4(instanceOffset + 208u));
  float4 prevWorld3 = asfloat(instances.Load4(instanceOffset + 224u));

  for (uint vertexIndex = groupThread.x; vertexIndex < vertexCount; vertexIndex += 32u) {
    uint globalVertex = meshletVertices.Load((vertexOffset + vertexIndex) * 4u);
    globalVertex += deformedVertexOffset;
    float4 combinedInstanceColor = instanceColor;
    if (useVertexColors) {
      ByteAddressBuffer vertexColors = ResourceDescriptorHeap[
          NonUniformResourceIndex(vertexColorSrv)];
      combinedInstanceColor *= UnpackColorRgba8(
          vertexColors.Load(globalVertex * 4u));
    }
    uint byteOffset = globalVertex * 48u;
    float3 position = asfloat(packedVertices.Load3(byteOffset + 0u));
    float3 previousPosition =
        asfloat(previousPackedVertices.Load3(byteOffset + 0u));
    float3 normal = asfloat(packedVertices.Load3(byteOffset + 12u));
    float4 tangent = asfloat(packedVertices.Load4(byteOffset + 24u));
    float2 uv = asfloat(packedVertices.Load2(byteOffset + 40u));
    float4 localPosition = float4(position, 1.0);
    float4 worldPosition =
        TransformColumnMajor(localPosition, world0, world1, world2, world3);
    float3 transformedNormal = normalize(
        TransformColumnMajor(float4(normal, 0.0), inverse0, inverse1, inverse2, inverse3).xyz);
    float4 worldTangent =
        TransformColumnMajor(float4(tangent.xyz, 0.0), world0, world1, world2, world3);
    float4 clip = TransformColumnMajor(worldPosition, vp0, vp1, vp2, vp3);
    if (clipDepthScale > 0.0 && clip.w > 0.0) {
      clip.z = min(clip.w, clip.z * (1.0 + clipDepthScale));
    }
    float4 unjitteredClip =
        TransformColumnMajor(worldPosition, unjit0, unjit1, unjit2, unjit3);
    float4 prevWorldPosition = TransformColumnMajor(
        float4(previousPosition, 1.0f),
        prevWorld0,
        prevWorld1,
        prevWorld2,
        prevWorld3);
    float4 previousUnjitteredClip =
        TransformColumnMajor(
            prevWorldPosition,
            prevUnjit0, prevUnjit1, prevUnjit2, prevUnjit3);
    float2 currUnjitteredNdc =
        unjitteredClip.xy / max(abs(unjitteredClip.w), 1e-6);
    float2 prevUnjitteredNdc =
        previousUnjitteredClip.xy /
        max(abs(previousUnjitteredClip.w), 1e-6);
    float2 currUv = float2(
        currUnjitteredNdc.x * 0.5 + 0.5,
        0.5 - currUnjitteredNdc.y * 0.5);
    float2 prevUv = float2(
        prevUnjitteredNdc.x * 0.5 + 0.5,
        0.5 - prevUnjitteredNdc.y * 0.5);
    VertexOut output;
    output.position = clip;
    output.worldPosition = worldPosition.xyz;
    output.worldNormal = transformedNormal;
    output.worldTangent = float4(normalize(worldTangent.xyz), tangent.w);
    output.uv0 = uv;
    output.motionVector = prevUv - currUv;
    output.materialIndex = materialIndex;
    output.meshletId = meshletIndex;
    output.instanceFlags = flags;
    output.instanceColor = combinedInstanceColor;
    output.clipProfileIndex = clipProfileIndex;
    vertices[vertexIndex] = output;
  }

  for (uint triangleIndex = groupThread.x; triangleIndex < triangleCount; triangleIndex += 32u) {
    uint base = triangleOffset + triangleIndex * 3u;
    triangles[triangleIndex] = uint3(
      LoadU8(meshletTriangles, base + 0u),
      LoadU8(meshletTriangles, base + 1u),
      LoadU8(meshletTriangles, base + 2u));
  }
}
`;
}

const MESH_SHADER_HLSL = buildMeshletShaderSource();
const MESH_SHADER_AS_HLSL = buildMeshletShaderSource({ amplification: true });

const OVERLAY_NO_DEPTH_PS_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };
SamplerState CasimirOverlayLinearWrap : register(s2);

struct VertexOut {
  float4 position : SV_Position;
  float3 worldPosition : TEXCOORD0;
  float3 worldNormal : TEXCOORD1;
  float4 worldTangent : TEXCOORD2;
  float2 uv0 : TEXCOORD3;
  float2 motionVector : TEXCOORD4;
  uint materialIndex : TEXCOORD5;
  uint meshletId : TEXCOORD6;
  uint instanceFlags : TEXCOORD7;
  float4 instanceColor : TEXCOORD8;
  uint clipProfileIndex : TEXCOORD9;
};

float2 CasimirTransformOverlayUv(
    uint extSrv, uint materialIndex, float2 uv) {
  if (extSrv == 0u) return uv;
  ByteAddressBuffer extTable = ResourceDescriptorHeap[
      NonUniformResourceIndex(extSrv)];
  uint offset = materialIndex * 64u;
  uint extFlags = extTable.Load(offset + 48u);
  if ((extFlags & 1u) == 0u) return uv;
  float4 transform0 = asfloat(extTable.Load4(offset));
  float4 transform1 = asfloat(extTable.Load4(offset + 16u));
  float2 scaled = uv - transform1.zw;
  float2 rotated = float2(
      transform1.x * scaled.x + transform1.y * scaled.y,
      -transform1.y * scaled.x + transform1.x * scaled.y);
  return rotated * transform0.xy + transform1.zw + transform0.zw;
}

float4 PSMain(VertexOut input) : SV_Target {
  ByteAddressBuffer frame = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].x)];
  ByteAddressBuffer materials = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(292u))];
  uint materialExtSrv = frame.Load(1104u);
  uint materialOffset = input.materialIndex * 64u;
  float4 materialColor = asfloat(materials.Load4(materialOffset));
  float3 emissive = asfloat(materials.Load4(materialOffset + 16u)).rgb;
  float emissiveIntensity =
      asfloat(materials.Load(materialOffset + 28u));
  float alphaCutoff = asfloat(materials.Load(materialOffset + 40u));
  uint materialFlags = materials.Load(materialOffset + 44u);
  uint baseColorSrv = materials.Load(materialOffset + 48u);
  uint emissiveSrv = materials.Load(materialOffset + 60u);
  float2 uv = CasimirTransformOverlayUv(
      materialExtSrv, input.materialIndex, input.uv0);
  float4 baseSample = float4(1.0, 1.0, 1.0, 1.0);
  if (baseColorSrv != 0u) {
    Texture2D<float4> baseTex = ResourceDescriptorHeap[
        NonUniformResourceIndex(baseColorSrv)];
    baseSample = baseTex.Sample(CasimirOverlayLinearWrap, uv);
  }
  if (((materialFlags >> 2u) & 3u) == 1u && baseSample.a < alphaCutoff) {
    discard;
  }
  float4 emissiveSample = float4(1.0, 1.0, 1.0, 1.0);
  if (emissiveSrv != 0u) {
    Texture2D<float4> emissiveTex = ResourceDescriptorHeap[
        NonUniformResourceIndex(emissiveSrv)];
    emissiveSample = emissiveTex.Sample(CasimirOverlayLinearWrap, uv);
  }
  float3 emissiveTerm =
      emissive * emissiveSample.rgb * max(emissiveIntensity, 0.0);
  float3 color =
      max(materialColor.rgb, 0.0) * baseSample.rgb * input.instanceColor.rgb +
      emissiveTerm;
  if ((materialFlags & (1u << 16u)) != 0u) {
    color = emissiveTerm + color * 0.04;
  }
  float opacity = materialColor.a * baseSample.a * input.instanceColor.a;
  return float4(color, saturate(opacity));
}
`;

const TARGET_COPY_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

float3 CasimirLinearToSrgb(float3 value) {
  float3 low = value * 12.92;
  float3 high = 1.055 * pow(max(value, 0.000001), 1.0 / 2.4) - 0.055;
  return lerp(low, high, step(0.0031308, value));
}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint2 size = asuint(gParams[0].zw);
  uint2 rectOrigin = asuint(gParams[2].xy);
  uint2 rectSize = asuint(gParams[2].zw);
  if (rectSize.x == 0u || rectSize.y == 0u) {
    rectOrigin = 0u;
    rectSize = size;
  }
  if (threadId.x >= rectSize.x || threadId.y >= rectSize.y) return;
  Texture2D<float4> source = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].x)];
  RWTexture2D<float4> destination = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].y)];
  uint2 sourceSize = max(asuint(gParams[1].xy), 1u);
  uint2 destinationPixel = rectOrigin + threadId.xy;
  uint2 sourcePixel = min(
      (destinationPixel * sourceSize) / size,
      sourceSize - 1u);
  uint flags = gParams[1].z;
  if ((flags & 1u) != 0u) {
    sourcePixel.y = sourceSize.y - 1u - sourcePixel.y;
  }
  float4 value = source.Load(int3(sourcePixel, 0));
  if ((flags & 2u) != 0u) {
    value = float4(saturate(1.0 - value.r), 0.0, 0.0, 1.0);
  }
  if ((flags & 4u) != 0u && (flags & 2u) == 0u) {
    value.rgb = CasimirLinearToSrgb(saturate(value.rgb));
  }
  destination[destinationPixel] = value;
}
`;

const CLEAR_RECT_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint2 origin = asuint(gParams[0].zw);
  uint2 rectSize = asuint(gParams[1].xy);
  if (threadId.x >= rectSize.x || threadId.y >= rectSize.y) return;
  uint2 targetSize = asuint(gParams[1].zw);
  uint2 pixel = origin + threadId.xy;
  if (pixel.x >= targetSize.x || pixel.y >= targetSize.y) return;
  RWTexture2D<float4> destination = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].x)];
  destination[pixel] = asfloat(gParams[2]);
}
`;

const OVERLAY_CANVAS_COMPOSITE_HLSL = `
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };
${POST_AGX_HLSL}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint tileWidth = gParams[1].w;
  uint tileHeight = gParams[2].x;
  if (threadId.x >= tileWidth || threadId.y >= tileHeight) return;
  uint2 pixel = asuint(gParams[1].yz) + threadId.xy;
  uint2 outputSize = uint2(gParams[0].w, gParams[1].x);
  if (pixel.x >= outputSize.x || pixel.y >= outputSize.y) return;

  Texture2D<float4> overlay = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].z)];
  RWTexture2D<float4> canvas = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].y)];
  float4 overlaySample = overlay.Load(int3(pixel, 0));
  float opacity = saturate(overlaySample.a);
  if (opacity <= 0.0001) return;

  uint flags = gParams[2].z;
  uint toneMapping = gParams[2].w;
  float3 color = max(overlaySample.rgb, 0.0) * asfloat(gParams[3].x);
  if ((flags & 1u) == 0u) {
    color = CasimirApplyThreeToneMapping(color, toneMapping);
  }
  if ((flags & 2u) == 0u) {
    color = CasimirLinearToSrgbPost(saturate(color));
  }

  uint canvasY = (flags & 128u) != 0u
      ? outputSize.y - 1u - pixel.y
      : pixel.y;
  uint2 canvasPixel = uint2(pixel.x, canvasY);
  float4 existing = canvas.Load(canvasPixel);
  float3 blended = lerp(existing.rgb, saturate(color), opacity);
  canvas[canvasPixel] = float4(blended, existing.a);
}
`;

const READ_RENDER_TARGET_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint2 size = asuint(gParams[0].zw);
  if (threadId.x >= size.x || threadId.y >= size.y) return;
  Texture2D<float4> source = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].x)];
  RWByteAddressBuffer destination = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].y)];
  uint2 origin = asuint(gParams[1].xy);
  uint layer = gParams[1].z;
  uint formatMode = gParams[1].w;
  uint dstByteOffset = gParams[2].x;
  float4 value = source.Load(int3(origin + threadId.xy, layer));
  uint offset = dstByteOffset + (threadId.y * size.x + threadId.x) *
      (formatMode == 1u ? 16u : 4u);
  if (formatMode == 1u) {
    destination.Store4(offset, asuint(value));
  } else {
    uint4 packed = uint4(
        (uint)round(saturate(value.r) * 255.0),
        (uint)round(saturate(value.g) * 255.0),
        (uint)round(saturate(value.b) * 255.0),
        (uint)round(saturate(value.a) * 255.0));
    destination.Store(offset, packed.x | (packed.y << 8u) |
        (packed.z << 16u) | (packed.w << 24u));
  }
}
`;

const DEPTH_TARGET_COPY_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint2 size = asuint(gParams[0].zw);
  if (threadId.x >= size.x || threadId.y >= size.y) return;
  Texture2D<float> source = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].x)];
  RWTexture2D<float> destination = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].y)];
  uint2 sourcePixel = threadId.xy;
  if ((gParams[1].z & 1u) != 0u) {
    sourcePixel.y = size.y - 1u - sourcePixel.y;
  }
  destination[threadId.xy] = saturate(1.0 - source.Load(
      int3(sourcePixel, 0)));
}
`;

const BATCH_MESH_UPDATE_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

static const uint kBatchInstanceStride = 240u;

float4x4 CasimirLoadMatrix(ByteAddressBuffer data, uint offset) {
  return float4x4(
      asfloat(data.Load4(offset + 0u)),
      asfloat(data.Load4(offset + 16u)),
      asfloat(data.Load4(offset + 32u)),
      asfloat(data.Load4(offset + 48u)));
}

float4x4 CasimirMultiplyColumns(float4x4 a, float4x4 b) {
  float4 c0 = a[0] * b[0].x + a[1] * b[0].y +
      a[2] * b[0].z + a[3] * b[0].w;
  float4 c1 = a[0] * b[1].x + a[1] * b[1].y +
      a[2] * b[1].z + a[3] * b[1].w;
  float4 c2 = a[0] * b[2].x + a[1] * b[2].y +
      a[2] * b[2].z + a[3] * b[2].w;
  float4 c3 = a[0] * b[3].x + a[1] * b[3].y +
      a[2] * b[3].z + a[3] * b[3].w;
  return float4x4(c0, c1, c2, c3);
}

float4x4 CasimirInverse(float4x4 value) {
  float4x4 cofactor;
  [unroll] for (uint row = 0u; row < 4u; row++) {
    [unroll] for (uint column = 0u; column < 4u; column++) {
      uint rows[3];
      uint columns[3];
      uint rowSlot = 0u;
      uint columnSlot = 0u;
      [unroll] for (uint axis = 0u; axis < 4u; axis++) {
        if (axis != row) rows[rowSlot++] = axis;
        if (axis != column) columns[columnSlot++] = axis;
      }
      float minor =
          value[rows[0]][columns[0]] *
              (value[rows[1]][columns[1]] *
                   value[rows[2]][columns[2]] -
               value[rows[1]][columns[2]] *
                   value[rows[2]][columns[1]]) -
          value[rows[0]][columns[1]] *
              (value[rows[1]][columns[0]] *
                   value[rows[2]][columns[2]] -
               value[rows[1]][columns[2]] *
                   value[rows[2]][columns[0]]) +
          value[rows[0]][columns[2]] *
              (value[rows[1]][columns[0]] *
                   value[rows[2]][columns[1]] -
               value[rows[1]][columns[1]] *
                   value[rows[2]][columns[0]]);
      cofactor[row][column] =
          ((row + column) & 1u) == 0u ? minor : -minor;
    }
  }
  float determinant =
      value[0][0] * cofactor[0][0] +
      value[0][1] * cofactor[0][1] +
      value[0][2] * cofactor[0][2] +
      value[0][3] * cofactor[0][3];
  if (abs(determinant) < 1.0e-8) {
    return float4x4(
        1.0, 0.0, 0.0, 0.0,
        0.0, 1.0, 0.0, 0.0,
        0.0, 0.0, 1.0, 0.0,
        0.0, 0.0, 0.0, 1.0);
  }
  return transpose(cofactor) / determinant;
}

uint CasimirPackRgba8(float4 color) {
  uint4 value = (uint4)round(saturate(color) * 255.0);
  return value.x | (value.y << 8u) | (value.z << 16u) | (value.w << 24u);
}

[numthreads(64, 1, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint instanceUav = gParams[0].x;
  uint instanceColorUav = gParams[0].y;
  uint matrixSrv = gParams[0].z;
  uint metaSrv = gParams[0].w;
  uint worldSrv = gParams[1].x;
  uint colorSrv = gParams[1].y;
  uint count = gParams[1].z;
  if (threadId.x >= count) return;

  ByteAddressBuffer meta = ResourceDescriptorHeap[
      NonUniformResourceIndex(metaSrv)];
  ByteAddressBuffer matrices = ResourceDescriptorHeap[
      NonUniformResourceIndex(matrixSrv)];
  ByteAddressBuffer worlds = ResourceDescriptorHeap[
      NonUniformResourceIndex(worldSrv)];
  RWByteAddressBuffer instances = ResourceDescriptorHeap[
      NonUniformResourceIndex(instanceUav)];
  uint2 mapping = meta.Load2(threadId.x * 8u);
  uint instanceIndex = mapping.x;
  uint batchInstanceId = mapping.y;
  uint instanceOffset = instanceIndex * kBatchInstanceStride;
  float4 previous0 = asfloat(instances.Load4(instanceOffset + 0u));
  float4 previous1 = asfloat(instances.Load4(instanceOffset + 16u));
  float4 previous2 = asfloat(instances.Load4(instanceOffset + 32u));
  float4 previous3 = asfloat(instances.Load4(instanceOffset + 48u));
  float4x4 objectWorld = CasimirLoadMatrix(worlds, 0u);
  float4x4 batchMatrix = CasimirLoadMatrix(
      matrices, batchInstanceId * 64u);
  float4x4 world = CasimirMultiplyColumns(objectWorld, batchMatrix);
  float4x4 inverseNormal = transpose(CasimirInverse(world));

  instances.Store4(instanceOffset + 0u, asuint(world[0]));
  instances.Store4(instanceOffset + 16u, asuint(world[1]));
  instances.Store4(instanceOffset + 32u, asuint(world[2]));
  instances.Store4(instanceOffset + 48u, asuint(world[3]));
  instances.Store4(instanceOffset + 64u, asuint(inverseNormal[0]));
  instances.Store4(instanceOffset + 80u, asuint(inverseNormal[1]));
  instances.Store4(instanceOffset + 96u, asuint(inverseNormal[2]));
  instances.Store4(instanceOffset + 112u, asuint(inverseNormal[3]));
  instances.Store4(instanceOffset + 176u, asuint(previous0));
  instances.Store4(instanceOffset + 192u, asuint(previous1));
  instances.Store4(instanceOffset + 208u, asuint(previous2));
  instances.Store4(instanceOffset + 224u, asuint(previous3));

  if (colorSrv != 0u && instanceColorUav != 0u) {
    ByteAddressBuffer colors = ResourceDescriptorHeap[
        NonUniformResourceIndex(colorSrv)];
    RWByteAddressBuffer instanceColors = ResourceDescriptorHeap[
        NonUniformResourceIndex(instanceColorUav)];
    float4 color = asfloat(colors.Load4(batchInstanceId * 16u));
    instanceColors.Store(instanceIndex * 4u, CasimirPackRgba8(color));
  }
}
`;

const CUBE_FACE_COPY_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint2 size = asuint(gParams[0].zw);
  uint face = gParams[2].x;
  if (threadId.x >= size.x || threadId.y >= size.y || face >= 6u) return;
  Texture2D<float4> source = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].x)];
  RWTexture2DArray<float4> destination = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].y)];
  uint2 sourceSize = max(asuint(gParams[1].xy), 1u);
  uint2 sourcePixel = min(
      (threadId.xy * sourceSize) / size,
      sourceSize - 1u);
  destination[uint3(threadId.xy, face)] = source.Load(
      int3(sourcePixel, 0));
}
`;

const CUBE_FACE_MIP_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };
SamplerState CasimirCubeMipLinearClamp : register(s0);

float3 CasimirCubeMipFaceDirection(uint face, float2 uv) {
  float2 st = uv * 2.0 - 1.0;
  if (face == 0u) return normalize(float3(1.0, -st.y, -st.x));
  if (face == 1u) return normalize(float3(-1.0, -st.y, st.x));
  if (face == 2u) return normalize(float3(st.x, 1.0, st.y));
  if (face == 3u) return normalize(float3(st.x, -1.0, -st.y));
  if (face == 4u) return normalize(float3(st.x, -st.y, 1.0));
  return normalize(float3(-st.x, -st.y, -1.0));
}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint size = gParams[0].z;
  if (threadId.x >= size || threadId.y >= size || threadId.z >= 6u) {
    return;
  }
  TextureCube<float4> source = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].x)];
  RWTexture2DArray<float4> destination = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].y)];
  float2 uv = (float2(threadId.xy) + 0.5) / max(float(size), 1.0);
  float3 direction = CasimirCubeMipFaceDirection(threadId.z, uv);
  destination[threadId] = float4(
      source.SampleLevel(CasimirCubeMipLinearClamp, direction, 0.0).rgb,
      1.0);
}
`;

const CUBE_CAPTURE_PROBE_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };
SamplerState CasimirProbeLinearClamp : register(s0);

[numthreads(64, 1, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint colorSrv = gParams[0].x;
  uint environmentSrv = gParams[0].y;
  uint outputUav = gParams[0].z;
  uint size = max(gParams[0].w, 1u);
  Texture2D<float4> color = ResourceDescriptorHeap[
      NonUniformResourceIndex(colorSrv)];
  TextureCube<float4> environment = ResourceDescriptorHeap[
      NonUniformResourceIndex(environmentSrv)];
  RWByteAddressBuffer output = ResourceDescriptorHeap[
      NonUniformResourceIndex(outputUav)];

  float index = (float)threadId.x + 0.5;
  float z = 1.0 - 2.0 * index / 64.0;
  float radius = sqrt(saturate(1.0 - z * z));
  float phi = index * 2.39996322973;
  float3 direction = float3(radius * cos(phi), z, radius * sin(phi));
  output.Store4(
      threadId.x * 16u,
      asuint(environment.SampleLevel(
          CasimirProbeLinearClamp, direction, 0.0)));

  if (threadId.x < 8u) {
    uint x = min((threadId.x * size + size / 2u) / 8u, size - 1u);
    float4 center = color.Load(int3(x, size / 2u, 0));
    output.Store4((64u + threadId.x) * 16u, asuint(center));
  }
}
`;

const CUBE_FACE_SKY_MS_HLSL = String.raw`
struct CubeSkyVertex {
  float4 position : SV_Position;
  float2 clip : TEXCOORD0;
};

[outputtopology("triangle")]
[numthreads(3, 1, 1)]
void CubeSkyMSMain(
    in uint3 groupId : SV_GroupID,
    in uint3 groupThread : SV_GroupThreadID,
    out vertices CubeSkyVertex vertices[3],
    out indices uint3 triangles[1]) {
  SetMeshOutputCounts(3, 1);
  vertices[0].position = float4(-1.0, -1.0, 0.0, 1.0);
  vertices[0].clip = float2(-1.0, -1.0);
  vertices[1].position = float4(3.0, -1.0, 0.0, 1.0);
  vertices[1].clip = float2(3.0, -1.0);
  vertices[2].position = float4(-1.0, 3.0, 0.0, 1.0);
  vertices[2].clip = float2(-1.0, 3.0);
  triangles[0] = uint3(0u, 1u, 2u);
}
`;

const CUBE_FACE_SKY_PS_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };
SamplerState CasimirCubeLinearClamp : register(s0);

struct CubeSkyVertex {
  float4 position : SV_Position;
  float2 clip : TEXCOORD0;
};

float2 CasimirCubeEquirectUv(float3 direction) {
  return float2(
      atan2(direction.z, direction.x) / 6.28318530718 + 0.5,
      0.5 + asin(clamp(direction.y, -1.0, 1.0)) / 3.14159265359);
}

float3 CasimirCubeDirection(float3 direction, bool flipX) {
  // Three.js cube textures use the OpenGL/WebGPU lookup convention while
  // native D3D12 TextureCube sampling converts X only when requested.
  return float3(flipX ? -direction.x : direction.x,
                direction.y, direction.z);
}

float4 CubeSkyPS(CubeSkyVertex input) : SV_Target0 {
  ByteAddressBuffer frame = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].x)];
  uint2 screenSize = asuint(frame.Load2(224u));
  uint bgMapSrv = frame.Load(1116u);
  uint environmentFlags = frame.Load(1052u);
  float bgBlurriness = saturate(asfloat(frame.Load(1392u)));
  uint backgroundPmremTableSrv = frame.Load(1396u);
  if (bgMapSrv == 0u && backgroundPmremTableSrv == 0u) {
    return float4(max(asfloat(frame.Load3(1040u)), 0.0), 1.0);
  }
  const float4x4 inverseViewProjection = float4x4(
      asfloat(frame.Load4(64u)),
      asfloat(frame.Load4(80u)),
      asfloat(frame.Load4(96u)),
      asfloat(frame.Load4(112u)));
  float2 ndc = input.position.xy / max(float2(screenSize), 1.0) *
      2.0 - 1.0;
  ndc.y = -ndc.y;
  float4 farWorld = mul(
      float4(ndc, 1.0e-5, 1.0), inverseViewProjection);
  farWorld.xyz /= max(abs(farWorld.w), 1.0e-6);
  float3 direction = normalize(
      farWorld.xyz - asfloat(frame.Load3(192u)));
  float intensity = max(asfloat(frame.Load(1124u)), 0.0);
  if (bgBlurriness > 0.001 && backgroundPmremTableSrv != 0u) {
    ByteAddressBuffer backgroundPmremTable = ResourceDescriptorHeap[
        NonUniformResourceIndex(backgroundPmremTableSrv)];
    float backgroundMip = 5.0 * bgBlurriness * (2.0 - bgBlurriness);
    uint backgroundMipLow = min((uint)floor(backgroundMip), 5u);
    uint backgroundMipHigh = min(backgroundMipLow + 1u, 5u);
    uint backgroundLowSrv =
        backgroundPmremTable.Load(backgroundMipLow * 4u);
    uint backgroundHighSrv =
        backgroundPmremTable.Load(backgroundMipHigh * 4u);
    TextureCube<float4> backgroundLow = ResourceDescriptorHeap[
        NonUniformResourceIndex(backgroundLowSrv)];
    TextureCube<float4> backgroundHigh = ResourceDescriptorHeap[
        NonUniformResourceIndex(backgroundHighSrv)];
    float3 backgroundDirection = CasimirCubeDirection(
        direction, (environmentFlags & 64u) != 0u);
    float3 blurred = lerp(
        backgroundLow.SampleLevel(
            CasimirCubeLinearClamp, backgroundDirection, 0.0).rgb,
        backgroundHigh.SampleLevel(
            CasimirCubeLinearClamp, backgroundDirection, 0.0).rgb,
        frac(backgroundMip)) * intensity;
    return float4(blurred, 1.0);
  }
  if ((environmentFlags & 16u) != 0u) {
    TextureCube<float4> background = ResourceDescriptorHeap[
        NonUniformResourceIndex(bgMapSrv)];
    return float4(background.SampleLevel(
        CasimirCubeLinearClamp,
        CasimirCubeDirection(
            direction, (environmentFlags & 64u) != 0u),
        0.0).rgb * intensity, 1.0);
  }
  Texture2D<float4> background = ResourceDescriptorHeap[
      NonUniformResourceIndex(bgMapSrv)];
  return float4(background.SampleLevel(
      CasimirCubeLinearClamp,
      CasimirCubeEquirectUv(direction),
      0.0).rgb * intensity, 1.0);
}
`;

const CUBE_FACE_FORWARD_PS_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };
SamplerState CasimirCubeLinearClamp : register(s0);

struct VertexOut {
  float4 position : SV_Position;
  float3 worldPosition : TEXCOORD0;
  float3 worldNormal : TEXCOORD1;
  float4 worldTangent : TEXCOORD2;
  float2 uv0 : TEXCOORD3;
  float2 motionVector : TEXCOORD4;
  uint materialIndex : TEXCOORD5;
  uint meshletId : TEXCOORD6;
  uint instanceFlags : TEXCOORD7;
  float4 instanceColor : TEXCOORD8;
  uint clipProfileIndex : TEXCOORD9;
};

float4x4 LoadMatrix(ByteAddressBuffer data, uint offset) {
  return float4x4(
    asfloat(data.Load4(offset + 0u)),
    asfloat(data.Load4(offset + 16u)),
    asfloat(data.Load4(offset + 32u)),
    asfloat(data.Load4(offset + 48u)));
}

float3 CasimirCubeDirection(float3 direction, bool flipX) {
  return float3(flipX ? -direction.x : direction.x,
                direction.y, direction.z);
}

${PBR_COMMON_HLSL}

float3 CasimirCubeSampleEnvironment(
    uint srv, float3 direction, float lod, bool cube, bool flipX) {
  if (srv == 0u) return 0.0;
  if (cube) {
    if (flipX) direction.x = -direction.x;
    TextureCube<float4> textureCube = ResourceDescriptorHeap[
        NonUniformResourceIndex(srv)];
    return textureCube.SampleLevel(
        CasimirCubeLinearClamp, direction, lod).rgb;
  }
  Texture2D<float4> texture = ResourceDescriptorHeap[
      NonUniformResourceIndex(srv)];
  float2 uv = float2(
      atan2(direction.z, direction.x) / 6.28318530718 + 0.5,
      0.5 + asin(clamp(direction.y, -1.0, 1.0)) / 3.14159265359);
  return texture.SampleLevel(CasimirCubeLinearClamp, uv, lod).rgb;
}

float3 CasimirCubeShade(
    VertexOut input, bool frontFace) {
  ByteAddressBuffer frame = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].x)];
  uint materialIndex = input.materialIndex;
  uint materialExtSrv = frame.Load(1104u);
  ByteAddressBuffer materials = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(292u))];
  uint offset = materialIndex * 64u;
  float4 colorOpacity = asfloat(materials.Load4(offset));
  float4 emissive = asfloat(materials.Load4(offset + 16u));
  float4 roughMetalCut = asfloat(materials.Load4(offset + 32u));
  uint materialFlags = materials.Load(offset + 44u);
  uint baseSrv = materials.Load(offset + 48u);
  uint normalSrv = materials.Load(offset + 52u);
  uint metalAoSrv = materials.Load(offset + 56u);
  uint emissiveSrv = materials.Load(offset + 60u);
  uint extFlags = 0u;
  float2 normalScale = 1.0.xx;
  if (materialExtSrv != 0u) {
    ByteAddressBuffer extensions = ResourceDescriptorHeap[
        NonUniformResourceIndex(materialExtSrv)];
    uint extOffset = materialIndex * 64u;
    extFlags = extensions.Load(extOffset + 48u);
    uint packedScales = extensions.Load(extOffset + 60u);
    normalScale = float2(
        (float)(packedScales & 255u),
        (float)((packedScales >> 8u) & 255u)) / 63.75 - 2.0;
  }
  float2 uv = input.uv0;
  if ((extFlags & 1u) != 0u && materialExtSrv != 0u) {
    ByteAddressBuffer extensions = ResourceDescriptorHeap[
        NonUniformResourceIndex(materialExtSrv)];
    uint extOffset = materialIndex * 64u;
    float4 transform0 = asfloat(extensions.Load4(extOffset));
    float4 transform1 = asfloat(extensions.Load4(extOffset + 16u));
    float2 scaled = uv - transform1.zw;
    float2 rotated = float2(
        transform1.x * scaled.x + transform1.y * scaled.y,
        -transform1.y * scaled.x + transform1.x * scaled.y);
    uv = rotated * transform0.xy + transform1.zw + transform0.zw;
  }
  Texture2D<float4> baseTexture = ResourceDescriptorHeap[
      NonUniformResourceIndex(baseSrv)];
  float4 baseSample = baseTexture.SampleLevel(
      CasimirCubeLinearClamp, uv, 0.0);
  float3 albedo = colorOpacity.rgb * baseSample.rgb *
      input.instanceColor.rgb;
  float alpha = colorOpacity.a * baseSample.a * input.instanceColor.a;
  if (((materialFlags >> 2u) & 3u) == 1u &&
      alpha < roughMetalCut.z) {
    discard;
  }
  float roughness = saturate(roughMetalCut.x);
  float metallic = saturate(roughMetalCut.y);
  if ((materialFlags & 0x300u) == 0x200u) {
    metallic = saturate((alpha - 0.5) * 2.0);
    alpha = 1.0;
  }
  float ao = 1.0;
  if (metalAoSrv != 0u) {
    Texture2D<float4> metalAoTexture = ResourceDescriptorHeap[
        NonUniformResourceIndex(metalAoSrv)];
    float4 metalAo = metalAoTexture.SampleLevel(
        CasimirCubeLinearClamp, uv, 0.0);
    ao = saturate(metalAo.g);
  }
  float3 normal = normalize(input.worldNormal);
  if ((materialFlags & 0xC0u) != 0u && normalSrv != 0u) {
    Texture2D<float4> normalTexture = ResourceDescriptorHeap[
        NonUniformResourceIndex(normalSrv)];
    float4 normalRough = normalTexture.SampleLevel(
        CasimirCubeLinearClamp, uv, 0.0);
    float2 nxy = normalRough.rg * 2.0 - 1.0;
    if ((materialFlags & 0x20u) != 0u) nxy.y = -nxy.y;
    nxy *= normalScale;
    float3 tangent = input.worldTangent.xyz -
        normal * dot(normal, input.worldTangent.xyz);
    if (length(tangent) < 1.0e-5) {
      tangent = normalize(cross(
          abs(normal.y) < 0.9 ? float3(0.0, 1.0, 0.0) :
          float3(1.0, 0.0, 0.0), normal));
    }
    tangent = normalize(tangent);
    float3 bitangent = normalize(
        cross(normal, tangent) * input.worldTangent.w);
    normal = normalize(tangent * nxy.x + bitangent * nxy.y +
        normal * sqrt(saturate(1.0 - dot(nxy, nxy))));
  }
  float3 cameraPosition = asfloat(frame.Load3(192u));
  float3 viewDirection = normalize(cameraPosition - input.worldPosition);
  float nDotV = max(dot(normal, viewDirection), 1.0e-4);
  float3 f0 = lerp(0.04.xxx, albedo, metallic);
  uint phongExtSrv = frame.Load(1104u);
  if (phongExtSrv != 0u) {
    ByteAddressBuffer phongExt = ResourceDescriptorHeap[
        NonUniformResourceIndex(phongExtSrv)];
    uint phongExtOffset = materialIndex * 64u;
    uint phongExtFlags = phongExt.Load(phongExtOffset + 48u);
    if ((phongExtFlags & 0x80u) != 0u) {
      f0 = max(asfloat(phongExt.Load(
          phongExtOffset + 40u)), 0.0).xxx;
    }
  }
  float3 fresnel = f0 + (1.0 - f0) * pow(1.0 - nDotV, 5.0);
  float3 direct = 0.0;
  uint lightCount = min(frame.Load(240u), 16u);
  uint lightSrv = frame.Load(304u);
  if (lightSrv != 0u) {
    ByteAddressBuffer lights = ResourceDescriptorHeap[
        NonUniformResourceIndex(lightSrv)];
    for (uint lightIndex = 0u; lightIndex < lightCount; ++lightIndex) {
      CasimirLight light = CasimirLoadLight(lights, lightIndex);
      float3 toLight;
      float distanceToLight;
      float attenuation = CasimirLightAttenuation(
          light, input.worldPosition, toLight, distanceToLight);
      float nDotL = saturate(dot(normal, toLight));
      if (attenuation <= 0.0 || nDotL <= 0.0) continue;
      float3 halfway = normalize(toLight + viewDirection);
      float distribution = CasimirDistributionGGX(
          max(dot(normal, halfway), 0.0), roughness);
      float3 specularFresnel = f0 + (1.0 - f0) *
          pow(saturate(1.0 - max(dot(halfway, viewDirection), 0.0)), 5.0);
      float3 diffuse = albedo * (1.0 - metallic) / CasimirPi;
      float3 specular = distribution * specularFresnel /
          max(4.0 * nDotV * nDotL, 1.0e-4);
      direct += (diffuse + specular) * light.color *
          light.intensity * attenuation * nDotL;
    }
  }
  uint environmentFlags = frame.Load(1052u);
  float3 hemiSky = asfloat(frame.Load3(1004u));
  float3 hemiGround = asfloat(frame.Load3(1016u));
  float3 hemisphere = lerp(
      hemiGround, hemiSky, saturate(normal.y * 0.5 + 0.5)) *
      max(asfloat(frame.Load(1028u)), 0.0);
  float3 ambient = (hemisphere + asfloat(frame.Load3(992u))) *
      albedo * (1.0 - metallic) * ao / CasimirPi;
  float3 reflectionDirection = reflect(-viewDirection, normal);
  float3 environment = 0.0;
  uint envMapSrv = frame.Load(1112u);
  uint bgMapSrv = frame.Load(1116u);
  bool fromSceneEnvironment = envMapSrv != 0u;
  uint environmentDiffuseSrv = envMapSrv != 0u ? envMapSrv : bgMapSrv;
  bool environmentIsCube = fromSceneEnvironment
      ? (environmentFlags & 32u) != 0u
      : (environmentFlags & 16u) != 0u;
  bool environmentFlipX = fromSceneEnvironment
      ? (environmentFlags & 128u) != 0u
      : (environmentFlags & 64u) != 0u;
  float environmentIntensity = max(
      asfloat(frame.Load(fromSceneEnvironment ? 1120u : 1124u)), 0.0);
  float3 environmentDiffuse = 0.0;
  if (environmentDiffuseSrv != 0u) {
    uint pmremTableSrv = fromSceneEnvironment
        ? frame.Load(1144u)
        : 0u;
    if (environmentIsCube && pmremTableSrv != 0u) {
      ByteAddressBuffer pmremTable = ResourceDescriptorHeap[
          NonUniformResourceIndex(pmremTableSrv)];
      uint irradianceSrv = pmremTable.Load(24u);
      environmentDiffuse = CasimirCubeSampleEnvironment(
          irradianceSrv,
          CasimirCubeDirection(normal, environmentFlipX),
          0.0,
          true,
          false);
    } else {
      environmentDiffuse = CasimirCubeSampleEnvironment(
          environmentDiffuseSrv,
          environmentIsCube
              ? CasimirCubeDirection(normal, environmentFlipX)
              : normal,
          5.0,
          environmentIsCube,
          false);
    }
    environmentDiffuse = max(
        environmentDiffuse * environmentIntensity, 0.0);
  }
  if (envMapSrv == 0u) envMapSrv = bgMapSrv;
  if (envMapSrv != 0u) {
    bool isCube = envMapSrv == bgMapSrv
        ? (environmentFlags & 16u) != 0u
        : (environmentFlags & 32u) != 0u;
    environment = CasimirCubeSampleEnvironment(
        envMapSrv, reflectionDirection, roughness * roughness * 5.0, isCube,
        isCube && (environmentFlags & 128u) != 0u) *
        max(asfloat(frame.Load(1120u)), 1.0);
  }
  float3 materialSpecular = 0.0;
  if (materialExtSrv != 0u) {
    ByteAddressBuffer extensions = ResourceDescriptorHeap[
        NonUniformResourceIndex(materialExtSrv)];
    uint extOffset = materialIndex * 64u;
    uint materialEnvFlags = extensions.Load(extOffset + 56u);
    uint materialEnvSrv = extensions.Load(extOffset + 52u);
    if ((materialEnvFlags & 1u) != 0u && materialEnvSrv != 0u) {
      float3 materialDirection = reflectionDirection;
      if ((materialEnvFlags & 4u) != 0u) {
        float ratio = clamp(
            asfloat(extensions.Load(extOffset + 44u)), 0.01, 0.99);
        materialDirection = refract(-viewDirection, normal, ratio);
      }
      materialSpecular = CasimirCubeSampleEnvironment(
          materialEnvSrv,
          materialDirection,
          (materialEnvFlags & 64u) != 0u ? 0.0 : roughness * roughness * 5.0,
          (materialEnvFlags & 2u) != 0u,
          (materialEnvFlags & 32u) != 0u) *
          max(asfloat(frame.Load(1120u)), 0.0) *
          ((extFlags & 0xC0u) != 0u
              ? 1.0
              : ((materialEnvFlags >> 8u) & 255u) * (2.0 / 255.0));
    }
  }
  float3 reflection = (environment + materialSpecular) * fresnel * ao;
  float3 emissiveSample = 1.0.xxx;
  if (emissiveSrv != 0u) {
    Texture2D<float4> emissiveTexture = ResourceDescriptorHeap[
        NonUniformResourceIndex(emissiveSrv)];
    emissiveSample = emissiveTexture.SampleLevel(
        CasimirCubeLinearClamp, uv, 0.0).rgb;
  }
  float3 emissiveColor = emissive.rgb * emissiveSample *
      max(emissive.a, 0.0);
  if ((materialFlags & 0x20000u) != 0u || (extFlags & 2u) != 0u) {
    return albedo + emissiveColor;
  }
  float3 diffuseEnvironment = albedo * (1.0 - metallic) *
      environmentDiffuse * ao;
  return direct + ambient + diffuseEnvironment + reflection +
      emissiveColor;
}

float4 CubeForwardPS(
    VertexOut input,
    bool frontFace : SV_IsFrontFace) : SV_Target0 {
  return float4(CasimirCubeShade(input, frontFace), 1.0);
}
`;

const INSTANCE_CULL_AS_HLSL = `
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

bool SphereOutsidePlane(float4 plane, float3 center, float radius) {
  return dot(plane.xyz, center) + plane.w < -radius * length(plane.xyz);
}

[numthreads(64, 1, 1)]
void CSMain(uint3 dispatchThreadId : SV_DispatchThreadID) {
  uint instanceIndex = dispatchThreadId.x;
  uint frameSrv = gParams[0].x;
  uint instanceCount = gParams[0].z;
  uint maxAsGroups = gParams[2].x;
  uint cullFlags = gParams[2].y;
  uint asGroups = 0u;
  uint meshletBase = 0u;
  uint meshletCount = 0u;
  uint bucket = 5u;

  if (instanceIndex < instanceCount) {
    ByteAddressBuffer frame =
        ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
    uint geometryLodSrv = frame.Load(1376u);
    if (geometryLodSrv != 0u) {
      ByteAddressBuffer instances =
          ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(296u))];
      ByteAddressBuffer materials =
          ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(292u))];
      ByteAddressBuffer geometryLods =
          ResourceDescriptorHeap[NonUniformResourceIndex(geometryLodSrv)];

      uint instOff = instanceIndex * 240u;
      float4 world0 = asfloat(instances.Load4(instOff + 0u));
      float4 world1 = asfloat(instances.Load4(instOff + 16u));
      float4 world2 = asfloat(instances.Load4(instOff + 32u));
      float4 world3 = asfloat(instances.Load4(instOff + 48u));
      uint geomIndex = instances.Load(instOff + 164u);
      uint materialIndex = instances.Load(instOff + 168u);
      uint instanceFlags = instances.Load(instOff + 172u);
      uint matFlags = materials.Load(materialIndex * 64u + 44u);

      uint lodOff = geomIndex * 128u;
      float4 bs = asfloat(geometryLods.Load4(lodOff + 0u));
      uint lodCount = min(geometryLods.Load(lodOff + 16u), 6u);
      float3 center = world0.xyz * bs.x + world1.xyz * bs.y +
                      world2.xyz * bs.z + world3.xyz;
      float maxScale = max(
          length(world0.xyz),
          max(length(world1.xyz), length(world2.xyz)));
      float radius = bs.w * maxScale;

      bool outside = false;
      if ((instanceFlags & 2u) == 0u && (cullFlags & 1u) == 0u) {
        float4 vp0 = asfloat(frame.Load4(0u));
        float4 vp1 = asfloat(frame.Load4(16u));
        float4 vp2 = asfloat(frame.Load4(32u));
        float4 vp3 = asfloat(frame.Load4(48u));
        float4 r0 = float4(vp0.x, vp1.x, vp2.x, vp3.x);
        float4 r1 = float4(vp0.y, vp1.y, vp2.y, vp3.y);
        float4 r2 = float4(vp0.z, vp1.z, vp2.z, vp3.z);
        float4 r3 = float4(vp0.w, vp1.w, vp2.w, vp3.w);
        // Reversed-Z D3D12 clip space: far is r2, near is r3 - r2.
        outside =
            SphereOutsidePlane(r3 + r0, center, radius) ||
            SphereOutsidePlane(r3 - r0, center, radius) ||
            SphereOutsidePlane(r3 + r1, center, radius) ||
            SphereOutsidePlane(r3 - r1, center, radius) ||
            SphereOutsidePlane(r2, center, radius) ||
            SphereOutsidePlane(r3 - r2, center, radius);
      }

      if (!outside && lodCount > 0u) {
        uint selectedLod = 0u;
        if (lodCount > 1u) {
          float3 cameraPos = asfloat(frame.Load4(192u)).xyz;
          float lodScale = asfloat(frame.Load(1380u));
          float lodThreshold = max(asfloat(frame.Load(1384u)), 1.0e-4);
          uint lodFlags = frame.Load(1388u);
          float dist = max(0.01, length(center - cameraPos) - radius);
          float pixelFactor = (lodFlags & 1u) != 0u
              ? (lodScale / dist)
              : lodScale;
          for (uint l = 0u; l < lodCount; l++) {
            float lodError = asfloat(
                geometryLods.Load(lodOff + 32u + l * 16u + 8u));
            if (lodError * maxScale * pixelFactor <= lodThreshold) {
              selectedLod = l;
            }
          }
        }
        uint4 lodEntry =
            geometryLods.Load4(lodOff + 32u + selectedLod * 16u);
        meshletBase = lodEntry.x;
        meshletCount = lodEntry.y;
        if (meshletCount > 0u) {
          bool doubleSided = (matFlags & 16u) != 0u;
          uint shaderClass = matFlags & 3u;
          bool wireframe = (matFlags & 0x200000u) != 0u;
          bool decal = !wireframe && shaderClass == 3u &&
              gParams[1].z != 0u;
          bool transparent =
              ((matFlags >> 2u) & 3u) == 2u || shaderClass == 1u;
          bucket = wireframe
              ? 4u
              : decal
                ? 3u
                : transparent
                  ? 2u
                  : (doubleSided ? 1u : 0u);
          asGroups = (meshletCount + 31u) / 32u;
        }
      }
    }
  }

  uint bucketUavs[5] = {
    gParams[0].y,
    gParams[0].w,
    gParams[1].x,
    gParams[1].y,
    gParams[1].w,
  };
  [unroll]
  for (uint b = 0u; b < 5u; b++) {
    bool match = (asGroups > 0u) && (bucket == b);
    uint count = match ? asGroups : 0u;
    uint waveGroups = WaveActiveSum(count);
    if (waveGroups > 0u) {
      uint laneGroupOffset = WavePrefixSum(count);
      uint waveBase = 0u;
      RWByteAddressBuffer visibleArgs =
          ResourceDescriptorHeap[NonUniformResourceIndex(bucketUavs[b])];
      if (WaveIsFirstLane()) {
        visibleArgs.InterlockedAdd(12u, waveGroups, waveBase);
        uint newTotal = min(waveBase + waveGroups, maxAsGroups);
        uint gx = min(newTotal, 65535u);
        uint gy = newTotal > 0u ? ((newTotal + 65534u) / 65535u) : 1u;
        visibleArgs.InterlockedMax(0u, gx);
        visibleArgs.InterlockedMax(4u, gy);
      }
      waveBase = WaveReadLaneFirst(waveBase);
      if (match) {
        uint slotBase = waveBase + laneGroupOffset;
        for (uint g = 0u; g < asGroups; g++) {
          uint slot = slotBase + g;
          if (slot < maxAsGroups) {
            uint chunkStart = meshletBase + g * 32u;
            uint chunkCount = min(32u, meshletCount - g * 32u);
            uint word1 = (chunkStart & 0x03FFFFFFu) |
                (((chunkCount - 1u) & 0x3Fu) << 26u);
            visibleArgs.Store2(
                16u + slot * 8u,
                uint2(instanceIndex, word1));
          }
        }
      }
    }
  }
}
`;

const CASIMIR_RASTER_FLAG_WIREFRAME = 4;

const MESHLET_AMPLIFICATION_SHADER_HLSL = `
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

struct CasimirMeshPayload {
  uint instanceIndex;
  uint meshletIds[32];
};

groupshared CasimirMeshPayload sPayload;
groupshared uint sVisibleCount;

bool SphereOutsidePlane(float4 plane, float3 center, float radius) {
  return dot(plane.xyz, center) + plane.w < -radius * length(plane.xyz);
}

[numthreads(32, 1, 1)]
void ASMain(uint3 groupId : SV_GroupID,
            uint3 groupThread : SV_GroupThreadID) {
  uint lane = groupThread.x;
  if (lane == 0u) sVisibleCount = 0u;
  GroupMemoryBarrierWithGroupSync();

  ByteAddressBuffer asWork = ResourceDescriptorHeap[
      NonUniformResourceIndex(gParams[0].y)];
  uint totalGroups = asWork.Load(12u);
  uint workIndex = groupId.y * 65535u + groupId.x;
  bool validGroup = workIndex < totalGroups;
  uint2 item = validGroup
      ? asWork.Load2(16u + workIndex * 8u)
      : uint2(0u, 0u);
  uint instanceIndex = item.x;
  uint meshletStart = item.y & 0x03FFFFFFu;
  uint chunkCount = validGroup
      ? (((item.y >> 26u) & 0x3Fu) + 1u)
      : 0u;
  uint meshletId = meshletStart + lane;
  bool visible = false;

  if (validGroup && lane < chunkCount) {
    uint frameSrv = gParams[0].x;
    ByteAddressBuffer frame =
        ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
    ByteAddressBuffer instances = ResourceDescriptorHeap[
        NonUniformResourceIndex(frame.Load(296u))];
    ByteAddressBuffer materials = ResourceDescriptorHeap[
        NonUniformResourceIndex(frame.Load(292u))];
    ByteAddressBuffer descriptors = ResourceDescriptorHeap[
        NonUniformResourceIndex(frame.Load(280u))];
    uint instOff = instanceIndex * 240u;
    float4 world0 = asfloat(instances.Load4(instOff + 0u));
    float4 world1 = asfloat(instances.Load4(instOff + 16u));
    float4 world2 = asfloat(instances.Load4(instOff + 32u));
    float4 world3 = asfloat(instances.Load4(instOff + 48u));
    uint materialIndex = instances.Load(instOff + 168u);
    uint instanceFlags = instances.Load(instOff + 172u);
    uint matFlags = materials.Load(materialIndex * 64u + 44u);
    uint depthFilter = gParams[1].x;
    bool noDepth = (instanceFlags & 8u) != 0u;
    bool depthAccepted =
        !((depthFilter == 0u && noDepth) ||
          (depthFilter == 1u && !noDepth));

    if (depthAccepted) {
      uint descOff = meshletId * 60u;
      float3 centerLocal = asfloat(descriptors.Load3(descOff + 16u));
      float radiusLocal = asfloat(descriptors.Load(descOff + 28u));
      float3 center = world0.xyz * centerLocal.x +
          world1.xyz * centerLocal.y +
          world2.xyz * centerLocal.z + world3.xyz;
      float scaleX = length(world0.xyz);
      float scaleY = length(world1.xyz);
      float scaleZ = length(world2.xyz);
      float maxScale = max(scaleX, max(scaleY, scaleZ));
      float radius = radiusLocal * maxScale;
      bool outside = false;
      if ((instanceFlags & 2u) == 0u) {
        float4 vp0 = asfloat(frame.Load4(0u));
        float4 vp1 = asfloat(frame.Load4(16u));
        float4 vp2 = asfloat(frame.Load4(32u));
        float4 vp3 = asfloat(frame.Load4(48u));
        float4 r0 = float4(vp0.x, vp1.x, vp2.x, vp3.x);
        float4 r1 = float4(vp0.y, vp1.y, vp2.y, vp3.y);
        float4 r2 = float4(vp0.z, vp1.z, vp2.z, vp3.z);
        float4 r3 = float4(vp0.w, vp1.w, vp2.w, vp3.w);
        outside =
            SphereOutsidePlane(r3 + r0, center, radius) ||
            SphereOutsidePlane(r3 - r0, center, radius) ||
            SphereOutsidePlane(r3 + r1, center, radius) ||
            SphereOutsidePlane(r3 - r1, center, radius) ||
            SphereOutsidePlane(r2, center, radius) ||
            SphereOutsidePlane(r3 - r2, center, radius);
      }

      bool doubleSided = (matFlags & 16u) != 0u;
      uint shaderClass = matFlags & 3u;
      bool wireframe = (matFlags & 0x200000u) != 0u;
      bool decal = !wireframe && shaderClass == 3u;
      bool transparent =
          ((matFlags >> 2u) & 3u) == 2u || shaderClass == 1u;
      bool coneBackFace = false;
      if (!outside && !doubleSided && !wireframe && !decal &&
          !transparent && (instanceFlags & 2u) == 0u) {
        float4 cone = asfloat(descriptors.Load4(descOff + 44u));
        if (cone.w < 0.999) {
          float det = dot(cross(world0.xyz, world1.xyz), world2.xyz);
          bool uniformPositiveScale =
              det > 0.0 && maxScale > 1.0e-5 &&
              abs(scaleX - scaleY) <= maxScale * 1.0e-3 &&
              abs(scaleX - scaleZ) <= maxScale * 1.0e-3;
          if (uniformPositiveScale) {
            float3 worldConeRaw =
                world0.xyz * cone.x +
                world1.xyz * cone.y +
                world2.xyz * cone.z;
            float coneLength = length(worldConeRaw);
            if (coneLength > 1.0e-5) {
              float3 worldConeAxis = worldConeRaw / coneLength;
              float3 cameraPos = asfloat(frame.Load4(192u)).xyz;
              float3 toCluster = center - cameraPos;
              coneBackFace =
                  dot(toCluster, worldConeAxis) >=
                  cone.w * length(toCluster) + radius;
            }
          }
        }
      }
      visible = !outside && !coneBackFace;
    }
  }

  if (lane == 0u) sPayload.instanceIndex = instanceIndex;
  uint dispatchCount;
  if (WaveGetLaneCount() == 32u) {
    const uint laneOffset = WavePrefixCountBits(visible);
    const uint waveTotal = WaveActiveCountBits(visible);
    if (visible) {
      sPayload.meshletIds[laneOffset] = meshletId;
    }
    dispatchCount = waveTotal;
  } else {
    if (visible) {
      uint outSlot;
      InterlockedAdd(sVisibleCount, 1u, outSlot);
      sPayload.meshletIds[outSlot] = meshletId;
    }
    GroupMemoryBarrierWithGroupSync();
    dispatchCount = sVisibleCount;
  }
  DispatchMesh(dispatchCount, 1u, 1u, sPayload);
}
`;

const CULL_COMPUTE_HLSL = `
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

bool SphereOutsidePlane(float4 plane, float3 center, float radius) {
  return dot(plane.xyz, center) + plane.w < -radius * length(plane.xyz);
}

[numthreads(64, 1, 1)]
void CSMain(uint3 groupId : SV_GroupID,
            uint3 groupThreadId : SV_GroupThreadID) {
  uint drawIndex = (groupId.y * 65535u + groupId.x) * 64u + groupThreadId.x;
  uint candidatePairsSrv = gParams[2].y;
  uint maxVisibleSlots = gParams[2].x;
  if (maxVisibleSlots == 0u) maxVisibleSlots = 65535u;

  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame =
      ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];

  uint drawCount = gParams[0].z;
  uint2 pair = uint2(0u, 0u);
  if (candidatePairsSrv != 0u) {
    ByteAddressBuffer candidatePairs =
        ResourceDescriptorHeap[NonUniformResourceIndex(candidatePairsSrv)];
    drawCount = min(candidatePairs.Load(0u), gParams[0].z);
    if (drawIndex >= drawCount) return;
    pair = candidatePairs.Load2(16u + drawIndex * 8u);
  } else {
    if (drawIndex >= drawCount) return;
    ByteAddressBuffer drawTable =
        ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(300u))];
    pair = drawTable.Load2(drawIndex * 8u);
  }

  ByteAddressBuffer descriptors =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(280u))];
  ByteAddressBuffer instances =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(296u))];
  ByteAddressBuffer materials =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(292u))];
  uint instanceOffset = pair.x * 240u;
  uint descOffset = pair.y * 60u;
  float4 world0 = asfloat(instances.Load4(instanceOffset + 0u));
  float4 world1 = asfloat(instances.Load4(instanceOffset + 16u));
  float4 world2 = asfloat(instances.Load4(instanceOffset + 32u));
  float4 world3 = asfloat(instances.Load4(instanceOffset + 48u));
  float3 centerLocal = asfloat(descriptors.Load3(descOffset + 16u));
  float radiusLocal = asfloat(descriptors.Load(descOffset + 28u));
  float3 center = world0.xyz * centerLocal.x +
                  world1.xyz * centerLocal.y +
                  world2.xyz * centerLocal.z + world3.xyz;
  float scaleX = length(world0.xyz);
  float scaleY = length(world1.xyz);
  float scaleZ = length(world2.xyz);
  float maxScale = max(scaleX, max(scaleY, scaleZ));
  float radius = radiusLocal * maxScale;
  uint materialIndex = instances.Load(instanceOffset + 168u);
  uint instanceFlags = instances.Load(instanceOffset + 172u);
  uint flags = materials.Load(materialIndex * 64u + 44u);

  float4 vp0 = asfloat(frame.Load4(0u));
  float4 vp1 = asfloat(frame.Load4(16u));
  float4 vp2 = asfloat(frame.Load4(32u));
  float4 vp3 = asfloat(frame.Load4(48u));
  float4 r0 = float4(vp0.x, vp1.x, vp2.x, vp3.x);
  float4 r1 = float4(vp0.y, vp1.y, vp2.y, vp3.y);
  float4 r2 = float4(vp0.z, vp1.z, vp2.z, vp3.z);
  float4 r3 = float4(vp0.w, vp1.w, vp2.w, vp3.w);
  bool outside = SphereOutsidePlane(r3 + r0, center, radius) ||
                 SphereOutsidePlane(r3 - r0, center, radius) ||
                 SphereOutsidePlane(r3 + r1, center, radius) ||
                 SphereOutsidePlane(r3 - r1, center, radius) ||
                 SphereOutsidePlane(r2, center, radius) ||
                 SphereOutsidePlane(r3 - r2, center, radius);
  if ((instanceFlags & 2u) != 0u) {
    outside = false;
  }

  bool doubleSided = (flags & 16u) != 0u;
  uint shaderClass = flags & 3u;
  bool wireframe = (flags & 0x200000u) != 0u;
  bool decal = !wireframe && shaderClass == 3u && gParams[1].z != 0u;
  bool transparent = ((flags >> 2u) & 3u) == 2u || shaderClass == 1u;

  bool coneBackFace = false;
  if (!outside && !doubleSided && !wireframe && !decal && !transparent &&
      (instanceFlags & 2u) == 0u) {
    float4 cone = asfloat(descriptors.Load4(descOffset + 44u));
    if (cone.w < 0.999) {
      float det = dot(cross(world0.xyz, world1.xyz), world2.xyz);
      bool uniformPositiveScale =
          det > 0.0 && maxScale > 1.0e-5 &&
          abs(scaleX - scaleY) <= maxScale * 1.0e-3 &&
          abs(scaleX - scaleZ) <= maxScale * 1.0e-3;
      if (uniformPositiveScale) {
        float3 worldConeRaw =
            world0.xyz * cone.x + world1.xyz * cone.y + world2.xyz * cone.z;
        float coneLen = length(worldConeRaw);
        if (coneLen > 1.0e-5) {
          float3 worldConeAxis = worldConeRaw / coneLen;
          float3 cameraPos = asfloat(frame.Load4(192u)).xyz;
          float3 toCluster = center - cameraPos;
          coneBackFace =
              dot(toCluster, worldConeAxis) >=
              cone.w * length(toCluster) + radius;
        }
      }
    }
  }
  bool visible = !outside && !coneBackFace;
  uint bucket = wireframe
      ? 4u
      : decal
        ? 3u
        : transparent
          ? 2u
          : (doubleSided ? 1u : 0u);

  // Uniform wave-compacted append across all 5 buckets into indirect
  // DispatchMesh argument buffers: header = [gx, gy, 1, totalVisible].
  uint bucketUavs[5] = {
    gParams[0].y,
    gParams[0].w,
    gParams[1].x,
    gParams[1].y,
    gParams[1].w,
  };
  [unroll]
  for (uint b = 0u; b < 5u; b++) {
    bool match = visible && (bucket == b);
    uint waveCount = WaveActiveCountBits(match);
    if (waveCount > 0u) {
      uint laneOffset = WavePrefixCountBits(match);
      uint waveBase = 0u;
      RWByteAddressBuffer visibleArgs =
          ResourceDescriptorHeap[NonUniformResourceIndex(bucketUavs[b])];
      if (WaveIsFirstLane()) {
        visibleArgs.InterlockedAdd(12u, waveCount, waveBase);
        uint newTotal = min(waveBase + waveCount, maxVisibleSlots);
        uint gx = min(newTotal, 65535u);
        uint gy = newTotal > 0u ? ((newTotal + 65534u) / 65535u) : 1u;
        visibleArgs.InterlockedMax(0u, gx);
        visibleArgs.InterlockedMax(4u, gy);
      }
      waveBase = WaveReadLaneFirst(waveBase);
      if (match) {
        uint slot = waveBase + laneOffset;
        if (slot < maxVisibleSlots) {
          visibleArgs.Store2(16u + slot * 8u, pair);
        }
      }
    }
  }
}
`;

const LIGHTING_3A_HLSL = `
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };
static const uint kDirectNdvStatsOffset = ${DIRECT_NDV_STATS_OFFSET}u;
static const uint kDirectNdvHistogramOffset = ${DIRECT_NDV_HISTOGRAM_OFFSET}u;
static const uint kDirectPairNormalDiagOffset = ${DIRECT_PAIR_NORMAL_DIAG_OFFSET}u;
float4x4 LoadMatrix(ByteAddressBuffer data, uint offset) {
  return float4x4(
    asfloat(data.Load4(offset + 0u)),
    asfloat(data.Load4(offset + 16u)),
    asfloat(data.Load4(offset + 32u)),
    asfloat(data.Load4(offset + 48u)));
}
float3 CasimirHash(float3 value) {
  float3 p = frac(value * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return frac((p.xxy + p.yzz) * p.zyx);
}

${PBR_COMMON_HLSL}
${RT_HIT_EVAL_HLSL}
${RESTIR_DI_HLSL}
${RESTIR_GI_HLSL}
${RT_REFLECTION_HLSL}

uint CasimirTraceShadowInstance(
    uint tlasSrv,
    CasimirLight light,
    float3 worldPosition,
    float3 normal,
    float random,
    out float hitDistance) {
  hitDistance = 0.0;
  if (tlasSrv == 0u) return 0u;
  float3 toLight;
  float distance;
  float attenuation = CasimirLightAttenuation(
      light, worldPosition, toLight, distance);
  if (attenuation <= 0.0) return 0u;
  float3 jittered = CasimirSampleCone(
      toLight,
      saturate(light.sourceRadius / max(distance, light.sourceRadius + 0.2)),
      random,
      frac(random * 13.37));
  float3 origin = worldPosition + normal * 0.015 + toLight * 0.012;
  RaytracingAccelerationStructure accel =
      ResourceDescriptorHeap[NonUniformResourceIndex(tlasSrv)];
  RayDesc ray = {
    origin,
    0.008,
    jittered,
    max(distance - 0.015, 0.01),
  };
  RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH |
           RAY_FLAG_FORCE_OPAQUE |
           RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> query;
  query.TraceRayInline(accel, RAY_FLAG_NONE, 0x01u, ray);
  while (query.Proceed()) {}
  if (query.CommittedStatus() != COMMITTED_TRIANGLE_HIT) return 0u;
  hitDistance = query.CommittedRayT();
  return query.CommittedInstanceID() + 1u;
}

void CasimirDiagnosticStoreFloat(
    RWByteAddressBuffer diagnostics,
    uint offset,
    float value) {
  diagnostics.Store(offset, asuint(value));
}

float3 CasimirDecodeOctahedral(float2 encoded) {
  float2 f = encoded * 2.0 - 1.0;
  float3 n = float3(f, 1.0 - abs(f.x) - abs(f.y));
  float2 signs = float2(f.x >= 0.0 ? 1.0 : -1.0, f.y >= 0.0 ? 1.0 : -1.0);
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * signs;
  return normalize(n);
}

float3 CasimirBendNormalTowardView(
    float3 normalRaw,
    float3 viewDirection,
    out float ndvRaw) {
  ndvRaw = dot(normalRaw, viewDirection);
  float3 corrected = normalRaw;
  if (ndvRaw < 0.02) {
    // Preserve the normal's tangential direction and rotate it only to the
    // nearest safe grazing orientation. normalRaw * 1e-4 keeps the vector
    // finite even when normalRaw is exactly opposite to viewDirection.
    float3 tangentPart = normalRaw - viewDirection * ndvRaw;
    corrected = normalize(
        tangentPart + viewDirection * 0.02 + normalRaw * 1.0e-4);
  }
  return normalize(corrected);
}

float3 CasimirAgX(float3 color) {
  const float3x3 inputMatrix = float3x3(
      0.842479062253094, 0.0423282422610123, 0.0423756549057051,
      0.0784335999999992, 0.878468636469772, 0.0784336,
      0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  const float3x3 outputMatrix = float3x3(
      1.19687900512017, -0.0528968517574562, -0.0529716355144438,
      -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
      -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  color = max(mul(inputMatrix, color), 0.0);
  color = clamp((color * (color + 0.0245786) - 0.000090537) /
                (color * (0.983729 * color + 0.4329510) + 0.238081),
                0.0, 1.0);
  return saturate(mul(outputMatrix, color));
}

float3 CasimirLinearToSrgb(float3 color) {
  float3 low = color * 12.92;
  float3 high = 1.055 * pow(max(color, 0.0), 1.0 / 2.4) - 0.055;
  return select(color <= 0.0031308, low, high);
}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  uint2 screenSize = asuint(frame.Load2(224u));
  float4 tile = asfloat(frame.Load4(1360u));
  uint2 tileOrigin = uint2(max(tile.xy, 0.0));
  uint2 tileSize = tile.z > 0.0 && tile.w > 0.0
      ? uint2(tile.zw) : screenSize;
  if (threadId.x >= tileSize.x || threadId.y >= tileSize.y) return;
  uint2 pixelCoord = tileOrigin + threadId.xy;
  if (pixelCoord.x >= screenSize.x || pixelCoord.y >= screenSize.y) return;
  RWTexture2D<float4> output =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].y)];
  Texture2D<float4> rt0 =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(308u))];
  Texture2D<float4> rt1 =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(312u))];
  Texture2D<float4> rt2 =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(316u))];
  Texture2D<float4> rt3 =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(320u))];
  Texture2D<float> depthTexture =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(324u))];
  ByteAddressBuffer lights =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(304u))];
  int3 pixel = int3(pixelCoord, 0);
  float depth = depthTexture.Load(pixel);
  if (depth <= 0.0) {
    output[pixelCoord] = float4(0.012, 0.020, 0.035, 1.0);
    return;
  }

  float4 material0 = rt0.Load(pixel);
  float4 normalRough = rt1.Load(pixel);
  float4 emissiveAo = rt2.Load(pixel);
  uint debugView = frame.Load(256u);
  uint renderMode = frame.Load(252u);
  bool rasterLight = (frame.Load(1128u) & 8u) != 0u;
  uint layer2Flags = frame.Load(1256u);
  bool layer2Rtao = (layer2Flags & (1u << 0u)) != 0u;
  bool layer2Gi = (layer2Flags & (1u << 1u)) != 0u;
  bool layer2Reflections = (layer2Flags & (1u << 2u)) != 0u;
  bool layer2Shadows = (layer2Flags & (1u << 3u)) != 0u;
  float2 uv = (float2(threadId.xy) + 0.5) / max(float2(tileSize), 1.0);
  float2 ndc = uv * 2.0 - 1.0;
  ndc.y = -ndc.y;
  float4 worldClip = float4(ndc, depth, 1.0);
  float4 worldPositionValue = mul(worldClip, LoadMatrix(frame, 64u));
  worldPositionValue.xyz /= max(abs(worldPositionValue.w), 1.0e-6);
  float3 worldPosition = worldPositionValue.xyz;
  float3 viewDirection = normalize(asfloat(frame.Load3(192u)) - worldPosition);
  float3 normalRaw = CasimirDecodeOctahedral(normalRough.xy);
  float ndvRaw = dot(normalRaw, viewDirection);
  uint diagStatsUav = gParams[0].z;
  uint encodedMaterialOrFeature = (uint)round(normalRough.w);
  uint featureFlags = diagStatsUav != 0u
      ? ((encodedMaterialOrFeature & 256u) != 0u ? 1u : 0u) |
            (encodedMaterialOrFeature & 0xFFFu)
      : encodedMaterialOrFeature & 0xFFFu;
  bool isDynamicReceiver = (featureFlags & 1u) != 0u;
  bool diffuseWrap = (featureFlags & 2u) != 0u;
  bool disableDynamicSelfShadow = (featureFlags & 8u) != 0u;
  uint rayMask = disableDynamicSelfShadow ? 0x01u : 0xFFu;
  uint staticTlasSrv = frame.Load(976u);
  if (isDynamicReceiver && gParams[0].z != 0u) {
    RWByteAddressBuffer ndvStats = ResourceDescriptorHeap[
        NonUniformResourceIndex(gParams[0].z)];
    uint ndvBin = (uint)clamp(
        (int)floor((ndvRaw + 1.0) * 128.0), 0, 255);
    uint ignoredNdv;
    ndvStats.InterlockedAdd(
        kDirectNdvHistogramOffset + ndvBin * 4u, 1u, ignoredNdv);
    if (ndvRaw < 0.02) {
      ndvStats.InterlockedAdd(kDirectNdvStatsOffset + 0u, 1u, ignoredNdv);
    }
    if (ndvRaw < 0.0) {
      ndvStats.InterlockedAdd(kDirectNdvStatsOffset + 4u, 1u, ignoredNdv);
    }
    if (ndvRaw < -0.5) {
      ndvStats.InterlockedAdd(kDirectNdvStatsOffset + 8u, 1u, ignoredNdv);
    }
    uint ndvQuantized = (uint)clamp(
        (int)round((ndvRaw + 1.0) * 1000000.0), 0, 2000000);
    ndvStats.InterlockedMin(
        kDirectNdvStatsOffset + 12u, ndvQuantized, ignoredNdv);
    ndvStats.InterlockedMax(
        kDirectNdvStatsOffset + 16u, ndvQuantized, ignoredNdv);
    ndvStats.InterlockedAdd(kDirectNdvStatsOffset + 20u, 1u, ignoredNdv);
  }
  float3 normalBent = CasimirBendNormalTowardView(
      normalRaw, viewDirection, ndvRaw);
  float3 normal = normalBent;
  float roughness = clamp(normalRough.z, 0.12, 1.0);
  float metallic = saturate(material0.a);
  float ao = saturate(emissiveAo.a);
  float3 albedo = max(material0.rgb, 0.0);

  if (debugView == 1u) {
    output[pixelCoord] = float4(albedo, 1.0);
    return;
  }
  if (debugView == 2u) {
    output[pixelCoord] = float4(normalRaw * 0.5 + 0.5, 1.0);
    return;
  }
  if (debugView == 3u) {
    output[pixelCoord] = float4(roughness.xxx, 1.0);
    return;
  }
  if (debugView == 4u) {
    float depthView = saturate(log2(max(depth, 1.0e-6) * 64.0 + 1.0));
    output[pixelCoord] = float4(depthView.xxx, 1.0);
    return;
  }
  if (renderMode == 1u) {
    float3 white = float3(0.42, 0.43, 0.45);
    float hemi = 0.22 + 0.34 * (normal.y * 0.5 + 0.5);
    output[pixelCoord] = float4(white * (hemi + 0.05), 1.0);
    return;
  }

  float3 f0 = lerp(0.04.xxx, albedo, metallic);
  float4 packedMaterial = rt3.Load(pixel);
  uint materialIndex =
      (uint)round(packedMaterial.z) |
      ((uint)round(packedMaterial.w) << 10u);
  uint phongLightExtSrv = frame.Load(1104u);
  if (phongLightExtSrv != 0u) {
    ByteAddressBuffer phongLightExt = ResourceDescriptorHeap[
        NonUniformResourceIndex(phongLightExtSrv)];
    uint phongLightOffset = materialIndex * 64u;
    uint phongLightFlags = phongLightExt.Load(phongLightOffset + 48u);
    if ((phongLightFlags & 0x80u) != 0u) {
      f0 = max(asfloat(phongLightExt.Load(
          phongLightOffset + 40u)), 0.0).xxx;
    }
  }
  float3 directMultiScattering = CasimirDirectMultiScattering(
      frame, roughness, saturate(dot(normal, viewDirection)), f0);
  uint lightCount = frame.Load(240u);
  float intensityScale = asfloat(frame.Load(264u));
  uint tlasSrv = frame.Load(272u);
  uint directTlasSrv =
      disableDynamicSelfShadow && staticTlasSrv != 0u
      ? staticTlasSrv
      : tlasSrv;
  uint detailCoordsSrv = gParams[0].w;
  int detailSlot = -1;
  if (isDynamicReceiver && diagStatsUav != 0u &&
      detailCoordsSrv != 0u) {
    ByteAddressBuffer detailCoordinates = ResourceDescriptorHeap[
        NonUniformResourceIndex(detailCoordsSrv)];
    uint detailPairCount = min(detailCoordinates.Load(0u), 20u);
    for (uint detailIndex = 0u;
         detailIndex < detailPairCount && detailSlot < 0;
         ++detailIndex) {
      uint brightOffset = 4u + detailIndex * 8u;
      uint darkOffset = 4u + (20u + detailIndex) * 8u;
      uint2 brightCoordinate = detailCoordinates.Load2(brightOffset);
      uint2 darkCoordinate = detailCoordinates.Load2(darkOffset);
    if (pixelCoord.x == brightCoordinate.x &&
        pixelCoord.y == brightCoordinate.y) {
        detailSlot = (int)detailIndex;
    } else if (pixelCoord.x == darkCoordinate.x &&
               pixelCoord.y == darkCoordinate.y) {
        detailSlot = (int)(20u + detailIndex);
      }
    }
  }
  float directReservoirWeight = 0.0;
  uint selectedLight = 0u;
  if (!rasterLight) {
    selectedLight = CasimirReSTIRSampleLight(
    frame, pixelCoord, worldPosition, normal, viewDirection, albedo,
        metallic, roughness, f0, lightCount, intensityScale,
        directReservoirWeight, rayMask);
  }
    float randomShadow = frac(CasimirHash(float3(pixelCoord,
      (float)frame.Load(488u))).z + 0.37);
  float3 mainDirect = 0.0;
  if (lightCount > 0u) {
    CasimirLight mainLight = CasimirLoadLight(lights, 0u);
    float mainVisibility = (rasterLight || !layer2Shadows)
        ? 1.0
        : CasimirSoftShadowVisibility(
            directTlasSrv, mainLight, worldPosition, normal,
            randomShadow, rayMask);
    mainDirect = CasimirEvaluateDirectLightEx(
        frame, mainLight, worldPosition, normal, viewDirection, albedo,
        metallic, roughness, f0, intensityScale, featureFlags,
        directMultiScattering) *
        mainVisibility;
  }

  uint localLightIndices[8] = {
      0xffffffffu, 0xffffffffu, 0xffffffffu, 0xffffffffu,
      0xffffffffu, 0xffffffffu, 0xffffffffu, 0xffffffffu
  };
  float localLightScores[8] = {
      -1.0, -1.0, -1.0, -1.0,
      -1.0, -1.0, -1.0, -1.0
  };
  uint clusterLightCount =
      min(CasimirClusterLightCount(frame, worldPosition), 80u);
  for (uint clusterSlot = 0u;
       clusterSlot < clusterLightCount;
       ++clusterSlot) {
    uint lightIndex =
        CasimirClusterLightIndex(frame, worldPosition, clusterSlot);
    if (lightIndex >= lightCount || lightIndex == 0u) continue;
    CasimirLight candidate = CasimirLoadLight(lights, lightIndex);
    float3 toCandidate;
    float candidateDistance;
    float candidateAttenuation = CasimirLightAttenuation(
        candidate, worldPosition, toCandidate, candidateDistance);
    const float candidateNdotLRaw = dot(normal, toCandidate);
    const float candidateNdotL =
        diffuseWrap
        ? CasimirExplicitWrapNdl(candidateNdotLRaw)
        : saturate(candidateNdotLRaw);
    float score = candidateNdotL * candidateAttenuation *
        CasimirLuminance(candidate.color) * candidate.intensity;
    if (score <= 0.0) continue;
    for (uint localSlot = 0u; localSlot < 8u; ++localSlot) {
      if (score > localLightScores[localSlot]) {
        for (uint move = 7u; move > localSlot; --move) {
          localLightScores[move] = localLightScores[move - 1u];
          localLightIndices[move] = localLightIndices[move - 1u];
        }
        localLightScores[localSlot] = score;
        localLightIndices[localSlot] = lightIndex;
        break;
      }
    }
  }
  float3 deterministicLocalDirect = 0.0;
  float3 deterministicLocalUnshadowed = 0.0;
  bool hasPositiveCandidate = false;
  uint directVisibilityMask = 0u;
  for (uint localSlot = 0u; localSlot < 8u; ++localSlot) {
    uint lightIndex = localLightIndices[localSlot];
    if (lightIndex >= lightCount) continue;
    hasPositiveCandidate = true;
    CasimirLight light = CasimirLoadLight(lights, lightIndex);
    float visibility = (rasterLight || !layer2Shadows)
        ? 1.0
        : CasimirSoftShadowVisibility(
            directTlasSrv, light, worldPosition, normal,
            frac(randomShadow + 0.173 * (float)(localSlot + 1u)), rayMask);
    if (visibility > 0.5) {
      directVisibilityMask |= 1u << localSlot;
    } else if (isDynamicReceiver && diagStatsUav != 0u) {
      float ignoredHitDistance;
      uint hitCode = CasimirTraceShadowInstance(
          directTlasSrv, light, worldPosition, normal,
          frac(randomShadow + 0.173 * (float)(localSlot + 1u)),
          ignoredHitDistance);
      if (hitCode > 0u && hitCode < 704u) {
        RWByteAddressBuffer diagnostics = ResourceDescriptorHeap[
            NonUniformResourceIndex(diagStatsUav)];
        uint ignored;
        diagnostics.InterlockedAdd(
            4292u + hitCode * 4u, 1u, ignored);
      }
    }
    float3 localContribution = CasimirEvaluateDirectLightEx(
        frame, light, worldPosition, normal, viewDirection, albedo,
        metallic, roughness, f0, intensityScale, featureFlags,
        directMultiScattering);
    deterministicLocalUnshadowed += localContribution;
    deterministicLocalDirect += localContribution * visibility;
  }

  float3 selectedIrradiance = 0.0;
  bool selectedIsDeterministic = false;
  for (uint localSlot = 0u; localSlot < 8u; ++localSlot) {
    selectedIsDeterministic =
        selectedIsDeterministic || selectedLight == localLightIndices[localSlot];
  }
  if (selectedLight < lightCount && selectedLight != 0u &&
      directReservoirWeight > 0.0 && !selectedIsDeterministic) {
    CasimirLight selectedCandidate = CasimirLoadLight(lights, selectedLight);
    float3 selectedDirection;
    float selectedDistance;
    float selectedAttenuation = CasimirLightAttenuation(
        selectedCandidate, worldPosition, selectedDirection, selectedDistance);
    float selectedVisibility = (rasterLight || !layer2Shadows)
        ? 1.0
        : CasimirSoftShadowVisibility(
            directTlasSrv, selectedCandidate, worldPosition, normal,
            frac(randomShadow + 0.413), rayMask);
    const float selectedNdotLRaw = dot(normal, selectedDirection);
    float selectedNdotL =
        diffuseWrap
        ? CasimirExplicitWrapNdl(selectedNdotLRaw)
        : saturate(selectedNdotLRaw);
    selectedIrradiance = selectedCandidate.color *
        selectedCandidate.intensity * intensityScale *
        selectedAttenuation * selectedNdotL * selectedVisibility;
    selectedIrradiance = min(
        selectedIrradiance * directReservoirWeight, 6.0.xxx);
  }

  Texture2D<float4> directHistory = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(492u))];
  RWTexture2D<float4> directCurrent = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(496u))];
  float historyWeight = asfloat(frame.Load(484u));
  float3 directHistoryValue = selectedIrradiance;
  if (historyWeight > 0.0) {
    Texture2D<float4> motionVectors = ResourceDescriptorHeap[
        NonUniformResourceIndex(frame.Load(320u))];
    float2 motion = motionVectors.Load(pixel).rg;
    float2 currentUv =
        (float2(threadId.xy) + 0.5) / max(float2(tileSize), 1.0);
    float2 previousUv = currentUv + motion;
    bool historyValid =
        !any(previousUv < 0.0) && !any(previousUv > 1.0) &&
        length(motion) <= 0.08;
    if (historyValid) {
      int2 previousPixel = clamp(
          (int2)(previousUv * float2(screenSize)),
          int2(0, 0),
          int2(screenSize) - 1);
      float previousDepth = depthTexture.Load(int3(previousPixel, 0));
      float relativeDepth =
          abs(previousDepth - depth) / max(abs(depth), 1.0e-5);
      float3 previousNormal = CasimirDecodeOctahedral(
          rt1.Load(int3(previousPixel, 0)).xy);
      historyValid =
          previousDepth > 0.0 &&
          relativeDepth <= 0.05 &&
          dot(normal, previousNormal) >= 0.85;
      if (historyValid) {
        directHistoryValue =
            directHistory.Load(int3(previousPixel, 0)).rgb;
      }
    }
  }
  selectedIrradiance = lerp(
      selectedIrradiance, directHistoryValue,
      0.9 * historyWeight);
  directCurrent[pixelCoord] = float4(selectedIrradiance, 1.0);

  if (!rasterLight && (layer2Rtao || layer2Gi)) {
    CasimirReSTIRGi(
        frame, pixelCoord, worldPosition, normal, albedo,
        metallic, ao, 1.8, rayMask);
  }
  if (!rasterLight && layer2Reflections) {
    CasimirRtReflection(
        frame, pixelCoord, worldPosition, normal, viewDirection,
        roughness, metallic, f0, ao, rayMask);
  }
  if (isDynamicReceiver && diagStatsUav != 0u) {
    RWByteAddressBuffer diagnostics = ResourceDescriptorHeap[
        NonUniformResourceIndex(diagStatsUav)];
    uint ignored;
    float mainLuma = dot(mainDirect, float3(0.2126, 0.7152, 0.0722));
    float localLuma = dot(
        deterministicLocalDirect, float3(0.2126, 0.7152, 0.0722));
    float unshadowedLuma = dot(
        deterministicLocalUnshadowed, float3(0.2126, 0.7152, 0.0722));
    diagnostics.InterlockedAdd(104u, 1u, ignored);
    if (mainLuma < 0.002) {
      diagnostics.InterlockedAdd(108u, 1u, ignored);
    }
    if (localLuma < 0.002) {
      diagnostics.InterlockedAdd(112u, 1u, ignored);
      bool additionalVisible = false;
      for (uint recoverySlot = 4u;
           recoverySlot < clusterLightCount && !additionalVisible;
           ++recoverySlot) {
        uint recoveryIndex =
            CasimirClusterLightIndex(frame, worldPosition, recoverySlot);
        if (recoveryIndex >= lightCount || recoveryIndex == 0u) continue;
        bool alreadySelected = false;
        for (uint selectedSlot = 0u; selectedSlot < 8u; ++selectedSlot) {
          alreadySelected =
              alreadySelected || recoveryIndex == localLightIndices[selectedSlot];
        }
        if (alreadySelected) continue;
        CasimirLight recoveryLight =
            CasimirLoadLight(lights, recoveryIndex);
        float3 recoveryContribution = CasimirEvaluateDirectLightEx(
            frame, recoveryLight, worldPosition, normal, viewDirection, albedo,
            metallic, roughness, f0, intensityScale, featureFlags,
            directMultiScattering);
        if (dot(recoveryContribution, float3(0.2126, 0.7152, 0.0722)) <
            0.002) {
          continue;
        }
        float recoveryVisibility = CasimirSoftShadowVisibility(
            directTlasSrv, recoveryLight, worldPosition, normal,
            frac(randomShadow + 0.271), rayMask);
        additionalVisible = recoveryVisibility > 0.5;
      }
      if (additionalVisible) {
        diagnostics.InterlockedAdd(192u, 1u, ignored);
      }
    }
    if (mainLuma < 0.002 && localLuma < 0.002) {
      diagnostics.InterlockedAdd(116u, 1u, ignored);
    }
    if (!hasPositiveCandidate || unshadowedLuma < 0.002) {
      diagnostics.InterlockedAdd(120u, 1u, ignored);
    }
    if (clusterLightCount == 0u) {
      diagnostics.InterlockedAdd(124u, 1u, ignored);
    }
    diagnostics.InterlockedAdd(
        128u + directVisibilityMask * 4u, 1u, ignored);
    if (detailSlot >= 0) {
      uint detailPairIndex = (uint)detailSlot % 20u;
      bool isDarkDetail = detailSlot >= 20;
      uint detailBase =
          ${DIRECT_PAIR_OFFSET + 4}u + detailPairIndex * 672u +
          (isDarkDetail ? 336u : 0u);
      uint normalDiagBase =
          kDirectPairNormalDiagOffset + detailPairIndex * 160u +
          (isDarkDetail ? 80u : 0u);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 0u, normalRaw.x);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 4u, normalRaw.y);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 8u, normalRaw.z);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 12u, ndvRaw);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 16u, normalBent.x);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 20u, normalBent.y);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 24u, normalBent.z);
      float3 geometricNormal = float3(0.0, 0.0, 0.0);
      float3 geometricTangent = float3(0.0, 0.0, 0.0);
      float geometricTangentSign = 1.0;
      float4 normalTextureSample = float4(0.0, 0.0, 0.0, 0.0);
      float geometricNdv = 0.0;
      uint geometricHit = 0u;
      if (tlasSrv != 0u) {
        float3 cameraPosition = asfloat(frame.Load3(192u));
        float3 toSurface = worldPosition - cameraPosition;
        float surfaceDistance = length(toSurface);
        RayDesc surfaceRay = {
          cameraPosition,
          0.001,
          toSurface / max(surfaceDistance, 1.0e-5),
          max(surfaceDistance + 0.05, 0.052),
        };
        RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH |
                 RAY_FLAG_FORCE_OPAQUE |
                 RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> surfaceQuery;
        RaytracingAccelerationStructure surfaceAccel =
            ResourceDescriptorHeap[NonUniformResourceIndex(tlasSrv)];
        surfaceQuery.TraceRayInline(
            surfaceAccel, RAY_FLAG_NONE, 0x02u, surfaceRay);
        while (surfaceQuery.Proceed()) {}
        if (surfaceQuery.CommittedStatus() == COMMITTED_TRIANGLE_HIT) {
          CasimirRtInstanceMeta geometricMeta =
              CasimirLoadRtMeta(frame, surfaceQuery.CommittedInstanceID());
          uint geometricPrimitive =
              surfaceQuery.CommittedPrimitiveIndex();
          float2 geometricBarycentrics =
              surfaceQuery.CommittedTriangleBarycentrics();
          geometricNormal = CasimirEvalHitNormal(
              frame, geometricMeta, geometricPrimitive,
              geometricBarycentrics, surfaceRay.Direction);
          float2 geometricUv = CasimirHitUv(
              frame, geometricMeta, geometricPrimitive,
              geometricBarycentrics);
          normalTextureSample = CasimirHitTextureLoad(
              CasimirHitMaterialSrv(frame, geometricMeta, 1u),
              geometricUv);
          bool geometricDynamic =
              (geometricMeta.flags & 0x80000000u) != 0u;
          ByteAddressBuffer geometricIndices = ResourceDescriptorHeap[
              NonUniformResourceIndex(
                  frame.Load(geometricDynamic ? 972u : 340u))];
          ByteAddressBuffer geometricVertices = ResourceDescriptorHeap[
              NonUniformResourceIndex(
                  frame.Load(geometricDynamic ? 960u : 276u))];
          uint geometricIndexOffset =
              geometricMeta.indexByteOffset +
              geometricPrimitive * 12u;
          uint gi0 = geometricIndices.Load(geometricIndexOffset);
          uint gi1 = geometricIndices.Load(geometricIndexOffset + 4u);
          uint gi2 = geometricIndices.Load(geometricIndexOffset + 8u);
          float4 gt0 = asfloat(geometricVertices.Load4(
              geometricMeta.vertexBase + gi0 * 48u + 24u));
          float4 gt1 = asfloat(geometricVertices.Load4(
              geometricMeta.vertexBase + gi1 * 48u + 24u));
          float4 gt2 = asfloat(geometricVertices.Load4(
              geometricMeta.vertexBase + gi2 * 48u + 24u));
          float geometricWeight0 = max(
              1.0 - geometricBarycentrics.x -
                  geometricBarycentrics.y, 0.0);
          float4 localTangent =
              gt0 * geometricWeight0 +
              gt1 * geometricBarycentrics.x +
              gt2 * geometricBarycentrics.y;
          ByteAddressBuffer geometricInstances = ResourceDescriptorHeap[
              NonUniformResourceIndex(
                  frame.Load(geometricDynamic ? 968u : 296u))];
          uint geometricInstanceOffset =
              geometricMeta.instanceIndex * 240u;
          float3 gw0 = asfloat(
              geometricInstances.Load3(geometricInstanceOffset));
          float3 gw1 = asfloat(
              geometricInstances.Load3(geometricInstanceOffset + 16u));
          float3 gw2 = asfloat(
              geometricInstances.Load3(geometricInstanceOffset + 32u));
          geometricTangent = normalize(
              gw0 * localTangent.x +
              gw1 * localTangent.y +
              gw2 * localTangent.z);
          geometricTangentSign = localTangent.w;
          geometricNdv = dot(geometricNormal, viewDirection);
          geometricHit = 1u;
        }
      }
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 28u, geometricNdv);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 32u, geometricNormal.x);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 36u, geometricNormal.y);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 40u, geometricNormal.z);
      diagnostics.Store(normalDiagBase + 44u, geometricHit);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 48u, normalTextureSample.x);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 52u, normalTextureSample.y);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 56u, normalTextureSample.z);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 60u, normalTextureSample.w);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 64u, geometricTangent.x);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 68u, geometricTangent.y);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 72u, geometricTangent.z);
      CasimirDiagnosticStoreFloat(
          diagnostics, normalDiagBase + 76u, geometricTangentSign);
      diagnostics.Store(detailBase + 0u, threadId.x);
      diagnostics.Store(detailBase + 4u, threadId.y);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 8u, depth);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 12u, metallic);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 16u, albedo.x);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 20u, albedo.y);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 24u, albedo.z);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 28u, roughness);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 32u, normal.x);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 36u, normal.y);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 40u, ao);
      diagnostics.Store(
          detailBase + 44u, directVisibilityMask);
      diagnostics.Store(
          detailBase + 160u,
          CasimirClusterIndexFromWorld(frame, worldPosition));
      diagnostics.Store(detailBase + 164u, clusterLightCount);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 168u, 0.0);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 172u, 0.0);
      for (uint detailLightSlot = 0u;
           detailLightSlot < 4u;
           ++detailLightSlot) {
        diagnostics.Store(
            detailBase + 48u + detailLightSlot * 4u,
            localLightIndices[detailLightSlot]);
        CasimirDiagnosticStoreFloat(
            diagnostics,
            detailBase + 64u + detailLightSlot * 4u,
            localLightScores[detailLightSlot]);
        float detailHitDistance = 0.0;
        uint detailLightIndex =
            localLightIndices[detailLightSlot];
        uint detailHitCode = detailLightIndex < lightCount
            ? CasimirTraceShadowInstance(
                directTlasSrv,
                CasimirLoadLight(lights, detailLightIndex),
                worldPosition,
                normal,
                frac(randomShadow + 0.173 *
                    (float)(detailLightSlot + 1u)),
                detailHitDistance)
            : 0u;
        diagnostics.Store(
            detailBase + 80u + detailLightSlot * 4u,
            detailHitCode);
        CasimirDiagnosticStoreFloat(
            diagnostics,
            detailBase + 96u + detailLightSlot * 4u,
            detailHitDistance);
        if (detailLightIndex < lightCount) {
          CasimirLight detailLight =
              CasimirLoadLight(lights, detailLightIndex);
          float3 detailToLight;
          float detailDistance;
          float detailAttenuation = CasimirLightAttenuation(
              detailLight, worldPosition, detailToLight, detailDistance);
          uint detailLightBase =
              detailBase + 176u + detailLightSlot * 40u;
          CasimirDiagnosticStoreFloat(
              diagnostics, detailLightBase + 0u, detailLight.position.x);
          CasimirDiagnosticStoreFloat(
              diagnostics, detailLightBase + 4u, detailLight.position.y);
          CasimirDiagnosticStoreFloat(
              diagnostics, detailLightBase + 8u, detailLight.position.z);
          CasimirDiagnosticStoreFloat(
              diagnostics, detailLightBase + 12u, detailToLight.x);
          CasimirDiagnosticStoreFloat(
              diagnostics, detailLightBase + 16u, detailToLight.y);
          CasimirDiagnosticStoreFloat(
              diagnostics, detailLightBase + 20u, detailToLight.z);
          CasimirDiagnosticStoreFloat(
              diagnostics,
              detailLightBase + 24u,
              dot(normal, detailToLight));
          CasimirDiagnosticStoreFloat(
              diagnostics,
              detailLightBase + 28u,
              detailAttenuation);
          CasimirDiagnosticStoreFloat(
              diagnostics,
              detailLightBase + 32u,
              (directVisibilityMask & (1u << detailLightSlot)) != 0u
                  ? 1.0
                  : 0.0);
          diagnostics.Store(
              detailLightBase + 36u, detailLight.type);
        }
      }
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 112u, unshadowedLuma);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 116u, localLuma);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 136u, worldPosition.x);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 140u, worldPosition.y);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 144u, worldPosition.z);
      CasimirDiagnosticStoreFloat(
          diagnostics, detailBase + 148u, mainLuma);
      diagnostics.Store(detailBase + 152u, clusterLightCount);
      diagnostics.Store(detailBase + 156u, 1u);
    }
  }
  float3 directResult = mainDirect + deterministicLocalDirect;
  if ((featureFlags & 0x800u) != 0u) {
    float directLuma = dot(
        directResult, float3(0.2126, 0.7152, 0.0722));
    float steppedLuma = floor(saturate(directLuma) * 3.999) / 3.0;
    directResult *= directLuma > 1.0e-5
        ? steppedLuma / directLuma
        : 0.0;
  }
  output[pixelCoord] = float4(directResult, 1.0);
}
`;

const POST_AGX_OUTPUT_HLSL = `
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };
${POST_AGX_HLSL}
float4x4 LoadMatrix(ByteAddressBuffer data, uint offset) {
  return float4x4(
    asfloat(data.Load4(offset + 0u)),
    asfloat(data.Load4(offset + 16u)),
    asfloat(data.Load4(offset + 32u)),
    asfloat(data.Load4(offset + 48u)));
}
${PBR_COMMON_HLSL}

float3 CasimirDustLighting(
    ByteAddressBuffer frame,
    ByteAddressBuffer lights,
    float3 samplePosition,
    float distanceAlongRay) {
  const float3 coolDust = float3(0.58, 0.72, 0.78);
  float3 illumination = float3(0.0, 0.0, 0.0);
  uint lightCount = frame.Load(240u);
  if (lightCount > 0u) {
    CasimirLight heroLight = CasimirLoadLight(lights, 0u);
    float3 heroDirection;
    float heroDistance;
    float heroAttenuation = CasimirLightAttenuation(
        heroLight, samplePosition, heroDirection, heroDistance);
    float heroGlow = saturate(
        heroAttenuation * heroLight.intensity * 1.4);
    illumination +=
        float3(0.82, 0.94, 0.96) * heroGlow * 1.45;
  }

  uint clusterCount = min(
      CasimirClusterLightCount(frame, samplePosition), 80u);
  for (uint slot = 0u; slot < clusterCount; ++slot) {
    uint lightIndex =
        CasimirClusterLightIndex(frame, samplePosition, slot);
    if (lightIndex == 0u || lightIndex >= lightCount) continue;
    CasimirLight practical = CasimirLoadLight(lights, lightIndex);
    if (practical.volumetricScatter <= 0.0) continue;
    float3 practicalDirection;
    float practicalDistance;
    float practicalAttenuation = CasimirLightAttenuation(
        practical, samplePosition, practicalDirection, practicalDistance);
    if (practicalDistance > 2.2) continue;
    float warmth = saturate(
        (practical.color.r - practical.color.b) * 2.5);
    float nearLamp = smoothstep(2.2, 0.35, practicalDistance);
    float pMask = nearLamp * nearLamp *
        saturate(practical.intensity * 0.04);
    float3 practicalColor = lerp(
        coolDust, practical.color, warmth);
    illumination += practicalColor * pMask * 0.65;
  }
  illumination *= exp(-distanceAlongRay * 0.022);
  if (max(max(illumination.r, illumination.g), illumination.b) < 0.02) {
    return 0.0;
  }
  return illumination;
}

float3 CasimirPostDustMotes(
    ByteAddressBuffer frame,
    ByteAddressBuffer lights,
    float3 cameraPosition,
    float3 rayDirection,
    float maximumDistance,
    float4 dustParams) {
  float density = saturate(dustParams.y);
  float radius = max(dustParams.z, 0.001);
  float dustTime = dustParams.w;
  float cellSize = lerp(0.85, 0.38, density);
  float endDistance = min(maximumDistance, 19.0);
  if (endDistance <= 2.0) return 0.0;

  float3 accumulated = 0.0;
  for (uint layer = 0u; layer < 16u; ++layer) {
    float layerT = ((float)layer + 0.5) / 16.0;
    float sampleDistance = lerp(2.0, endDistance, layerT);
    float3 raySample =
        cameraPosition + rayDirection * sampleDistance;
    float3 cell = floor(raySample / cellSize);
    float3 randomValue = CasimirHashColor(cell + 19.19);
    if (CasimirHashColor(cell + 7.31).x > density) continue;
    float3 drift = float3(
        sin(dustTime * 0.91 + randomValue.y * 6.2831853) * 0.09,
        sin(dustTime * 0.53 + randomValue.z * 25.1327412) *
            cellSize * 0.08,
        cos(dustTime * 0.77 + randomValue.x * 6.2831853) * 0.08);
    float3 motePosition =
        (cell + lerp(
            float3(0.36, 0.36, 0.36),
            float3(0.64, 0.64, 0.64),
            randomValue)) *
            cellSize + drift;
    float distanceAlongRay = dot(
        motePosition - cameraPosition, rayDirection);
    if (distanceAlongRay < 2.0 || distanceAlongRay > endDistance) {
      continue;
    }
    float radialDistance = length(
        motePosition -
        (cameraPosition + rayDirection * distanceAlongRay));
    float angularFloor = distanceAlongRay * 0.00155;
    float sizeJitter = lerp(0.65, 1.25, randomValue.z);
    float effectiveRadius = max(radius, angularFloor) * sizeJitter;
    float normalizedRadius = radialDistance / effectiveRadius;
    if (normalizedRadius >= 1.0) continue;
    float softKernel = pow(1.0 - normalizedRadius, 1.8);
    float twinkle = 0.65 + 0.35 *
        sin(dustTime * 2.4 + randomValue.x * 25.1327412);
    accumulated += CasimirDustLighting(
        frame, lights, motePosition, distanceAlongRay) *
        softKernel * twinkle;
  }
  return min(accumulated, 3.0.xxx);
}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint frameSrv = gParams[0].x;
  uint recordUav = gParams[0].y;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  uint2 outputSize = asuint(frame.Load2(840u));
  if (threadId.x >= outputSize.x || threadId.y >= outputSize.y) return;
  Texture2D<float4> lighting =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(332u))];
  Texture2D<float4> volumetric =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(368u))];
  Texture2D<float4> bloomHalf =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(864u))];
  RWTexture2D<float4> canvasTarget =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].z)];
  int2 pixel = int2(threadId.xy);
  uint2 sourceSize = max(asuint(frame.Load2(856u)), 1u);
  int2 sourcePixel = min(
      (int2)((float2(pixel) + 0.5) * float2(sourceSize) /
          float2(outputSize)),
      int2(sourceSize) - 1);
  Texture2D<float> sceneDepthTexture = ResourceDescriptorHeap[
      NonUniformResourceIndex(frame.Load(324u))];
  uint2 depthSize = max(asuint(frame.Load2(224u)), 1u);
  int2 depthPixel = clamp(
      (int2)((float2(pixel) + 0.5) * float2(depthSize) /
          float2(outputSize)),
      int2(0, 0), int2(depthSize) - 1);
  float sceneDepth = sceneDepthTexture.Load(int3(depthPixel, 0));
  float4 bloomParams = asfloat(frame.Load4(372u));
  float3 color = lighting.Load(int3(sourcePixel, 0)).rgb;
  uint environmentFlags = frame.Load(1052u);
  uint renderFlags = frame.Load(1128u);
  uint debugView = frame.Load(256u);
  uint canvasY = ((frame.Load(328u) & 1u) != 0u)
      ? (outputSize.y - 1u - threadId.y)
      : threadId.y;
  if (debugView == 1u) {
    float4 albedoOnly = float4(CasimirLinearToSrgbPost(color), 1.0);
    if (recordUav != 0u) {
      RWTexture2D<float4> recordTarget =
          ResourceDescriptorHeap[NonUniformResourceIndex(recordUav)];
      recordTarget[threadId.xy] = albedoOnly;
    }
    canvasTarget[uint2(threadId.x, canvasY)] = albedoOnly;
    return;
  }
  if (debugView >= 2u && debugView <= 4u) {
    float4 debugValue = float4(saturate(color), 1.0);
    if (recordUav != 0u) {
      RWTexture2D<float4> recordTarget =
          ResourceDescriptorHeap[NonUniformResourceIndex(recordUav)];
      recordTarget[threadId.xy] = debugValue;
    }
    canvasTarget[uint2(threadId.x, canvasY)] = debugValue;
    return;
  }
  if (debugView >= 7u && debugView <= 12u) {
    float diagnosticExposure = max(asfloat(frame.Load(260u)), 0.001) *
        exp2(8.0 - asfloat(frame.Load(388u)));
    color *= diagnosticExposure;
    float4 diagnostic = float4(
        CasimirLinearToSrgbPost(CasimirAgxToneMap(color)), 1.0);
    if (recordUav != 0u) {
      RWTexture2D<float4> recordTarget =
          ResourceDescriptorHeap[NonUniformResourceIndex(recordUav)];
      recordTarget[threadId.xy] = diagnostic;
    }
    canvasTarget[uint2(threadId.x, canvasY)] = diagnostic;
    return;
  }
  bool pureBackground =
      sceneDepth <= 0.0 &&
      frame.Load(1116u) == 0u &&
      (environmentFlags & 256u) == 0u;
  if (pureBackground) {
    float3 backgroundOutput = color;
    if ((renderFlags & 2u) == 0u) {
      backgroundOutput = CasimirLinearToSrgbPost(backgroundOutput);
    }
    float backgroundAlpha = (renderFlags & 4u) == 0u
        ? 1.0
        : saturate(asfloat(frame.Load(1140u)));
    float4 backgroundResult = (renderFlags & 4u) != 0u
        ? float4(backgroundOutput * backgroundAlpha, backgroundAlpha)
        : float4(backgroundOutput, 1.0);
    if (recordUav != 0u) {
      RWTexture2D<float4> recordTarget =
          ResourceDescriptorHeap[NonUniformResourceIndex(recordUav)];
      recordTarget[threadId.xy] = backgroundResult;
    }
    canvasTarget[uint2(threadId.x, canvasY)] = backgroundResult;
    return;
  }
  uint2 volumeSize = max(asuint(frame.Load2(848u)), 1u);
  float2 volumeCoordinate =
      (float2(pixel) + 0.5) / float2(outputSize) *
      float2(volumeSize) - 0.5;
  int2 volumeBase = clamp((int2)floor(volumeCoordinate),
      int2(0, 0), int2(volumeSize) - 1);
  float2 volumeFraction = frac(volumeCoordinate);
  float4 volume = 0.0;
  if ((renderFlags & 16u) != 0u) {
    volume += volumetric.Load(int3(volumeBase, 0)) *
        (1.0 - volumeFraction.x) * (1.0 - volumeFraction.y);
    volume += volumetric.Load(int3(min(volumeBase + int2(1, 0),
        (int2)volumeSize - 1), 0)) *
        volumeFraction.x * (1.0 - volumeFraction.y);
    volume += volumetric.Load(int3(min(volumeBase + int2(0, 1),
        (int2)volumeSize - 1), 0)) *
        (1.0 - volumeFraction.x) * volumeFraction.y;
    volume += volumetric.Load(int3(min(volumeBase + int2(1, 1),
        (int2)volumeSize - 1), 0)) *
        volumeFraction.x * volumeFraction.y;
  }
  color += volume.rgb;
  uint2 bloomSize = max(asuint(frame.Load2(872u)), 1u);
  float2 bloomCoordinate =
      (float2(pixel) + 0.5) / float2(outputSize) *
      float2(bloomSize) - 0.5;
  int2 bloomBase = clamp((int2)floor(bloomCoordinate),
      int2(0, 0), int2(bloomSize) - 1);
  float2 bloomFraction = frac(bloomCoordinate);
  float4 bloomValue = 0.0;
  if ((renderFlags & 32u) != 0u && bloomParams.y > 0.0) {
    bloomValue += bloomHalf.Load(int3(bloomBase, 0)) *
        (1.0 - bloomFraction.x) * (1.0 - bloomFraction.y);
    bloomValue += bloomHalf.Load(int3(min(bloomBase + int2(1, 0),
        (int2)bloomSize - 1), 0)) *
        bloomFraction.x * (1.0 - bloomFraction.y);
    bloomValue += bloomHalf.Load(int3(min(bloomBase + int2(0, 1),
        (int2)bloomSize - 1), 0)) *
        (1.0 - bloomFraction.x) * bloomFraction.y;
    bloomValue += bloomHalf.Load(int3(min(bloomBase + int2(1, 1),
        (int2)bloomSize - 1), 0)) *
        bloomFraction.x * bloomFraction.y;
  }
  color += bloomValue.rgb * bloomParams.y;
  color *= max(asfloat(frame.Load(260u)), 0.001) *
      exp2(8.0 - asfloat(frame.Load(388u)));
  float4 dustParams = asfloat(frame.Load4(944u));
  if (dustParams.x > 0.0 && debugView == 0u) {
    Texture2D<float> depthTexture = ResourceDescriptorHeap[
        NonUniformResourceIndex(frame.Load(324u))];
    ByteAddressBuffer lights = ResourceDescriptorHeap[
        NonUniformResourceIndex(frame.Load(304u))];
    uint2 depthSize = max(asuint(frame.Load2(224u)), 1u);
    float3 cameraPosition = asfloat(frame.Load3(192u));
    float2 ndc = (float2(pixel) + 0.5) /
        float2(outputSize) * 2.0 - 1.0;
    ndc.y = -ndc.y;
    int2 depthPixel = clamp(
        (int2)((float2(pixel) + 0.5) *
            float2(depthSize) / float2(outputSize)),
        int2(0, 0),
        int2(depthSize) - 1);
    float sceneDepth = depthTexture.Load(int3(depthPixel, 0));
    float maximumDistance = 28.0;
    if (sceneDepth > 0.0) {
      float4 worldClip = float4(ndc, sceneDepth, 1.0);
      float4 worldValue = mul(worldClip, LoadMatrix(frame, 880u));
      float3 worldPosition = worldValue.xyz /
          max(abs(worldValue.w), 1.0e-6);
      maximumDistance = length(worldPosition - cameraPosition);
    }
    float4 farWorld = mul(float4(ndc, 1.0e-5, 1.0), LoadMatrix(frame, 880u));
    farWorld.xyz /= max(abs(farWorld.w), 1.0e-6);
    float3 rayDirection = normalize(farWorld.xyz - cameraPosition);
    color += CasimirPostDustMotes(
        frame, lights, cameraPosition, rayDirection, maximumDistance,
        dustParams) *
        dustParams.x;
  }
  if ((environmentFlags & 8u) != 0u && sceneDepth > 0.0) {
    float2 fogNdc = (float2(depthPixel) + 0.5) /
        float2(depthSize) * 2.0 - 1.0;
    fogNdc.y = -fogNdc.y;
    float4 fogWorld = mul(
        float4(fogNdc, sceneDepth, 1.0), LoadMatrix(frame, 880u));
    fogWorld.xyz /= max(abs(fogWorld.w), 1.0e-6);
    float fogDistance = length(
        fogWorld.xyz - asfloat(frame.Load3(192u)));
    float4 fogParams = asfloat(frame.Load4(1068u));
    float fogMode = fogParams.w;
    float fogFactor = 0.0;
    if (fogMode < 1.5) {
      fogFactor = saturate(
          (fogDistance - fogParams.x) /
          max(fogParams.y - fogParams.x, 1.0e-4));
    } else {
      float densityDistance = fogParams.z * fogDistance;
      fogFactor = 1.0 - exp(
          -densityDistance * densityDistance);
    }
    color = lerp(
        color, asfloat(frame.Load3(1056u)), saturate(fogFactor));
  }
  if ((renderFlags & 1u) == 0u) {
    uint toneMapping = frame.Load(1132u);
    color = CasimirApplyThreeToneMapping(color, toneMapping);
  }
  if ((renderFlags & 2u) == 0u) {
    color = CasimirLinearToSrgbPost(color);
  }
  if (sceneDepth > 0.0) {
    color = CasimirApplyGrade(color, frame, threadId.xy);
  }
  float outputAlpha = sceneDepth > 0.0 || (renderFlags & 4u) == 0u
      ? 1.0
      : saturate(asfloat(frame.Load(1140u)));
  float4 result = (renderFlags & 4u) != 0u
      ? float4(color * outputAlpha, outputAlpha)
      : float4(color, 1.0);
  if (recordUav != 0u) {
    RWTexture2D<float4> recordTarget =
        ResourceDescriptorHeap[NonUniformResourceIndex(recordUav)];
    recordTarget[threadId.xy] = result;
  }
  canvasTarget[uint2(threadId.x, canvasY)] = result;
}
`;

const VOLUMETRIC_SMOOTH_HLSL = `
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame =
      ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  uint2 volumeSize = max(asuint(frame.Load2(848u)), 1u);
  if (threadId.x >= volumeSize.x || threadId.y >= volumeSize.y) return;
  Texture2D<float4> source =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].y)];
  RWTexture2D<float4> destination =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].z)];
  float4 accumulated = 0.0;
  float weightSum = 0.0;
  for (int y = -1; y <= 1; ++y) {
    for (int x = -1; x <= 1; ++x) {
      int2 coordinate = clamp(
          int2(threadId.xy) + int2(x, y),
          int2(0, 0), int2(volumeSize) - 1);
      float weight =
          (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
      accumulated += source.Load(int3(coordinate, 0)) * weight;
      weightSum += weight;
    }
  }
  destination[threadId.xy] = accumulated / weightSum;
}
`;

class CanvasFallbackRenderer {
  constructor(canvas, width, height) {
    this.domElement = canvas;
    this.isNative = false;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = 1;
    this.framesExecuted = 0;
    this._gl = canvas && typeof canvas.getContext === 'function'
      ? canvas.getContext('webgl2', { antialias: false, depth: true })
      : null;
    this._context2d = !this._gl && canvas && typeof canvas.getContext === 'function'
      ? canvas.getContext('2d')
      : null;
  }

  setSize(width, height) {
    this.width = Math.max(1, Math.trunc(width));
    this.height = Math.max(1, Math.trunc(height));
    if (this.domElement) {
      this.domElement.width = Math.max(1, Math.round(this.width * this.pixelRatio));
      this.domElement.height = Math.max(1, Math.round(this.height * this.pixelRatio));
    }
  }

  setPixelRatio(value) {
    this.pixelRatio = Math.max(0.1, Number(value) || 1);
    this.setSize(this.width, this.height);
  }

  render() {
    this.framesExecuted++;
    if (this._gl) {
      const gl = this._gl;
      gl.viewport(0, 0, this.domElement.width, this.domElement.height);
      gl.clearColor(0.025, 0.04, 0.065, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    } else if (this._context2d) {
      const gradient = this._context2d.createLinearGradient(
        0, 0, this.domElement.width, this.domElement.height,
      );
      gradient.addColorStop(0, '#07111f');
      gradient.addColorStop(1, '#172238');
      this._context2d.fillStyle = gradient;
      this._context2d.fillRect(0, 0, this.domElement.width, this.domElement.height);
    }
  }

  dispose() {}
}

export class CasimirD3D12Renderer {
  constructor(options = {}) {
    this.domElement = options.canvas ?? null;
    this.autoClear = options.autoClear !== false;
    this.autoClearColor = options.autoClearColor !== false;
    this.autoClearDepth = options.autoClearDepth !== false;
    this.autoClearStencil = options.autoClearStencil !== false;
    this._pendingClear = {
      color: false,
      depth: false,
      stencil: false,
    };
    this._frameBatch = null;
    this._passTransientSlots = [];
    this._baseTransientSlot = null;
    this._activeTransientSlot = null;
    this._sceneBridges = new WeakMap();
    this._overrideSceneBridges = new WeakMap();
    this._ownedSceneBridges = new Set();
    this._primaryBridgeScene = null;
    this._currentPassState = null;
    this._currentTileRect = null;
    this._currentViewportRect = null;
    this._currentScissorRect = null;
    this._lastDeclaredConfig = {};
    this._animationLoop = new CasimirAnimationLoop();
    this._gpu = requestCasimirGpuDevice();
    this._host = createCasimirClient();
    this.isNative = this._gpu.isNative === true;
    this._disposed = false;
    this._gpuResetGeneration = this._readGpuResetGeneration();
    this._gpuResetDetectedCount = 0;
    this._gpuResetRecoveryCount = 0;
    this._width = Math.max(1, Math.trunc(options.width ?? this.domElement?.clientWidth ?? 1));
    this._height = Math.max(1, Math.trunc(options.height ?? this.domElement?.clientHeight ?? 1));
    this._pixelRatio = 1;
    this._viewport = [0, 0, this._width, this._height];
    this._scissor = [0, 0, this._width, this._height];
    this._scissorTest = false;
    this._renderTarget = null;
    this._nativeRenderTargets = new WeakMap();
    this._nativeRenderTargetsList = new Set();
    this._renderTargetIdCounter = 0;
    this._pendingReadbackBatches = new Map();
    this._completedRenderTargetReadbacks = new Map();
    this._lastHarvestedReadbackSeq = 0;
    this._recordingRenderTarget = null;
    this._renderTargetWorkspaces = new Map();
    this._activeRenderWorkspace = null;
    this._baseRenderWorkspace = null;
    this._depthStencilWidth = 0;
    this._depthStencilHeight = 0;
    this._renderWidth = 1;
    this._renderHeight = 1;
    this.clippingPlanes = [];
    this.localClippingEnabled = false;
    this._frameUniformSlots = [];
    this._offscreenFrameBuffers = [];
    this._mainFrameBuffer = null;
    this._adaptiveProfiles = options.adaptiveProfiles !== false;
    this._forcedScenePassTier = null;
    this._fpsWatchdog = new CasimirFpsWatchdog({
      targetFrameMs: options.targetFrameMs,
      profile: options.profile,
    });
    this._adaptiveProfile = this._fpsWatchdog.profile;
    this._activeCubeFace = 0;
    this._activeMipmapLevel = 0;
    this._dynamicCubeCapture = null;
    this._pendingCubeCameraUpdate = null;
    this._forceTlasUpdateOnNextFrame = false;
    this._cubeCameraPrepassCount = 0;
    this._cubeCameraUpdateInterceptCount = 0;
    this._cubeCameraFaceInterceptCount = 0;
    this._cubeCameraRequestCount = 0;
    this._cubeCameraPrepassInvocationCount = 0;
    this._cubeCaptureProbeRequestId = 0;
    this._cubeCaptureProbePendingRequestId = 0;
    this._cubeCaptureProbeBuffer = null;
    this._cubeCaptureProbeUav = 0;
    this._renderTargetFallbackReason = '';
    this._cubeCameraFallbackReason = '';
    this._renderMode = options.renderMode === 'whitebox' ? 'whitebox' : 'pbr';
    this._debugView = Object.hasOwn(DEBUG_VIEWS, options.debugView)
      ? options.debugView
      : 'final';
    this._enhanceTier = normalizeEnhanceTier(options.enhanceTier);
    const explicitLayer2 = options.layer2 != null;
    const layer2 = { ...normalizeLayer2(options.layer2) };
    if (!explicitLayer2) {
      if (options.enableVolumetric === true) layer2.volumetric = true;
      if (options.enablePostProcessing === true &&
          options.enableBloom === true) {
        layer2.extraBloom = true;
      }
      if (options.upscaler === 'dlss_rr' || options.upscaler === 'fsr3' ||
          options.upscaler === 'auto') {
        layer2.superResolution = options.upscaler !== 'off';
      }
      if (options.enableDlssRayReconstruction === true) {
        layer2.superResolution = true;
        layer2.dlssRr = true;
      }
    }
    this._layer2 = normalizeLayer2(layer2);
    this._giMode = options.giMode ?? (
      this._layer2.restirGi ? 'auto' : 'off'
    );
    this._exposure = Number.isFinite(options.exposure) ? options.exposure : 1.0;
    this._clearColor = [0, 0, 0];
    this._clearColorExplicit = false;
    this._clearAlpha = 1;
    this._alpha = options.alpha === true;
    this._legacyLightsCompensated = false;
    this._toneMappingExposure = 1;
    this._toneMapping = Number.isFinite(options.toneMapping)
      ? options.toneMapping
      : 6;
    this._outputColorSpace = 'srgb';
    this.shadowMap = {
      enabled: true,
      autoUpdate: true,
      needsUpdate: false,
      type: 2,
    };
    this._exposureEv100 = Number.isFinite(options.exposureEv100)
      ? options.exposureEv100
      : 8.0;
    this._lightIntensityScale = Number.isFinite(options.lightIntensityScale)
      ? options.lightIntensityScale
      : 1.0;
    this._ambientFill = Number.isFinite(options.ambientFill)
      ? options.ambientFill
      : 0.0;
    this._postProcess = {
      bloomThreshold: 1.0,
      bloomStrength: this._layer2.extraBloom ? 0.075 : 0,
      bloomLevels: 4,
      vignette: Number.isFinite(options.vignette) ? options.vignette : 0.0,
      filmGrain: Number.isFinite(options.filmGrain) ? options.filmGrain : 0.0,
    };
    this._bloom = {
      enabled: this._layer2.extraBloom,
      threshold: 1.0,
      strength: 0.075,
      radius: 1.0,
      knee: 0.5,
    };
    this._bloomExplicitlyConfigured = false;
    this._bloomActiveThisFrame = this._layer2.extraBloom;
    this._colorGrading = {
      lift: [0, 0, 0],
      gamma: [1, 1, 1],
      gain: [1, 1, 1],
      saturation: 1,
      contrast: 1,
      shadowTint: [0, 0, 0],
    };
    this._atmosphere = {
      godRayStrength: 0.16,
      godRaySteps: 32,
      hazeDensity: 0.006,
      hazeHeightFalloff: 0.25,
      hazeDistanceFalloff: 0.45,
      environmentColor: [0.17, 0.21, 0.24],
      dustMotes: {
        enabled: false,
        intensity: 0.34,
        density: 0.55,
        size: 0.018,
        speed: 0.22,
      },
    };
    this._atmosphereCustomized = false;
    this._simulationTimeSeconds = null;
    this._dustClockOriginMs =
      globalThis.performance?.now?.() ?? Date.now();
    this._useBinaryFastPath = options.useBinaryFastPath !== false;
    this._enableVolumetric = this._layer2.volumetric;
    this._configuredVolumetric = this._enableVolumetric;
    this._scenePassTier = 'full';
    this._enablePostProcessing = options.enablePostProcessing !== false;
    this._configuredPostProcessing = this._enablePostProcessing;
    this._enableSurfaceDecals = options.enableSurfaceDecals !== false;
    this._configuredSurfaceDecals = this._enableSurfaceDecals;
    this._scenePassTierScene = null;
    this._scenePassTierFrame = -Infinity;
    this._frameBreakdownMs = {
      sceneSync: 0,
      commandRecord: 0,
      submit: 0,
    };
    this._enableDlssRayReconstruction =
      this._layer2.dlssRr && this._layer2.superResolution;
    this._dlssMode = Number.isInteger(Number(options.dlssMode))
      ? Math.max(1, Math.min(4, Number(options.dlssMode)))
      : 1;
    const requestedUpscaler = ['auto', 'dlss_rr', 'fsr3', 'off'].includes(
      options.upscaler,
    )
      ? options.upscaler
      : (this._layer2.superResolution ? 'auto' : 'off');
    this._upscaler = this._layer2.superResolution
      ? requestedUpscaler
      : 'off';
    this._upscalerQuality = UPSCALER_QUALITY_VALUES.includes(
      options.upscalerQuality,
    )
      ? options.upscalerQuality
      : 'auto';
    this._requestedRenderScale = null;
    this._upscalerSharpness = 0.30;
    this._denoiserMode = 'auto';
    if (Number.isInteger(Number(options.dlssMode))) {
      this._upscalerQuality = Number(options.dlssMode) === 1
        ? 'native'
        : Number(options.dlssMode) === 2
          ? 'quality'
          : Number(options.dlssMode) === 3
            ? 'balanced'
            : 'performance';
    }
    this._frameGenerationRequested = ['off', 'auto', 'dlss_fg', 'fsr3_fg']
      .includes(options.frameGeneration)
      ? options.frameGeneration
      : 'off';
    this._activeFrameGeneration = 'off';
    this._outputWidth = this._width * this._pixelRatio;
    this._outputHeight = this._height * this._pixelRatio;
    this._transientTextures = new Set();
    this._resolvedUpscalerQuality =
      this._resolveUpscalerQuality(this._outputHeight);
    this._dlssRrAvailable =
      this.isNative && this._enableDlssRayReconstruction;
    this._useDlssRrThisFrame = false;
    this._useDlssSrThisFrame = false;
    this._useFsr3ThisFrame = false;
    this._useAtrousThisFrame = false;
    this._dlssResetHistory = true;
    this._dlssPreviousView = null;
    this._dlssPreviousProjection = null;
    this._lastRenderTimestamp = 0;
    this._lastGpuParticleTimestamp = 0;
    this._lastTargetCanvasW = 0;
    this._lastTargetCanvasH = 0;
    this._lastPresentTargetW = 0;
    this._lastPresentTargetH = 0;
    this._lastPresentViewportW = 0;
    this._lastPresentViewportH = 0;
    this._lastPresentClearColor = null;
    this._lastPresentClearAlpha = NaN;
    this._presentShellMs = 0;
    this._flickerAnomalyCount = 0;
    this._preferredPresentationContext =
      options.presentationContext === 'webgl2' ||
      options.presentationContext === 'webgpu'
        ? options.presentationContext
        : 'auto';
    this._presentationBackend = this.isNative ? 'none' : 'fallback';
    this._autoPmremEnvironment = options.autoPmremEnvironment !== false;
    this._autoPmremCubeEnvironment =
      options.autoPmremCubeEnvironment !== false;
    this._pendingPrepassOps = [];
    this._prepassEnqueueCount = 0;
    this._prepassRecordHistory = [];
    this._pendingPmremSource = null;
    this._gl = null;
    this._wgpuAdapter = null;
    this._wgpuDevice = null;
    this._wgpuContext = null;
    this._wgpuFormat = 'bgra8unorm';
    this._externalWebgpuRenderer = options.externalWebgpuRenderer === true;
    this._wgpuOwnsDevice = !this._externalWebgpuRenderer;
    this._suppliedWgpuDevice = options.webgpuDevice ?? null;
    this._suppliedWgpuContext = options.webgpuContext ?? null;
    this._suppliedWgpuFormat = options.webgpuFormat ?? null;
    this._wgpuConfiguredWidth = 0;
    this._wgpuConfiguredHeight = 0;
    this._initPromise = null;
    this._fallbackFactory = options.fallbackRendererFactory;
    this._fallback = null;
    this._bridge = null;
    this._writer = new BinaryFrameCommandWriter(8192);
    this._descriptorCache = new WeakMap();
    this._customGiPass = null;
    this._engineGiHook = null;
    this._initialized = false;
    this._pendingPipelineModules = null;
    this._resourceWarmup = 0;
    this._lastGraphicsSettingsSignature = '';
    this._hostLayer2Managed = false;
    this._warmupListener =
      typeof options.onWarmupProgress === 'function'
        ? options.onWarmupProgress
        : null;
    this._warmupState = {
      active: false,
      phase: 'idle',
      completed: 0,
      total: 5,
      label: '',
      warmupDurationMs: null,
    };
    this._warmupStartedAtMs = null;
    this._warmupDurationMs = null;
    this._pipelineWarmupPending = false;
    this._pipelineWarmupExpected = 0;
    this._pipelineWarmupErrorSeqBefore = 0;
    this._targetWidth = 0;
    this._targetHeight = 0;
    this._depthStencil = null;
    this._stencilPsoCache = new Map();
    this._stencilPairsBuffer = null;
    this._stencilPairsSrv = 0;
    this._stencilPairsBytes = 0;
    this._stencilBatches = [];
    this._stencilPathActive = false;
    this._frameIndex = 0;
    this._historyParity = 0;
    this._historyConvergence = 0;
    this._stats = {
      framesExecuted: 0,
      errorSeq: 0,
      lastFramePassCount: 0,
      lastFramePrimary3dPassIndex: -1,
      layer2AnchoredPassCount: 0,
      lastFrameActiveUpscaler: 'off',
      lastFrameAtrousActive: false,
      stencilPathActive: false,
      binaryFastPath: false,
      submitResult: false,
      visibleMeshlets: 0,
      asMeshletPipelineActive: false,
      asMeshletFrames: 0,
      skinnedMeshCount: 0,
      morphMeshCount: 0,
      deformedMeshCount: 0,
      deformedVertexSlotCount: 0,
      deformedBlasCount: 0,
      staticDeformedVertexOffsetSrv: 0,
      dynamicDeformedVertexOffsetSrv: 0,
      morphActiveMeshCount: 0,
      morphInfluenceUploads: 0,
      morphIdleSkips: 0,
      skinningDispatches: 0,
      deformationPassCount: 0,
      deformationConsumerViewCount: 0,
      blasRefits: 0,
      clusteredLightDispatchCount: 0,
      clusteredLightFastPathSkipCount: 0,
      cubeCameraDxrBypassCount: 0,
      cubeFaceMaskTestedPairCount: 0,
      cubeFaceMaskVisiblePairCount: 0,
      cubeFaceMaskCulledPairCount: 0,
      cubeFaceMaskEmptyFaceCount: 0,
      batchedMeshCount: 0,
      batchedMeshGpuInstanceCount: 0,
      batchMeshUpdateDispatchCount: 0,
      dynamicDrawCount: 0,
      tlasInstanceCount: 0,
      staticTlasInstanceCount: 0,
      dynamicTlasMask02Count: 0,
      dynamicTlasMaskInvalidCount: 0,
      staticTlasMaskFFCount: 0,
      dynamicReceiverFlagCount: 0,
      mergedTlasHandle: 0,
      staticTlasHandle: 0,
      renderInstanceCount: 0,
      instancedInstanceCount: 0,
      materialGroupInstanceCount: 0,
      transparentInstanceCount: 0,
      alphaCutoutInstanceCount: 0,
      textureUploads: 0,
      textureCacheHits: 0,
      texturePendingSources: 0,
      geometryPendingUploads: 0,
      compressedUploads: 0,
      cTranscodedUploads: 0,
      textureUploadStats: {},
      presentShellMs: 0,
      particleCount: 0,
      alphaParticleCount: 0,
      additiveParticleCount: 0,
      spriteCount: 0,
      lineSegmentCount: 0,
      lineDepthCount: 0,
      lineNoDepthCount: 0,
      bloomEnabled: true,
      bloomPassMs: 0,
      textureInPlaceUpdates: 0,
      ownedAutoTextureCount: 0,
      vertexColorEnabled: false,
      unlitInstanceCount: 0,
      physicalMaterialCount: 0,
      uvTransformMaterialCount: 0,
      envMapActive: false,
      bgMapActive: false,
      gpuParticleSystemCount: 0,
      gpuParticleCount: 0,
      gpuParticleSimMs: 0,
      gpuParticleCpuBytesUploadedPerFrame: 0,
      nativeRenderTargetCopyCount: 0,
      renderTargetReadbackCompleted: 0,
      renderTargetReadbackSubmitted: 0,
      renderTargetReadbackQueued: 0,
      readRenderTargetPixelsCalls: 0,
      prebakedRenderTargetSeeds: 0,
      prebakedRenderTargetUploadOrder: 'bottom-up-readback-v2',
      cubeCameraFacesSubmitted: 0,
    };
    this._lastReportedErrorSeq = 0;
    this._diagnosticErrors = [];
    publishDiagnosticsSnapshot(0, []);
    this._directDiagnosticsPending = false;
    this._directDiagnosticsRequestId = 0;
    this._directStatsBuffer = null;
    this._directStatsSrv = 0;
    this._directStatsUav = 0;
    this._directStatsPipeline = null;
    this._directPairCoordBuffer = null;
    this._directPairCoordSrv = 0;
    this._directPairDetailRequestId = 0;
    this._directPairCount = 0;
    this._directPairFramesRemaining = 0;
    this._directLastHardEdgePairCount = 0;
    this._motionDiagnosticsBuffer = null;
    this._batchMeshUpdatePipeline = null;
    this._motionDiagnosticsUav = 0;
    this._motionDiagnosticsRequestId =
      (Date.now() ^ (globalThis.performance?.now?.() ?? 0)) >>> 0;
    this._motionDiagnosticsCapturePending = false;
    this._motionDiagnosticsLastIssuedRequestId = 0;
    this._motionDiagnosticsIssueCount = 0;
    this._warmupError = null;
    this._pipelineError = null;
    this._compileHandles = new Map();
    this._compileDiagnostics = new Map();
    this._dryRunThisFrame = false;
    this._dryRunPending = null;
    this._dryRunRequestId = 0;
    this._dryRunPipeline = null;
    this._dryRunCounterBuffer = null;
    this._dryRunCounterSrv = 0;
    this._dryRunCounterUav = 0;
    this._dryRunValidation = null;
    this._dryRunLastReadback = null;
    this._dryRunDispatchIssued = false;
    this._dryRunRetryCount = 0;
    this._dryRunBlackRetryCount = 0;
    this._dryRunLastContentSignature = '';
    this._unsupportedFeatureListener =
      typeof options.onUnsupportedFeature === 'function'
        ? options.onUnsupportedFeature
        : null;
    if (!this.isNative) {
      this._fallback = typeof this._fallbackFactory === 'function'
        ? this._fallbackFactory(this.domElement)
        : new CanvasFallbackRenderer(this.domElement, this._width, this._height);
      if (this._fallback && !this._fallback.domElement) {
        this._fallback.domElement = this.domElement;
      }
      this._fallback?.setSize?.(this._width, this._height);
    } else {
      this._sourceRenderer = options.sourceRenderer ?? null;
      this.THREE = options.THREE ?? globalThis.THREE ?? null;
      registerTslNodeBuilder(this.THREE?.NodeBuilder, this._sourceRenderer);
      this._bridge = this._createSceneBridge();
      this._defaultSceneBridge = this._bridge;
      this._customShaderBridge = new CustomShaderBridge(this._gpu, {
        renderer: this,
        sourceRenderer: this._sourceRenderer,
        THREE: this.THREE,
        resolveTexture: (texture) =>
          this._bridge?._textureUploader?.resolveColorTexture(texture) ?? null,
      });
      this._nativeMaterialBridge = new NativeMaterialBridge(this._gpu, {
        textureCache: this._bridge?._textureCache ?? this._bridge?._textureUploader,
      });
    }
    this._applyEnhanceLevel();
    this._gpuResetGeneration = this._readGpuResetGeneration();
  }

  _createSceneBridge(textureUploader = null, overrideMaterial = null) {
    return new SceneSyncBridge(this._gpu, {
      jitter: this._upscaler !== 'off',
      sourceRenderer: this._sourceRenderer,
      textureUploader,
      overrideMaterial,
      onPrebakedRenderTarget: (texture, target) => {
        if (texture?.__casimirOwnerRenderTarget !== target) return false;
        return this._seedPrebakedRenderTargetFromWebGl(target);
      },
      isNativeAsActive: (instanceCount = 0) =>
        instanceCount > 0 &&
        [
          this._instanceCullAsPipeline,
          this._gbufferAsPipeline,
          this._gbufferAsPipelineDouble,
          this._transparentAsPipeline,
          this._decalAsPipeline,
          this._wireframeAsPipeline,
          this._overlayNoDepthAsPipeline,
        ].every((pipeline) => Number(pipeline?.handle || 0) !== 0),
      onUnsupportedFeature: (signal) => {
        try {
          this._unsupportedFeatureListener?.(signal);
        } catch {}
      },
    });
  }

  _bridgeForScene(scene, overrideMaterial = null) {
    if (!this.isNative || !scene || typeof scene !== 'object') {
      return this._bridge;
    }
    if (overrideMaterial) {
      let materials = this._overrideSceneBridges.get(scene);
      if (!materials) {
        materials = new WeakMap();
        this._overrideSceneBridges.set(scene, materials);
      }
      const existingOverride = materials.get(overrideMaterial);
      if (existingOverride) return existingOverride;
      const overrideBridge = this._createSceneBridge(
        this._defaultSceneBridge?._textureUploader ??
          this._bridge?._textureUploader ??
          null,
        overrideMaterial,
      );
      this._ownedSceneBridges.add(overrideBridge);
      materials.set(overrideMaterial, overrideBridge);
      return overrideBridge;
    }
    const existing = this._sceneBridges.get(scene);
    if (existing) return existing;
    const defaultBridge = this._defaultSceneBridge;
    const bridge =
      defaultBridge &&
      !defaultBridge._forcedOverrideMaterial &&
      !this._primaryBridgeScene
        ? (this._primaryBridgeScene = scene, defaultBridge)
        : this._createSceneBridge(
            defaultBridge?._textureUploader ??
              this._bridge?._textureUploader ??
              null,
          );
    if (bridge !== defaultBridge) this._ownedSceneBridges.add(bridge);
    this._sceneBridges.set(scene, bridge);
    return bridge;
  }

  get presentationBackend() {
    return this._presentationBackend;
  }

  get exposureEv100() {
    return this._exposureEv100;
  }

  get toneMappingExposure() {
    return this._toneMappingExposure;
  }

  set toneMappingExposure(value) {
    if (Number.isFinite(Number(value))) {
      this._toneMappingExposure = Math.max(0, Number(value));
    }
  }

  get toneMapping() {
    return this._toneMapping;
  }

  set toneMapping(value) {
    if (Number.isFinite(Number(value))) {
      this._toneMapping = Math.max(0, Math.trunc(Number(value)));
    }
  }

  get outputColorSpace() {
    return this._outputColorSpace;
  }

  set outputColorSpace(value) {
    const normalized = String(value || '').toLowerCase();
    this._outputColorSpace =
      normalized === 'srgb-linear' ? 'srgb-linear' : 'srgb';
  }

  setClearColor(color, alpha = 1) {
    const readColor = (value) => {
      if (value && typeof value === 'object' &&
          Number.isFinite(Number(value.r))) {
        return [
          Math.max(0, Number(value.r)),
          Math.max(0, Number(value.g ?? value.r)),
          Math.max(0, Number(value.b ?? value.r)),
        ];
      }
      if (typeof value === 'number') {
        return [
          ((value >> 16) & 0xff) / 255,
          ((value >> 8) & 0xff) / 255,
          (value & 0xff) / 255,
        ];
      }
      const match = /^#?([0-9a-f]{6})$/i.exec(String(value || ''));
      if (!match) return this._clearColor.slice();
      const packed = Number.parseInt(match[1], 16);
      return [
        ((packed >> 16) & 0xff) / 255,
        ((packed >> 8) & 0xff) / 255,
        (packed & 0xff) / 255,
      ];
    };
    this._clearColor = readColor(color);
    this._clearColorExplicit = true;
    if (Number.isFinite(Number(alpha))) {
      this._clearAlpha = Math.max(0, Math.min(1, Number(alpha)));
    }
  }

  setClearAlpha(alpha) {
    const value = Number(alpha);
    this._clearAlpha = Number.isFinite(value)
      ? Math.max(0, Math.min(1, value)) : 1;
    return this;
  }

  clear(color = true, depth = true, stencil = true) {
    this._pendingClear = {
      color: this._pendingClear.color || color === true,
      depth: this._pendingClear.depth || depth === true,
      stencil: this._pendingClear.stencil || stencil === true,
    };
  }

  get nativeRenderTargetSupported() {
    return this.isNative;
  }

  get nativeCubeCameraSupported() {
    return this.isNative;
  }

  get info() {
    return buildRendererInfo(this);
  }

  get capabilities() {
    return buildRendererCapabilities(this);
  }

  setRenderTarget(target = null, activeCubeFace = 0,
    activeMipmapLevel = 0) {
    this._renderTarget = target ?? null;
    this._activeCubeFace = Math.max(
      0,
      Math.trunc(Number(activeCubeFace) || 0),
    );
    this._activeMipmapLevel = Math.max(
      0,
      Math.trunc(Number(activeMipmapLevel) || 0),
    );
    if (target) {
      this._viewport = [
        0,
        0,
        Math.max(1, Math.trunc(Number(target.width) || 1)),
        Math.max(1, Math.trunc(Number(target.height) || 1)),
      ];
      const supported = this._ensureNativeRenderTarget(target);
      this._renderTargetFallbackReason = supported
        ? ''
        : 'native-render-target-allocation-failed';
    } else {
      this._viewport = [0, 0, this._width, this._height];
      this._renderTargetFallbackReason = '';
    }
    return this;
  }

  getRenderTarget() {
    return this._renderTarget;
  }

  _harvestCompletedRenderTargetReadbacks() {
    if (!this.isNative || !this._gpu?.getBufferReadback) return 0;
    const result = this._gpu.getBufferReadback();
    if (!result?.valid || result.status !== 1 || !result.data) return 0;
    const seq = Number(result.seq || 0);
    const requestId = Number(result.requestId || 0) >>> 0;
    if ((requestId & 0xc0000000) >>> 0 !== 0x40000000) return 0;
    if (seq > 0 && seq === this._lastHarvestedReadbackSeq) return 0;
    const batchEntries = this._pendingReadbackBatches.get(requestId);
    if (!batchEntries?.length) return 0;
    this._lastHarvestedReadbackSeq = seq;
    this._pendingReadbackBatches.delete(requestId);
    const bytes = result.data instanceof Uint8Array
      ? result.data
      : Uint8Array.from(result.data);
    let harvested = 0;
    for (const entry of batchEntries) {
      if (entry.offsetBytes + entry.dataBytes > bytes.byteLength) continue;
      this._completedRenderTargetReadbacks.set(entry.key, {
        bytes: bytes.slice(
          entry.offsetBytes,
          entry.offsetBytes + entry.dataBytes,
        ),
        version: entry.version,
        requestId,
      });
      if (this._completedRenderTargetReadbacks.size > 256) {
        const oldestKey =
          this._completedRenderTargetReadbacks.keys().next().value;
        this._completedRenderTargetReadbacks.delete(oldestKey);
      }
      harvested++;
    }
    if (harvested > 0) {
      this._stats.renderTargetReadbackCompleted =
        Number(this._stats.renderTargetReadbackCompleted || 0) + harvested;
    }
    return harvested;
  }

  flushPendingPassesForReadback() {
    this._harvestCompletedRenderTargetReadbacks();
    return this.frameBatchActive;
  }

  readRenderTargetPixels(
    target, x, y, width, height, buffer, activeCubeFaceIndex = 0,
  ) {
    if (!this.isNative || !target || !buffer) return false;
    this._stats.readRenderTargetPixelsCalls++;
    this._harvestCompletedRenderTargetReadbacks();
    const record = this._nativeRenderTargets.get(target);
    if (!record?.gpuTexture || !this._readRenderTargetPipeline?.handle) {
      return false;
    }
    const sourceX = Math.trunc(Number(x) || 0);
    const sourceY = Math.trunc(Number(y) || 0);
    const copyWidth = Math.trunc(Number(width) || 0);
    const copyHeight = Math.trunc(Number(height) || 0);
    if (sourceX < 0 || sourceY < 0 || copyWidth <= 0 || copyHeight <= 0 ||
        sourceX + copyWidth > record.width ||
        sourceY + copyHeight > record.height) {
      return false;
    }
    const rawFloat = buffer instanceof Float32Array &&
      record.format === 'rgba32float';
    const bytesPerPixel = rawFloat ? 16 : 4;
    const dataBytes = copyWidth * copyHeight * bytesPerPixel;
    if (dataBytes > 65536 ||
        buffer.byteLength < copyWidth * copyHeight *
          (buffer instanceof Float32Array ? 16 : 4)) {
      return false;
    }
    let readback = this._renderTargetReadbackBuffer;
    if (!readback || readback.capacity < 65536) {
      if (readback?.buffer?.handle) this._gpu.destroy(readback.buffer);
      const capacity = 65536;
      const resource = this._gpu.createBuffer({
        size: capacity,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_SRC,
      });
      readback = {
        buffer: resource,
        uav: Number(this._gpu.getDescriptorIndex(resource, 'uav')) >>> 0,
        srv: Number(this._gpu.getDescriptorIndex(resource, 'srv')) >>> 0,
        capacity,
      };
      if (!resource?.handle || !readback.uav) return false;
      this._renderTargetReadbackBuffer = readback;
    }
    const face = Math.max(0, Math.trunc(Number(activeCubeFaceIndex) || 0));
    const key = [
      record.targetId || 0,
      face,
      sourceX,
      sourceY,
      copyWidth,
      copyHeight,
      rawFloat ? 1 : 0,
    ].join(':');
    const enqueueInActiveBatch = () => {
      const batch = this._frameBatch;
      if (!batch?.active) return false;
      if (batch.pendingReadbacks.some(
        (entry) => entry.key === key && entry.version === record.version,
      )) {
        return true;
      }
      const dstOffset = ((batch.readbackBytesUsed || 0) + 15) & ~15;
      if (dstOffset + dataBytes > readback.capacity) return false;
      const recordedInline = this._useBinaryFastPath === true;
      if (recordedInline) {
        this._writer.dispatchCompute({
          pipeline: this._readRenderTargetPipeline,
          workgroups: [
            Math.ceil(copyWidth / 8),
            Math.ceil(copyHeight / 8),
            1,
          ],
          srvs: [record.gpuTexture].filter(Boolean),
          uavs: [readback.buffer],
          constants: new Uint32Array([
            record.srv,
            readback.uav,
            copyWidth,
            copyHeight,
            sourceX,
            sourceY,
            face,
            rawFloat ? 1 : 0,
            dstOffset,
            0,
            0,
            0,
          ]),
        });
      }
      batch.pendingReadbacks.push({
        key,
        offsetBytes: dstOffset,
        dataBytes,
        version: record.version,
        sourceTexture: record.gpuTexture,
        sourceSrv: record.srv,
        destinationUav: readback.uav,
        copyWidth,
        copyHeight,
        sourceX,
        sourceY,
        face,
        rawFloat,
        recordedInline,
      });
      batch.readbackBytesUsed = dstOffset + dataBytes;
      this._stats.renderTargetReadbackQueued++;
      return true;
    };
    if (this.frameBatchActive) {
      enqueueInActiveBatch();
    } else {
      this.beginFrameBatch();
      try {
        enqueueInActiveBatch();
      } finally {
        this.endFrameBatch();
      }
    }
    const completed = this._completedRenderTargetReadbacks.get(key);
    if (!completed || completed.bytes.byteLength < dataBytes) {
      return false;
    }
    const bytes = completed.bytes;
    const outputBytes = new Uint8Array(
      buffer.buffer, buffer.byteOffset, buffer.byteLength,
    );
    if (rawFloat) {
      outputBytes.set(bytes.subarray(0, dataBytes));
    } else if (buffer instanceof Float32Array) {
      for (let offset = 0; offset < dataBytes; offset++) {
        buffer[offset] = bytes[offset] / 255;
      }
    } else {
      outputBytes.set(bytes.subarray(0, dataBytes));
    }
    return true;
  }

  _seedPrebakedRenderTargetFromWebGl(target) {
    if (!this.isNative || !target || !this._sourceRenderer) return false;
    if (target.texture?.isCubeTexture === true ||
        target.isCubeRenderTarget === true ||
        target.isWebGLCubeRenderTarget === true) {
      return false;
    }
    const bakedVersion = Math.max(
      0,
      Math.trunc(Number(target.__casimirWebGlBakedVersion) || 0),
    );
    const existingRecord = this._nativeRenderTargets.get(target);
    if (bakedVersion <= 0 ||
        (existingRecord?.gpuTexture &&
         Number(existingRecord.seededWebGlVersion) === bakedVersion &&
         Number(target.__casimirSeededWebGlVersion) === bakedVersion) ||
        !this._ensureNativeRenderTarget(target)) {
      return false;
    }
    const record = this._nativeRenderTargets.get(target);
    const source = this._sourceRenderer;
    const readPixels =
      typeof source.__casimirOriginalReadRenderTargetPixels === 'function'
        ? source.__casimirOriginalReadRenderTargetPixels
        : source.readRenderTargetPixels;
    if (!record?.gpuTexture || record.isCube ||
        typeof readPixels !== 'function') {
      return false;
    }
    const width = Math.max(1, Math.trunc(Number(record.width) || 1));
    const height = Math.max(1, Math.trunc(Number(record.height) || 1));
    const textureType = Number(target.texture?.type);
    const isFloat = textureType === 1015;
    const isHalfFloat = textureType === 1016;
    const bytesPerPixel = isFloat ? 16 : isHalfFloat ? 8 : 4;
    const bytesPerRow = width * bytesPerPixel;
    const buffer = isFloat
      ? new Float32Array(width * height * 4)
      : isHalfFloat
        ? new Uint16Array(width * height * 4)
        : new Uint8Array(width * height * 4);
    try {
      readPixels.call(
        source,
        target, 0, 0, width, height, buffer,
      );
    } catch {
      return false;
    }
    const sourceBytes = new Uint8Array(
      buffer.buffer, buffer.byteOffset, buffer.byteLength,
    );
    // readRenderTargetPixels returns bottom-up rows, which is the same
    // canonical upload order used by TextureUploadCache for flipY textures.
    // Uploading those rows directly preserves native D3D12 RTT sampling.
    const uploaded = this._gpu.writeTexture(
      record.gpuTexture,
      { width, height, bytesPerRow },
      sourceBytes,
    );
    if (!uploaded) return false;
    record.seededWebGlVersion = bakedVersion;
    record.version++;
    record.authoritativeSurface = 'gpuTexture';
    record.gpuTextureSyncedVersion = record.version;
    if (target.texture?.__casimirExternalColor) {
      target.texture.__casimirExternalColor.version = record.version;
    }
    target.__casimirSeededWebGlVersion = bakedVersion;
    this._stats.prebakedRenderTargetSeeds =
      Number(this._stats.prebakedRenderTargetSeeds || 0) + 1;
    return true;
  }

  _ensureNativeRenderTarget(target) {
    if (!this.isNative || !target) return false;
    const width = Math.max(
      1,
      Math.trunc(
        Number(target.width) ||
        Number(target.texture?.image?.width) ||
        this._targetWidth,
      ),
    );
    const height = Math.max(
      1,
      Math.trunc(
        Number(target.height) ||
        Number(target.texture?.image?.height) ||
        this._targetHeight,
      ),
    );
    const isCube = target.texture?.isCubeTexture === true ||
      target.isCubeRenderTarget === true ||
      target.isWebGLCubeRenderTarget === true;
    const textureType = Number(target.texture?.type);
    const format = textureType === 1015
      ? 'rgba32float'
      : isCube || textureType === 1016
        ? 'rgba16float'
        : 'rgba8unorm';
    const stencil = target.stencilBuffer === true;
    const hasDepthTexture = target.depthTexture != null;
    const colorSpace = String(target.texture?.colorSpace || '');
    const existing = this._nativeRenderTargets.get(target);
    if (existing?.gpuTexture &&
        existing.width === width &&
        existing.height === height &&
        existing.format === format &&
        existing.isCube === isCube &&
        existing.stencil === stencil &&
        existing.hasDepthTexture === hasDepthTexture) {
      return true;
    }
    if (existing) {
      this._nativeRenderTargetsList.delete(existing);
      for (const resource of [
        existing.gpuTexture,
        existing.depthSrvTexture,
        existing.fastColor,
      ]) {
        if (resource?.handle) this._gpu.destroy(resource);
      }
      if (existing.workspace) existing.workspace.inUseByTarget = false;
    }
    const gpuTexture = this._gpu.createTexture({
      width,
      height,
      format,
      mipLevels: 1,
      arrayLayers: isCube ? 6 : 1,
      isCube,
      usage:
        CASIMIR_TEXTURE_USAGE.SAMPLED |
        CASIMIR_TEXTURE_USAGE.STORAGE |
        CASIMIR_TEXTURE_USAGE.COPY_DST,
    });
    if (!gpuTexture?.handle) return false;
    const fastColor = this._gpu.createTexture({
      width,
      height,
      format,
      mipLevels: 1,
      arrayLayers: 1,
      usage:
        CASIMIR_TEXTURE_USAGE.RENDER_ATTACHMENT |
          CASIMIR_TEXTURE_USAGE.SAMPLED |
          CASIMIR_TEXTURE_USAGE.STORAGE,
    });
    if (!fastColor?.handle) {
      this._gpu.destroy(gpuTexture);
      return false;
    }
    const workspace = this._ensureRenderTargetWorkspace(
      width, height, stencil,
    );
    if (!workspace) {
      this._gpu.destroy(gpuTexture);
      this._gpu.destroy(fastColor);
      return false;
    }
    workspace.inUseByTarget = true;
    const srv = Number(this._gpu.getDescriptorIndex(gpuTexture, 'srv')) >>> 0;
    const uav = Number(this._gpu.getDescriptorIndex(gpuTexture, 'uav')) >>> 0;
    if (!srv || !uav) {
      this._gpu.destroy(gpuTexture);
      return false;
    }
    let depthSrvTexture = null;
    let depthSrv = 0;
    let depthUav = 0;
    if (hasDepthTexture) {
      depthSrvTexture = this._createTexture(
        width, height, 'r32float',
        CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.STORAGE,
      );
      depthSrv = Number(
        this._gpu.getDescriptorIndex(depthSrvTexture, 'srv'),
      ) >>> 0;
      depthUav = Number(
        this._gpu.getDescriptorIndex(depthSrvTexture, 'uav'),
      ) >>> 0;
      if (!depthSrvTexture?.handle || !depthSrv || !depthUav) {
        if (depthSrvTexture?.handle) this._gpu.destroy(depthSrvTexture);
        this._gpu.destroy(fastColor);
        this._gpu.destroy(gpuTexture);
        return false;
      }
    }
    const record = {
      gpuTexture,
      fastColor,
      srv,
      uav,
      depthSrvTexture,
      depthSrv,
      depthUav,
      workspace,
      workingColor: workspace.compositeOut,
      workingDepth: workspace.depth,
      width,
      height,
      format,
      colorSpace,
      isCube,
      stencil,
      hasDepthTexture,
      arrayLayers: isCube ? 6 : 1,
      target,
      targetId: existing?.targetId || (++this._renderTargetIdCounter),
      seededWebGlVersion: 0,
      authoritativeSurface: 'none',
      fastColorSyncedVersion: -1,
      gpuTextureSyncedVersion: -1,
      version: 1,
    };
    this._nativeRenderTargets.set(target, record);
    this._nativeRenderTargetsList.add(record);
    const texture = target.texture;
    if (texture) {
      texture.__casimirExternalColor = {
        gpuTexture,
        srv: record.srv,
        width,
        height,
        format,
        mipLevels: 1,
        arrayLayers: isCube ? 6 : 1,
        isCube,
        version: record.version,
      };
      const firstTargetTexture = Array.isArray(target.textures)
        ? target.textures[0]
        : null;
      if (firstTargetTexture && firstTargetTexture !== texture) {
        firstTargetTexture.__casimirExternalColor = {
          ...texture.__casimirExternalColor,
        };
      }
      if (isCube) {
        texture.__casimirExternalEnvironment = {
          ...texture.__casimirExternalColor,
          cubeXFlip: false,
          uploadReported: true,
        };
      }
    }
    if (target.depthTexture) {
      target.depthTexture.__casimirExternalColor = {
        gpuTexture: depthSrvTexture,
        srv: depthSrv,
        width,
        height,
        format: 'r32float',
        mipLevels: 1,
        arrayLayers: 1,
        isCube: false,
        isDepth: true,
        version: record.version,
      };
    }
    return true;
  }

  _ensureRenderTargetWorkspace(width, height, stencil) {
    const key = `${width}x${height}`;
    const variant = stencil ? 'stencil' : 'depth';
    let workspace = this._renderTargetWorkspaces.get(key);
    if (!workspace) {
      const targetUsage = CASIMIR_TEXTURE_USAGE.SAMPLED |
        CASIMIR_TEXTURE_USAGE.RENDER_ATTACHMENT;
      const colorUsage = targetUsage |
        CASIMIR_TEXTURE_USAGE.STORAGE;
      workspace = {
        width,
        height,
        inUseByTarget: false,
        variants: new Map(),
      };
      this._renderTargetWorkspaces.set(key, workspace);
    }
    if (workspace.variants.has(variant)) {
      return workspace.variants.get(variant);
    }
    const targetUsage = CASIMIR_TEXTURE_USAGE.SAMPLED |
      CASIMIR_TEXTURE_USAGE.RENDER_ATTACHMENT;
    const colorUsage = targetUsage |
      CASIMIR_TEXTURE_USAGE.STORAGE;
    const resources = {
      rt0: this._createTexture(width, height, 'rgba16float', targetUsage),
      rt1: this._createTexture(width, height, 'rgba16float', targetUsage),
      rt2: this._createTexture(width, height, 'rgba16float', targetUsage),
      rt3: this._createTexture(width, height, 'rgba16float', targetUsage),
      depth: this._createTexture(
        width, height, 'depth32float',
        CASIMIR_TEXTURE_USAGE.SAMPLED |
          CASIMIR_TEXTURE_USAGE.DEPTH_STENCIL,
      ),
      depthStencil: stencil
        ? this._createTexture(
            width, height, 'depth32float-stencil8',
            CASIMIR_TEXTURE_USAGE.SAMPLED |
              CASIMIR_TEXTURE_USAGE.DEPTH_STENCIL,
          )
        : null,
      lightingOut: this._createTexture(
        width, height, 'rgba16float', colorUsage,
      ),
      compositeOut: this._createTexture(
        width, height, 'rgba16float', colorUsage,
      ),
    };
    if (Object.values(resources).some(
      (resource) => resource && !resource.handle,
    )) {
      for (const resource of Object.values(resources)) {
        if (resource?.handle) this._gpu.destroy(resource);
      }
      return null;
    }
    resources.workingColor = resources.compositeOut;
    resources.workingDepth = resources.depth;
    workspace.variants.set(variant, resources);
    return resources;
  }

  _captureRenderWorkspace() {
    return {
      rt0: this._rt0,
      rt1: this._rt1,
      rt2: this._rt2,
      rt3: this._rt3,
      depth: this._depth,
      depthStencil: this._depthStencil,
      lightingOut: this._lightingOut,
      compositeOut: this._compositeOut,
      lightingUav: this._lightingUav,
      compositeUav: this._compositeUav,
    };
  }

  _activateRenderTargetWorkspace(target) {
    if (!this._baseRenderWorkspace) {
      this._baseRenderWorkspace = this._captureRenderWorkspace();
    }
    const record = target ? this._nativeRenderTargets.get(target) : null;
    if (target && !record?.workspace) return false;
    const resources = record
      ? record.workspace
      : this._baseRenderWorkspace;
    return this._activateRenderWorkspaceResources(
      resources,
      record ? record.width : this._renderWidth,
      record ? record.height : this._renderHeight,
      record,
    );
  }

  _activateRenderWorkspaceResources(resources, width, height, record = null) {
    if (!resources) return false;
    this._rt0 = resources.rt0;
    this._rt1 = resources.rt1;
    this._rt2 = resources.rt2;
    this._rt3 = resources.rt3;
    this._depth = resources.depth;
    this._depthStencil = record
      ? resources.depthStencil
      : resources.depthStencil;
    this._depthStencilWidth = this._depthStencil ? width : 0;
    this._depthStencilHeight = this._depthStencil ? height : 0;
    this._lightingOut = resources.lightingOut;
    this._compositeOut = resources.compositeOut;
    this._lightingUav = record || resources.lightingUav == null
      ? Number(this._gpu.getDescriptorIndex(this._lightingOut, 'uav')) >>> 0
      : resources.lightingUav;
    this._compositeUav = record || resources.compositeUav == null
      ? Number(this._gpu.getDescriptorIndex(this._compositeOut, 'uav')) >>> 0
      : resources.compositeUav;
    this._targetWidth = width;
    this._targetHeight = height;
    this._activeRenderWorkspace = record?.workspace ??
      (resources === this._baseRenderWorkspace ? null : resources);
    return true;
  }

  setViewport(x, y, width, height) {
    if (x && typeof x === 'object') {
      height = x.height ?? x.w;
      width = x.width ?? x.z;
      y = x.y;
      x = x.x;
    }
    this._viewport = [
      Math.trunc(Number(x) || 0),
      Math.trunc(Number(y) || 0),
      Math.max(1, Math.trunc(Number(width) || 1)),
      Math.max(1, Math.trunc(Number(height) || 1)),
    ];
    return this;
  }

  getViewport(target = null) {
    return target ? Object.assign(target, {
      x: this._viewport[0],
      y: this._viewport[1],
      width: this._viewport[2],
      height: this._viewport[3],
    }) : [...this._viewport];
  }

  setScissor(x, y, width, height) {
    if (x && typeof x === 'object') {
      height = x.height ?? x.w;
      width = x.width ?? x.z;
      y = x.y;
      x = x.x;
    }
    this._scissor = [
      Math.trunc(Number(x) || 0),
      Math.trunc(Number(y) || 0),
      Math.max(0, Math.trunc(Number(width) || 0)),
      Math.max(0, Math.trunc(Number(height) || 0)),
    ];
    return this;
  }

  getScissor(target = null) {
    return target ? Object.assign(target, {
      x: this._scissor[0],
      y: this._scissor[1],
      width: this._scissor[2],
      height: this._scissor[3],
    }) : [...this._scissor];
  }

  setScissorTest(enabled) {
    this._scissorTest = enabled === true;
    return this;
  }

  getScissorTest() {
    return this._scissorTest;
  }

  setAnimationLoop(callback) {
    this._animationLoop.setAnimationLoop(callback);
  }

  requestCubeCameraUpdate(renderer, scene, cubeCamera) {
    this._lastCubeCameraRequest = {
      renderer,
      scene,
      cubeCamera,
      activeCubeFace: this._activeCubeFace,
      activeMipmapLevel: this._activeMipmapLevel,
      target: this._renderTarget,
    };
    const target = cubeCamera?.renderTarget ?? this._renderTarget;
    const faces = Array.isArray(cubeCamera?.children) ? cubeCamera.children : [];
    if (!this.nativeCubeCameraSupported || !target || faces.length < 6 ||
        !cubeCamera?.matrixWorld) {
      this._cubeCameraFallbackReason =
        'native-cube-camera-six-faces-unavailable';
      return false;
    }
    cubeCamera.updateMatrixWorld(true);
    for (let face = 0; face < 6; face++) {
      faces[face]?.updateMatrixWorld?.(true);
    }
    const hiddenObjects = new Set();
    scene?.traverse?.((object) => {
      if (object?.visible === false) hiddenObjects.add(object);
    });
    const targetTexture = target?.texture ?? null;
    this._pendingCubeCameraUpdate = {
      renderer,
      scene,
      cubeCamera,
      target,
      targetTexture,
      hiddenObjects,
      faces: faces.slice(0, 6),
      frame: this._frameIndex,
    };
    this._cubeCameraRequestCount++;
    this._cubeCameraFallbackReason = '';
    return true;
  }

  requestCubeCaptureDiagnostics() {
    return requestCubeCaptureDiagnostics(this);
  }

  getCubeCaptureDiagnostics() {
    return getCubeCaptureDiagnostics(this);
  }

  _recordCubeCaptureProbe(encoder, binary) {
    return recordCubeCaptureProbe(this, encoder, binary);
  }

  _ensureDynamicCubeCaptureResources(size) {
    return ensureDynamicCubeCaptureResources(this, size);
  }

  _bindDynamicCubeCameraTexture(update, capture) {
    return bindDynamicCubeCameraTexture(this, update, capture);
  }

  _recordDynamicCubeCameraPrepass(encoder, binary, tables) {
    return recordDynamicCubeCameraPrepass(this, encoder, binary, tables);
  }

  getClearColor(target = null) {
    if (target && typeof target === 'object') {
      if (typeof target.setRGB === 'function') {
        target.setRGB(...this._clearColor);
      } else if (typeof target.set === 'function') {
        target.set(...this._clearColor);
      } else {
        target.r = this._clearColor[0];
        target.g = this._clearColor[1];
        target.b = this._clearColor[2];
      }
    }
    return target ?? this._clearColor.slice();
  }

  getClearAlpha() {
    return this._clearAlpha;
  }

  setLegacyLightsCompensated(enabled) {
    this._legacyLightsCompensated = enabled === true;
    if (this._bridge) {
      this._bridge.legacyLightCompensation =
        this._legacyLightsCompensated ? 1 / Math.PI : 1;
    }
  }

  flushPresentation() {
    const gl = this._gl;
    if (!gl) return false;
    if (this.isNative && this._lastScene && this._lastCamera) {
      this.render(this._lastScene, this._lastCamera);
    }
    gl.flush?.();
    gl.finish?.();
    return true;
  }

  getLastFrame() {
    return this._bridge?._lastFrame ?? null;
  }

  resolveEnvironmentTexture(texture) {
    return this._bridge?._textureUploader
      ?.resolveEnvironmentTexture(texture) ?? null;
  }

  compute(pass, overrides = {}) {
    if (!this.isNative || this._disposed || !this._gpu ||
        (typeof pass?.record !== 'function' &&
          typeof pass?.dispatch !== 'function')) {
      return false;
    }
    const { prepass = false, ...recordOverrides } = overrides || {};
    if (typeof pass.ensurePipeline === 'function') {
      pass.ensurePipeline(this._gpu);
    }
    if (prepass === true) {
      this._pendingPrepassOps.push({
        op: 'casimirComputePass',
        pass,
        overrides: recordOverrides,
      });
      this._prepassEnqueueCount++;
      return true;
    }
    if (typeof pass.dispatch === 'function') {
      return pass.dispatch(this._gpu, recordOverrides) === true;
    }
    const encoder = this._gpu.createCommandEncoder();
    pass.record(encoder, this._gpu, recordOverrides);
    return encoder.submit(true) === true;
  }

  computeAsync(pass, overrides = {}) {
    return this.compute(pass, {
      ...(overrides || {}),
      asyncQueue: true,
    });
  }

  createPmremGenerator(options = {}) {
    this._pmremGenerator ??= new CasimirPMREMGenerator(this, options);
    return this._pmremGenerator;
  }

  enqueuePrepassOps(ops) {
    if (!this.isNative || !Array.isArray(ops) || ops.length === 0) {
      return false;
    }
    for (const op of ops) {
      if (!op || typeof op !== 'object') return false;
      this._pendingPrepassOps.push({ ...op });
    }
    this._prepassEnqueueCount += ops.length;
    return true;
  }

  _ensureScenePmremEnvironment(scene) {
    if (!this._autoPmremEnvironment) return;
    const promotion = this._pmremPendingPromotion;
    if (promotion) {
      if (promotion.targetScene && promotion.targetScene !== scene) {
        // Do not consume or poll a pending PMREM promotion during an unrelated
        // pass's scene in a multi-pass frame.
      } else {
        const targetScene = promotion.targetScene || scene;
        const generator = this._pmremGenerator;
        const probeReady =
          promotion.facade?.__casimirPmrem?.probeReady === true;
        if (!promotion.request) {
          if (this._dryRunPending || this._dryRunThisFrame ||
              (this._dryRunValidation?.passed !== true && this._frameIndex < 20) ||
              !probeReady) {
            return;
          }
          promotion.request = generator?.requestProbe?.(promotion.facade) ?? null;
          promotion.checks = 0;
          return;
        }
        promotion.checks = Number(promotion.checks || 0) + 1;
        if (generator && promotion.request) {
          const probe = generator.pollProbe(promotion.request);
          if (probe) {
            if (Number(probe.maxLuma) > 0.0001) {
              targetScene.__casimirPmremEnvironment = promotion.facade.texture ??
                promotion.facade;
              this._bridge?.invalidateEnvironmentSync?.();
              this._pmremFallbackReason = '';
              this._pmremError = null;
            } else {
              this._pmremFallbackReason = 'pmrem-black-output';
              this._pmremError = {
                message: this._pmremFallbackReason,
                probe,
                generatorStats: generator.stats,
              };
            }
            this._pmremPendingPromotion = null;
          } else if (promotion.checks % 15 === 0 &&
              promotion.checks < 90 &&
              typeof generator.requeueFacadePrepass === 'function') {
            // If a faster renderer frame overwrote the single-slot frameCmds
            // buffer before the GPU drained the one-shot PMREM prepass,
            // re-dispatch the atomic PMREM prepass + probe cleanly.
            if (generator.requeueFacadePrepass(promotion.facade)) {
              promotion.request = null;
            }
          }
        }
        if (promotion.checks >= 90) {
          this._pmremFallbackReason = 'pmrem-validation-timeout';
          this._pmremError = {
            message: this._pmremFallbackReason,
            generatorStats: generator?.stats ?? null,
          };
          this._pmremPendingPromotion = null;
        }
        return;
      }
    }
    const pending = this._pmremPendingValidation;
    if (pending && (!pending.targetScene || pending.targetScene === scene)) {
      const targetScene = pending.targetScene || scene;
      pending.checks = Number(pending.checks || 0) + 1;
      const pmremError = this._gpu.getLastError?.();
      if (Number(pmremError?.seq || 0) > pending.errorSeqBefore) {
        targetScene.__casimirPmremEnvironment = null;
        this._pmremFallbackReason = 'pmrem-native-gpu-error';
        this._pmremError = {
          ...pmremError,
          generatorStats: pending.generator?.stats ?? null,
        };
        this._pmremPendingValidation = null;
      } else if (pending.checks >= 3) {
        this._pmremPendingValidation = null;
      }
    }
    const backgroundTexture = scene?.background?.isTexture === true
      ? scene.background
      : null;
    const backgroundBlurriness = Math.min(1, Math.max(0,
      Number(scene?.backgroundBlurriness) || 0));
    const source = scene?.environment ??
      (backgroundTexture && backgroundBlurriness > 0
        ? backgroundTexture
        : null);
    const nativePmremSource =
      source?.isRenderTargetTexture === true &&
      (Number(source?.mapping) === 306 ||
       source?.isPMREMTexture === true ||
       source?.name === 'PMREM.cubeUv') &&
      !source.__casimirExternalEnvironment?.srv;
    if (nativePmremSource &&
        scene.__casimirPmremEnvironment?.sourceTexture !== source) {
      const attemptKey = [
        String(source.uuid ?? source.id ?? ''),
        Number(source.version) || 0,
      ].join(':');
      if (this._pmremLateUpgradeAttempt === attemptKey) return;
      this._pmremLateUpgradeAttempt = attemptKey;
      const generator = this.createPmremGenerator();
      if (generator.prepare() !== true) {
        this._pmremFallbackReason = 'pmrem-late-pipeline-prepare-failed';
        return;
      }
      const capturedSource = source.__casimirPmremSourceScene ?? null;
      const skyObject = findThreeSkyObject(scene);
      const sourceScene = capturedSource ?? skyObject ?? scene;
      const errorSeqBefore = Number(this._gpu.getLastError?.()?.seq || 0);
      let facade = null;
      try {
        facade = generator.fromWebGlPmremTexture?.(
          this._sourceRenderer,
          source,
        ) ?? null;
        if (facade?.isTexture &&
            facade.__casimirPmrem?.directUpload === true) {
          this._pmremEnvironmentSynthesized = false;
          scene.__casimirPmremEnvironment = facade.texture ?? facade;
          this._bridge?.invalidateEnvironmentSync?.();
          this._pmremFallbackReason = '';
          this._pmremError = null;
          return;
        }
        if (capturedSource || skyObject ||
            sourceScene?.name === 'RoomEnvironment') {
          facade = generator.fromScene(
            sourceScene,
            0,
            0.1,
            100,
            { sourceTexture: source },
          );
          this._pmremEnvironmentSynthesized = false;
        } else {
          facade = generator.fromRoomEnvironment(scene, {
            sourceTexture: source,
          });
          this._pmremEnvironmentSynthesized = true;
        }
      } catch (error) {
        this._pmremFallbackReason = String(
          error?.message || 'pmrem-late-upgrade-failed',
        );
        this._pmremError = {
          message: this._pmremFallbackReason,
          generatorStats: generator.stats,
        };
        return;
      }
      if (!facade?.isTexture) {
        this._pmremFallbackReason =
          generator.stats.lastFailure || 'pmrem-late-generation-failed';
        return;
      }
      this._pmremPendingValidation = {
        targetScene: scene,
        source,
        errorSeqBefore,
        generator,
        checks: 0,
      };
      this._pmremPendingPromotion = {
        targetScene: scene,
        source,
        facade,
        request: null,
        checks: 0,
        errorSeqBefore,
        allowErrorOnlyPromotion: false,
      };
      this._pmremFallbackReason = 'pmrem-late-upgrade-validating-output';
      this._pmremError = null;
      return;
    }
    if (!source?.isTexture || source.isPMREMTexture === true) return;
    if (source.isCubeTexture === true &&
        !this._autoPmremCubeEnvironment) {
      this._pmremFallbackReason = 'pmrem-cube-source-opt-in';
      return;
    }
    if (scene.__casimirPmremEnvironment?.sourceTexture === source) return;
    if ((source.isRenderTargetTexture === true ||
        source.__webglFramebuffer != null) &&
        !source.__casimirExternalEnvironment?.srv) {
      this._pmremFallbackReason = 'dynamic-render-target-native-data-pending';
      return;
    }
    const sourceUpload = this.resolveEnvironmentTexture(source);
    if (!sourceUpload?.srv) {
      const uploadReason = String(
        this._bridge?._textureUploader?.stats?.lastNegativeReason || '',
      );
      const stillProgressing = uploadReason === 'cube-upload-progress';
      this._pmremFallbackReason = stillProgressing
        ? 'pmrem-source-upload-progress'
        : (uploadReason || 'pmrem-source-upload-pending');
      if (!stillProgressing && uploadReason) {
        this._pmremError = {
          message: this._pmremFallbackReason,
          generatorStats: this._pmremGenerator?.stats ?? null,
        };
        this._pendingPmremSource = null;
      }
      return;
    }
    const sourceSignature = [
      Number(sourceUpload.srv) >>> 0,
      sourceUpload.isCube === true ? 1 : 0,
      String(sourceUpload.version || ''),
    ].join(':');
    const pendingSource = this._pendingPmremSource;
    if (!pendingSource || pendingSource.source !== source ||
        pendingSource.signature !== sourceSignature) {
      this._pendingPmremSource = {
        source,
        signature: sourceSignature,
        readyFrame: Math.max(30, this._frameIndex + 8),
        pipelinesPrepared: false,
        pipelinesReadyFrame: 0,
      };
      return;
    }
    if (this._frameIndex < pendingSource.readyFrame) return;
    if (!pendingSource.pipelinesPrepared) {
      try {
        const generator = this._pmremGenerator ??
          this.createPmremGenerator();
        if (generator.prepare() !== true) {
          this._pmremFallbackReason = 'pmrem-pipeline-prepare-failed';
          return;
        }
        pendingSource.pipelinesPrepared = true;
        pendingSource.pipelinesReadyFrame = this._frameIndex + 2;
        this._pmremFallbackReason = 'pmrem-pipeline-prewarm';
        return;
      } catch (error) {
        this._pmremFallbackReason = String(
          error?.message || 'pmrem-pipeline-prepare-failed',
        );
        this._pmremError = {
          message: this._pmremFallbackReason,
          generatorStats: this._pmremGenerator?.stats ?? null,
        };
        this._pendingPmremSource = null;
        return;
      }
    }
    if (this._frameIndex < pendingSource.pipelinesReadyFrame) return;
    let generator = null;
    try {
      generator = this.createPmremGenerator();
      const errorSeqBefore = Number(
        this._gpu.getLastError?.()?.seq || 0,
      );
      const facade = source.isCubeTexture === true
        ? generator.fromCubemap(source)
        : generator.fromEquirectangular(source);
      if (facade?.isTexture) {
        const pmremError = this._gpu.getLastError?.();
        if (Number(pmremError?.seq || 0) > errorSeqBefore) {
          this._pmremFallbackReason = 'pmrem-native-gpu-error';
          this._pmremError = {
            ...pmremError,
            generatorStats: generator.stats,
          };
          return;
        }
        this._pendingPmremSource = null;
        this._pmremPendingValidation = {
          targetScene: scene,
          source,
          errorSeqBefore,
          generator,
          checks: 0,
        };
        this._pmremPendingPromotion = {
          targetScene: scene,
          source,
          facade,
          request: null,
          checks: 0,
        };
        this._pmremFallbackReason = 'pmrem-validating-output';
        this._pmremError = null;
      } else {
        const generatorFailure = String(
          generator.stats?.lastFailure || '',
        );
        this._pmremFallbackReason = generatorFailure ||
          (source.isCubeTexture === true
            ? 'pmrem-cubemap-generation-failed'
            : 'pmrem-equirectangular-generation-failed');
        this._pmremError = {
          message: this._pmremFallbackReason,
          generatorStats: generator.stats,
        };
        this._pendingPmremSource = null;
      }
    } catch (error) {
      this._pmremFallbackReason = String(
        error?.message || 'pmrem-generation-failed',
      );
      this._pmremError = {
        message: this._pmremFallbackReason,
        generatorStats: generator?.stats ?? null,
      };
      this._pendingPmremSource = null;
    }
  }

  cancelOffscreenDryRun(reason = 'dry-run-cancelled') {
    return cancelOffscreenDryRun(this, reason);
  }

  _ensureDryRunValidator() {
    return ensureDryRunValidator(this);
  }

  _dryRunContentSignature(scene) {
    return dryRunContentSignature(this, scene);
  }

  renderOffscreenDryRun(scene, camera) {
    return renderOffscreenDryRun(this, scene, camera);
  }

  compile() {
    this.primeFrame();
    return this;
  }

  async compileAsync() {
    await this.init();
    this.primeFrame();
    return this;
  }

  getWarmupState() {
    return { ...this._warmupState };
  }

  setWarmupListener(listener) {
    this._warmupListener =
      typeof listener === 'function' ? listener : null;
  }

  _setWarmupState(next) {
    if (
      (next?.phase === 'shaders' || next?.phase === 'pipelines') &&
      this._warmupStartedAtMs === null
    ) {
      this._warmupStartedAtMs = performance.now();
    }
    if (
      next?.phase === 'ready' &&
      this._warmupStartedAtMs !== null &&
      this._warmupDurationMs === null
    ) {
      this._warmupDurationMs = Math.max(
        0,
        performance.now() - this._warmupStartedAtMs,
      );
    }
    this._warmupState = {
      ...this._warmupState,
      ...next,
      warmupDurationMs: this._warmupDurationMs,
    };
    try {
      this._warmupListener?.(this.getWarmupState());
    } catch (error) {
      // Warmup progress is informational and must never block rendering.
      warnDegraded('warmup progress callback', error);
    }
  }

  _maybeCompletePipelineWarmup() {
    if (!this._pipelineWarmupPending || !this.isNative) return false;
    const adapter = this._gpu.getAdapterInfo?.();
    const processed =
      Number(adapter?.psoCacheHits || 0) +
      Number(adapter?.psoCacheMisses || 0);
    if (processed < this._pipelineWarmupExpected) {
      this._pipelineWarmupPolls =
        Number(this._pipelineWarmupPolls || 0) + 1;
      const errorSeq = Number(
        this._gpu.getLastError?.()?.seq || 0,
      );
      const pipelineHandlesReady =
        this._initialized === true &&
        Number(this._pipelineWarmupExpected || 0) > 0;
      if (this._pipelineWarmupPolls < 3 ||
          errorSeq > Number(this._pipelineWarmupErrorSeqBefore || 0) ||
          !pipelineHandlesReady) {
        return false;
      }
    }
    this._pipelineWarmupPending = false;
    this._pipelineWarmupPolls = 0;
    this._setWarmupState({
      active: false,
      phase: 'ready',
      completed: 5,
      label: 'Shader Cache Ready',
    });
    return true;
  }

  _reportNativeDiagnostics() {
    if (!this.isNative || !this._gpu) {
      publishDiagnosticsSnapshot(0, []);
      return;
    }
    let snapshot = null;
    try {
      snapshot =
        typeof this._gpu.getErrorHistory === 'function'
          ? this._gpu.getErrorHistory(this._lastReportedErrorSeq)
          : null;
    } catch (error) {
      warnDegraded('native error history read', error);
      return;
    }
    if (!snapshot) {
      const lastError = this._gpu.getLastError?.();
      snapshot = {
        errorSeq: Number(lastError?.seq || 0),
        recentErrors:
          lastError?.seq > this._lastReportedErrorSeq ? [lastError] : [],
      };
    }
    const errorSeq = Number(snapshot.errorSeq || 0);
    if (errorSeq < this._lastReportedErrorSeq) {
      this._diagnosticErrors = [];
      this._lastReportedErrorSeq = 0;
    }
    const incoming = Array.isArray(snapshot.recentErrors)
      ? snapshot.recentErrors
      : [];
    const bySequence = new Map(
      this._diagnosticErrors.map((error) => [Number(error.seq), error]),
    );
    const newErrors = [];
    for (const error of incoming) {
      const seq = Number(error?.seq || 0);
      if (seq <= this._lastReportedErrorSeq || bySequence.has(seq)) continue;
      const normalized = Object.freeze({
        seq,
        code: String(error.code || 'E_UNKNOWN'),
        category: String(error.category || 'internal'),
        phase: redactHostPaths(error.phase),
        context: redactHostPaths(error.context),
        message: redactHostPaths(error.message),
        timestampMs: Number(error.timestampMs || 0),
      });
      bySequence.set(seq, normalized);
      newErrors.push(normalized);
    }
    this._lastReportedErrorSeq = Math.max(
      this._lastReportedErrorSeq,
      errorSeq,
    );
    this._diagnosticErrors = [...bySequence.values()]
      .sort((left, right) => left.seq - right.seq)
      .slice(-DIAGNOSTICS_HISTORY_LIMIT);
    this._stats.errorSeq = errorSeq;
    publishDiagnosticsSnapshot(errorSeq, this._diagnosticErrors);
    for (const error of newErrors) {
      console.error(
        '[Casimir/' + error.category + '] ' +
          error.phase + ': ' + error.message,
        error,
      );
    }
  }

  async init() {
    if (this._initPromise) return this._initPromise;
    this._initPromise = (async () => {
      if (!this.isNative) {
        if (typeof this._fallback?.init === 'function') {
          await this._fallback.init();
        }
        this._presentationBackend = 'fallback';
        this._setWarmupState({
          active: false,
          phase: 'ready',
          completed: 5,
          label: 'Ready',
        });
        return this;
      }
      if (
        this._presentationBackend === 'webgpu' ||
        this._presentationBackend === 'webgl2'
      ) {
        return this;
      }
      if (
        this._preferredPresentationContext !== 'webgl2' &&
        this._suppliedWgpuDevice &&
        this._suppliedWgpuContext
      ) {
        this._wgpuDevice = this._suppliedWgpuDevice;
        this._wgpuContext = this._suppliedWgpuContext;
        this._wgpuFormat = this._suppliedWgpuFormat ||
          (typeof globalThis.navigator?.gpu?.getPreferredCanvasFormat ===
            'function'
            ? globalThis.navigator.gpu.getPreferredCanvasFormat()
            : 'bgra8unorm');
        this._wgpuOwnsDevice = false;
        this._wgpuConfiguredWidth = 0;
        this._wgpuConfiguredHeight = 0;
        this._presentationBackend = 'webgpu';
        this._setWarmupState({
          active: false,
          phase: 'ready',
          completed: 5,
          label: 'Ready',
        });
        return this;
      }
      if (
        !this._externalWebgpuRenderer &&
        this._preferredPresentationContext !== 'webgl2' &&
        this.domElement &&
        typeof this.domElement.getContext === 'function' &&
        typeof globalThis.navigator?.gpu?.requestAdapter === 'function'
      ) {
        try {
          const adapter = await globalThis.navigator.gpu.requestAdapter();
          if (adapter) {
            const device = await adapter.requestDevice();
            const ctx = this.domElement.getContext('webgpu');
            if (device && ctx) {
              const format =
                typeof globalThis.navigator.gpu.getPreferredCanvasFormat === 'function'
                  ? globalThis.navigator.gpu.getPreferredCanvasFormat()
                  : 'bgra8unorm';
              this._wgpuAdapter = adapter;
              this._wgpuDevice = device;
              this._wgpuContext = ctx;
              this._wgpuFormat = format;
              this._wgpuConfiguredWidth = 0;
              this._wgpuConfiguredHeight = 0;
              this._presentationBackend = 'webgpu';
              this._configureWebGpuCanvas(
                Math.max(1, Math.floor(this._width * this._pixelRatio)),
                Math.max(1, Math.floor(this._height * this._pixelRatio)),
              );
              this._setWarmupState({
                active: false,
                phase: 'ready',
                completed: 5,
                label: 'Ready',
              });
              return this;
            }
            device?.destroy?.();
          }
        } catch (error) {
          // Fall back cleanly to WebGL2 below when WebGPU context setup fails.
          warnDegraded('WebGPU presentation setup', error);
        }
      }
      if (
        this._externalWebgpuRenderer &&
        this._preferredPresentationContext !== 'webgl2'
      ) {
        // The page's THREE.WebGPURenderer owns presentation even if its
        // backend device/context are not exposed yet. Native D3D12 output is
        // composited without touching the page's GPUCanvasContext.
        this._presentationBackend = 'webgpu';
        this._setWarmupState({
          active: false,
          phase: 'ready',
          completed: 5,
          label: 'Ready',
        });
        return this;
      }
      if (
        this._presentationBackend === 'none' &&
        this._preferredPresentationContext !== 'webgpu'
      ) {
        this._ensureWebGl2Context();
      }
      return this;
    })();
    try {
      return await this._initPromise;
    } finally {
      this._initPromise = null;
    }
  }

  setExternalWebGpuResources({ device = null, context = null, format = null } = {}) {
    if (!device || !context || this._wgpuOwnsDevice !== false) return false;
    this._wgpuDevice = device;
    this._wgpuContext = context;
    this._wgpuFormat = String(format || this._wgpuFormat || 'bgra8unorm');
    this._wgpuConfiguredWidth = 0;
    this._wgpuConfiguredHeight = 0;
    this._presentationBackend = 'webgpu';
    return true;
  }

  _configureWebGpuCanvas(width, height) {
    if (!this._wgpuContext || !this._wgpuDevice || !this.domElement) return;
    if (this._wgpuOwnsDevice === false) {
      // THREE.WebGPURenderer owns this canvas configuration and its
      // defaultRenderContext/MSAA attachments. Reconfiguring or resizing that
      // context destroys those attachments underneath Three.
      return;
    }
    if (this.domElement.width !== width) this.domElement.width = width;
    if (this.domElement.height !== height) this.domElement.height = height;
    if (
      this._wgpuConfiguredWidth !== width ||
      this._wgpuConfiguredHeight !== height
    ) {
      this._wgpuContext.configure({
        device: this._wgpuDevice,
        format: this._wgpuFormat,
        alphaMode: this._alpha ? 'premultiplied' : 'opaque',
      });
      this._wgpuConfiguredWidth = width;
      this._wgpuConfiguredHeight = height;
    }
  }

  _ensureWebGl2Context() {
    if (this._gl) return this._gl;
    if (!this.domElement || typeof this.domElement.getContext !== 'function') {
      return null;
    }
    const gl = this.domElement.getContext('webgl2', {
      antialias: false,
      depth: true,
    });
    if (gl) {
      this._gl = gl;
      this._presentationBackend = 'webgl2';
    }
    return gl;
  }

  _presentShellFrame(allowBorrowedPresent = false) {
    const presentStartedAt = performance.now();
    if (!this.domElement) return;
    const width = Math.max(1, Math.floor(this._width * this._pixelRatio));
    const height = Math.max(1, Math.floor(this._height * this._pixelRatio));
    if (this._lastPresentTargetW > 0 &&
        this._lastPresentTargetH > 0 &&
        (width !== this._lastPresentTargetW ||
         height !== this._lastPresentTargetH)) {
      this._flickerAnomalyCount++;
    }
    this._lastPresentTargetW = width;
    this._lastPresentTargetH = height;
    this._gpu?.setTargetCanvasSize?.(width, height);
    this._lastTargetCanvasW = width;
    this._lastTargetCanvasH = height;
    if (
      this._presentationBackend === 'webgpu' &&
      this._wgpuContext &&
      this._wgpuDevice
    ) {
      if (this._wgpuOwnsDevice === false && !allowBorrowedPresent) return;
      this._configureWebGpuCanvas(width, height);
      const ce = this._wgpuDevice.createCommandEncoder();
      const pass = ce.beginRenderPass({
        colorAttachments: [
          {
            view: this._wgpuContext.getCurrentTexture().createView(),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: {
              r: Number(this._clearColor?.[0]) || 0,
              g: Number(this._clearColor?.[1]) || 0,
              b: Number(this._clearColor?.[2]) || 0,
              a: this._alpha ? this._clearAlpha : 1,
            },
          },
        ],
      });
      pass.end();
      this._wgpuDevice.queue.submit([ce.finish()]);
      this._recordPresentShellTime(presentStartedAt);
      return;
    }
    if (
      this._presentationBackend === 'none' &&
      !this._initPromise &&
      this._preferredPresentationContext !== 'webgpu'
    ) {
      this._ensureWebGl2Context();
    }
    const gl = this._gl;
    if (gl) {
      if (this._lastPresentViewportW !== width ||
          this._lastPresentViewportH !== height) {
        if (this.domElement.width !== width) this.domElement.width = width;
        if (this.domElement.height !== height) this.domElement.height = height;
        gl.viewport(0, 0, width, height);
        gl.disable(gl.SCISSOR_TEST);
        this._lastPresentViewportW = width;
        this._lastPresentViewportH = height;
      }
      const clearAlpha = this._alpha ? this._clearAlpha : 1;
      const previousClear = this._lastPresentClearColor;
      if (!previousClear ||
          previousClear[0] !== this._clearColor[0] ||
          previousClear[1] !== this._clearColor[1] ||
          previousClear[2] !== this._clearColor[2] ||
          this._lastPresentClearAlpha !== clearAlpha) {
        gl.clearColor(...this._clearColor, clearAlpha);
        this._lastPresentClearColor = this._clearColor.slice();
        this._lastPresentClearAlpha = clearAlpha;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    this._recordPresentShellTime(presentStartedAt);
  }

  _recordPresentShellTime(startedAt) {
    const elapsed = performance.now() - startedAt;
    this._presentShellMs = this._presentShellMs > 0
      ? this._presentShellMs * 0.9 + elapsed * 0.1
      : elapsed;
    this._stats.presentShellMs = this._presentShellMs;
  }

  _presentCommittedShellFrame(batch = this._frameBatch) {
    if (this._dryRunThisFrame === true ||
        batch?.touchedDefaultBackbuffer !== true ||
        batch?.canvasTargetCommitted !== true ||
        batch?.shellPresented === true) {
      return false;
    }
    batch.shellPresented = true;
    this._presentShellFrame(true);
    return true;
  }

  pausePresentation() {
    if (!this.isNative || !this._initialized) return false;
    try {
      this._gpu?.submitBinaryCommands?.(new Uint8Array(0), false);
      this._stats.submitResult = false;
      return true;
    } catch {
      return false;
    }
  }

  _submitExplicitEmptyClear() {
    const renderTarget = this._recordingRenderTarget;
    const record = renderTarget
      ? this._nativeRenderTargets.get(renderTarget) : null;
    const fastColor = renderTarget ? record?.fastColor : this._fastCanvasTarget;
    if (!fastColor?.handle) return false;
    const width = renderTarget ? record.width : this._outputWidth;
    const height = renderTarget ? record.height : this._outputHeight;
    const rect = this._resolvePassViewState(
      renderTarget, width, height,
    ).tileRect;
    const subRect = rect[0] !== 0 || rect[1] !== 0 ||
      rect[2] !== width || rect[3] !== height;
    const clearColor = [
      ...(this._clearColor || [0, 0, 0]),
      this._alpha || renderTarget ? this._clearAlpha : 1,
    ];
    const clearBits = new Uint32Array(new Float32Array(clearColor).buffer);
    const encoder = this._gpu.createCommandEncoder();
    if (subRect) {
      encoder.dispatchCompute({
        pipeline: this._clearRectPipeline,
        uavs: [fastColor],
        workgroups: [Math.ceil(rect[2] / 8), Math.ceil(rect[3] / 8), 1],
        constants: new Uint32Array([
          this._descriptorIndex(fastColor, 'uav'), 0, rect[0], rect[1],
          rect[2], rect[3], width, height,
          clearBits[0], clearBits[1], clearBits[2], clearBits[3],
        ]),
      });
    } else {
      encoder.beginRenderPass({
        colors: [{ texture: fastColor, loadOp: 'clear', clear: clearColor }],
      });
      encoder.endRenderPass();
    }
    const copyRect = subRect ? rect : [0, 0, 0, 0];
    if (renderTarget) {
      const flipY = !record.isCube;
      const outwardRect = subRect
        ? [rect[0], flipY ? Math.max(0, height - rect[1] - rect[3])
          : rect[1], rect[2], rect[3]]
        : copyRect;
      encoder.dispatchCompute({
        pipeline: this._targetCopyPipeline,
        uavs: [record.gpuTexture],
        workgroups: [Math.ceil(rect[2] / 8), Math.ceil(rect[3] / 8), 1],
        constants: new Uint32Array([
          this._descriptorIndex(fastColor, 'srv'), record.uav,
          width, height, width, height, record.isCube ? 0 : 1,
          record.isCube ? Math.max(0, Math.min(5, this._activeCubeFace)) : 0,
          outwardRect[0], outwardRect[1], outwardRect[2], outwardRect[3],
        ]),
      });
      record.version++;
      record.fastColorSyncedVersion = record.version;
      record.gpuTextureSyncedVersion = record.version;
      record.authoritativeSurface = 'gpuTexture';
      renderTarget.__casimirD3d12RenderedVersion =
        Math.max(1, Number(renderTarget.__casimirD3d12RenderedVersion || 0) + 1);
    } else {
      const flipY = this._presentationBackend === 'webgl2';
      const outwardRect = subRect
        ? [rect[0], flipY ? Math.max(0, height - rect[1] - rect[3])
          : rect[1], rect[2], rect[3]]
        : copyRect;
      encoder.dispatchCompute({
        pipeline: this._targetCopyPipeline,
        uavs: [this._canvasTarget],
        workgroups: [Math.ceil(rect[2] / 8), Math.ceil(rect[3] / 8), 1],
        constants: new Uint32Array([
          this._descriptorIndex(fastColor, 'srv'), this._canvasUav,
          width, height, width, height,
          flipY ? 1 : 0, 0,
          outwardRect[0], outwardRect[1], outwardRect[2], outwardRect[3],
        ]),
      });
      if (!this._dryRunThisFrame) {
        encoder.compositeToCanvas({
          source: this._canvasTarget, mode: 'replace', opacity: 1,
        });
        if (this._frameBatch?.active === true) {
          this._frameBatch.canvasTargetCommitted = true;
          this._frameBatch.touchedDefaultBackbuffer = true;
        }
      }
    }
    this._presentCommittedShellFrame();
    const submitted = encoder.submit(true);
    if (submitted && this._frameBatch?.active === true) {
      this._frameBatch.finalize = () => true;
    }
    return submitted;
  }

  _applyEnhanceLevel() {
    if (!this.isNative) return;
    this._host.setEnhanceLevel(CASIMIR_LEVEL.L0_PASSTHROUGH, 0);
  }

  _readGpuResetGeneration() {
    return Number(this._gpu?.getResetGeneration?.() || 0) >>> 0;
  }

  getGpuResetGeneration() {
    return this._readGpuResetGeneration();
  }

  hasGpuResetGenerationChanged() {
    return this._readGpuResetGeneration() !== this._gpuResetGeneration;
  }

  resumePresentation() {
    if (!this.isNative || this._disposed || !this._initialized || !this.domElement) return false;
    const width = Math.max(
      1,
      Math.trunc(this._width * this._pixelRatio),
    );
    const height = Math.max(
      1,
      Math.trunc(this._height * this._pixelRatio),
    );
    const resumed = this._gpu?.setTargetCanvasSize?.(width, height) !== false;
    this._lastTargetCanvasW = width;
    this._lastTargetCanvasH = height;
    this._lastPresentTargetW = 0;
    this._lastPresentTargetH = 0;
    return resumed;
  }

  discardPresentation() {
    if (this.isNative && !this._disposed) {
      try {
        this._gpu?.createCommandEncoder?.().submit(false);
      } catch {}
    }
    try {
      this._gpu?.setTargetCanvasSize?.(0, 0);
    } catch {}
    this._lastTargetCanvasW = 0;
    this._lastTargetCanvasH = 0;
    this._lastPresentTargetW = 0;
    this._lastPresentTargetH = 0;
    return true;
  }

  resetAll() {
    const reset = this._gpu?.reset?.() === true;
    this._gpuResetGeneration = this._readGpuResetGeneration();
    return reset;
  }

  setSize(width, height) {
    const nextWidth = Math.max(1, Math.trunc(width));
    const nextHeight = Math.max(1, Math.trunc(height));
    const expectedOutputWidth = Math.max(
      1,
      Math.floor(nextWidth * this._pixelRatio),
    );
    const expectedOutputHeight = Math.max(
      1,
      Math.floor(nextHeight * this._pixelRatio),
    );
    if (this.isNative && this._initialized &&
        this._width === nextWidth &&
        this._height === nextHeight &&
        this._outputWidth === expectedOutputWidth &&
        this._outputHeight === expectedOutputHeight) {
      return;
    }
    this._width = nextWidth;
    this._height = nextHeight;
    this._viewport = [0, 0, nextWidth, nextHeight];
    this._scissor = [0, 0, nextWidth, nextHeight];
    if (!this.isNative) {
      this._fallback?.setSize?.(this._width, this._height);
    } else if (this._initialized) {
      this._destroyTargets();
      this._createNativeResources(true);
    }
    this.resetHistory();
    if (this.isNative) {
      this._flickerAnomalyCount = 0;
      this._lastPresentTargetW = 0;
      this._lastPresentTargetH = 0;
    }
  }

  getSize(target) {
    return writeVector2(target, this._width, this._height);
  }

  getPixelRatio() {
    return this._pixelRatio;
  }

  getDrawingBufferSize(target) {
    return writeVector2(
      target,
      Math.max(1, Math.floor(this._width * this._pixelRatio)),
      Math.max(1, Math.floor(this._height * this._pixelRatio)),
    );
  }

  configure(config) {
    return applyRendererConfiguration(this, config);
  }

  getConfiguration() {
    return { ...(this._lastDeclaredConfig ?? {}) };
  }

  setPixelRatio(value) {
    const nextRatio = Math.max(0.1, Number(value) || 1);
    if (nextRatio === this._pixelRatio) return;
    this._pixelRatio = nextRatio;
    if (!this.isNative) {
      this._fallback?.setPixelRatio?.(this._pixelRatio);
      return;
    }
    if (!this._initialized) return;
    const expectedOutputWidth =
      Math.max(1, Math.floor(this._width * this._pixelRatio));
    const expectedOutputHeight =
      Math.max(1, Math.floor(this._height * this._pixelRatio));
    if (expectedOutputWidth !== this._outputWidth ||
        expectedOutputHeight !== this._outputHeight) {
      this._destroyTargets();
      this._createNativeResources(true);
      this.resetHistory();
      this._flickerAnomalyCount = 0;
      this._lastPresentTargetW = 0;
      this._lastPresentTargetH = 0;
    }
  }

  setRenderMode(mode) {
    this._renderMode = mode === 'whitebox' ? 'whitebox' : 'pbr';
  }

  setDebugView(view) {
    if (Object.hasOwn(DEBUG_VIEWS, view)) this._debugView = view;
  }

  requestDirectDiagnostics(includeStatic = false) {
    return requestDirectDiagnostics(this, includeStatic);
  }

  requestDirectPairDetails(pairs = []) {
    return requestDirectPairDetails(this, pairs);
  }

  requestDeformationMotionDiagnostics() {
    return requestDeformationMotionDiagnostics(this);
  }

  getDeformationMotionDiagnostics() {
    return getDeformationMotionDiagnostics(this);
  }

  getDirectDiagnostics() {
    return getDirectDiagnostics(this);
  }

  getDirectDiagnosticState() {
    return getDirectDiagnosticState(this);
  }

  setGiMode(mode) {
    this._giMode = mode;
    this._applyEnhanceLevel();
    this._gpuResetGeneration = this._readGpuResetGeneration();
  }

  setEnhanceTier(tier) {
    this._enhanceTier = normalizeEnhanceTier(tier);
    this.resetHistory();
    return this._enhanceTier;
  }

  applyGraphicsSettings(settings = {}) {
    if (!settings || typeof settings !== 'object') {
      return { ...this._layer2 };
    }
    const explicit = settings.layer2 &&
      typeof settings.layer2 === 'object'
      ? settings.layer2
      : settings;
    const layer = this.setLayer2({
      dxrReflections: explicit.dxrReflections != null
        ? explicit.dxrReflections === true
        : settings.reflections === 'dxr' ||
          settings.reflections === 'ssr',
      dxrShadows: explicit.dxrShadows === true,
      restirGi: explicit.restirGi != null
        ? explicit.restirGi === true
        : settings.gi === 'dxr' || settings.gi === 'ssgi',
      rtao: explicit.rtao != null
        ? explicit.rtao === true
        : settings.ao === 'dxr',
      volumetric: explicit.volumetric === true,
      extraBloom: explicit.extraBloom === true,
      superResolution: explicit.superResolution != null
        ? explicit.superResolution === true
        : settings.upscaler === 'dlss' ||
          settings.upscaler === 'fsr' ||
          (settings.dlssRr != null && settings.dlssRr !== 'off'),
      dlssRr: explicit.dlssRrEnabled != null
        ? explicit.dlssRrEnabled === true
        : explicit.dlssRr != null
          ? explicit.dlssRr === true
          : settings.dlssRr != null && settings.dlssRr !== 'off',
    });
    const denoiser = ['auto', 'atrous', 'dlss_rr', 'off']
      .includes(settings.denoiser)
      ? settings.denoiser
      : settings.dlssRr != null && settings.dlssRr !== 'off'
        ? 'dlss_rr' : 'auto';
    this._denoiserMode = denoiser;
    if (settings.upscaler != null) {
      let upscaler = {
        off: 'off',
        fsr: 'fsr3',
        dlss: 'dlss_sr',
      }[settings.upscaler] || (
        ['auto', 'dlss_rr', 'fsr3', 'off'].includes(settings.upscaler)
          ? settings.upscaler : 'auto'
      );
      if (upscaler === 'dlss_sr' && denoiser === 'dlss_rr') {
        upscaler = 'dlss_rr';
      }
      this.setUpscaler(upscaler);
    } else if (denoiser === 'dlss_rr' && this._upscaler === 'off') {
      this.setUpscaler('dlss_rr');
    }
    this._setHostGraphicsTuning(
      settings.renderScale, settings.sharpness,
    );
    return { ...layer };
  }

  _setHostGraphicsTuning(renderScale, sharpness) {
    const scale = Number(renderScale);
    const nextScale = Number.isFinite(scale)
      ? Math.max(0.5, Math.min(1, scale)) : null;
    const nextSharpness = Number(sharpness);
    if (Number.isFinite(nextSharpness)) {
      this._upscalerSharpness = Math.max(0, Math.min(1, nextSharpness));
    }
    if (nextScale == null ||
        this._requestedRenderScale === nextScale) return;
    this._requestedRenderScale = nextScale;
    if (this._initialized && this._upscaler !== 'off') {
      this.setUpscaler(this._upscaler);
    }
  }

  _refreshLayer2FromHost() {
    if (!this.isNative || typeof this._host.getGraphicsSettings !== 'function') {
      return;
    }
    const settings = this._host.getGraphicsSettings();
    if (!settings || typeof settings !== 'object') return;
    const signature = JSON.stringify([
      settings.ao,
      settings.gi,
      settings.reflections,
      settings.upscaler,
      settings.renderScale,
      settings.sharpness,
      settings.denoiser,
      settings.dlssRr,
      settings.dxrReflections,
      settings.dxrShadows,
      settings.restirGi,
      settings.rtao,
      settings.volumetric,
      settings.extraBloom,
      settings.superResolution,
      settings.dlssRrEnabled,
      settings.layer2,
    ]);
    if (signature === this._lastGraphicsSettingsSignature) return;
    this._lastGraphicsSettingsSignature = signature;
    const requestsLayer2 =
      settings.ao === 'dxr' ||
      settings.gi === 'dxr' ||
      settings.gi === 'ssgi' ||
      settings.reflections === 'dxr' ||
      settings.reflections === 'ssr' ||
      settings.upscaler === 'dlss' ||
      settings.upscaler === 'fsr' ||
      settings.denoiser === 'atrous' ||
      settings.denoiser === 'dlss_rr' ||
      (settings.dlssRr != null && settings.dlssRr !== 'off') ||
      settings.dxrReflections === true ||
      settings.dxrShadows === true ||
      settings.restirGi === true ||
      settings.rtao === true ||
      settings.volumetric === true ||
      settings.extraBloom === true ||
      settings.superResolution === true ||
      settings.dlssRrEnabled === true;
    if (!requestsLayer2 && !this._hostLayer2Managed) return;
    this._hostLayer2Managed = requestsLayer2;
    this.applyGraphicsSettings(settings);
  }

  setLayer2(layer2 = {}) {
    const previousRayTracingEnabled =
      this._layer2.dxrReflections ||
      this._layer2.dxrShadows ||
      this._layer2.restirGi ||
      this._layer2.rtao;
    this._layer2 = normalizeLayer2({
      ...this._layer2,
      ...(layer2 && typeof layer2 === 'object' ? layer2 : {}),
    });
    const rayTracingEnabled =
      this._layer2.dxrReflections ||
      this._layer2.dxrShadows ||
      this._layer2.restirGi ||
      this._layer2.rtao;
    if (!previousRayTracingEnabled && rayTracingEnabled) {
      this._forceTlasUpdateOnNextFrame = true;
    }
    this._enhanceTier =
      layer2Bits(this._layer2) === 0 ? 'baseline_d3d12' : 'enhanced';
    this._configuredVolumetric = this._layer2.volumetric;
    this._enableVolumetric = this._layer2.volumetric;
    this._enableDlssRayReconstruction =
      this._layer2.dlssRr && this._layer2.superResolution;
    this._dlssRrAvailable =
      this.isNative && this._enableDlssRayReconstruction;
    if (!this._layer2.superResolution) {
      this._upscaler = 'off';
    } else if (this._upscaler === 'off') {
      this._upscaler = 'auto';
    }
    if (!this._bloomExplicitlyConfigured) {
      this._bloom.enabled = this._layer2.extraBloom;
      this._postProcess.bloomStrength =
        this._layer2.extraBloom ? this._bloom.strength : 0;
    }
    this._bloomActiveThisFrame = this._bloom.enabled;
    this._scenePassTierScene = null;
    this._scenePassTierFrame = -Infinity;
    if (this._bridge) {
      this._bridge._rayTracingEnabled =
        rayTracingEnabled;
      this._bridge._jitterEnabled = this._upscaler !== 'off';
    }
    this.resetHistory();
    return { ...this._layer2 };
  }

  setUpscaler(mode, quality = this._upscalerQuality) {
    const nextUpscaler = [
      'auto', 'dlss_sr', 'dlss_rr', 'fsr3', 'off',
    ].includes(mode)
      ? mode
      : 'auto';
    if (nextUpscaler !== 'off' && !this._layer2.superResolution) {
      this._layer2 = normalizeLayer2({
        ...this._layer2,
        superResolution: true,
        dlssRr: this._layer2.dlssRr || nextUpscaler === 'dlss_rr',
      });
      this._enhanceTier = 'enhanced';
    }
    this._upscaler = nextUpscaler;
    this._enableDlssRayReconstruction =
      this._layer2.dlssRr && this._layer2.superResolution;
    this._dlssRrAvailable =
      this.isNative && this._enableDlssRayReconstruction;
    this._upscalerQuality = UPSCALER_QUALITY_VALUES.includes(quality)
      ? quality
      : 'auto';
    this._resolvedUpscalerQuality =
      this._resolveUpscalerQuality(this._outputHeight);
    this._dlssMode = {
      auto: this._resolvedUpscalerQuality === 'native' ? 1 : 2,
      native: 1,
      quality: 2,
      balanced: 3,
      performance: 4,
    }[this._resolvedUpscalerQuality];
    if (this._bridge) {
      this._bridge._jitterEnabled = this._upscaler !== 'off';
    }
    if (this._initialized) {
      this._destroyTargets();
      // Rebuild only resolution-dependent targets. Compiled pipelines and
      // shared command buffers remain valid, so the switch is atomic and the
      // next frame cannot observe destroyed texture handles.
      this._createNativeResources(true);
    }
    this.resetHistory();
  }

  _resolveUpscalerQuality(outputHeight) {
    if (this._upscalerQuality !== 'auto') return this._upscalerQuality;
    return outputHeight <= 900 ? 'native' : 'quality';
  }

  setFrameGeneration(mode) {
    const requested = ['off', 'auto', 'dlss_fg', 'fsr3_fg'].includes(mode)
      ? mode
      : 'off';
    this._frameGenerationRequested = requested;
    const caps = this._host.getCapabilities?.() ?? {};
    let active = requested;
    if (requested === 'auto') {
      active = caps.dlssFrameGeneration
        ? 'dlss_fg'
        : caps.fsr31FrameGen
          ? 'fsr3_fg'
          : 'off';
    }
    if (active === 'dlss_fg' && !caps.dlssFrameGeneration) active = 'off';
    if (active === 'fsr3_fg' && !caps.fsr31FrameGen) active = 'off';
    this._activeFrameGeneration = active;
    this._host.setGraphicsSettings?.({
      frameGen: active === 'dlss_fg'
        ? 'dlssg'
        : active === 'fsr3_fg'
          ? 'fsr31'
          : 'off',
      reflex: active === 'dlss_fg' ? 'on' : 'off',
    });
    return this._activeFrameGeneration;
  }

  resetHistory() {
    this._historyParity = 0;
    this._historyConvergence = 0;
    this._dlssResetHistory = true;
    this._dlssPreviousView = null;
    this._dlssPreviousProjection = null;
    this._bridge?.resetTemporalHistory?.();
  }

  getResolvedGiMode() {
    if (this._customGiPass || this._giMode === 'custom') return 'mode-a-custom';
    if (this._giMode === 'off') return 'off';
    return 'mode-b-engine-auto';
  }

  _resolveScenePassTier(scene) {
    const layer2RayTracing =
      this._layer2.restirGi ||
      this._layer2.dxrReflections ||
      this._layer2.rtao ||
      this._layer2.dxrShadows;
    const sceneRequestsRayTracing =
      scene?.userData?.casimirRayTracing === true ||
      this._giMode === 'custom' ||
      typeof this._customGiPass === 'function';
    if (this._forcedScenePassTier) {
      this._scenePassTier = layer2RayTracing || sceneRequestsRayTracing
        ? this._forcedScenePassTier
        : 'raster_light';
      this._scenePassTierScene = scene;
      this._scenePassTierFrame = this._frameIndex;
      this._bloomActiveThisFrame = this._bloom.enabled &&
        (this._scenePassTier !== 'raster_light' ||
         this._bloomExplicitlyConfigured);
      return this._scenePassTier;
    }
    if (scene === this._scenePassTierScene &&
        this._frameIndex - this._scenePassTierFrame < 30) {
      return this._scenePassTier;
    }
    let supportedRasterScene = true;
    let hasShadowCastingLight = false;
    let explicitRayTracing = false;
    let lightCount = 0;
    let renderableCount = 0;
    let semanticMaterialCount = 0;
    if (scene?.fog) supportedRasterScene = false;
    if (typeof scene?.traverse !== 'function') supportedRasterScene = false;
    if (supportedRasterScene) {
      scene.traverse((object) => {
        if (!object || object.visible === false) return;
        if (object.isLight === true) {
          lightCount++;
          if (object.castShadow === true) {
            hasShadowCastingLight = true;
          }
        }
        if (object.isMesh !== true) return;
        renderableCount++;
        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material];
        for (const material of materials) {
          if (!material) continue;
          if (material.isShaderMaterial === true ||
              material.isRawShaderMaterial === true) {
            supportedRasterScene = false;
            continue;
          }
          const family = materialFamily(material);
          if (![
            'MeshBasicMaterial',
            'MeshLambertMaterial',
            'MeshPhongMaterial',
            'MeshStandardMaterial',
            'MeshPhysicalMaterial',
            'MeshToonMaterial',
            'MeshMatcapMaterial',
            'MeshNormalMaterial',
            'MeshDepthMaterial',
            'MeshDistanceMaterial',
            'ShadowMaterial',
            'PointsMaterial',
            'LineBasicMaterial',
            'LineDashedMaterial',
            'SpriteMaterial',
          ].includes(family)) {
            supportedRasterScene = false;
            continue;
          }
          semanticMaterialCount++;
        }
      });
    }
    explicitRayTracing = sceneRequestsRayTracing;
    if (!renderableCount || !semanticMaterialCount) {
      supportedRasterScene = false;
    }
    let tier = 'raster_light';
    if (supportedRasterScene && layer2RayTracing) {
      tier = 'full';
    } else if (!supportedRasterScene && renderableCount > 0 &&
        semanticMaterialCount > 0) {
      // Mixed scenes containing both semantic materials and custom shaders
      // cannot use the lightweight raster-only path without silently dropping
      // PBR/IBL/custom lighting fidelity. Full here means the normal scene
      // pipeline; Layer 2 effects remain independently gated by _layer2.
      tier = 'full';
    } else if (supportedRasterScene &&
        explicitRayTracing &&
        renderableCount <= 512 &&
        lightCount <= 4) {
      tier = hasShadowCastingLight ? 'raster_dxr' : 'raster_light';
    }
    this._scenePassTierScene = scene;
    this._scenePassTierFrame = this._frameIndex;
    if (tier !== this._scenePassTier) {
      this._scenePassTier = tier;
      this._enableVolumetric =
        tier === 'full' ? this._configuredVolumetric : false;
      this._enablePostProcessing =
        tier === 'full'
          ? this._configuredPostProcessing
          : true;
      this._enableSurfaceDecals = this._configuredSurfaceDecals;
      this.resetHistory();
    }
    this._bloomActiveThisFrame = this._bloom.enabled &&
      (tier !== 'raster_light' || this._bloomExplicitlyConfigured);
    return tier;
  }

  setRenderProfile(profile, reason = 'external') {
    if (!Object.hasOwn(RENDER_PROFILE, profile)) {
      throw new TypeError(`Unknown render profile: ${String(profile)}`);
    }
    const config = PROFILE_CONFIG[profile];
    if (this._adaptiveProfile !== profile) {
      const previous = this._adaptiveProfile;
      this._adaptiveProfile = profile;
      this._fpsWatchdog.setProfile(profile, reason);
      this._adaptiveProfileEvents = [
        ...(this._adaptiveProfileEvents || []),
        {
          previous,
          profile,
          reason: String(reason),
          frameIndex: this._frameIndex,
        },
      ].slice(-32);
    }
    const layer2RayTracing =
      this._layer2.restirGi ||
      this._layer2.dxrReflections ||
      this._layer2.rtao ||
      this._layer2.dxrShadows;
    this._forcedScenePassTier =
      layer2RayTracing ? config.scenePassTier : 'raster_light';
    this._enableVolumetric =
      config.volumetric && this._configuredVolumetric;
    this._enablePostProcessing = this._configuredPostProcessing;
    this._enableSurfaceDecals = this._configuredSurfaceDecals;
    this._bloomActiveThisFrame = config.bloom && this._bloom.enabled;
    this._scenePassTierScene = null;
    this._scenePassTierFrame = -Infinity;
    if (this._bridge) {
      this._bridge._rayTracingEnabled = layer2RayTracing;
    }
    this.resetHistory();
    return profile;
  }

  getFpsWatchdogState() {
    return Object.freeze({
      ...this._fpsWatchdog.getState(),
      adaptiveProfiles: this._adaptiveProfiles,
      forcedScenePassTier: this._forcedScenePassTier,
      profileEvents: (this._adaptiveProfileEvents || [])
        .map((event) => ({ ...event })),
    });
  }

  registerCustomGiPass(passFn) {
    this._customGiPass = typeof passFn === 'function' ? passFn : null;
    this._applyEnhanceLevel();
    this._gpuResetGeneration = this._readGpuResetGeneration();
  }

  setBloom(config = {}) {
    if (config && typeof config === 'object') {
      if (typeof config.enabled === 'boolean' ||
          Object.hasOwn(config, 'threshold') ||
          Object.hasOwn(config, 'strength') ||
          Object.hasOwn(config, 'radius') ||
          Object.hasOwn(config, 'knee')) {
        this._bloomExplicitlyConfigured = true;
      }
      if (typeof config.enabled === 'boolean') {
        this._bloom.enabled = config.enabled;
      }
      const finite = (value, fallback) =>
        Number.isFinite(Number(value)) ? Number(value) : fallback;
      this._bloom.threshold = Math.max(
        0,
        finite(config.threshold, this._bloom.threshold),
      );
      this._bloom.strength = Math.max(
        0,
        finite(config.strength, this._bloom.strength),
      );
      this._bloom.radius = Math.max(
        0.25,
        Math.min(4, finite(config.radius, this._bloom.radius)),
      );
      this._bloom.knee = Math.max(
        0.001,
        Math.min(2, finite(config.knee, this._bloom.knee)),
      );
    }
    this._bloomActiveThisFrame = this._bloom.enabled &&
      (this._scenePassTier !== 'raster_light' ||
       this._bloomExplicitlyConfigured);
    this._postProcess.bloomThreshold = this._bloom.threshold;
    this._postProcess.bloomStrength =
      this._bloom.enabled ? this._bloom.strength : 0;
    return { ...this._bloom };
  }

  setPostProcess(config = {}) {
    const finite = (value, fallback) =>
      Number.isFinite(Number(value)) ? Number(value) : fallback;
    if (Object.hasOwn(config, 'bloomThreshold') ||
        Object.hasOwn(config, 'bloomStrength')) {
      this._bloomExplicitlyConfigured = true;
    }
    this._postProcess.bloomThreshold = Math.max(
      0,
      finite(config.bloomThreshold, this._postProcess.bloomThreshold),
    );
    this._postProcess.bloomStrength = Math.max(
      0,
      finite(config.bloomStrength, this._postProcess.bloomStrength),
    );
    this._bloom.threshold = this._postProcess.bloomThreshold;
    this._bloom.strength = this._postProcess.bloomStrength;
    this._bloom.enabled = this._bloom.strength > 0;
    this._bloomActiveThisFrame = this._bloom.enabled &&
      (this._scenePassTier !== 'raster_light' ||
       this._bloomExplicitlyConfigured);
    this._postProcess.bloomLevels = Math.max(
      1,
      Math.min(5, Math.trunc(finite(config.bloomLevels, this._postProcess.bloomLevels))),
    );
    this._postProcess.vignette = Math.max(
      0,
      Math.min(1, finite(config.vignette, this._postProcess.vignette)),
    );
    this._postProcess.filmGrain = Math.max(
      0,
      Math.min(0.1, finite(config.filmGrain, this._postProcess.filmGrain)),
    );
    if (Number.isFinite(Number(config.exposureEv100))) {
      this._exposureEv100 = Number(config.exposureEv100);
    } else if (Number.isFinite(Number(config.exposure))) {
      this._exposureEv100 = Number(config.exposure);
    }
  }

  setColorGrading(config = {}) {
    const color = (value, fallback) => {
      if (!Array.isArray(value) || value.length < 3) return fallback.slice();
      return value.slice(0, 3).map((component, index) =>
        Number.isFinite(Number(component))
          ? Number(component)
          : fallback[index]);
    };
    this._colorGrading.lift = color(config.lift, this._colorGrading.lift);
    this._colorGrading.gamma = color(config.gamma, this._colorGrading.gamma)
      .map((value) => Math.max(0.01, value));
    this._colorGrading.gain = color(config.gain, this._colorGrading.gain);
    this._colorGrading.shadowTint = color(
      config.shadowTint,
      this._colorGrading.shadowTint,
    );
    if (Number.isFinite(Number(config.saturation))) {
      this._colorGrading.saturation = Math.max(0, Number(config.saturation));
    }
    if (Number.isFinite(Number(config.contrast))) {
      this._colorGrading.contrast = Math.max(0, Number(config.contrast));
    }
  }

  setAtmosphere(config = {}) {
    this._atmosphereCustomized = true;
    const finite = (value, fallback) =>
      Number.isFinite(Number(value)) ? Number(value) : fallback;
    this._atmosphere.godRayStrength = Math.max(
      0,
      finite(config.godRayStrength, this._atmosphere.godRayStrength),
    );
    this._atmosphere.godRaySteps = Math.max(
      1,
      Math.min(48, Math.trunc(finite(config.godRaySteps, this._atmosphere.godRaySteps))),
    );
    this._atmosphere.hazeDensity = Math.max(
      0,
      finite(config.hazeDensity, this._atmosphere.hazeDensity),
    );
    this._atmosphere.hazeHeightFalloff = Math.max(
      0,
      finite(config.hazeHeightFalloff, this._atmosphere.hazeHeightFalloff),
    );
    this._atmosphere.hazeDistanceFalloff = Math.max(
      0,
      finite(config.hazeDistanceFalloff, this._atmosphere.hazeDistanceFalloff),
    );
    if (Array.isArray(config.environmentColor) &&
        config.environmentColor.length >= 3) {
      this._atmosphere.environmentColor = config.environmentColor
        .slice(0, 3)
        .map((value) => Math.max(0, Number(value) || 0));
    }
    if (config.dustMotes && typeof config.dustMotes === 'object') {
      const dust = this._atmosphere.dustMotes;
      const dustConfig = config.dustMotes;
      if (typeof dustConfig.enabled === 'boolean') {
        dust.enabled = dustConfig.enabled;
      }
      dust.intensity = Math.max(
        0,
        Math.min(
          10,
          finite(dustConfig.intensity, dust.intensity),
        ),
      );
      dust.density = Math.max(
        0,
        Math.min(1, finite(dustConfig.density, dust.density)),
      );
      dust.size = Math.max(
        0.001,
        Math.min(0.25, finite(dustConfig.size, dust.size)),
      );
      dust.speed = Math.max(
        0,
        Math.min(3, finite(dustConfig.speed, dust.speed)),
      );
    }
  }

  setSimulationTime(seconds) {
    const value = Number(seconds);
    if (Number.isFinite(value)) {
      this._simulationTimeSeconds = Math.max(0, value);
    }
  }

  getRecordTarget() {
    if (this.isNative) this._ensureRecordTarget();
    return this._recordTarget ?? null;
  }

  _ensureDfgLutTexture() {
    if (!this.isNative || this._dfgLutTexture) {
      return this._dfgLutTexture;
    }
    const bytes = createDfgLutBytes(globalThis);
    if (bytes.byteLength !== 16 * 16 * 2 * 2) {
      throw new Error(
        `DFG LUT payload must be 1024 bytes, got ${bytes.byteLength}`,
      );
    }
    const texture = this._gpu.createTexture({
      width: 16,
      height: 16,
      format: 'rg16float',
      mipLevels: 1,
      arrayLayers: 1,
      usage: CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.COPY_DST,
    });
    if (!texture?.handle) {
      throw new Error('DFG LUT texture allocation failed');
    }
    const uploaded = this._gpu.writeTexture(
      texture,
      {
        width: 16,
        height: 16,
        bytesPerRow: 16 * 4,
      },
      bytes,
    );
    if (!uploaded) {
      this._gpu.destroy?.(texture);
      throw new Error('DFG LUT texture upload failed');
    }
    texture.width = 16;
    texture.height = 16;
    this._dfgLutBytes = bytes;
    this._dfgLutTexture = texture;
    this._dfgLutSrv = Number(
      this._gpu.getDescriptorIndex(texture, 'srv'),
    ) >>> 0;
    if (!this._dfgLutSrv) {
      this._gpu.destroy?.(texture);
      this._dfgLutTexture = null;
      throw new Error('DFG LUT SRV allocation failed');
    }
    return texture;
  }

  _createTexture(width, height, format, usage) {
    const texture = this._gpu.createTexture({
      width,
      height,
      format,
      mipLevels: 1,
      arrayLayers: 1,
      usage,
    });
    if (texture) {
      texture.width = width;
      texture.height = height;
    }
    return texture;
  }

  _createTransientTexture(
    width, height, format, usage, aliasGroup,
    lifetimeStartPass, lifetimeEndPass,
  ) {
    const adapter = this._gpu.getAdapterInfo?.();
    const transientSupported =
      adapter?.valid === true
        ? adapter?.apiSupport?.transientPool === true
        : true;
    if (transientSupported &&
        typeof this._gpu.createTransientTexture === 'function') {
      const texture = this._gpu.createTransientTexture({
        width,
        height,
        format,
        mipLevels: 1,
        arrayLayers: 1,
        usage,
        aliasGroup,
        lifetimeStartPass,
        lifetimeEndPass,
      });
      this._transientTextures.add(texture);
      return texture;
    }
    return this._createTexture(width, height, format, usage);
  }

  _ensureAtrousTargets() {
    if (this._giDenoiseA) return;
    const width = this._historyTextureWidth ||
      Math.max(this._renderWidth, this._outputWidth, this._targetWidth);
    const height = this._historyTextureHeight ||
      Math.max(this._renderHeight, this._outputHeight, this._targetHeight);
    const usage =
      CASIMIR_TEXTURE_USAGE.STORAGE | CASIMIR_TEXTURE_USAGE.SAMPLED;
    this._giDenoiseA = this._createTexture(
      width, height, 'rgba16float', usage,
    );
    this._giDenoiseB = this._createTexture(
      width, height, 'rgba16float', usage,
    );
    this._reflectionDenoiseA = this._createTexture(
      width, height, 'rgba16float', usage,
    );
    this._reflectionDenoiseB = this._createTexture(
      width, height, 'rgba16float', usage,
    );
    this._directDenoiseA = this._createTexture(
      width, height, 'rgba16float', usage,
    );
    this._directDenoiseB = this._createTexture(
      width, height, 'rgba16float', usage,
    );
  }

  _ensureRecordTarget() {
    if (this._recordTarget) return;
    this._recordTarget = this._createTexture(
      this._outputWidth, this._outputHeight, 'rgba16float',
      CASIMIR_TEXTURE_USAGE.STORAGE | CASIMIR_TEXTURE_USAGE.SAMPLED,
    );
    this._recordUav =
      this._gpu.getDescriptorIndex(this._recordTarget, 'uav');
  }

  _createNativeResources(targetsOnly = false) {
    this._gpu.clearLastError?.();
    this._ensureDfgLutTexture();
    const outputWidth = Math.max(1, Math.floor(this._width * this._pixelRatio));
    const outputHeight = Math.max(1, Math.floor(this._height * this._pixelRatio));
    this._resolvedUpscalerQuality =
      this._resolveUpscalerQuality(outputHeight);
    this._dlssMode = {
      native: 1,
      quality: 2,
      balanced: 3,
      performance: 4,
    }[this._resolvedUpscalerQuality];
    const renderScale = this._upscaler === 'off'
      ? 1.0
      : (Number.isFinite(this._requestedRenderScale)
          ? this._requestedRenderScale
          : UPSCALER_QUALITY_SCALE[this._resolvedUpscalerQuality]);
    const width = Math.max(1, Math.round(outputWidth * renderScale));
    const height = Math.max(1, Math.round(outputHeight * renderScale));
    this._outputWidth = outputWidth;
    this._outputHeight = outputHeight;
    this._renderScale = renderScale;
    this._targetWidth = width;
    this._targetHeight = height;
    this._renderWidth = width;
    this._renderHeight = height;
    this._baseRenderWorkspace = null;
    this._rt0 = this._createTexture(
      width, height, 'rgba16float',
      CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.RENDER_ATTACHMENT,
    );
    this._rt1 = this._createTexture(
      width, height, 'rgba16float',
      CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.RENDER_ATTACHMENT,
    );
    this._rt2 = this._createTexture(
      width, height, 'rgba16float',
      CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.RENDER_ATTACHMENT,
    );
    this._rt3 = this._createTexture(
      width, height, 'rgba16float',
      CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.RENDER_ATTACHMENT,
    );
    this._depth = this._createTexture(
      width, height, 'depth32float',
      CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.DEPTH_STENCIL,
    );
    this._lightingOut = this._createTexture(
      width, height, 'rgba16float',
      CASIMIR_TEXTURE_USAGE.STORAGE | CASIMIR_TEXTURE_USAGE.SAMPLED |
        CASIMIR_TEXTURE_USAGE.RENDER_ATTACHMENT,
    );
    this._compositeOut = this._createTexture(
      width, height, 'rgba16float',
      CASIMIR_TEXTURE_USAGE.STORAGE | CASIMIR_TEXTURE_USAGE.SAMPLED |
        CASIMIR_TEXTURE_USAGE.RENDER_ATTACHMENT,
    );
    if (!this._arrayZeroTexture) {
      this._arrayZeroTexture = this._createTexture(
        1, 1, 'rgba16float',
        CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.COPY_DST |
          CASIMIR_TEXTURE_USAGE.RENDER_ATTACHMENT,
      );
      this._gpu.writeTexture(
        this._arrayZeroTexture,
        { width: 1, height: 1 },
        new Uint8Array(8),
      );
      this._arrayZeroSrv =
        this._descriptorIndex(this._arrayZeroTexture, 'srv');
    }
    this._dlssColorOut = this._createTexture(
      outputWidth, outputHeight, 'rgba16float',
      CASIMIR_TEXTURE_USAGE.STORAGE | CASIMIR_TEXTURE_USAGE.SAMPLED,
    );
    this._dlssDepth = this._createTransientTexture(
      width, height, 'r32float',
      CASIMIR_TEXTURE_USAGE.STORAGE | CASIMIR_TEXTURE_USAGE.SAMPLED,
      4, 6, 6,
    );
    this._dlssMotion = this._createTransientTexture(
      width, height, 'rg16float',
      CASIMIR_TEXTURE_USAGE.STORAGE | CASIMIR_TEXTURE_USAGE.SAMPLED,
      5, 6, 6,
    );
    this._dlssDiffuseAlbedo = this._createTransientTexture(
      width, height, 'rgba16float',
      CASIMIR_TEXTURE_USAGE.STORAGE | CASIMIR_TEXTURE_USAGE.SAMPLED,
      1, 6, 6,
    );
    this._dlssSpecularAlbedo = this._createTransientTexture(
      width, height, 'rgba16float',
      CASIMIR_TEXTURE_USAGE.STORAGE | CASIMIR_TEXTURE_USAGE.SAMPLED,
      2, 6, 6,
    );
    this._dlssNormalRough = this._createTransientTexture(
      width, height, 'rgba16float',
      CASIMIR_TEXTURE_USAGE.STORAGE | CASIMIR_TEXTURE_USAGE.SAMPLED,
      3, 6, 6,
    );
    this._dlssHitDistance = this._createTransientTexture(
      width, height, 'r32float',
      CASIMIR_TEXTURE_USAGE.STORAGE | CASIMIR_TEXTURE_USAGE.SAMPLED,
      6, 6, 6,
    );
    this._recordTarget = null;
    this._recordUav = 0;
    this._canvasTarget = this._createTexture(
      outputWidth, outputHeight, 'rgba16float',
      CASIMIR_TEXTURE_USAGE.STORAGE | CASIMIR_TEXTURE_USAGE.SAMPLED,
    );
    this._fastCanvasTarget = this._createTexture(
      outputWidth, outputHeight, 'rgba16float',
      CASIMIR_TEXTURE_USAGE.RENDER_ATTACHMENT |
        CASIMIR_TEXTURE_USAGE.SAMPLED |
        CASIMIR_TEXTURE_USAGE.STORAGE,
    );
    const historyUsage =
      CASIMIR_TEXTURE_USAGE.STORAGE | CASIMIR_TEXTURE_USAGE.SAMPLED;
    const historyWidth = Math.max(width, outputWidth);
    const historyHeight = Math.max(height, outputHeight);
    this._historyTextureWidth = historyWidth;
    this._historyTextureHeight = historyHeight;
    this._giHistoryA = this._createTexture(
      historyWidth, historyHeight, 'rgba16float', historyUsage);
    this._giHistoryB = this._createTexture(
      historyWidth, historyHeight, 'rgba16float', historyUsage);
    this._reflectionHistoryA = this._createTexture(
      historyWidth, historyHeight, 'rgba16float', historyUsage,
    );
    this._reflectionHistoryB = this._createTexture(
      historyWidth, historyHeight, 'rgba16float', historyUsage,
    );
    this._directHistoryA = this._createTexture(
      historyWidth, historyHeight, 'rgba16float', historyUsage,
    );
    this._directHistoryB = this._createTexture(
      historyWidth, historyHeight, 'rgba16float', historyUsage,
    );
    this._giDenoiseA = null;
    this._giDenoiseB = null;
    this._reflectionDenoiseA = null;
    this._reflectionDenoiseB = null;
    this._directDenoiseA = null;
    this._directDenoiseB = null;
    this._volumetricTexture = this._createTransientTexture(
      Math.max(1, Math.ceil(width / 2)),
      Math.max(1, Math.ceil(height / 2)),
      'rgba16float',
      historyUsage,
      3, 7, 7,
    );
    this._volumeWidth = Math.max(1, Math.ceil(width / 2));
    this._volumeHeight = Math.max(1, Math.ceil(height / 2));
    this._volumetricSmoothTexture = this._createTransientTexture(
      this._volumeWidth,
      this._volumeHeight,
      'rgba16float',
      historyUsage,
      4, 7, 8,
    );
    this._bloomWidth = Math.max(1, Math.ceil(outputWidth / 2));
    this._bloomHeight = Math.max(1, Math.ceil(outputHeight / 2));
    this._bloomMipSizes = [
      [this._bloomWidth, this._bloomHeight],
      [Math.max(1, Math.ceil(outputWidth / 4)), Math.max(1, Math.ceil(outputHeight / 4))],
      [Math.max(1, Math.ceil(outputWidth / 8)), Math.max(1, Math.ceil(outputHeight / 8))],
      [Math.max(1, Math.ceil(outputWidth / 16)), Math.max(1, Math.ceil(outputHeight / 16))],
    ].map(([widthValue, heightValue]) => Object.freeze([widthValue, heightValue]));
    this._bloomTextureA = this._createTransientTexture(
      this._bloomWidth,
      this._bloomHeight,
      'rgba16float',
      historyUsage,
      1, 8, 8,
    );
    this._bloomTextureB = this._createTransientTexture(
      this._bloomMipSizes[1][0],
      this._bloomMipSizes[1][1],
      'rgba16float',
      historyUsage,
      5, 8, 8,
    );
    this._bloomTextureC = this._createTransientTexture(
      this._bloomMipSizes[2][0],
      this._bloomMipSizes[2][1],
      'rgba16float',
      historyUsage,
      3, 8, 8,
    );
    this._bloomTextureD = this._createTexture(
      this._bloomMipSizes[3][0],
      this._bloomMipSizes[3][1],
      'rgba16float',
      historyUsage,
    );
    this._bloomUpsample2 = this._createTexture(
      this._bloomMipSizes[2][0],
      this._bloomMipSizes[2][1],
      'rgba16float',
      historyUsage,
    );
    this._bloomUpsample1 = this._createTransientTexture(
      this._bloomMipSizes[1][0],
      this._bloomMipSizes[1][1],
      'rgba16float',
      historyUsage,
      6, 8, 8,
    );
    this._bloomUpsample0 = this._createTransientTexture(
      this._bloomMipSizes[0][0],
      this._bloomMipSizes[0][1],
      'rgba16float',
      historyUsage,
      2, 8, 8,
    );
    const reservoirBytes = Math.max(
      RESTIR_DI_STRIDE,
      historyWidth * historyHeight * RESTIR_DI_STRIDE,
    );
    this._restirDiA = this._gpu.createBuffer({
      size: reservoirBytes,
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
    });
    this._restirDiB = this._gpu.createBuffer({
      size: reservoirBytes,
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
    });
    const clusterCount =
      LIGHT_CLUSTER_DIMENSIONS[0] *
      LIGHT_CLUSTER_DIMENSIONS[1] *
      LIGHT_CLUSTER_DIMENSIONS[2];
    this._lightClusterBuffer = this._gpu.createBuffer({
      size: clusterCount * LIGHT_CLUSTER_STRIDE * 4,
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
    });
    if (targetsOnly) {
      this._lightingUav =
        this._gpu.getDescriptorIndex(this._lightingOut, 'uav');
      this._compositeUav =
        this._gpu.getDescriptorIndex(this._compositeOut, 'uav');
      this._recordUav = this._recordTarget
        ? this._gpu.getDescriptorIndex(this._recordTarget, 'uav')
        : 0;
      this._canvasUav =
        this._gpu.getDescriptorIndex(this._canvasTarget, 'uav');
      this._volumetricUav =
        this._gpu.getDescriptorIndex(this._volumetricTexture, 'uav');
      this._volumetricFilteredUav =
        this._gpu.getDescriptorIndex(this._volumetricSmoothTexture, 'uav');
      this._bloomSrv =
        this._gpu.getDescriptorIndex(this._bloomUpsample0, 'srv');
      this._bloomUavA =
        this._gpu.getDescriptorIndex(this._bloomTextureA, 'uav');
      this._bloomUavB =
        this._gpu.getDescriptorIndex(this._bloomTextureB, 'uav');
      this._bloomUavC =
        this._gpu.getDescriptorIndex(this._bloomTextureC, 'uav');
      this._bloomUavD =
        this._gpu.getDescriptorIndex(this._bloomTextureD, 'uav');
      this._bloomUpsampleUav2 =
        this._gpu.getDescriptorIndex(this._bloomUpsample2, 'uav');
      this._bloomUpsampleUav1 =
        this._gpu.getDescriptorIndex(this._bloomUpsample1, 'uav');
      this._bloomUpsampleUav0 =
        this._gpu.getDescriptorIndex(this._bloomUpsample0, 'uav');
      this._restirDiASrv =
        this._gpu.getDescriptorIndex(this._restirDiA, 'srv');
      this._restirDiAUav =
        this._gpu.getDescriptorIndex(this._restirDiA, 'uav');
      this._restirDiBSrv =
        this._gpu.getDescriptorIndex(this._restirDiB, 'srv');
      this._restirDiBUav =
        this._gpu.getDescriptorIndex(this._restirDiB, 'uav');
      this._lightClusterSrv =
        this._gpu.getDescriptorIndex(this._lightClusterBuffer, 'srv');
      this._lightClusterUav =
        this._gpu.getDescriptorIndex(this._lightClusterBuffer, 'uav');
      this._resourceWarmup = 1;
      return;
    }
    this._frameUniformSlots = Array.from(
      { length: FRAME_UNIFORM_SLOT_COUNT },
      () => this._gpu.createBuffer({
        size: FRAME_UNIFORM_BYTES,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: new Uint8Array(FRAME_UNIFORM_BYTES),
      }),
    );
    this._offscreenFrameBuffers = this._frameUniformSlots.slice(0, 7);
    this._mainFrameBuffer =
      this._frameUniformSlots[FRAME_UNIFORM_SLOT_COUNT - 1];
    this._frameUniformBuffer = this._mainFrameBuffer;
    this._frameSrv = this._gpu.getDescriptorIndex(
      this._frameUniformBuffer,
      'srv',
    );
    this._arrayCameraFrameSlots = this._frameUniformSlots.slice(
      ARRAY_CAMERA_FRAME_SLOT_BASE,
      ARRAY_CAMERA_FRAME_SLOT_BASE + ARRAY_CAMERA_MAX,
    );
    this._arrayCameraFrameSrvs = this._arrayCameraFrameSlots.map(
      (buffer) => this._gpu.getDescriptorIndex(buffer, 'srv'),
    );
    this._dynamicFrameUniformBuffer = this._gpu.createBuffer({
      size: FRAME_UNIFORM_BYTES,
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
      data: new Uint8Array(FRAME_UNIFORM_BYTES),
    });
    this._dynamicFrameSrv =
      this._gpu.getDescriptorIndex(this._dynamicFrameUniformBuffer, 'srv');
    this._lightingUav = this._gpu.getDescriptorIndex(this._lightingOut, 'uav');
    this._compositeUav = this._gpu.getDescriptorIndex(this._compositeOut, 'uav');
    this._recordUav = this._recordTarget
      ? this._gpu.getDescriptorIndex(this._recordTarget, 'uav')
      : 0;
    this._canvasUav = this._gpu.getDescriptorIndex(this._canvasTarget, 'uav');
    this._volumetricUav =
      this._gpu.getDescriptorIndex(this._volumetricTexture, 'uav');
    this._volumetricFilteredUav =
      this._gpu.getDescriptorIndex(this._volumetricSmoothTexture, 'uav');
    this._bloomSrv =
      this._gpu.getDescriptorIndex(this._bloomUpsample0, 'srv');
    this._bloomUavA =
      this._gpu.getDescriptorIndex(this._bloomTextureA, 'uav');
    this._bloomUavB =
      this._gpu.getDescriptorIndex(this._bloomTextureB, 'uav');
    this._bloomUavC =
      this._gpu.getDescriptorIndex(this._bloomTextureC, 'uav');
    this._bloomUavD =
      this._gpu.getDescriptorIndex(this._bloomTextureD, 'uav');
    this._bloomUpsampleUav2 =
      this._gpu.getDescriptorIndex(this._bloomUpsample2, 'uav');
    this._bloomUpsampleUav1 =
      this._gpu.getDescriptorIndex(this._bloomUpsample1, 'uav');
    this._bloomUpsampleUav0 =
      this._gpu.getDescriptorIndex(this._bloomUpsample0, 'uav');
    this._restirDiASrv = this._gpu.getDescriptorIndex(this._restirDiA, 'srv');
    this._restirDiAUav = this._gpu.getDescriptorIndex(this._restirDiA, 'uav');
    this._restirDiBSrv = this._gpu.getDescriptorIndex(this._restirDiB, 'srv');
    this._restirDiBUav = this._gpu.getDescriptorIndex(this._restirDiB, 'uav');
    this._lightClusterSrv =
      this._gpu.getDescriptorIndex(this._lightClusterBuffer, 'srv');
    this._lightClusterUav =
      this._gpu.getDescriptorIndex(this._lightClusterBuffer, 'uav');
    this._visibleArgsCapacity = 65_535;
    this._visibleArgsBuffer = this._gpu.createBuffer({
      size: 16 + this._visibleArgsCapacity * 8,
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT |
        CASIMIR_GPU_USAGE.COPY_DST,
      data: new Uint32Array([0, 1, 1, 0]),
    });
    this._visibleArgsSrv = this._gpu.getDescriptorIndex(this._visibleArgsBuffer, 'srv');
    this._visibleArgsUav = this._gpu.getDescriptorIndex(this._visibleArgsBuffer, 'uav');
    this._visibleDoubleArgsBuffer = this._gpu.createBuffer({
      size: 16 + this._visibleArgsCapacity * 8,
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT |
        CASIMIR_GPU_USAGE.COPY_DST,
      data: new Uint32Array([0, 1, 1, 0]),
    });
    this._visibleDoubleArgsSrv =
      this._gpu.getDescriptorIndex(this._visibleDoubleArgsBuffer, 'srv');
    this._visibleDoubleArgsUav =
      this._gpu.getDescriptorIndex(this._visibleDoubleArgsBuffer, 'uav');
    this._visibleTransparentArgsBuffer = this._gpu.createBuffer({
      size: 16 + this._visibleArgsCapacity * 8,
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT |
        CASIMIR_GPU_USAGE.COPY_DST,
      data: new Uint32Array([0, 1, 1, 0]),
    });
    this._visibleTransparentArgsSrv =
      this._gpu.getDescriptorIndex(this._visibleTransparentArgsBuffer, 'srv');
    this._visibleTransparentArgsUav =
      this._gpu.getDescriptorIndex(this._visibleTransparentArgsBuffer, 'uav');
    this._visibleDecalArgsBuffer = this._gpu.createBuffer({
      size: 16 + this._visibleArgsCapacity * 8,
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT |
        CASIMIR_GPU_USAGE.COPY_DST,
      data: new Uint32Array([0, 1, 1, 0]),
    });
    this._visibleDecalArgsSrv =
      this._gpu.getDescriptorIndex(this._visibleDecalArgsBuffer, 'srv');
    this._visibleDecalArgsUav =
      this._gpu.getDescriptorIndex(this._visibleDecalArgsBuffer, 'uav');
    this._visibleWireframeArgsBuffer = this._gpu.createBuffer({
      size: 16 + this._visibleArgsCapacity * 8,
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT |
        CASIMIR_GPU_USAGE.COPY_DST,
      data: new Uint32Array([0, 1, 1, 0]),
    });
    this._visibleWireframeArgsSrv =
      this._gpu.getDescriptorIndex(this._visibleWireframeArgsBuffer, 'srv');
    this._visibleWireframeArgsUav =
      this._gpu.getDescriptorIndex(this._visibleWireframeArgsBuffer, 'uav');
    this._indirectCountBuffer = this._gpu.createBuffer({
      size: 4,
      usage: CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT | CASIMIR_GPU_USAGE.COPY_DST,
      data: new Uint32Array([1]),
    });
    // Materialize the base slot before its first expansion so the dynamic
    // argument set becomes part of the same slot ownership graph.
    if (!this._baseTransientSlot) {
      this._baseTransientSlot = this._captureTransientSlot();
    }
    this._ensureDynamicVisibleArgsCapacity(1);

    this._setWarmupState({
      active: true,
      phase: 'shaders',
      completed: 0,
      label: 'GBuffer',
    });
    const builder = new CasimirHLSLNodeBuilder();
    const pbr = buildStandardPbrGBufferShader();
    const emissive = buildEmissiveGBufferShader();
    const glass = buildGlassForwardShader();
    const decalForward = buildDecalForwardShader();
    const wireframeForward = buildWireframeForwardShader();
    const modules = {
      mesh: this._gpu.createShaderModule({
        hlsl: MESH_SHADER_HLSL,
        entryPoint: 'MSMain',
        target: 'ms_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      meshletAmplification: this._gpu.createShaderModule({
        hlsl: MESHLET_AMPLIFICATION_SHADER_HLSL,
        entryPoint: 'ASMain',
        target: 'as_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      meshAs: this._gpu.createShaderModule({
        hlsl: MESH_SHADER_AS_HLSL,
        entryPoint: 'MSMain',
        target: 'ms_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      pbr: this._gpu.createShaderModule({
        hlsl: pbr.buildHLSL(builder),
        entryPoint: 'PSMain',
        target: 'ps_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      overlayNoDepth: this._gpu.createShaderModule({
        hlsl: OVERLAY_NO_DEPTH_PS_HLSL,
        entryPoint: 'PSMain',
        target: 'ps_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      emissive: this._gpu.createShaderModule({
        hlsl: emissive.buildHLSL(builder),
        entryPoint: 'PSMain',
        target: 'ps_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      glass: this._gpu.createShaderModule({
        hlsl: glass.buildHLSL(builder),
        entryPoint: 'PSMain',
        target: 'ps_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      decalForward: this._gpu.createShaderModule({
        hlsl: decalForward.buildHLSL(builder),
        entryPoint: 'PSMain',
        target: 'ps_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      wireframeForward: this._gpu.createShaderModule({
        hlsl: wireframeForward.buildHLSL(builder),
        entryPoint: 'PSMain',
        target: 'ps_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      targetCopy: this._gpu.createShaderModule({
        hlsl: TARGET_COPY_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      clearRect: this._gpu.createShaderModule({
        hlsl: CLEAR_RECT_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      overlayCanvasComposite: this._gpu.createShaderModule({
        hlsl: OVERLAY_CANVAS_COMPOSITE_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      readRenderTarget: this._gpu.createShaderModule({
        hlsl: READ_RENDER_TARGET_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      depthTargetCopy: this._gpu.createShaderModule({
        hlsl: DEPTH_TARGET_COPY_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      batchMeshUpdate: this._gpu.createShaderModule({
        hlsl: BATCH_MESH_UPDATE_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      cubeFaceCopy: this._gpu.createShaderModule({
        hlsl: CUBE_FACE_COPY_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      cubeFaceMip: this._gpu.createShaderModule({
        hlsl: CUBE_FACE_MIP_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      cubeCaptureProbe: this._gpu.createShaderModule({
        hlsl: CUBE_CAPTURE_PROBE_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      cubeSkyMesh: this._gpu.createShaderModule({
        hlsl: CUBE_FACE_SKY_MS_HLSL,
        entryPoint: 'CubeSkyMSMain',
        target: 'ms_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      cubeSkyPixel: this._gpu.createShaderModule({
        hlsl: CUBE_FACE_SKY_PS_HLSL,
        entryPoint: 'CubeSkyPS',
        target: 'ps_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      cubeForwardPixel: this._gpu.createShaderModule({
        hlsl: CUBE_FACE_FORWARD_PS_HLSL,
        entryPoint: 'CubeForwardPS',
        target: 'ps_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      particleMesh: this._gpu.createShaderModule({
        hlsl: PARTICLE_MS_HLSL,
        entryPoint: 'MSMain',
        target: 'ms_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      particlePixel: this._gpu.createShaderModule({
        hlsl: PARTICLE_MS_HLSL,
        entryPoint: 'PSMain',
        target: 'ps_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      lineMesh: this._gpu.createShaderModule({
        hlsl: LINE_MS_HLSL,
        entryPoint: 'MSMain',
        target: 'ms_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      linePixel: this._gpu.createShaderModule({
        hlsl: LINE_MS_HLSL,
        entryPoint: 'PSMain',
        target: 'ps_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      instanceCullAs: this._gpu.createShaderModule({
        hlsl: INSTANCE_CULL_AS_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      cull: this._gpu.createShaderModule({
        hlsl: CULL_COMPUTE_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      lighting: this._gpu.createShaderModule({
        hlsl: LIGHTING_3A_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      atrous: this._gpu.createShaderModule({
        hlsl: ATROUS_DENOISE_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      composite: this._gpu.createShaderModule({
        hlsl: LIGHTING_COMPOSITE_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      lightCluster: this._gpu.createShaderModule({
        hlsl: LIGHT_CLUSTER_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      skinning: this._gpu.createShaderModule({
        hlsl: SKINNING_PASS_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      directStats: this._gpu.createShaderModule({
        hlsl: DIRECT_STATS_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      dlssGuide: this._gpu.createShaderModule({
        hlsl: DLSS_RR_GUIDE_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      postOutput: this._gpu.createShaderModule({
        hlsl: POST_AGX_OUTPUT_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      volumetric: this._gpu.createShaderModule({
        hlsl: VOLUMETRIC_FOG_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      bloom: this._gpu.createShaderModule({
        hlsl: DUAL_KAWASE_BLOOM_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      gpuParticleSim: this._gpu.createShaderModule({
        hlsl: GPU_PARTICLE_SIM_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      volumetricSmooth: this._gpu.createShaderModule({
        hlsl: VOLUMETRIC_SMOOTH_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      meshDiagnostic: this._gpu.createShaderModule({
        hlsl: MESH_SHADER_HLSL,
        entryPoint: 'MSMain',
        target: 'ms_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
    };
    for (const [name, module] of Object.entries(modules)) {
      this._compileHandles.set(module.handle, name);
    }
    this._compileModules = modules;
    this._pendingPipelineModules = modules;
    // Pipeline creation starts on the next cooperative frame. Do not hold
    // readiness for a fixed wall-clock delay: cache timings must reflect real
    // shader and PSO work rather than an artificial three-second pause.
    this._shaderCompileNotBefore = performance.now();
    this._gpu.createCommandEncoder().submit(true);
    return;
  }

  _createPipelinesFromModules(modules) {
    this._setWarmupState({
      active: true,
      phase: 'pipelines',
      completed: 0,
      label: 'GBuffer',
    });
    const createMeshPipelinePair = (desc) => ({
      legacy: this._gpu.createMeshPipeline({
        ...desc,
        meshShader: modules.mesh,
      }),
      amplification: this._gpu.createMeshPipeline({
        ...desc,
        asShader: modules.meshletAmplification,
        meshShader: modules.meshAs,
      }),
    });
    ({
      legacy: this._gbufferPipeline,
      amplification: this._gbufferAsPipeline,
    } = createMeshPipelinePair({
      pixelShader: modules.pbr,
      colorFormats: ['rgba16float', 'rgba16float', 'rgba16float', 'rgba16float'],
      depthFormat: 'depth32float',
      blendMode: 'replace',
      cullMode: 'back',
      depthWrite: true,
      depthCompare: 'greater',
    }));
    ({
      legacy: this._gbufferPipelineDouble,
      amplification: this._gbufferAsPipelineDouble,
    } = createMeshPipelinePair({
      pixelShader: modules.pbr,
      colorFormats: ['rgba16float', 'rgba16float', 'rgba16float', 'rgba16float'],
      depthFormat: 'depth32float',
      blendMode: 'replace',
      cullMode: 'none',
      depthWrite: true,
      depthCompare: 'greater',
    }));
    ({
      legacy: this._decalPipeline,
      amplification: this._decalAsPipeline,
    } = createMeshPipelinePair({
      pixelShader: modules.decalForward,
      colorFormats: ['rgba16float'],
      depthFormat: 'depth32float',
      blendMode: 'alpha',
      cullMode: 'back',
      depthWrite: false,
      depthCompare: 'greater-equal',
      depthBias: 4096,
      slopeScaledDepthBias: 4.0,
      depthBiasClamp: 0.02,
    }));
    ({
      legacy: this._wireframePipeline,
      amplification: this._wireframeAsPipeline,
    } = createMeshPipelinePair({
      pixelShader: modules.wireframeForward,
      colorFormats: ['rgba16float'],
      depthFormat: 'depth32float',
      blendMode: 'alpha',
      cullMode: 'none',
      depthWrite: false,
      depthCompare: 'greater-equal',
      rasterFlags: CASIMIR_RASTER_FLAG_WIREFRAME,
      depthBias: 4096,
      slopeScaledDepthBias: 4.0,
      depthBiasClamp: 0.02,
    }));
    ({
      legacy: this._transparentPipeline,
      amplification: this._transparentAsPipeline,
    } = createMeshPipelinePair({
      pixelShader: modules.glass,
      colorFormats: ['rgba16float'],
      depthFormat: 'depth32float',
      blendMode: 'alpha',
      cullMode: 'none',
      depthWrite: false,
      depthCompare: 'greater',
    }));
    this._particleAlphaPipeline = this._gpu.createMeshPipeline({
      meshShader: modules.particleMesh,
      pixelShader: modules.particlePixel,
      colorFormats: ['rgba16float'],
      depthFormat: 'depth32float',
      blendMode: 'alpha',
      cullMode: 'none',
      depthWrite: false,
      depthCompare: 'greater',
    });
    this._particleAdditivePipeline = this._gpu.createMeshPipeline({
      meshShader: modules.particleMesh,
      pixelShader: modules.particlePixel,
      colorFormats: ['rgba16float'],
      depthFormat: 'depth32float',
      blendMode: 'additive',
      cullMode: 'none',
      depthWrite: false,
      depthCompare: 'greater',
    });
    this._linePipeline = this._gpu.createMeshPipeline({
      meshShader: modules.lineMesh,
      pixelShader: modules.linePixel,
      colorFormats: ['rgba16float'],
      depthFormat: 'depth32float',
      blendMode: 'alpha',
      cullMode: 'none',
      depthWrite: false,
      depthCompare: 'greater',
    });
    this._lineNoDepthPipeline = this._gpu.createMeshPipeline({
      meshShader: modules.lineMesh,
      pixelShader: modules.linePixel,
      colorFormats: ['rgba16float'],
      depthFormat: 'depth32float',
      blendMode: 'alpha',
      cullMode: 'none',
      depthWrite: false,
      depthCompare: 'always',
    });
    ({
      legacy: this._overlayNoDepthPipeline,
      amplification: this._overlayNoDepthAsPipeline,
    } = createMeshPipelinePair({
      pixelShader: modules.overlayNoDepth,
      colorFormats: ['rgba16float'],
      depthFormat: 'depth32float',
      blendMode: 'alpha',
      cullMode: 'none',
      depthWrite: false,
      depthCompare: 'always',
    }));
    this._setWarmupState({
      active: true,
      phase: 'pipelines',
      completed: 1,
      label: 'GBuffer',
    });
    this._instanceCullAsPipeline = this._gpu.createComputePipeline({
      shader: modules.instanceCullAs,
      bindless: true,
    });
    this._cullPipeline = this._gpu.createComputePipeline({
      shader: modules.cull,
      bindless: true,
    });
    this._lightingPipeline = this._gpu.createComputePipeline({
      shader: modules.lighting,
      bindless: true,
    });
    this._atrousPipeline = this._gpu.createComputePipeline({
      shader: modules.atrous,
      bindless: true,
    });
    this._compositePipeline = this._gpu.createComputePipeline({
      shader: modules.composite,
      bindless: true,
    });
    this._targetCopyPipeline = this._gpu.createComputePipeline({
      shader: modules.targetCopy,
      bindless: true,
    });
    this._clearRectPipeline = this._gpu.createComputePipeline({
      shader: modules.clearRect,
      bindless: true,
    });
    this._overlayCanvasCompositePipeline =
      this._gpu.createComputePipeline({
        shader: modules.overlayCanvasComposite,
        bindless: true,
      });
    this._readRenderTargetPipeline = this._gpu.createComputePipeline({
      shader: modules.readRenderTarget,
      bindless: true,
    });
    this._depthTargetCopyPipeline = this._gpu.createComputePipeline({
      shader: modules.depthTargetCopy,
      bindless: true,
    });
    this._batchMeshUpdatePipeline = this._gpu.createComputePipeline({
      shader: modules.batchMeshUpdate,
      bindless: true,
    });
    this._cubeFaceCopyPipeline = this._gpu.createComputePipeline({
      shader: modules.cubeFaceCopy,
      bindless: true,
    });
    this._cubeFaceMipPipeline = this._gpu.createComputePipeline({
      shader: modules.cubeFaceMip,
      bindless: true,
    });
    this._cubeCaptureProbePipeline = this._gpu.createComputePipeline({
      shader: modules.cubeCaptureProbe,
      bindless: true,
    });
    this._cubeSkyPipeline = this._gpu.createMeshPipeline({
      meshShader: modules.cubeSkyMesh,
      pixelShader: modules.cubeSkyPixel,
      colorFormats: ['rgba16float'],
      depthFormat: 'depth32float',
      blendMode: 'replace',
      cullMode: 'none',
      depthWrite: false,
      depthCompare: 'always',
    });
    this._cubeForwardPipeline = this._gpu.createMeshPipeline({
      meshShader: modules.mesh,
      pixelShader: modules.cubeForwardPixel,
      colorFormats: ['rgba16float'],
      depthFormat: 'depth32float',
      blendMode: 'replace',
      cullMode: 'none',
      depthWrite: true,
      depthCompare: 'greater',
    });
    this._lightClusterPipeline = this._gpu.createComputePipeline({
      shader: modules.lightCluster,
      bindless: true,
    });
    this._skinningPipeline = this._gpu.createComputePipeline({
      shader: modules.skinning,
      bindless: true,
    });
    this._directStatsPipeline = this._gpu.createComputePipeline({
      shader: modules.directStats,
      bindless: true,
    });
    this._setWarmupState({
      active: true,
      phase: 'pipelines',
      completed: 2,
      label: 'LightCluster',
    });
    this._dlssGuidePipeline = this._gpu.createComputePipeline({
      shader: modules.dlssGuide,
      bindless: true,
    });
    this._setWarmupState({
      active: true,
      phase: 'pipelines',
      completed: 3,
      label: 'RT Lighting',
    });
    this._postOutputPipeline = this._gpu.createComputePipeline({
      shader: modules.postOutput,
      bindless: true,
    });
    this._volumetricPipeline = this._gpu.createComputePipeline({
      shader: modules.volumetric,
      bindless: true,
    });
    this._gpuParticleSimPipeline = this._gpu.createComputePipeline({
      shader: modules.gpuParticleSim,
      bindless: true,
    });
    this._bloomPipeline = this._gpu.createComputePipeline({
      shader: modules.bloom,
      bindless: true,
    });
    this._volumetricSmoothPipeline = this._gpu.createComputePipeline({
      shader: modules.volumetricSmooth,
      bindless: true,
    });
    this._setWarmupState({
      active: true,
      phase: 'pipelines',
      completed: 4,
      label: 'Volumetric',
    });
    this._pendingPipelineModules = null;
    this._initialized = true;
    this._gpuResetGeneration = this._readGpuResetGeneration();
    this._resourceWarmup = 1;
    const submittedPipelines = [
      this._gbufferPipeline,
      this._overlayCanvasCompositePipeline,
      this._gbufferPipelineDouble,
      this._gbufferAsPipeline,
      this._gbufferAsPipelineDouble,
      this._decalPipeline,
      this._decalAsPipeline,
      this._transparentPipeline,
      this._transparentAsPipeline,
      this._wireframePipeline,
      this._wireframeAsPipeline,
      this._particleAlphaPipeline,
      this._particleAdditivePipeline,
      this._linePipeline,
      this._lineNoDepthPipeline,
      this._overlayNoDepthPipeline,
      this._overlayNoDepthAsPipeline,
      this._instanceCullAsPipeline,
      this._cullPipeline,
      this._lightingPipeline,
      this._atrousPipeline,
      this._compositePipeline,
      this._batchMeshUpdatePipeline,
      this._lightClusterPipeline,
      this._skinningPipeline,
      this._directStatsPipeline,
      this._dlssGuidePipeline,
      this._postOutputPipeline,
      this._volumetricPipeline,
      this._gpuParticleSimPipeline,
      this._bloomPipeline,
      this._volumetricSmoothPipeline,
    ].filter((pipeline) => Number(pipeline?.handle || 0) !== 0).length;
    this._pipelineWarmupExpected = submittedPipelines;
    this._pipelineWarmupErrorSeqBefore = Number(
      this._gpu.getLastError?.()?.seq || 0,
    );
    this._pipelineWarmupPending = true;
    this._pipelineWarmupPolls = 0;
    this._setWarmupState({
      active: true,
      phase: 'pipelines',
      completed: 4,
      label: 'GPU Pipeline Cache',
    });
    this._gpu.createCommandEncoder().submit(true);
    const pipelineError = this._gpu.getLastError();
    if (pipelineError?.seq > 0) {
      this._pipelineError = {
        seq: Number(pipelineError.seq),
        code: String(pipelineError.code || ''),
        phase: String(pipelineError.phase || ''),
        context: String(pipelineError.context || ''),
        message: String(pipelineError.message || ''),
      };
    }
    this._reportNativeDiagnostics();
  }

  _destroyTargets() {
    if (!this.isNative) return;
    const workspaceResources = new Set();
    for (const workspace of this._renderTargetWorkspaces.values()) {
      for (const resources of workspace.variants.values()) {
        for (const resource of Object.values(resources)) {
          if (resource) workspaceResources.add(resource);
        }
      }
    }
    const destroyedHandles = new Set();
    const destroyResourceOnce = (resource) => {
      if (!resource || workspaceResources.has(resource)) return;
      const handle = Number(resource.handle || 0);
      if (handle > 0) {
        if (destroyedHandles.has(handle)) return;
        destroyedHandles.add(handle);
      }
      // Destroying a transient handle retires it in the native executor.
      // Revoke JS-side transient ownership first so a later release command
      // can never target the already-destroyed handle.
      if (this._transientTextures.has(resource)) {
        this._transientTextures.delete(resource);
      }
      this._gpu.destroy(resource);
    };
    for (const resource of [
      this._rt0,
      this._rt1,
      this._rt2,
      this._rt3,
      this._depth,
      this._depthStencil,
      this._lightingOut,
      this._compositeOut,
      this._dlssColorOut,
      this._dlssDepth,
      this._dlssMotion,
      this._dlssDiffuseAlbedo,
      this._dlssSpecularAlbedo,
      this._dlssNormalRough,
      this._dlssHitDistance,
      this._recordTarget,
      this._canvasTarget,
      this._fastCanvasTarget,
      this._giHistoryA,
      this._giHistoryB,
      this._reflectionHistoryA,
      this._reflectionHistoryB,
      this._directHistoryA,
      this._directHistoryB,
      this._giDenoiseA,
      this._giDenoiseB,
      this._reflectionDenoiseA,
      this._reflectionDenoiseB,
      this._directDenoiseA,
      this._directDenoiseB,
      this._volumetricTexture,
      this._volumetricSmoothTexture,
      this._bloomTextureA,
      this._bloomTextureB,
      this._bloomTextureC,
      this._bloomTextureD,
      this._bloomUpsample2,
      this._bloomUpsample1,
      this._bloomUpsample0,
      this._restirDiA,
      this._restirDiB,
      this._lightClusterBuffer,
      this._directStatsBuffer,
    ]) {
      destroyResourceOnce(resource);
    }
    if (this._baseRenderWorkspace) {
      for (const resource of Object.values(this._baseRenderWorkspace)) {
        if (resource?.handle) destroyResourceOnce(resource);
      }
    }
    this._baseRenderWorkspace = null;
    this._activeRenderWorkspace = null;
    this._rt0 = null;
    this._rt1 = null;
    this._rt2 = null;
    this._rt3 = null;
    this._depth = null;
    this._depthStencil = null;
    this._lightingOut = null;
    this._compositeOut = null;
    this._arrayZeroTexture = null;
    this._arrayZeroSrv = 0;
    this._dlssColorOut = null;
    this._dlssDepth = null;
    this._dlssMotion = null;
    this._dlssDiffuseAlbedo = null;
    this._dlssSpecularAlbedo = null;
    this._dlssNormalRough = null;
    this._dlssHitDistance = null;
    this._recordTarget = null;
    this._canvasTarget = null;
    this._fastCanvasTarget = null;
    this._giHistoryA = null;
    this._giHistoryB = null;
    this._reflectionHistoryA = null;
    this._reflectionHistoryB = null;
    this._directHistoryA = null;
    this._directHistoryB = null;
    this._giDenoiseA = null;
    this._giDenoiseB = null;
    this._reflectionDenoiseA = null;
    this._reflectionDenoiseB = null;
    this._directDenoiseA = null;
    this._directDenoiseB = null;
    this._volumetricTexture = null;
    this._volumetricSmoothTexture = null;
    this._bloomTextureA = null;
    this._bloomTextureB = null;
    this._bloomTextureC = null;
    this._bloomTextureD = null;
    this._bloomUpsample2 = null;
    this._bloomUpsample1 = null;
    this._bloomUpsample0 = null;
    this._restirDiA = null;
    this._restirDiB = null;
    this._lightClusterBuffer = null;
    this._directStatsBuffer = null;
    this._directStatsSrv = 0;
    this._directStatsUav = 0;
    this._recordUav = 0;
    this._descriptorCache = new WeakMap();
  }

  _prepareMergedRayTracing(frame, staticTables, dynamicTables) {
    const meshletAssets = getMeshletAssets(frame);
    const asset = meshletAssets[0] ?? null;
    const dynamicUpdate = frame?.tableState?.tlasUpdate;
    const staticInstances = Array.isArray(asset?.tlasInstances)
      ? asset.tlasInstances
      : [];
    const staticMetaBytes = asset?.sceneTables?.rtInstanceMetaBytes;
    const dynamicMetaBytes = frame?.tableState?.rtInstanceMetaBytes;
    if (!asset || !dynamicTables || !dynamicUpdate ||
        !(staticMetaBytes instanceof Uint8Array) ||
        !(dynamicMetaBytes instanceof Uint8Array) ||
        !Array.isArray(dynamicUpdate.instances)) {
      return {
        meshletAsset: asset,
        meshletAssets,
        tlasSrv: staticTables?.tlasSrv ?? 0,
        rtInstanceMetaSrv: staticTables?.rtInstanceMetaSrv ?? 0,
        secondaryVertexSrv: 0,
        secondaryMaterialSrv: 0,
        secondaryInstanceSrv: 0,
        secondaryGlobalIndexSrv: 0,
        tlasInstanceCount:
          asset?.tlasInstances?.length ?? 0,
        staticTlasInstanceCount:
          asset?.tlasInstances?.length ?? 0,
        dynamicTlasMask02Count: 0,
        dynamicTlasMaskInvalidCount: 0,
        staticTlasMaskFFCount:
          asset?.tlasInstances?.filter(
            (instance) => (instance.mask & 0xFF) === 0xFF,
          ).length ?? 0,
        dynamicReceiverFlagCount: 0,
        mergedTlasHandle: 0,
        staticTlasHandle: Number(asset?.tlas?.handle || 0),
        tlasUpdate: null,
      };
    }

    const staticInstanceCount = Math.trunc(
      Number(asset.sceneTables?.instances?.length) || 0,
    );
    const dynamicInstanceCount = Math.max(
      0,
      Math.trunc(Number(frame.tableState?.instanceCount) || 0),
    );
    const combinedMetaBytes = new Uint8Array(
      (staticInstanceCount + dynamicInstanceCount) * 32,
    );
    combinedMetaBytes.set(
      staticMetaBytes.subarray(
        0,
        Math.min(staticMetaBytes.byteLength, staticInstanceCount * 32),
      ),
      0,
    );
    combinedMetaBytes.set(
      dynamicMetaBytes.subarray(
        0,
        Math.min(dynamicMetaBytes.byteLength, dynamicInstanceCount * 32),
      ),
      staticInstanceCount * 32,
    );
    for (let index = 0; index < dynamicInstanceCount; index++) {
      const flagsOffset = (staticInstanceCount + index) * 32 + 16;
      if (flagsOffset + 4 > combinedMetaBytes.byteLength) break;
      const view = new DataView(
        combinedMetaBytes.buffer,
        combinedMetaBytes.byteOffset,
      );
      view.setUint32(
        flagsOffset,
        (view.getUint32(flagsOffset, true) | 0x80000000) >>> 0,
        true,
      );
    }

    if (!this._mergedRtMetaBuffer ||
        this._mergedRtMetaCapacity < combinedMetaBytes.byteLength) {
      if (this._mergedRtMetaBuffer) this._gpu.destroy(this._mergedRtMetaBuffer);
      this._mergedRtMetaCapacity = Math.max(
        32,
        1 << Math.ceil(Math.log2(Math.max(1, combinedMetaBytes.byteLength))),
      );
      this._mergedRtMetaBuffer = this._gpu.createBuffer({
        size: this._mergedRtMetaCapacity,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: combinedMetaBytes,
      });
      this._mergedRtMetaSrv =
        this._gpu.getDescriptorIndex(this._mergedRtMetaBuffer, 'srv');
    } else {
      this._gpu.writeBuffer(this._mergedRtMetaBuffer, 0, combinedMetaBytes);
    }

    const combinedInstances = [
      ...staticInstances,
      ...dynamicUpdate.instances.map((instance, index) => ({
        ...instance,
        instanceId:
          staticInstanceCount + (instance.instanceId ?? index),
      })),
    ];
    const signature = combinedInstances.map((instance) =>
      `${instance.instanceId}:${instance.transform.join(',')}`,
    ).join('|');
    if (!this._mergedTlas) {
      this._mergedTlas = this._gpu.createTLAS({
        instances: combinedInstances,
      });
      this._mergedTlasSignature = signature;
    }
    if (!this._mergedTlas) {
      return {
        tlasSrv: staticTables?.tlasSrv ?? 0,
        rtInstanceMetaSrv: staticTables?.rtInstanceMetaSrv ?? 0,
        secondaryVertexSrv: 0,
        secondaryMaterialSrv: 0,
        secondaryInstanceSrv: 0,
        secondaryGlobalIndexSrv: 0,
        tlasInstanceCount: staticInstances.length,
        staticTlasInstanceCount: staticInstances.length,
        dynamicTlasMask02Count: 0,
        dynamicTlasMaskInvalidCount: 0,
        staticTlasMaskFFCount: staticInstances.filter(
          (instance) => (instance.mask & 0xFF) === 0xFF,
        ).length,
        dynamicReceiverFlagCount:
          frame?.tableState?.dynamicReceiverFlagCount ?? 0,
        mergedTlasHandle: 0,
        staticTlasHandle: Number(asset?.tlas?.handle || 0),
        tlasUpdate: null,
      };
    }
    const hasSkinningDispatches =
      (frame?.skinningDispatches?.length ?? 0) > 0;
    const tlasUpdate =
      this._mergedTlas &&
        (signature !== this._mergedTlasSignature || hasSkinningDispatches)
        ? {
            tlas: this._mergedTlas,
            instances: combinedInstances,
            signature,
          }
        : null;
    this._mergedTlasSignature = signature;

    return {
      meshletAsset: asset,
      meshletAssets,
      tlasSrv: this._mergedTlas
        ? this._gpu.getDescriptorIndex(this._mergedTlas, 'srv')
        : staticTables?.tlasSrv ?? 0,
      rtInstanceMetaSrv: this._mergedRtMetaSrv,
      secondaryVertexSrv: dynamicTables.vertexSrv,
      secondaryMaterialSrv: dynamicTables.materialSrv,
      secondaryInstanceSrv: dynamicTables.instanceSrv,
      secondaryGlobalIndexSrv: dynamicTables.globalIndexSrv,
      tlasInstanceCount: combinedInstances.length,
      staticTlasInstanceCount: staticInstances.length,
      dynamicTlasMask02Count:
        frame?.tableState?.dynamicTlasMask02Count ?? 0,
      dynamicTlasMaskInvalidCount:
        frame?.tableState?.dynamicTlasMaskInvalidCount ?? 0,
      staticTlasMaskFFCount: staticInstances.filter(
        (instance) => (instance.mask & 0xFF) === 0xFF,
      ).length,
      dynamicReceiverFlagCount:
        frame?.tableState?.dynamicReceiverFlagCount ?? 0,
      mergedTlasHandle: Number(this._mergedTlas?.handle || 0),
      staticTlasHandle: Number(asset?.tlas?.handle || 0),
      tlasUpdate,
    };
  }

  _activeTables(frame) {
    const meshletAssets = getMeshletAssets(frame);
    const asset = meshletAssets[0] ?? null;
    if (asset?.meshPack && asset?.sceneTables && asset?.materialTable) {
      return {
        meshletAsset: asset,
        meshletAssets,
        vertexSrv: asset.meshPack.srv.vertex,
        meshletDescSrv: asset.meshPack.srv.meshletDesc,
        meshletVertexSrv: asset.meshPack.srv.meshletVertex,
        meshletTriSrv: asset.meshPack.srv.meshletTri,
        materialSrv: asset.materialTable.srv,
        instanceSrv: asset.sceneTables.instanceSrv,
        drawTableSrv: asset.sceneTables.drawTableSrv,
        lightSrv: asset.sceneTables.lightSrv,
        globalIndexSrv: asset.meshPack.srv.globalIndex,
        rtInstanceMetaSrv: asset.sceneTables.rtInstanceMetaSrv,
        tlasSrv: asset.tlas ? this._gpu.getDescriptorIndex(asset.tlas, 'srv') : 0,
        drawCount: asset.sceneTables.drawTable.length / 2,
        instanceCount: asset.sceneTables.instances.length,
        lightCount: asset.sceneTables.lightBytes.byteLength / 64,
      };
    }
    const tables = frame.tableState;
    if (!tables) return null;
    return {
      meshletAsset: asset,
      meshletAssets,
      vertexSrv: tables.vertexSrv,
      previousVertexSrv: tables.previousVertexSrv ?? tables.vertexSrv,
      deformedVertexOffsetSrv: tables.deformedVertexOffsetSrv ?? 0,
      meshletDescSrv: tables.meshletDescSrv,
      meshletVertexSrv: tables.meshletVertexSrv,
      meshletTriSrv: tables.meshletTriSrv,
      materialSrv: tables.materialSrv,
      materialExtSrv: tables.materialExtSrv ?? 0,
      localClipPlanesSrv: tables.localClipPlanesSrv ?? 0,
      vertexColorSrv: tables.vertexColorSrv ?? 0,
      instanceColorSrv: tables.instanceColorSrv ?? 0,
      instanceSrv: tables.instanceSrv,
      drawTableSrv: tables.drawTableSrv,
      geometryLodSrv: tables.geometryLodSrv ?? 0,
      useTwoPassGpuCull: tables.useTwoPassGpuCull === true,
      lightSrv: tables.lightSrv,
      globalIndexSrv: tables.globalIndexSrv ?? 0,
      rtInstanceMetaSrv: tables.rtInstanceMetaSrv ?? 0,
      tlasSrv: tables.tlasSrv ?? 0,
      drawCount: tables.drawCount,
      instanceCount: tables.instanceCount,
      lightCount: tables.lightCount,
      particleAlphaSrv: tables.particleAlphaSrv ?? 0,
      particleAdditiveSrv: tables.particleAdditiveSrv ?? 0,
      alphaParticleCount: tables.alphaParticleCount ?? 0,
      additiveParticleCount: tables.additiveParticleCount ?? 0,
      particleCount: tables.particleCount ?? 0,
      lineSrv: tables.lineSrv ?? 0,
      lineSegmentCount: tables.lineSegmentCount ?? 0,
      gpuParticleSystems: tables.gpuParticleSystems ?? [],
      gpuParticleSystemCount: tables.gpuParticleSystemCount ?? 0,
      gpuParticleCount: tables.gpuParticleCount ?? 0,
    };
  }

  _dynamicTables(frame) {
    const meshletAssets = getMeshletAssets(frame);
    const meshletAsset = meshletAssets[0] ?? null;
    if (!meshletAsset || !frame.tableState) return null;
    const tables = frame.tableState;
    if (!tables.drawCount || !tables.vertexSrv || !tables.materialSrv ||
        !tables.instanceSrv || !tables.drawTableSrv) {
      return null;
    }
    return {
      meshletAsset,
      meshletAssets,
      vertexSrv: tables.vertexSrv,
      previousVertexSrv: tables.previousVertexSrv ?? tables.vertexSrv,
      deformedVertexOffsetSrv: tables.deformedVertexOffsetSrv ?? 0,
      meshletDescSrv: tables.meshletDescSrv,
      meshletVertexSrv: tables.meshletVertexSrv,
      meshletTriSrv: tables.meshletTriSrv,
      materialSrv: tables.materialSrv,
      materialExtSrv: tables.materialExtSrv ?? 0,
      localClipPlanesSrv: tables.localClipPlanesSrv ?? 0,
      vertexColorSrv: tables.vertexColorSrv ?? 0,
      instanceColorSrv: tables.instanceColorSrv ?? 0,
      instanceSrv: tables.instanceSrv,
      drawTableSrv: tables.drawTableSrv,
      geometryLodSrv: tables.geometryLodSrv ?? 0,
      useTwoPassGpuCull: tables.useTwoPassGpuCull === true,
      lightSrv: tables.lightSrv,
      globalIndexSrv: tables.globalIndexSrv ?? 0,
      rtInstanceMetaSrv: tables.rtInstanceMetaSrv ?? 0,
      tlasSrv: tables.tlasSrv ?? 0,
      drawCount: tables.drawCount,
      instanceCount: tables.instanceCount,
      lightCount: tables.lightCount,
      transparentInstanceCount: tables.transparentInstanceCount ?? 0,
      surfaceDecalCount: tables.surfaceDecalCount ?? 0,
      wireframeInstanceCount: tables.wireframeInstanceCount ?? 0,
    };
  }

  _resolvePassViewState(
    target = null,
    surfaceWidth = null,
    surfaceHeight = null,
  ) {
    const width = Math.max(1, Math.trunc(Number(
      surfaceWidth ?? (target ? target.width : this._targetWidth),
    ) || 1));
    const height = Math.max(1, Math.trunc(Number(
      surfaceHeight ?? (target ? target.height : this._targetHeight),
    ) || 1));
    const ratioX = target
      ? 1
      : width / Math.max(1, this._outputWidth) *
        Math.max(0.1, Number(this._pixelRatio) || 1);
    const ratioY = target
      ? 1
      : height / Math.max(1, this._outputHeight) *
        Math.max(0.1, Number(this._pixelRatio) || 1);
    const project = (values, allowEmpty = false) => {
      const rect = readRectTuple(values, width, height);
      const x = Math.round(rect[0] * ratioX);
      const y = Math.round(rect[1] * ratioY);
      const w = Math.round(rect[2] * ratioX);
      const h = Math.round(rect[3] * ratioY);
      const left = Math.max(0, Math.min(width, Math.min(x, x + w)));
      const right = Math.max(0, Math.min(width, Math.max(x, x + w)));
      const bottom = Math.max(0, Math.min(height, Math.min(y, y + h)));
      const topY = Math.max(0, Math.min(height, Math.max(y, y + h)));
      const top = height - topY;
      const bottomD3d = height - bottom;
      const rectWidth = Math.max(0, right - left);
      const rectHeight = Math.max(0, bottomD3d - top);
      if (!allowEmpty && (rectWidth < 1 || rectHeight < 1)) {
        return { x: 0, y: 0, width: 1, height: 1 };
      }
      return { x: left, y: top, width: rectWidth, height: rectHeight };
    };
    const targetViewport = target?.viewport;
    const targetScissor = target?.scissor;
    const viewport = target
      ? project(targetViewport, false)
      : project(this._viewport);
    const scissor = target
      ? target.scissorTest === true
        ? project(targetScissor ?? targetViewport, true)
        : { ...viewport }
      : this._scissorTest === true
        ? project(this._scissor, true)
        : { ...viewport };
    const left = Math.max(viewport.x, scissor.x);
    const top = Math.max(viewport.y, scissor.y);
    const right = Math.min(
      viewport.x + viewport.width,
      scissor.x + scissor.width,
    );
    const bottom = Math.min(
      viewport.y + viewport.height,
      scissor.y + scissor.height,
    );
    const tileRect = [
      left,
      top,
      Math.max(1, right - left),
      Math.max(1, bottom - top),
    ];
    return { viewport, scissor, tileRect };
  }

  _passViewportScissorDescriptor(viewState = null) {
    const viewport = viewState?.viewport ?? this._currentViewportRect ?? {
      x: 0,
      y: 0,
      width: this._targetWidth,
      height: this._targetHeight,
    };
    const scissor = viewState?.scissor ?? this._currentScissorRect ?? viewport;
    return {
      x: viewport.x,
      y: viewport.y,
      width: viewport.width,
      height: viewport.height,
      minDepth: 0,
      maxDepth: 1,
      scissorLeft: scissor.x,
      scissorTop: scissor.y,
      scissorRight: scissor.x + scissor.width,
      scissorBottom: scissor.y + scissor.height,
    };
  }

  _captureTransientSlot() {
    const indirect = (buffer, srv, uav) => ({ buffer, srv, uav });
    return {
      frameUniformBuffer: this._frameUniformBuffer,
      frameSrv: this._frameSrv,
      args: [
        indirect(
          this._visibleArgsBuffer,
          this._visibleArgsSrv,
          this._visibleArgsUav,
        ),
        indirect(
          this._visibleDoubleArgsBuffer,
          this._visibleDoubleArgsSrv,
          this._visibleDoubleArgsUav,
        ),
        indirect(
          this._visibleTransparentArgsBuffer,
          this._visibleTransparentArgsSrv,
          this._visibleTransparentArgsUav,
        ),
        indirect(
          this._visibleDecalArgsBuffer,
          this._visibleDecalArgsSrv,
          this._visibleDecalArgsUav,
        ),
        indirect(
          this._visibleWireframeArgsBuffer,
          this._visibleWireframeArgsSrv,
          this._visibleWireframeArgsUav,
        ),
      ],
      indirectCountBuffer: this._indirectCountBuffer,
      dynamicFrameUniformBuffer: this._dynamicFrameUniformBuffer,
      dynamicFrameSrv: this._dynamicFrameSrv,
      dynamicArgs: [
        {
          buffer: this._dynamicVisibleArgsBuffer,
          srv: this._dynamicVisibleArgsSrv,
          uav: this._dynamicVisibleArgsUav,
        },
        {
          buffer: this._dynamicVisibleDoubleArgsBuffer,
          srv: this._dynamicVisibleDoubleArgsSrv,
          uav: this._dynamicVisibleDoubleArgsUav,
        },
        {
          buffer: this._dynamicVisibleTransparentArgsBuffer,
          srv: this._dynamicVisibleTransparentArgsSrv,
          uav: this._dynamicVisibleTransparentArgsUav,
        },
        {
          buffer: this._dynamicVisibleDecalArgsBuffer,
          srv: this._dynamicVisibleDecalArgsSrv,
          uav: this._dynamicVisibleDecalArgsUav,
        },
        {
          buffer: this._dynamicVisibleWireframeArgsBuffer,
          srv: this._dynamicVisibleWireframeArgsSrv,
          uav: this._dynamicVisibleWireframeArgsUav,
        },
      ],
    };
  }

  _createIndirectArgumentSet(capacity, label) {
    const create = (name) => {
      const buffer = this._gpu.createBuffer({
        size: 16 + capacity * 8,
        usage: CASIMIR_GPU_USAGE.STORAGE |
          CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT |
          CASIMIR_GPU_USAGE.COPY_DST,
        data: new Uint32Array([0, 1, 1, 0]),
      });
      return {
        buffer,
        srv: this._gpu.getDescriptorIndex(buffer, 'srv'),
        uav: this._gpu.getDescriptorIndex(buffer, 'uav'),
        name: `${label} ${name}`,
      };
    };
    return [
      create('opaque'),
      create('double-sided'),
      create('transparent'),
      create('decal'),
      create('wireframe'),
    ];
  }

  _ensurePassTransientSlot(passIndex, dynamic) {
    if (!this._baseTransientSlot) {
      this._baseTransientSlot = this._captureTransientSlot();
    }
    if (passIndex <= 0) return this._baseTransientSlot;
    let slot = this._passTransientSlots[passIndex];
    if (!slot) {
      const frameUniformBuffer = this._gpu.createBuffer({
        size: FRAME_UNIFORM_BYTES,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: new Uint8Array(FRAME_UNIFORM_BYTES),
      });
      const indirectCountBuffer = this._gpu.createBuffer({
        size: 4,
        usage: CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT |
          CASIMIR_GPU_USAGE.COPY_DST,
        data: new Uint32Array([1]),
      });
      slot = {
        frameUniformBuffer,
        frameSrv: this._gpu.getDescriptorIndex(
          frameUniformBuffer,
          'srv',
        ),
        args: this._createIndirectArgumentSet(
          this._visibleArgsCapacity,
          `pass ${passIndex}`,
        ),
        indirectCountBuffer,
        dynamicFrameUniformBuffer: null,
        dynamicFrameSrv: 0,
        dynamicArgs: null,
      };
      this._passTransientSlots[passIndex] = slot;
    }
    if (dynamic && !slot.dynamicArgs) {
      const dynamicFrameUniformBuffer = this._gpu.createBuffer({
        size: FRAME_UNIFORM_BYTES,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: new Uint8Array(FRAME_UNIFORM_BYTES),
      });
      slot.dynamicFrameUniformBuffer = dynamicFrameUniformBuffer;
      slot.dynamicFrameSrv =
        this._gpu.getDescriptorIndex(dynamicFrameUniformBuffer, 'srv');
      slot.dynamicArgs = this._createIndirectArgumentSet(
        this._dynamicVisibleArgsCapacity || 65_535,
        `pass ${passIndex} dynamic`,
      );
    }
    return slot;
  }

  _activateTransientSlot(slot) {
    if (!slot) return;
    this._activeTransientSlot = slot;
    this._frameUniformBuffer = slot.frameUniformBuffer;
    this._frameSrv = slot.frameSrv;
    this._visibleArgsBuffer = slot.args[0].buffer;
    this._visibleArgsSrv = slot.args[0].srv;
    this._visibleArgsUav = slot.args[0].uav;
    this._visibleDoubleArgsBuffer = slot.args[1].buffer;
    this._visibleDoubleArgsSrv = slot.args[1].srv;
    this._visibleDoubleArgsUav = slot.args[1].uav;
    this._visibleTransparentArgsBuffer = slot.args[2].buffer;
    this._visibleTransparentArgsSrv = slot.args[2].srv;
    this._visibleTransparentArgsUav = slot.args[2].uav;
    this._visibleDecalArgsBuffer = slot.args[3].buffer;
    this._visibleDecalArgsSrv = slot.args[3].srv;
    this._visibleDecalArgsUav = slot.args[3].uav;
    this._visibleWireframeArgsBuffer = slot.args[4].buffer;
    this._visibleWireframeArgsSrv = slot.args[4].srv;
    this._visibleWireframeArgsUav = slot.args[4].uav;
    this._indirectCountBuffer = slot.indirectCountBuffer;
    const dynamicArgs = slot.dynamicArgs ??
      this._baseTransientSlot?.dynamicArgs;
    const dynamicFrame = slot.dynamicArgs
      ? slot
      : this._baseTransientSlot;
    if (dynamicFrame) {
      this._dynamicFrameUniformBuffer =
        dynamicFrame.dynamicFrameUniformBuffer;
      this._dynamicFrameSrv = dynamicFrame.dynamicFrameSrv;
    }
    if (dynamicArgs) {
      this._dynamicVisibleArgsBuffer = dynamicArgs[0].buffer;
      this._dynamicVisibleArgsSrv = dynamicArgs[0].srv;
      this._dynamicVisibleArgsUav = dynamicArgs[0].uav;
      this._dynamicVisibleDoubleArgsBuffer = dynamicArgs[1].buffer;
      this._dynamicVisibleDoubleArgsSrv = dynamicArgs[1].srv;
      this._dynamicVisibleDoubleArgsUav = dynamicArgs[1].uav;
      this._dynamicVisibleTransparentArgsBuffer = dynamicArgs[2].buffer;
      this._dynamicVisibleTransparentArgsSrv = dynamicArgs[2].srv;
      this._dynamicVisibleTransparentArgsUav = dynamicArgs[2].uav;
      this._dynamicVisibleDecalArgsBuffer = dynamicArgs[3].buffer;
      this._dynamicVisibleDecalArgsSrv = dynamicArgs[3].srv;
      this._dynamicVisibleDecalArgsUav = dynamicArgs[3].uav;
      this._dynamicVisibleWireframeArgsBuffer = dynamicArgs[4].buffer;
      this._dynamicVisibleWireframeArgsSrv = dynamicArgs[4].srv;
      this._dynamicVisibleWireframeArgsUav = dynamicArgs[4].uav;
    }
  }

  _ensureVisibleArgsCapacity(drawCount) {
    const requested = Math.min(
      MAX_VISIBLE_ARGS_CAPACITY,
      Math.max(1, Number(drawCount) || 1),
    );
    if (requested <= this._visibleArgsCapacity) return;
    const capacity = Math.min(
      MAX_VISIBLE_ARGS_CAPACITY,
      Math.max(
        65_535,
        1 << Math.ceil(Math.log2(requested)),
      ),
    );
    const slots = [
      this._baseTransientSlot,
      ...this._passTransientSlots,
    ].filter((slot) => slot && Array.isArray(slot.args));
    const retired = new Set();
    for (const slot of slots) {
      for (const entry of slot.args) {
        const buffer = entry?.buffer;
        const key = buffer?.handle ?? buffer;
        if (!buffer || (key != null && retired.has(key))) continue;
        if (key != null) retired.add(key);
        this._gpu.destroy(buffer);
      }
    }
    this._visibleArgsCapacity = capacity;
    for (const slot of slots) {
      slot.args = this._createIndirectArgumentSet(
        capacity,
        slot === this._baseTransientSlot ? 'visible' : 'pass',
      );
    }
    this._activateTransientSlot(
      this._activeTransientSlot ?? this._baseTransientSlot,
    );
  }

  _ensureDynamicVisibleArgsCapacity(drawCount) {
    const requested = Math.min(
      MAX_VISIBLE_ARGS_CAPACITY,
      Math.max(1, Number(drawCount) || 1),
    );
    if (requested <= (this._dynamicVisibleArgsCapacity || 0)) return;
    const capacity = Math.min(
      MAX_VISIBLE_ARGS_CAPACITY,
      Math.max(
        65_535,
        1 << Math.ceil(Math.log2(requested)),
      ),
    );
    const slots = [
      this._baseTransientSlot,
      ...this._passTransientSlots,
    ].filter((slot) => slot && Array.isArray(slot.dynamicArgs));
    const retired = new Set();
    for (const slot of slots) {
      for (const entry of slot.dynamicArgs) {
        const buffer = entry?.buffer;
        const key = buffer?.handle ?? buffer;
        if (!buffer || (key != null && retired.has(key))) continue;
        if (key != null) retired.add(key);
        this._gpu.destroy(buffer);
      }
    }
    this._dynamicVisibleArgsCapacity = capacity;
    for (const slot of slots) {
      slot.dynamicArgs = this._createIndirectArgumentSet(
        capacity,
        slot === this._baseTransientSlot ? 'visible dynamic' : 'pass dynamic',
      );
    }
    this._activateTransientSlot(
      this._activeTransientSlot ?? this._baseTransientSlot,
    );
  }

  _descriptorIndex(resource, view) {
    if (!resource) return 0;
    let views = this._descriptorCache.get(resource);
    if (!views) {
      views = Object.create(null);
      this._descriptorCache.set(resource, views);
    }
    if (!Number.isFinite(views[view])) {
      views[view] = Number(this._gpu.getDescriptorIndex(resource, view)) || 0;
    }
    return views[view];
  }

  _buildFrameUniform(frame, tables, mergedRayTracing = null, sizeOverride = null) {
    const camera = frame.cameraState;
    const targetWidth = Math.max(
      1,
      Math.trunc(Number(sizeOverride?.targetWidth) || this._targetWidth),
    );
    const targetHeight = Math.max(
      1,
      Math.trunc(Number(sizeOverride?.targetHeight) || this._targetHeight),
    );
    const outputWidth = Math.max(
      1,
      Math.trunc(Number(sizeOverride?.outputWidth) || this._outputWidth),
    );
    const outputHeight = Math.max(
      1,
      Math.trunc(Number(sizeOverride?.outputHeight) || this._outputHeight),
    );
    const data = new ArrayBuffer(FRAME_UNIFORM_BYTES);
    const view = new DataView(data);
    const writeFloatArray = (values, offset) => {
      for (let index = 0; index < values.length; index++) {
        view.setFloat32(offset + index * 4, Number(values[index]) || 0, true);
      }
    };
    writeFloatArray(camera.viewProj, FRAME_OFFSET.viewProj);
    writeFloatArray(camera.invViewProj, FRAME_OFFSET.invViewProj);
    writeFloatArray(camera.prevViewProj, FRAME_OFFSET.prevViewProj);
    writeFloatArray(camera.unjitteredViewProj, FRAME_OFFSET.unjitteredViewProj);
    writeFloatArray(
      camera.invUnjitteredViewProj,
      FRAME_OFFSET.invUnjitteredViewProj,
    );
    writeFloatArray(
      camera.prevUnjitteredViewProj,
      FRAME_OFFSET.prevUnjitteredViewProj,
    );
    writeFloatArray(camera.cameraPos, FRAME_OFFSET.cameraPos);
    // Legacy jitter slots remain zeroed; pixel-space jitter is consumed from
    // the explicit jitterPx field below.
    writeFloatArray([0, 0], FRAME_OFFSET.jitterCurr);
    writeFloatArray([0, 0], FRAME_OFFSET.jitterPrev);
    writeFloatArray(camera.jitterPx, FRAME_OFFSET.jitterPx);
    writeFloatArray(
      camera.standardGlProjMatrix,
      FRAME_OFFSET.standardGlProjMatrix,
    );
    writeFloatArray(
      camera.prevStandardGlProjMatrix,
      FRAME_OFFSET.prevStandardGlProjMatrix,
    );
    view.setUint32(FRAME_OFFSET.screenSize, targetWidth, true);
    view.setUint32(FRAME_OFFSET.screenSize + 4, targetHeight, true);
    view.setUint32(FRAME_OFFSET.outputSize, outputWidth, true);
    view.setUint32(FRAME_OFFSET.outputSize + 4, outputHeight, true);
    view.setUint32(FRAME_OFFSET.volumeSize, this._volumeWidth ?? 0, true);
    view.setUint32(FRAME_OFFSET.volumeSize + 4, this._volumeHeight ?? 0, true);
    view.setUint32(
      FRAME_OFFSET.sourceSize,
      this._useUpscalerThisFrame ? outputWidth : targetWidth,
      true,
    );
    view.setUint32(
      FRAME_OFFSET.sourceSize + 4,
      this._useUpscalerThisFrame ? outputHeight : targetHeight,
      true,
    );
    writeFloatArray(
      [1 / targetWidth, 1 / targetHeight],
      FRAME_OFFSET.invScreenSize,
    );
    view.setUint32(
      FRAME_OFFSET.lightCount,
      tables.lightCount,
      true,
    );
    view.setUint32(FRAME_OFFSET.instanceCount, tables.instanceCount, true);
    view.setUint32(FRAME_OFFSET.meshletInstanceCount, tables.drawCount, true);
    view.setUint32(FRAME_OFFSET.renderMode, RENDER_MODES[this._renderMode], true);
    view.setUint32(FRAME_OFFSET.debugView, DEBUG_VIEWS[this._debugView], true);
    view.setFloat32(
      FRAME_OFFSET.exposure,
      this._exposure * this._toneMappingExposure,
      true,
    );
    view.setFloat32(FRAME_OFFSET.lightIntensityScale, this._lightIntensityScale, true);
    view.setFloat32(FRAME_OFFSET.ambientFill, this._ambientFill, true);
    view.setUint32(
      FRAME_OFFSET.tlasSrv,
      mergedRayTracing?.tlasSrv || tables.tlasSrv,
      true,
    );
    view.setUint32(FRAME_OFFSET.staticTlasSrv, tables.tlasSrv || 0, true);
    view.setUint32(FRAME_OFFSET.vertexSrv, tables.vertexSrv, true);
    view.setUint32(
      FRAME_OFFSET.previousVertexSrv,
      tables.previousVertexSrv ?? tables.vertexSrv,
      true,
    );
    view.setUint32(
      FRAME_OFFSET.deformedVertexOffsetSrv,
      tables.deformedVertexOffsetSrv ?? 0,
      true,
    );
    view.setUint32(FRAME_OFFSET.meshletDescSrv, tables.meshletDescSrv, true);
    view.setUint32(FRAME_OFFSET.meshletVertexSrv, tables.meshletVertexSrv, true);
    view.setUint32(FRAME_OFFSET.meshletTriSrv, tables.meshletTriSrv, true);
    view.setUint32(FRAME_OFFSET.materialSrv, tables.materialSrv, true);
    view.setUint32(
      FRAME_OFFSET.materialExtSrv,
      tables.materialExtSrv ?? 0,
      true,
    );
    view.setUint32(
      FRAME_OFFSET.localClipPlanesSrv,
      tables.localClipPlanesSrv ?? 0,
      true,
    );
    view.setUint32(
      FRAME_OFFSET.vertexColorSrv,
      tables.vertexColorSrv ?? 0,
      true,
    );
    view.setUint32(FRAME_OFFSET.instanceSrv, tables.instanceSrv, true);
    view.setUint32(
      FRAME_OFFSET.instanceColorSrv,
      tables.instanceColorSrv ?? 0,
      true,
    );
    view.setUint32(FRAME_OFFSET.meshletDrawTableSrv, tables.drawTableSrv, true);
    view.setUint32(FRAME_OFFSET.lightSrv, tables.lightSrv, true);
    view.setUint32(FRAME_OFFSET.rt0Srv, this._descriptorIndex(this._rt0, 'srv'), true);
    view.setUint32(FRAME_OFFSET.rt1Srv, this._descriptorIndex(this._rt1, 'srv'), true);
    view.setUint32(FRAME_OFFSET.rt2Srv, this._descriptorIndex(this._rt2, 'srv'), true);
    view.setUint32(FRAME_OFFSET.rt3Srv, this._descriptorIndex(this._rt3, 'srv'), true);
    const activeDepth = frame?.hasStencilMaterials === true &&
        this._depthStencil
      ? this._depthStencil
      : this._depth;
    view.setUint32(
      FRAME_OFFSET.depthSrv,
      this._descriptorIndex(activeDepth, 'srv'),
      true,
    );
    view.setUint32(
      FRAME_OFFSET.presentFlipY,
      ((this._presentationBackend === 'webgl2' ? 1 : 0) |
        (Math.max(0, Math.min(65535, Math.trunc(
          tables.volumetricLightCount ?? tables.lightCount ?? 0,
        ))) << 16)) >>> 0,
      true,
    );
    view.setUint32(
      FRAME_OFFSET.lightingSrv,
      this._descriptorIndex(
        this._useUpscalerThisFrame ? this._dlssColorOut : this._compositeOut,
        'srv',
      ),
      true,
    );
    view.setUint32(
      FRAME_OFFSET.directLightingSrv,
      this._descriptorIndex(this._lightingOut, 'srv'),
      true,
    );
    view.setUint32(
      FRAME_OFFSET.lightClusterSrv,
      Number(frame?.lightCount || 0) > 8
        ? this._lightClusterSrv
        : 0,
      true,
    );
    view.setUint32(
      FRAME_OFFSET.rtInstanceMetaSrv,
      mergedRayTracing?.rtInstanceMetaSrv || tables.rtInstanceMetaSrv || 0,
      true,
    );
    view.setUint32(FRAME_OFFSET.globalIndexSrv, tables.globalIndexSrv ?? 0, true);
    view.setUint32(
      FRAME_OFFSET.secondaryVertexSrv,
      mergedRayTracing?.secondaryVertexSrv ?? 0,
      true,
    );
    view.setUint32(
      FRAME_OFFSET.secondaryMaterialSrv,
      mergedRayTracing?.secondaryMaterialSrv ?? 0,
      true,
    );
    view.setUint32(
      FRAME_OFFSET.secondaryInstanceSrv,
      mergedRayTracing?.secondaryInstanceSrv ?? 0,
      true,
    );
    view.setUint32(
      FRAME_OFFSET.secondaryGlobalIndexSrv,
      mergedRayTracing?.secondaryGlobalIndexSrv ?? 0,
      true,
    );
    const useASecondary = (this._historyParity & 1) === 0;
    const diCurrentBuffer = useASecondary ? this._restirDiA : this._restirDiB;
    const diPreviousBuffer = useASecondary ? this._restirDiB : this._restirDiA;
    const diCurrentSrv = useASecondary ? this._restirDiASrv : this._restirDiBSrv;
    const diPreviousSrv = useASecondary ? this._restirDiBSrv : this._restirDiASrv;
    const diCurrentUav = useASecondary ? this._restirDiAUav : this._restirDiBUav;
    const giCurrent = useASecondary ? this._giHistoryA : this._giHistoryB;
    const giPrevious = useASecondary ? this._giHistoryB : this._giHistoryA;
    const reflectionCurrent =
      useASecondary ? this._reflectionHistoryA : this._reflectionHistoryB;
    const reflectionPrevious =
      useASecondary ? this._reflectionHistoryB : this._reflectionHistoryA;
    const directCurrent =
      useASecondary ? this._directHistoryA : this._directHistoryB;
    const directPrevious =
      useASecondary ? this._directHistoryB : this._directHistoryA;
    this._denoiseGiSource = giCurrent;
    this._denoiseReflectionSource = reflectionCurrent;
    this._denoiseDirectSource = directCurrent;
    view.setUint32(FRAME_OFFSET.restirDiPrevSrv, diPreviousSrv, true);
    view.setUint32(FRAME_OFFSET.restirDiCurrUav, diCurrentUav, true);
    view.setUint32(
      FRAME_OFFSET.giHistorySrv,
      this._descriptorIndex(giPrevious, 'srv'),
      true,
    );
    view.setUint32(
      FRAME_OFFSET.giHistoryUav,
      this._descriptorIndex(giCurrent, 'uav'),
      true,
    );
    view.setUint32(
      FRAME_OFFSET.reflectionHistorySrv,
      this._descriptorIndex(reflectionPrevious, 'srv'),
      true,
    );
    view.setUint32(
      FRAME_OFFSET.reflectionHistoryUav,
      this._descriptorIndex(reflectionCurrent, 'uav'),
      true,
    );
    view.setUint32(
      FRAME_OFFSET.directHistorySrv,
      this._descriptorIndex(directPrevious, 'srv'),
      true,
    );
    view.setUint32(
      FRAME_OFFSET.directHistoryUav,
      this._descriptorIndex(directCurrent, 'uav'),
      true,
    );
    view.setUint32(
      FRAME_OFFSET.volumetricSrv,
      this._descriptorIndex(this._volumetricSmoothTexture, 'srv'),
      true,
    );
    view.setUint32(
      FRAME_OFFSET.bloomSrv,
      this._descriptorIndex(this._bloomUpsample0, 'srv'),
      true,
    );
    view.setUint32(FRAME_OFFSET.bloomSize, this._bloomWidth, true);
    view.setUint32(FRAME_OFFSET.bloomSize + 4, this._bloomHeight, true);
    writeFloatArray([
      this._postProcess.bloomThreshold,
      this._bloomActiveThisFrame
        ? this._postProcess.bloomStrength
        : 0,
      this._postProcess.bloomLevels,
      this._postProcess.vignette,
    ], FRAME_OFFSET.postParams);
    view.setFloat32(FRAME_OFFSET.bloomKnee, this._bloom.knee, true);
    view.setFloat32(FRAME_OFFSET.bloomRadius, this._bloom.radius, true);
    view.setUint32(
      FRAME_OFFSET.bloomFlags,
      this._bloomActiveThisFrame ? 1 : 0,
      true,
    );
    view.setFloat32(FRAME_OFFSET.exposureEv100, this._exposureEv100, true);
    writeFloatArray(this._colorGrading.lift, FRAME_OFFSET.gradingLift);
    writeFloatArray(
      this._colorGrading.shadowTint,
      FRAME_OFFSET.gradingShadowTint,
    );
    writeFloatArray(this._colorGrading.gamma, FRAME_OFFSET.gradingGamma);
    writeFloatArray(this._colorGrading.gain, FRAME_OFFSET.gradingGain);
    writeFloatArray([
      this._colorGrading.saturation,
      this._colorGrading.contrast,
      this._postProcess.filmGrain,
      this._atmosphere.godRayStrength,
    ], FRAME_OFFSET.gradingParams);
    writeFloatArray([
      this._atmosphere.hazeDensity,
      this._atmosphere.hazeHeightFalloff,
      this._atmosphere.hazeDistanceFalloff,
      this._atmosphere.godRaySteps,
    ], FRAME_OFFSET.atmosphereParams);
    const environment = frame.environment ?? {};
    const ambientColor = environment.ambientColor ?? [0, 0, 0];
    const hemiSkyColor = environment.hemiSkyColor ?? [0, 0, 0];
    const hemiGroundColor = environment.hemiGroundColor ?? [0, 0, 0];
    writeFloatArray(ambientColor, FRAME_OFFSET.ambientColor);
    writeFloatArray(hemiSkyColor, FRAME_OFFSET.hemiSkyColor);
    writeFloatArray(hemiGroundColor, FRAME_OFFSET.hemiGroundColor);
    view.setFloat32(
      FRAME_OFFSET.hemiIntensity,
      Math.max(0, Number(environment.hemiIntensity) || 0),
      true,
    );
    const backgroundColor =
      environment.backgroundColor ?? this._clearColor;
    writeFloatArray(backgroundColor, FRAME_OFFSET.backgroundColor);
    const sky = environment.sky;
    if (sky) {
      writeFloatArray([
        ...(sky.sunPosition ?? [0, 1, 0]),
        Number(sky.turbidity) || 0,
      ], FRAME_OFFSET.skySunTurbidity);
      writeFloatArray([
        Number(sky.rayleigh) || 0,
        0,
        0,
        Number(sky.mieCoefficient) || 0,
      ], FRAME_OFFSET.skyRayleighMie);
      writeFloatArray([
        ...(sky.up ?? [0, 1, 0]),
        Number.isFinite(Number(sky.mieDirectionalG))
          ? Number(sky.mieDirectionalG)
          : 0.8,
      ], FRAME_OFFSET.skyUpDirectional);
      writeFloatArray([
        ...(sky.mieColor ?? [0.451084, 0.681483, 1]),
        sky.showSunDisc === false ? 0 : 1,
      ], FRAME_OFFSET.skyMieColorShowSun);
      writeFloatArray([
        ...(sky.mieAlbedo ?? [1, 1, 1]),
        Math.max(0, Number(sky.absorptionScale) || 0),
      ], FRAME_OFFSET.skyMieAlbedoAbsorptionScale);
      writeFloatArray(
        sky.absorptionColor ?? [0.3125, 1, 0.04375],
        FRAME_OFFSET.skyAbsorptionColor,
      );
    }
    const sceneFog = !this._atmosphereCustomized &&
      environment.fog?.mode > 0
      ? environment.fog
      : null;
    let environmentFlags = 0;
    if (Number(environment.ambientLightCount) > 0) environmentFlags |= 1;
    if (Number(environment.hemisphereLightCount) > 0) environmentFlags |= 2;
    if (environment.backgroundConfigured ||
        environment.bgMapSrv ||
        environment.backgroundColor ||
        this._clearColorExplicit === true) {
      environmentFlags |= 4;
    }
    if (sceneFog) environmentFlags |= 8;
    if (environment.bgMapIsCube === true) environmentFlags |= 16;
    if (environment.envMapIsCube === true) environmentFlags |= 32;
    if (environment.bgMapCubeXFlip === true) environmentFlags |= 64;
    if (environment.envMapCubeXFlip === true) environmentFlags |= 128;
    if (environment.sky) environmentFlags |= 256;
    if (environment.backgroundIsColor === true) environmentFlags |= 512;
    view.setUint32(FRAME_OFFSET.environmentFlags, environmentFlags, true);
    view.setUint32(
      FRAME_OFFSET.envMapSrv,
      environment.envMapSrv ?? 0,
      true,
    );
    view.setUint32(
      FRAME_OFFSET.bgMapSrv,
      environment.bgMapSrv ?? 0,
      true,
    );
    view.setUint32(
      FRAME_OFFSET.environmentPmremTableSrv,
      environment.environmentPmremTableSrv ?? 0,
      true,
    );
    view.setUint32(
      FRAME_OFFSET.environmentPmremFlags,
      environment.environmentPmremFlags ?? 0,
      true,
    );
    view.setFloat32(
      FRAME_OFFSET.envIntensity,
      Math.max(0, Number(environment.envIntensity) || 1),
      true,
    );
    view.setFloat32(
      FRAME_OFFSET.bgIntensity,
      Math.max(0, Number(environment.bgIntensity) || 1),
      true,
    );
    view.setFloat32(
      FRAME_OFFSET.bgBlurriness,
      Math.min(1, Math.max(0, Number(environment.bgBlurriness) || 0)),
      true,
    );
    view.setUint32(
      FRAME_OFFSET.backgroundPmremTableSrv,
      Number(environment.backgroundPmremTableSrv) >>> 0,
      true,
    );
    let renderFlags = 0;
    if (this._toneMapping === 0) renderFlags |= 1;
    if (this._outputColorSpace === 'srgb-linear') renderFlags |= 2;
    if (this._alpha) renderFlags |= 4;
    if (this._scenePassTier === 'raster_light') renderFlags |= 8;
    if (this._enableVolumetric) renderFlags |= 16;
    if (this._bloomActiveThisFrame) renderFlags |= 32;
    if (this.localClippingEnabled === true ||
        Number(frame?.clippingGroupCount || 0) > 0) {
      renderFlags |= 64;
    }
    if (this._currentPassState?.effectiveClearColor === false &&
        this._lastScene?.background == null &&
        !environment.sky &&
        Number(environment.bgMapSrv || 0) === 0) {
      renderFlags |= RENDER_FLAG_PRESERVE_COLOR;
    }
    view.setUint32(FRAME_OFFSET.renderFlags, renderFlags, true);
    this._lastLocalClipDiag = {
      localClippingEnabled: this.localClippingEnabled === true,
      renderFlags,
      localClipPlanesSrv: tables.localClipPlanesSrv ?? 0,
      globalClipCount: Array.isArray(this.clippingPlanes)
        ? this.clippingPlanes.length
        : 0,
    };
    view.setUint32(FRAME_OFFSET.toneMapping, this._toneMapping, true);
    view.setUint32(
      FRAME_OFFSET.outputColorSpace,
      this._outputColorSpace === 'srgb-linear' ? 1 : 0,
      true,
    );
    view.setFloat32(
      FRAME_OFFSET.outputAlpha,
      Math.max(0, Math.min(1,
        this._recordingRenderTarget || this._alpha ? this._clearAlpha : 1)),
      true,
    );
    writeFloatArray(
      sceneFog?.color ?? [0, 0, 0],
      FRAME_OFFSET.fogColor,
    );
    writeFloatArray([
      Math.max(0, Number(sceneFog?.near) || 0),
      Math.max(0, Number(sceneFog?.far) || 0),
      Math.max(0, Number(sceneFog?.density) || 0),
      Math.max(0, Number(sceneFog?.mode) || 0),
    ], FRAME_OFFSET.fogParams);
    writeFloatArray([
      Math.max(1e-7, Number(camera.cameraNear) || 0.1),
      Math.max(1e-3, Number(camera.cameraFar) || 1000),
    ], FRAME_OFFSET.cameraNearFar);
    view.setFloat32(
      FRAME_OFFSET.historyWeight,
      this._useDlssRrThisFrame || Array.isArray(sizeOverride?.tileRect)
        ? 0.0
        : Math.min(1, this._historyConvergence / 16),
      true,
    );
    view.setUint32(FRAME_OFFSET.frameIndex, this._frameIndex >>> 0, true);
    const dust = this._atmosphere.dustMotes;
    const elapsedSeconds = this._simulationTimeSeconds ?? Math.max(
      0,
      ((globalThis.performance?.now?.() ?? Date.now()) -
        this._dustClockOriginMs) / 1000,
    );
    writeFloatArray([
      dust.enabled ? dust.intensity : 0,
      dust.density,
      dust.size,
      elapsedSeconds * dust.speed,
    ], FRAME_OFFSET.dustParams);
    const clippingPlanes = [
      ...(Array.isArray(this.clippingPlanes) ? this.clippingPlanes : []),
      ...(Array.isArray(environment.clippingPlanes)
        ? environment.clippingPlanes
        : []),
    ].slice(0, 6);
    view.setUint32(
      FRAME_OFFSET.clippingPlaneCount,
      clippingPlanes.length,
      true,
    );
    for (let index = 0; index < clippingPlanes.length; index++) {
      const plane = clippingPlanes[index];
      writeFloatArray([
        Number(plane?.normal?.x) || 0,
        Number(plane?.normal?.y) || 0,
        Number(plane?.normal?.z) || 0,
        Number(plane?.constant) || 0,
      ], FRAME_OFFSET.clippingPlanes + index * 16);
    }
    writeFloatArray(
      Array.isArray(sizeOverride?.tileRect)
        ? sizeOverride.tileRect
        : this._currentTileRect ??
          [0, 0, targetWidth, targetHeight],
      FRAME_OFFSET.tileRect,
    );
    const projY = Math.abs(Number(camera?.standardGlProjMatrix?.[5]) || 1);
    const isPerspective = Math.abs(Number(camera?.standardGlProjMatrix?.[15]) || 0) < 0.5;
    const lodScale = projY * targetHeight * 0.5;
    const lodThreshold = Math.max(
      1e-4,
      Number(this._sourceRenderer?.drawingPipeline?.lodThreshold) || 1.0,
    );
    view.setUint32(
      FRAME_OFFSET.geometryLodSrv,
      Number(tables.geometryLodSrv) >>> 0,
      true,
    );
    view.setFloat32(FRAME_OFFSET.lodScale, lodScale, true);
    view.setFloat32(FRAME_OFFSET.lodThreshold, lodThreshold, true);
    view.setUint32(FRAME_OFFSET.lodFlags, isPerspective ? 1 : 0, true);
    view.setUint32(FRAME_OFFSET.dfgLutSrv, this._dfgLutSrv || 0, true);
    view.setUint32(
      FRAME_OFFSET.layer2Flags,
      layer2Bits(this._layer2),
      true,
    );
    void diCurrentBuffer;
    void diPreviousBuffer;
    return {
      data,
      constants: new Uint32Array([
        this._frameSrv,
        this._visibleArgsUav,
        tables.drawCount >>> 0,
        this._visibleDoubleArgsUav,
        this._visibleTransparentArgsUav,
        this._visibleDecalArgsUav,
        this._enableSurfaceDecals ? 1 : 0,
        this._visibleWireframeArgsUav,
        this._visibleArgsCapacity >>> 0,
        0,
        0,
        0,
      ]),
    };
  }

  _writeFrameUniform(frame, tables, mergedRayTracing = null) {
    const encoded = this._buildFrameUniform(frame, tables, mergedRayTracing);
    this._gpu.writeBuffer(this._frameUniformBuffer, 0, encoded.data);
    return encoded.constants;
  }

  _writeDynamicFrameUniform(frame, tables, mergedRayTracing = null) {
    const encoded = this._buildFrameUniform(frame, tables, mergedRayTracing);
    this._gpu.writeBuffer(this._dynamicFrameUniformBuffer, 0, encoded.data);
    return new Uint32Array([
      this._dynamicFrameSrv,
      this._dynamicVisibleArgsUav,
      tables.drawCount >>> 0,
      this._dynamicVisibleDoubleArgsUav,
      this._dynamicVisibleTransparentArgsUav,
      this._dynamicVisibleDecalArgsUav,
      this._enableSurfaceDecals ? 1 : 0,
      this._dynamicVisibleWireframeArgsUav,
      (this._dynamicVisibleArgsCapacity || 65_535) >>> 0,
      0,
      0,
      0,
    ]);
  }

  _canUseNativeAsPipeline(tables) {
    if (!tables || Number(tables.geometryLodSrv || 0) === 0 ||
        Number(tables.instanceCount || 0) <= 0) {
      return false;
    }
    return [
      this._instanceCullAsPipeline,
      this._gbufferAsPipeline,
      this._gbufferAsPipelineDouble,
      this._transparentAsPipeline,
      this._decalAsPipeline,
      this._wireframeAsPipeline,
      this._overlayNoDepthAsPipeline,
    ].every((pipeline) => Number(pipeline?.handle || 0) !== 0);
  }

  _recordArrayCommands(cullingConstants, drawCount, frame, batches = null) {
    const arrayCameras = batches?.arrayCameras ?? [];
    if (arrayCameras.length === 0) return false;
    const staticAs = this._canUseNativeAsPipeline(batches?.tables);
    const dynamicAs = this._canUseNativeAsPipeline(batches?.dynamicTables);
    const staticPipeline = (legacy, amplification) =>
        staticAs ? amplification : legacy;
    const dynamicPipeline = (legacy, amplification) =>
        dynamicAs ? amplification : legacy;
    const binary = this._useBinaryFastPath;
    const encoder = binary ? null : this._gpu.createCommandEncoder();
    const dynamic = batches?.dynamic ?? null;
    if (!this._frameBatch?.active ||
        Number(this._currentPassState?.passIndex || 0) === 0) {
      this._writer.reset();
    }
    const list = binary ? this._writer : encoder;
    const dispatchArrayCull = (
      nativeAs,
      tableInfo,
      constants,
      count,
      visibleBuffers,
      visibleUavs,
      frameSrv,
      maxAsGroups,
    ) => {
      if (nativeAs) {
        const instanceCount = Number(tableInfo?.instanceCount) >>> 0;
        list.dispatchCompute({
          pipeline: this._instanceCullAsPipeline,
          constants: [
            frameSrv >>> 0,
            visibleUavs[0],
            instanceCount,
            visibleUavs[1],
            visibleUavs[2],
            visibleUavs[3],
            this._enableSurfaceDecals ? 1 : 0,
            visibleUavs[4],
            Number(maxAsGroups) >>> 0,
            0,
            0,
            0,
          ],
          workgroups: [Math.max(1, Math.ceil(instanceCount / 64)), 1, 1],
          uavs: visibleBuffers,
        });
        if (this._lastRecordedPassStats) {
          this._lastRecordedPassStats.asMeshletPipelineActive = true;
        }
        return;
      }
      if (count <= 0) return;
      list.dispatchCompute({
        pipeline: this._cullPipeline,
        constants,
        workgroups: [Math.max(1, Math.ceil(count / 64)), 1, 1],
        uavs: visibleBuffers,
      });
    };
    dispatchArrayCull(
      staticAs,
      batches?.tables,
      cullingConstants,
      drawCount,
      [
        this._visibleArgsBuffer,
        this._visibleDoubleArgsBuffer,
        this._visibleTransparentArgsBuffer,
        this._visibleDecalArgsBuffer,
        this._visibleWireframeArgsBuffer,
      ],
      [
        this._visibleArgsUav,
        this._visibleDoubleArgsUav,
        this._visibleTransparentArgsUav,
        this._visibleDecalArgsUav,
        this._visibleWireframeArgsUav,
      ],
      this._frameSrv,
      this._visibleArgsCapacity,
    );
    if (dynamic) {
      dispatchArrayCull(
        dynamicAs,
        batches?.dynamicTables,
        dynamic.constants,
        dynamic.drawCount,
        [
          this._dynamicVisibleArgsBuffer,
          this._dynamicVisibleDoubleArgsBuffer,
          this._dynamicVisibleTransparentArgsBuffer,
          this._dynamicVisibleDecalArgsBuffer,
          this._dynamicVisibleWireframeArgsBuffer,
        ],
        [
          this._dynamicVisibleArgsUav,
          this._dynamicVisibleDoubleArgsUav,
          this._dynamicVisibleTransparentArgsUav,
          this._dynamicVisibleDecalArgsUav,
          this._dynamicVisibleWireframeArgsUav,
        ],
        dynamic.frameSrv,
        this._dynamicVisibleArgsCapacity,
      );
    }
    list.beginRenderPass({
      colors: [{
        texture: this._arrayZeroTexture,
        loadOp: 'clear',
        clear: [0, 0, 0, 0],
      }],
    });
    list.endRenderPass();
    list.beginRenderPass({
      colors: [
        { texture: this._rt0, loadOp: 'clear', clear: [0, 0, 0, 0] },
        { texture: this._rt1, loadOp: 'clear', clear: [0, 0, 0, 0] },
        { texture: this._rt2, loadOp: 'clear', clear: [0, 0, 0, 0] },
        { texture: this._rt3, loadOp: 'clear', clear: [0, 0, 0, 0] },
      ],
      depth: { texture: this._depth, loadOp: 'clear', clear: 0 },
    });
    for (const camera of arrayCameras) {
      list.setViewportScissor(camera.viewport);
      list.executeIndirect({
        kind: 'mesh',
        pipeline: staticPipeline(
          this._gbufferPipeline,
          this._gbufferAsPipeline,
        ),
        argsBuffer: this._visibleArgsBuffer,
        maxCommandCount: 1,
        countBuffer: this._indirectCountBuffer,
        constants: [camera.frameSrv, this._visibleArgsSrv, drawCount, 0],
      });
      list.executeIndirect({
        kind: 'mesh',
        pipeline: staticPipeline(
          this._gbufferPipelineDouble,
          this._gbufferAsPipelineDouble,
        ),
        argsBuffer: this._visibleDoubleArgsBuffer,
        maxCommandCount: 1,
        countBuffer: this._indirectCountBuffer,
        constants: [camera.frameSrv, this._visibleDoubleArgsSrv, drawCount, 0],
      });
      if (dynamic) {
        list.executeIndirect({
          kind: 'mesh',
          pipeline: dynamicPipeline(
            this._gbufferPipeline,
            this._gbufferAsPipeline,
          ),
          argsBuffer: this._dynamicVisibleArgsBuffer,
          maxCommandCount: 1,
          countBuffer: this._indirectCountBuffer,
          constants: [
            dynamic.frameSrv,
            this._dynamicVisibleArgsSrv,
            dynamic.drawCount,
            0,
          ],
        });
        list.executeIndirect({
          kind: 'mesh',
          pipeline: dynamicPipeline(
            this._gbufferPipelineDouble,
            this._gbufferAsPipelineDouble,
          ),
          argsBuffer: this._dynamicVisibleDoubleArgsBuffer,
          maxCommandCount: 1,
          countBuffer: this._indirectCountBuffer,
          constants: [
            dynamic.frameSrv,
            this._dynamicVisibleDoubleArgsSrv,
            dynamic.drawCount,
            0,
          ],
        });
      }
    }
    list.endRenderPass();
    for (const camera of arrayCameras) {
      list.dispatchCompute({
        pipeline: this._lightingPipeline,
        workgroups: [
          Math.ceil(camera.viewport.width / 8),
          Math.ceil(camera.viewport.height / 8),
          1,
        ],
        constants: [camera.frameSrv, this._lightingUav, 0, 0],
        uavs: [this._lightingOut],
      });
      list.dispatchCompute({
        pipeline: this._compositePipeline,
        workgroups: [
          Math.ceil(camera.viewport.width / 8),
          Math.ceil(camera.viewport.height / 8),
          1,
        ],
        constants: [
          camera.frameSrv,
          this._compositeUav,
          this._arrayZeroSrv,
          this._arrayZeroSrv,
          this._arrayZeroSrv,
        ],
        uavs: [this._compositeOut],
      });
    }
    const needsOverlay = batches?.transparentDrawCount > 0 ||
      batches?.decalDrawCount > 0 ||
      batches?.wireframeDrawCount > 0;
    if (needsOverlay) {
      list.beginRenderPass({
        colors: [{ texture: this._compositeOut, loadOp: 'load' }],
        depth: { texture: this._depth, loadOp: 'load' },
      });
      for (const camera of arrayCameras) {
        list.setViewportScissor(camera.viewport);
        if (batches?.transparentDrawCount > 0) {
          list.executeIndirect({
            kind: 'mesh',
            pipeline: staticPipeline(
              this._transparentPipeline,
              this._transparentAsPipeline,
            ),
            argsBuffer: this._visibleTransparentArgsBuffer,
            maxCommandCount: 1,
            countBuffer: this._indirectCountBuffer,
            constants: [
              camera.frameSrv,
              this._visibleTransparentArgsSrv,
              drawCount,
              0,
            ],
          });
        }
        if (batches?.decalDrawCount > 0) {
          list.executeIndirect({
            kind: 'mesh',
            pipeline: staticPipeline(
              this._decalPipeline,
              this._decalAsPipeline,
            ),
            argsBuffer: this._visibleDecalArgsBuffer,
            maxCommandCount: 1,
            countBuffer: this._indirectCountBuffer,
            constants: [
              camera.frameSrv,
              this._visibleDecalArgsSrv,
              drawCount,
              0,
              0,
              0x3b23d70a,
            ],
          });
        }
        if (batches?.wireframeDrawCount > 0) {
          list.executeIndirect({
            kind: 'mesh',
            pipeline: staticPipeline(
              this._wireframePipeline,
              this._wireframeAsPipeline,
            ),
            argsBuffer: this._visibleWireframeArgsBuffer,
            maxCommandCount: 1,
            countBuffer: this._indirectCountBuffer,
            constants: [
              camera.frameSrv,
              this._visibleWireframeArgsSrv,
              drawCount,
              0,
              0,
              0x3b23d70a,
            ],
          });
        }
      }
      list.endRenderPass();
    }
    if (this._enablePostProcessing && !this._recordingRenderTarget) {
      list.dispatchCompute({
        pipeline: this._postOutputPipeline,
        workgroups: [
          Math.ceil(this._outputWidth / 8),
          Math.ceil(this._outputHeight / 8),
          1,
        ],
        constants: [this._frameSrv, this._recordUav, this._canvasUav],
        uavs: this._recordTarget
          ? [this._recordTarget, this._canvasTarget]
          : [this._canvasTarget],
      });
    }
    if (this._dryRunThisFrame && this._dryRunRequestId) {
      this._recordDryRunCounterReset(list);
      this._dryRunDispatchIssued = true;
      const source = this._canvasTarget;
      list.dispatchCompute({
        pipeline: this._dryRunPipeline,
        workgroups: [
          Math.ceil(this._outputWidth / 8),
          Math.ceil(this._outputHeight / 8),
          1,
        ],
        srvs: [source],
        uavs: [this._dryRunCounterBuffer],
        constants: [
          this._descriptorIndex(source, 'srv'),
          this._dryRunCounterUav,
          this._outputWidth,
          this._outputHeight,
        ],
      });
      const readback = {
        buffer: this._dryRunCounterBuffer,
        offsetBytes: 0,
        dataBytes: 16,
        requestId: this._dryRunRequestId,
      };
      if (binary) {
        this._writer.readbackBuffer(readback);
      } else {
        encoder.readbackBuffer(readback.buffer, readback);
      }
    }
    if (!this._recordNativeRenderTargetCopy(binary, encoder)) {
      list.compositeToCanvas({
        source: this._enablePostProcessing
          ? this._canvasTarget
          : this._compositeOut,
        mode: 'replace',
        opacity: 1,
      });
    }
    if (binary) {
      return this._gpu.submitBinaryCommands(
        this._writer.toUint8Array(),
        this._binarySubmissionActive(this._frameBatch),
      );
    }
    return encoder.submit(true);
  }

  _collectCustomShaderDraws(
    scene, camera, overrideMaterial = null, passOptions = {},
  ) {
    if ((!this._customShaderBridge && !this._nativeMaterialBridge) ||
        !scene?.traverse || !camera) return [];
    // SceneSyncBridge already updates the scene and camera immediately before
    // pass recording. Re-walking 2,500 custom meshes here doubled the hierarchy
    // traversal for no state change.
    const draws = [];
    const customRequests = [];
    const nativeContext = {
      time: Number(this._simTime ?? this._simulationTimeSeconds ?? 0),
      tlasSrv: this._mergedTlas
        ? Number(this._gpu?.getDescriptorIndex?.(this._mergedTlas, 'srv'))
        : 0,
      projectionMatrix: this._bridge?._lastFrame?.cameraState?.projMatrix,
    };
    const customNodeFields = [
      'colorNode', 'positionNode', 'normalNode', 'emissiveNode',
      'roughnessNode', 'metalnessNode', 'opacityNode', 'alphaTestNode',
      'outputNode', 'fragmentNode', 'vertexNode', 'backdropNode',
      'backdropAlphaNode',
    ];
    const flatCustomOnly = this._bridge?._customOnlyActive === true &&
      Array.isArray(this._bridge._flatSceneObjects);
    const skipAncestorVisibility = flatCustomOnly &&
      this._bridge._customOnlyAllVisible === true;
    const collectObject = (object) => {
      if (!object || object.visible === false ||
          (object.isMesh !== true && object.isPoints !== true &&
           object.isLine !== true)) return;
      // SceneSyncBridge owns the analytical sky. Treating Sky as custom GLSL
      // makes its stock Three.js includes race the native ready transition.
      if (isThreeSkyObject(object)) return;
      if (!skipAncestorVisibility) {
        for (let parent = object.parent; parent; parent = parent.parent) {
          if (parent.visible === false) return;
        }
      }
      const materials = overrideMaterial
        ? [overrideMaterial]
        : Array.isArray(object.material)
          ? object.material : [object.material];
      for (const material of materials) {
        if (!material || material.visible === false) continue;
        if (material.isCasimirHLSLMaterial === true ||
            material.isCasimirNodeMaterial === true) {
          const draw = this._nativeMaterialBridge?.beginDraw(
            material,
            object,
            camera,
            nativeContext,
          );
          if (draw?.indexOrVertexCount > 0) draws.push(draw);
          continue;
        }
        const onBefore = material.onBeforeCompile;
        const unwrappedOnBefore = onBefore?.__casimirOriginalOnBeforeCompile ?? onBefore;
        const protoOnBefore = material.constructor?.prototype?.onBeforeCompile;
        const customOnBefore = material.isNodeMaterial !== true &&
          typeof unwrappedOnBefore === 'function' &&
          unwrappedOnBefore !== protoOnBefore &&
          !/^\s*(?:function\s*\w*\s*\([^)]*\)|(?:\([^)]*\)|[A-Za-z_$]\w*)\s*=>)\s*\{\s*\}\s*$/.test(
            String(unwrappedOnBefore));
        const customNode = this._sourceRenderer?.isWebGPURenderer === true &&
          material.casimirMaterial == null &&
          uniformLocalEulerRotation(material) == null &&
          customNodeFields.some((name) => material[name] != null);
        const custom = material.isShaderMaterial === true ||
          material.isRawShaderMaterial === true ||
          customOnBefore || customNode;
        if (!custom) continue;
        if (this._customShaderBridge) {
          // A flat object/material pair avoids one temporary request object
          // per mesh in the 2,500-object pass path.
          customRequests.push(object, material);
        }
      }
    };
    if (flatCustomOnly) {
      const objects = this._bridge._flatSceneObjects;
      const count = Math.min(
        objects.length,
        Number(this._bridge._flatSceneObjectCount ?? objects.length),
      );
      for (let index = 0; index < count; index++) {
        collectObject(objects[index]);
      }
    } else {
      scene.traverse(collectObject);
    }
    if (customRequests.length > 0) {
      draws.push(...this._customShaderBridge.collectPassDraws(
        customRequests, camera, { ...passOptions, scene },
      ));
    }
    draws.sort((a, b) =>
      Number(a.transparent) - Number(b.transparent) ||
      Number(a.renderOrder || 0) - Number(b.renderOrder || 0));
    return draws;
  }

  _recordCustomForwardPass(commandList, draws, clearTargets = false) {
    if (!commandList || draws.length === 0) return;
    const activeDepthTexture = this._stencilPathActive && this._depthStencil
      ? this._depthStencil
      : this._depth;
    const colorWidth = Number(this._compositeOut?.width || 0);
    const colorHeight = Number(this._compositeOut?.height || 0);
    const depthWidth = Number(activeDepthTexture?.width || 0);
    const depthHeight = Number(activeDepthTexture?.height || 0);
    if (!this._compositeOut?.handle || !activeDepthTexture?.handle ||
        colorWidth <= 0 || colorHeight <= 0 ||
        colorWidth !== depthWidth || colorHeight !== depthHeight) {
      throw new Error(
        'custom forward pass attachment size mismatch: ' +
        `colorHandle=${Number(this._compositeOut?.handle || 0)} ` +
        `colorWxH=${colorWidth}x${colorHeight} vs ` +
        `depthHandle=${Number(activeDepthTexture?.handle || 0)} ` +
        `depthWxH=${depthWidth}x${depthHeight}`,
      );
    }
    commandList.beginRenderPass({
      colors: [{
        texture: this._compositeOut,
        loadOp: 'load',
      }],
      depth: {
        texture: activeDepthTexture,
        loadOp: clearTargets &&
            this._currentPassState?.effectiveClearDepth !== false
          ? 'clear'
          : 'load',
        clear: 0.0,
      },
    });
    commandList.setViewportScissor(
      this._passViewportScissorDescriptor(),
    );
    for (const draw of draws) commandList.drawIndexedCustom(draw);
    commandList.endRenderPass();
  }

  _recordOverlayCanvasComposite(commandList) {
    const tile = this._currentTileRect ??
      this._currentPassState?.tileRect ??
      [0, 0, this._outputWidth, this._outputHeight];
    const exposureBits = new Uint32Array(new Float32Array([
      Math.max(0.001, this._exposure * this._toneMappingExposure) *
        (2 ** (8.0 - this._exposureEv100)),
    ]).buffer)[0];
    const flags = (this._toneMapping === 0 ? 1 : 0) |
      (this._outputColorSpace === 'srgb-linear' ? 2 : 0) |
      (this._presentationBackend === 'webgl2' ? 128 : 0);
    commandList.dispatchCompute({
      pipeline: this._overlayCanvasCompositePipeline,
      workgroups: [
        Math.ceil(Math.max(1, tile[2]) / 8),
        Math.ceil(Math.max(1, tile[3]) / 8),
        1,
      ],
      constants: new Uint32Array([
        0,
        this._canvasUav,
        this._descriptorIndex(this._compositeOut, 'srv'),
        this._outputWidth,
        this._outputHeight,
        tile[0],
        tile[1],
        tile[2],
        tile[3],
        0,
        flags,
        this._toneMapping >>> 0,
        exposureBits,
      ]),
      srvs: [this._compositeOut].filter(Boolean),
      uavs: [this._canvasTarget],
    });
  }

  _isFullscreenCustomQuadPass(
    scene, camera, tables, customShaderDraws, hasOverlayWork, hasMeshWork,
  ) {
    return camera?.isOrthographicCamera === true &&
      hasMeshWork !== true &&
      hasOverlayWork !== true &&
      Array.isArray(customShaderDraws) &&
      customShaderDraws.length >= 1 &&
      customShaderDraws.length <= 4 &&
      scene?.isObject3D === true &&
      customShaderDraws.every((draw) =>
        draw?.material?.isShaderMaterial === true ||
        draw?.material?.isRawShaderMaterial === true);
  }

  _recordFullscreenCustomFastPass(command, draws, options = {}) {
    if (!command || !Array.isArray(draws) || draws.length === 0) return false;
    const renderTarget = this._recordingRenderTarget;
    const record = renderTarget
      ? this._nativeRenderTargets.get(renderTarget)
      : null;
    if (renderTarget && (!record?.fastColor?.handle || !record.gpuTexture)) {
      return false;
    }
    const fastColor = renderTarget
      ? record.fastColor
      : this._fastCanvasTarget;
    if (!fastColor?.handle) return false;
    const width = renderTarget ? record.width : this._outputWidth;
    const height = renderTarget ? record.height : this._outputHeight;
    const passView = this._resolvePassViewState(renderTarget, width, height);
    const needsDepth = draws.some((draw) =>
      draw?.depthFormat && draw.depthFormat !== 'none');
    const clear = options.clear === true;
    const batch = this._frameBatch;
    const vpScissor = this._passViewportScissorDescriptor(passView);
    const activeRect = passView.tileRect;
    const subRectActive =
      activeRect[0] !== 0 || activeRect[1] !== 0 ||
      activeRect[2] !== width || activeRect[3] !== height;
    const drawsUseBlendingOrPartialColor = draws.some((draw) =>
      Number(draw?.blendMode || 0) !== 0 ||
      draw?.material?.transparent === true ||
      draw?.material?.colorWrite === false);
    const preserveExisting =
      !clear || subRectActive || drawsUseBlendingOrPartialColor;
    const copyRect = subRectActive
      ? activeRect
      : [0, 0, 0, 0];
    const mappedRect = (flipY) => subRectActive
      ? [
          activeRect[0],
          flipY ? Math.max(0, height - activeRect[1] - activeRect[3])
            : activeRect[1],
          activeRect[2],
          activeRect[3],
        ]
      : [0, 0, 0, 0];
    const clearColor = [
      ...(this._clearColor || [0, 0, 0]),
      Number.isFinite(this._clearAlpha) ? this._clearAlpha : 1,
    ];
    const clearColorBits =
      new Uint32Array(new Float32Array(clearColor).buffer);
    const dispatchRectCopy = (source, sourceSrv, destination,
      destinationUav, destinationWidth, destinationHeight, flipY) => {
      command.dispatchCompute({
        pipeline: this._targetCopyPipeline,
        uavs: [destination],
        workgroups: [
          Math.ceil((copyRect[2] || width) / 8),
          Math.ceil((copyRect[3] || height) / 8),
          1,
        ],
        constants: new Uint32Array([
          this._descriptorIndex(source, 'srv') || sourceSrv,
          this._descriptorIndex(destination, 'uav') || destinationUav,
          destinationWidth,
          destinationHeight,
          width,
          height,
          flipY ? 1 : 0,
          0,
          copyRect[0],
          copyRect[1],
          copyRect[2],
          copyRect[3],
        ]),
      });
    };
    if (renderTarget && preserveExisting && record?.gpuTexture &&
        (record.authoritativeSurface === 'gpuTexture' ||
         record.fastColorSyncedVersion !== record.gpuTextureSyncedVersion)) {
      dispatchRectCopy(
        record.gpuTexture,
        record.srv,
        fastColor,
        this._descriptorIndex(fastColor, 'uav'),
        width,
        height,
        !record.isCube,
      );
    }
    if (!renderTarget && preserveExisting &&
        batch?.active === true && batch.canvasTargetCommitted === true) {
      const pendingCompositeFinalize = batch.pendingCompositeFinalize;
      batch.pendingCompositeFinalize = null;
      if (typeof pendingCompositeFinalize === 'function') {
        pendingCompositeFinalize();
      }
      if (batch.canvasTargetCommitted === true) {
        dispatchRectCopy(
          this._canvasTarget,
          this._descriptorIndex(this._canvasTarget, 'srv'),
          fastColor,
          this._descriptorIndex(fastColor, 'uav'),
          width,
          height,
          this._presentationBackend === 'webgl2',
        );
      }
    }
    if (clear && subRectActive) {
      command.dispatchCompute({
        pipeline: this._clearRectPipeline,
        uavs: [fastColor],
        workgroups: [
          Math.ceil(activeRect[2] / 8),
          Math.ceil(activeRect[3] / 8),
          1,
        ],
        constants: new Uint32Array([
          this._descriptorIndex(fastColor, 'uav'),
          0,
          activeRect[0],
          activeRect[1],
          activeRect[2],
          activeRect[3],
          width,
          height,
          clearColorBits[0],
          clearColorBits[1],
          clearColorBits[2],
          clearColorBits[3],
        ]),
      });
    }
    command.beginRenderPass({
      colors: [{
        texture: fastColor,
        loadOp: clear && !subRectActive ? 'clear' : 'load',
        clear: clearColor,
      }],
      ...(needsDepth && record?.workspace?.depth ? {
        depth: {
          texture: record.workspace.depth,
          loadOp: options.clearDepth === false ? 'load' : 'clear',
          clear: 0.0,
        },
      } : {}),
    });
    command.setViewportScissor(vpScissor);
    for (const draw of draws) command.drawIndexedCustom(draw);
    command.endRenderPass();

    if (renderTarget) {
      const flipY = !record.isCube;
      const outwardRect = mappedRect(flipY);
      command.dispatchCompute({
        pipeline: this._targetCopyPipeline,
        uavs: [record.gpuTexture],
        workgroups: [
          Math.ceil((outwardRect[2] || width) / 8),
          Math.ceil((outwardRect[3] || height) / 8),
          1,
        ],
        constants: new Uint32Array([
          this._descriptorIndex(fastColor, 'srv'),
          record.uav,
          width,
          height,
          width,
          height,
          flipY ? 1 : 0,
          record.isCube
            ? Math.max(0, Math.min(5, this._activeCubeFace))
            : 0,
          outwardRect[0],
          outwardRect[1],
          outwardRect[2],
          outwardRect[3],
        ]),
      });
      if (record.depthSrvTexture && needsDepth) {
        command.dispatchCompute({
          pipeline: this._depthTargetCopyPipeline,
          uavs: [record.depthSrvTexture],
          workgroups: [Math.ceil(width / 8), Math.ceil(height / 8), 1],
          constants: new Uint32Array([
            this._descriptorIndex(record.workspace.depth, 'srv'),
            record.depthUav,
            width,
            height,
            width,
            height,
            (flipY ? 1 : 0) | 2,
            0,
          ]),
        });
      }
      record.version++;
      record.fastColorSyncedVersion = record.version;
      record.gpuTextureSyncedVersion = record.version;
      record.authoritativeSurface = 'gpuTexture';
      if (!this._dryRunThisFrame) {
        renderTarget.__casimirD3d12RenderedVersion =
          Math.trunc(Number(renderTarget.__casimirD3d12RenderedVersion) || 0) + 1;
      }
      this._stats.nativeRenderTargetCopyCount =
        Number(this._stats.nativeRenderTargetCopyCount || 0) + 1;
      if (renderTarget.texture?.__casimirExternalColor) {
        renderTarget.texture.__casimirExternalColor.version = record.version;
        renderTarget.texture.version =
          (Number(renderTarget.texture.version) || 0) + 1;
      }
      if (renderTarget.depthTexture?.__casimirExternalColor) {
        renderTarget.depthTexture.__casimirExternalColor.version =
          record.version;
        renderTarget.depthTexture.version =
          (Number(renderTarget.depthTexture.version) || 0) + 1;
      }
    } else {
      const canvasFlipY = this._presentationBackend === 'webgl2';
      const outwardRect = mappedRect(canvasFlipY);
      command.dispatchCompute({
        pipeline: this._targetCopyPipeline,
        uavs: [this._canvasTarget],
        workgroups: [
          Math.ceil((outwardRect[2] || width) / 8),
          Math.ceil((outwardRect[3] || height) / 8),
          1,
        ],
        constants: new Uint32Array([
          this._descriptorIndex(fastColor, 'srv'),
          this._canvasUav,
          width,
          height,
          width,
          height,
          canvasFlipY ? 1 : 0,
          0,
          outwardRect[0],
          outwardRect[1],
          outwardRect[2],
          outwardRect[3],
        ]),
      });
      if (!this._dryRunThisFrame) {
        command.compositeToCanvas({
          source: this._canvasTarget,
          mode: 'replace',
          opacity: 1,
        });
      }
      if (batch?.active === true && this._useBinaryFastPath) {
        batch.pendingCompositeFinalize = null;
        batch.finalize = () => this._gpu.submitBinaryCommands(
          this._writer.toUint8Array(),
          true,
        );
      }
      if (batch?.active === true) {
        batch.canvasTargetCommitted = true;
        batch.touchedDefaultBackbuffer = true;
      }
    }
    if (this._dryRunThisFrame && this._dryRunRequestId) {
      this._recordDryRunCounterReset(command);
      this._dryRunDispatchIssued = true;
      const dryRunSource = renderTarget ? record.gpuTexture : this._canvasTarget;
      const descriptor = {
        pipeline: this._dryRunPipeline,
        workgroups: [
          Math.ceil(width / 8),
          Math.ceil(height / 8),
          1,
        ],
        srvs: [dryRunSource],
        uavs: [this._dryRunCounterBuffer],
        constants: [
          this._descriptorIndex(dryRunSource, 'srv'),
          this._dryRunCounterUav,
          width,
          height,
        ],
      };
      const readback = {
        buffer: this._dryRunCounterBuffer,
        offsetBytes: 0,
        dataBytes: 16,
        requestId: this._dryRunRequestId,
      };
      command.dispatchCompute(descriptor);
      if (command === this._writer) {
        this._writer.readbackBuffer(readback);
      } else {
        command.readbackBuffer(readback.buffer, readback);
      }
    }
    this._stats.fullscreenFastPassCount =
      Number(this._stats.fullscreenFastPassCount || 0) + 1;
    this._lastRecordedPassStats.fullscreenFastPass = {
      active: true,
      drawCount: draws.length,
      width,
      height,
      renderTarget: renderTarget != null,
    };
    return true;
  }

  _stencilPipelineKey(state) {
    return [
      'depth32float-stencil8',
      state.side === 1 ? 'front' : state.side === 2 ? 'none' : 'back',
      state.depthTest ? 1 : 0,
      state.depthWrite ? 1 : 0,
      state.colorWrite ? 1 : 0,
      state.stencilWrite ? 1 : 0,
      state.stencilFuncMask,
      state.stencilWriteMask,
      state.stencilFunc,
      state.stencilFailOp,
      state.stencilDepthFailOp,
      state.stencilPassOp,
      state.stencilRef,
    ].join(':');
  }

  _stencilPipeline(key, state) {
    const cached = this._stencilPsoCache.get(key);
    if (cached) return cached;
    const cullMode = state.side === 1
      ? 'front'
      : state.side === 2 ? 'none' : 'back';
    const pipeline = this._gpu.createMeshPipeline({
      meshShader: this._compileModules.mesh,
      pixelShader: this._compileModules.pbr,
      colorFormats: ['rgba16float', 'rgba16float', 'rgba16float', 'rgba16float'],
      depthFormat: 'depth32float-stencil8',
      blendMode: 'replace',
      cullMode,
      depthWrite: state.depthWrite,
      depthCompare: state.depthTest ? 'greater' : 'always',
      colorWrite: state.colorWrite,
      stencilEnable: state.stencilWrite,
      stencilReadMask: state.stencilFuncMask,
      stencilWriteMask: state.stencilWriteMask,
      stencilFunc: state.stencilFunc,
      stencilFailOp: state.stencilFailOp,
      stencilDepthFailOp: state.stencilDepthFailOp,
      stencilPassOp: state.stencilPassOp,
      stencilRef: state.stencilRef,
    });
    this._stencilPsoCache.set(key, pipeline);
    return pipeline;
  }

  _prepareStencilFrame(frame, passReentryState = null) {
    const active = frame?.hasStencilMaterials === true;
    this._stencilPathActive = active;
    this._stats.stencilPathActive = active;
    this._stencilBatches = [];
    if (!active) return;
    if (!this._depthStencil ||
        this._depthStencilWidth !== this._targetWidth ||
        this._depthStencilHeight !== this._targetHeight) {
      if (this._depthStencil?.handle) this._gpu.destroy(this._depthStencil);
      this._depthStencil = this._createTexture(
        this._targetWidth,
        this._targetHeight,
        'depth32float-stencil8',
        CASIMIR_TEXTURE_USAGE.SAMPLED |
          CASIMIR_TEXTURE_USAGE.DEPTH_STENCIL,
      );
      this._depthStencilWidth = this._targetWidth;
      this._depthStencilHeight = this._targetHeight;
    }
    const activeWorkspace =
      this._activeRenderWorkspace || this._baseRenderWorkspace;
    if (activeWorkspace) activeWorkspace.depthStencil = this._depthStencil;
    if (passReentryState?.resources) {
      passReentryState.resources.depthStencil = this._depthStencil;
    }
    const records = Array.isArray(frame?.stencilPassEntries)
      ? frame.stencilPassEntries
      : [];
    let totalPairs = 0;
    for (const record of records) {
      totalPairs += Math.max(0, Number(record?.meshletCount || 0) | 0);
    }
    const bytes = 16 + totalPairs * 8;
    const data = new Uint32Array(bytes / 4);
    data[0] = totalPairs >>> 0;
    data[1] = 1;
    data[2] = 1;
    data[3] = totalPairs >>> 0;
    let pairIndex = 0;
    let pairStart = 0;
    let batch = null;
    const flush = () => {
      if (!batch) return;
      this._stencilBatches.push(batch);
      batch = null;
    };
    for (const record of records) {
      const count = Math.max(0, Number(record?.meshletCount || 0) | 0);
      if (count <= 0) continue;
      const state = record.stencilState ?? {};
      const key = this._stencilPipelineKey(state);
      if (batch && (batch.key !== key || batch.clearStencilAfter)) flush();
      if (!batch) {
        batch = {
          key,
          pipeline: this._stencilPipeline(key, state),
          pairStart,
          pairCount: 0,
          clearStencilAfter: false,
        };
      }
      const instanceIndex = Number(record.instanceIndex) >>> 0;
      const meshletBase = Number(record.meshletBase) >>> 0;
      for (let meshlet = 0; meshlet < count; meshlet++) {
        const target = 4 + pairIndex * 2;
        data[target] = instanceIndex;
        data[target + 1] = (meshletBase + meshlet) >>> 0;
        pairIndex++;
      }
      pairStart += count;
      batch.pairCount += count;
      batch.clearStencilAfter = record.clearStencilAfter === true;
      if (batch.clearStencilAfter) flush();
    }
    flush();
    if (!this._stencilPairsBuffer || this._stencilPairsBytes !== bytes) {
      if (this._stencilPairsBuffer) {
        this._gpu.destroy(this._stencilPairsBuffer);
      }
      this._stencilPairsBuffer = this._gpu.createBuffer({
        size: bytes,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data,
      });
      this._stencilPairsBytes = bytes;
      this._stencilPairsSrv = this._descriptorIndex(
        this._stencilPairsBuffer,
        'srv',
      );
    } else {
      this._gpu.writeBuffer(this._stencilPairsBuffer, 0, data);
    }
  }

  _recordStencilBatches(commandList) {
    for (const batch of this._stencilBatches) {
      commandList.dispatchMesh({
        pipeline: batch.pipeline,
        workgroups: [batch.pairCount, 1, 1],
        constants: [
          this._frameSrv,
          this._stencilPairsSrv,
          batch.pairCount,
          0,
          2,
          0,
          batch.pairStart,
        ],
      });
      if (!batch.clearStencilAfter) continue;
      commandList.endRenderPass();
      commandList.beginRenderPass({
        colors: [
          { texture: this._rt0, loadOp: 'load' },
          { texture: this._rt1, loadOp: 'load' },
          { texture: this._rt2, loadOp: 'load' },
          { texture: this._rt3, loadOp: 'load' },
        ],
        depth: { texture: this._depthStencil, loadOp: 'load' },
        stencil: { loadOp: 'clear', clear: 0 },
      });
    }
  }

  _recordCommands(cullingConstants, drawCount, frame, batches = null) {
    if (Array.isArray(batches?.arrayCameras) &&
        batches.arrayCameras.length > 0) {
      return this._recordArrayCommands(
        cullingConstants,
        drawCount,
        frame,
        batches,
      );
    }
    const binary = this._useBinaryFastPath;
    const stencilPathActive =
      frame?.hasStencilMaterials === true && !!this._depthStencil;
    const activeDepthTexture =
      stencilPathActive ? this._depthStencil : this._depth;
    const preserveDepth =
      this._currentPassState?.canvasOverlay !== true &&
      this._currentPassState?.effectiveClearDepth === false;
    const gbufferLoadOp = preserveDepth ? 'load' : 'clear';
    const staticAs = this._canUseNativeAsPipeline(
      batches?.tables ?? frame?.tableState,
    );
    const dynamicAs = this._canUseNativeAsPipeline(batches?.dynamicTables);
    const staticPipeline = (legacy, amplification) =>
        staticAs ? amplification : legacy;
    const dynamicPipeline = (legacy, amplification) =>
        dynamicAs ? amplification : legacy;
    const lightweightRaster = this._scenePassTier === 'raster_light';
    const overlayTables = frame?.tableState ?? {};
    const transparentDrawCount = Number(
      batches?.transparentDrawCount ??
      frame?.transparentInstanceCount ??
      0,
    );
    const noDepthDrawCount = Number(
      batches?.noDepthDrawCount ??
      frame?.noDepthInstanceCount ??
      0,
    );
    const decalDrawCount = Number(
      batches?.decalDrawCount ??
      frame?.surfaceDecalCount ??
      0,
    );
    const wireframeDrawCount = Number(
      batches?.wireframeDrawCount ??
      frame?.wireframeInstanceCount ??
      0,
    );
    const gpuParticleStates = this._gpuParticleFrameStates ?? [];
    const overlayDrawCount = Number(
      batches?.overlayDrawCount ??
      (Number(frame?.alphaParticleCount || 0) +
       Number(frame?.additiveParticleCount || 0) +
       Number(frame?.lineSegmentCount || 0) +
       Number(frame?.spriteCount || 0) +
       Number(frame?.gpuParticleSystemCount || 0)),
    );
    const needsTransparentPass =
      transparentDrawCount > 0 || noDepthDrawCount > 0 ||
      overlayDrawCount > 0 || decalDrawCount > 0 ||
      wireframeDrawCount > 0;
    const needsDecalPass = decalDrawCount > 0;
    const rawDebugOutput =
      this._debugView === 'albedo' ||
      this._debugView === 'normal' ||
      this._debugView === 'roughness' ||
      this._debugView === 'depth';
    const customDraws = Array.isArray(batches?.customDraws)
      ? batches.customDraws
      : this._collectCustomShaderDraws(
          this._lastScene,
          this._lastCamera,
          this._lastScene?.overrideMaterial ?? null,
        );
    const encoder = binary ? null : this._gpu.createCommandEncoder();
    const dynamic = batches?.dynamic ?? null;
    const mergedRayTracing = batches?.mergedRayTracing ?? null;
    if (!this._frameBatch?.active) {
      this._writer.reset();
    }
    const prepassOps = this._pendingPrepassOps;
    this._pendingPrepassOps = [];
    this._lastRecordedPrepassCount = prepassOps.length;
    if (prepassOps.length > 0) {
      this._prepassRecordHistory.push(prepassOps.map((op) => ({
        op: op.op,
        pipeline: Number(op.pipeline?.handle ?? op.pipeline ?? 0) >>> 0,
        uavs: (op.uavs ?? []).map(
          (resource) => Number(resource?.handle ?? resource ?? 0) >>> 0,
        ),
        constants: op.constants
          ? Array.from(op.constants).slice(0, 8)
          : [],
      })));
      if (this._prepassRecordHistory.length > 32) {
        this._prepassRecordHistory.shift();
      }
    }
    for (const op of prepassOps) {
      if (op.op === 'casimirComputePass') {
        if (binary && op.overrides?.asyncQueue === true) {
          throw new Error(
            'Async compute prepasses require the live native command encoder',
          );
        }
        op.pass.record(
          binary ? this._writer : encoder,
          this._gpu,
          op.overrides,
        );
      } else if (op.op === 'dispatchCompute') {
        const descriptor = {
          pipeline: op.pipeline,
          srvs: op.srvs ?? [],
          uavs: op.uavs ?? [],
          workgroups: op.workgroups ?? [1, 1, 1],
          constants: op.constants ?? null,
        };
        if (binary) this._writer.dispatchCompute(descriptor);
        else encoder.dispatchCompute(descriptor);
      } else if (op.op === 'readbackBuffer') {
        const descriptor = {
          buffer: op.buffer,
          offsetBytes: op.offsetBytes ?? 0,
          dataBytes: op.dataBytes ?? 0,
          requestId: op.requestId ?? 0,
        };
        if (binary) this._writer.readbackBuffer(descriptor);
        else encoder.readbackBuffer(descriptor.buffer, descriptor);
      }
    }
    // CubeCamera consumes the unified deformation output below, after the
    // current-frame skinning/morph compute stage has completed.
    const captureMotionDiagnostics =
      this._motionDiagnosticsCapturePending === true &&
      !!this._motionDiagnosticsBuffer;
    if (captureMotionDiagnostics) {
      this._gpu.writeBuffer(
        this._motionDiagnosticsBuffer,
        0,
        new Uint32Array(4),
      );
    }
    this._lastRecordedPassStats = {
      customDrawCount: customDraws.length,
      skinnedMeshCount: Number(frame?.skinnedMeshCount || 0),
      skinningDispatches: 0,
      deformationPassCount: 0,
      deformationConsumerViewCount: 0,
      batchMeshUpdateDispatchCount: 0,
      batchMeshGpuInstanceCount: 0,
      blasRefits: 0,
      dynamicDrawCount: Number(dynamic?.drawCount || 0),
      tlasInstanceCount: Number(mergedRayTracing?.tlasInstanceCount || 0),
      dynamicTlasMask02Count:
        Number(mergedRayTracing?.dynamicTlasMask02Count || 0),
      dynamicTlasMaskInvalidCount:
        Number(mergedRayTracing?.dynamicTlasMaskInvalidCount || 0),
      staticTlasMaskFFCount:
        Number(mergedRayTracing?.staticTlasMaskFFCount || 0),
      dynamicReceiverFlagCount:
        Number(mergedRayTracing?.dynamicReceiverFlagCount || 0),
      mergedTlasHandle:
        Number(mergedRayTracing?.mergedTlasHandle || 0),
      staticTlasHandle:
        Number(mergedRayTracing?.staticTlasHandle || 0),
      clusteredLightDispatchCount: 0,
      clusteredLightFastPathSkipCount: 0,
      asMeshletPipelineActive: false,
    };
    if (this._useAtrousThisFrame) this._ensureAtrousTargets();
    const acquireTransient = (texture) => {
      if (!this._transientTextures.has(texture)) return;
      if (binary) this._writer.acquireTransientTexture(texture);
      else encoder.acquireTransientTexture(texture);
    };
    const releaseTransient = (texture) => {
      if (!texture ||
          !this._transientTextures.has(texture) ||
          !Number.isFinite(Number(texture.handle)) ||
          Number(texture.handle) <= 0) {
        return;
      }
      if (binary) this._writer.releaseTransientTexture(texture);
      else encoder.releaseTransientTexture(texture);
    };
    const acquireUpscalerGuides = () => {
      acquireTransient(this._dlssDiffuseAlbedo);
      acquireTransient(this._dlssSpecularAlbedo);
      acquireTransient(this._dlssNormalRough);
      acquireTransient(this._dlssDepth);
      acquireTransient(this._dlssMotion);
      acquireTransient(this._dlssHitDistance);
    };
    const releaseUpscalerGuides = () => {
      releaseTransient(this._dlssDiffuseAlbedo);
      releaseTransient(this._dlssSpecularAlbedo);
      releaseTransient(this._dlssNormalRough);
      releaseTransient(this._dlssDepth);
      releaseTransient(this._dlssMotion);
      releaseTransient(this._dlssHitDistance);
    };
    const dispatchCull = (pipeline, constants, workgroups, uavs) => {
      if (binary) {
        this._writer.dispatchCompute({
          pipeline,
          constants,
          workgroups,
          uavs,
        });
      } else {
        encoder.dispatchCompute({ pipeline, constants, workgroups, uavs });
      }
    };
    const dispatchCompute = (pipeline, constants, workgroups, uavs, srvs) => {
      if (binary) {
        this._writer.dispatchCompute({
          pipeline,
          constants,
          workgroups,
          uavs,
          ...(srvs ? { srvs } : {}),
        });
      } else {
        encoder.dispatchCompute({
          pipeline,
          constants,
          workgroups,
          uavs,
          ...(srvs ? { srvs } : {}),
        });
      }
    };
    const dispatchDryRunValidation = () => {
      if (!this._dryRunThisFrame || !this._dryRunRequestId) return;
      this._recordDryRunCounterReset(binary ? this._writer : encoder);
      this._dryRunDispatchIssued = true;
      const source = this._recordingRenderTarget
        ? this._compositeOut
        : this._canvasTarget;
      const dryRunWidth = this._recordingRenderTarget
        ? this._targetWidth
        : this._outputWidth;
      const dryRunHeight = this._recordingRenderTarget
        ? this._targetHeight
        : this._outputHeight;
      const descriptor = {
        pipeline: this._dryRunPipeline,
        workgroups: [
          Math.ceil(dryRunWidth / 8),
          Math.ceil(dryRunHeight / 8),
          1,
        ],
        srvs: [source],
        uavs: [this._dryRunCounterBuffer],
        constants: [
          this._descriptorIndex(source, 'srv'),
          this._dryRunCounterUav,
          dryRunWidth,
          dryRunHeight,
        ],
      };
      const readback = {
        buffer: this._dryRunCounterBuffer,
        offsetBytes: 0,
        dataBytes: 16,
        requestId: this._dryRunRequestId,
      };
      if (binary) {
        this._writer.dispatchCompute(descriptor);
        this._writer.readbackBuffer(readback);
      } else {
        encoder.dispatchCompute(descriptor);
        encoder.readbackBuffer(readback.buffer, readback);
      }
    };
    const dispatchUpscalerGuides = () => {
      acquireUpscalerGuides();
      const workgroups = [
        Math.ceil(this._targetWidth / 8),
        Math.ceil(this._targetHeight / 8),
        1,
      ];
      dispatchCompute(
        this._dlssGuidePipeline,
        [
          this._frameSrv,
          this._descriptorIndex(this._dlssDepth, 'uav'),
          this._descriptorIndex(this._dlssMotion, 'uav'),
          this._descriptorIndex(this._dlssDiffuseAlbedo, 'uav'),
          this._descriptorIndex(this._dlssSpecularAlbedo, 'uav'),
          this._descriptorIndex(this._dlssNormalRough, 'uav'),
          this._descriptorIndex(this._dlssHitDistance, 'uav'),
          this._descriptorIndex(this._denoiseReflectionSource, 'srv'),
        ],
        workgroups,
        [
          this._dlssDepth,
          this._dlssMotion,
          this._dlssDiffuseAlbedo,
          this._dlssSpecularAlbedo,
          this._dlssNormalRough,
          this._dlssHitDistance,
        ],
        [
          this._rt0,
          this._rt1,
          this._rt2,
          this._rt3,
          activeDepthTexture,
          this._denoiseReflectionSource,
        ].filter(Boolean),
      );
    };
    const recordDenoiserPass = (descriptor) => {
      if (binary) {
        this._writer.runDenoiserPass(descriptor);
      } else {
        encoder.runDenoiserPass(descriptor);
      }
    };
    const dispatchBloom = () => {
      acquireTransient(this._bloomTextureA);
      acquireTransient(this._bloomTextureB);
      acquireTransient(this._bloomTextureC);
      acquireTransient(this._bloomUpsample1);
      acquireTransient(this._bloomUpsample0);
      const sourceSrv = this._descriptorIndex(
        this._useUpscalerThisFrame ? this._dlssColorOut : this._compositeOut,
        'srv',
      );
      const dispatchLevel = (
        inputSrv, detailSrv, outputUav, outputTexture, outputSize, mode,
      ) => {
        dispatchCompute(
          this._bloomPipeline,
          [
            this._frameSrv,
            inputSrv,
            detailSrv,
            outputUav,
            mode,
          ],
          [Math.ceil(outputSize[0] / 8), Math.ceil(outputSize[1] / 8), 1],
          [outputTexture],
        );
      };
      dispatchLevel(
        sourceSrv, 0, this._bloomUavA, this._bloomTextureA,
        this._bloomMipSizes[0], 0);
      dispatchLevel(
        this._descriptorIndex(this._bloomTextureA, 'srv'),
        0, this._bloomUavB, this._bloomTextureB,
        this._bloomMipSizes[1], 1);
      dispatchLevel(
        this._descriptorIndex(this._bloomTextureB, 'srv'),
        0, this._bloomUavC, this._bloomTextureC,
        this._bloomMipSizes[2], 1);
      dispatchLevel(
        this._descriptorIndex(this._bloomTextureC, 'srv'),
        0, this._bloomUavD, this._bloomTextureD,
        this._bloomMipSizes[3], 1);
      dispatchLevel(
        this._descriptorIndex(this._bloomTextureD, 'srv'),
        this._descriptorIndex(this._bloomTextureC, 'srv'),
        this._bloomUpsampleUav2, this._bloomUpsample2,
        this._bloomMipSizes[2], 2);
      dispatchLevel(
        this._descriptorIndex(this._bloomUpsample2, 'srv'),
        this._descriptorIndex(this._bloomTextureB, 'srv'),
        this._bloomUpsampleUav1, this._bloomUpsample1,
        this._bloomMipSizes[1], 2);
      dispatchLevel(
        this._descriptorIndex(this._bloomUpsample1, 'srv'),
        this._descriptorIndex(this._bloomTextureA, 'srv'),
        this._bloomUpsampleUav0, this._bloomUpsample0,
        this._bloomMipSizes[0], 2);
      releaseTransient(this._bloomTextureA);
      releaseTransient(this._bloomTextureB);
      releaseTransient(this._bloomTextureC);
      releaseTransient(this._bloomUpsample1);
    };
    const dispatchGpuParticleSimulations = () => {
      for (const state of gpuParticleStates) {
        const deltaBuffer = new ArrayBuffer(4);
        new DataView(deltaBuffer).setFloat32(0, state.deltaTime, true);
        dispatchCompute(
          this._gpuParticleSimPipeline,
          [
            this._frameSrv,
            state.simUav,
            state.renderUav,
            state.maxParticles,
            state.configSrv,
            this._frameIndex >>> 0,
            new Uint32Array(deltaBuffer)[0],
            0,
          ],
          [Math.ceil(state.maxParticles / 256), 1, 1],
          [state.system._simBuffer, state.system._renderBuffer],
        );
        state.system._stats.simDispatches++;
      }
    };
    const dispatchVolumetricSmooth = () => {
      dispatchCompute(
        this._volumetricSmoothPipeline,
        [
          this._frameSrv,
          this._descriptorIndex(this._volumetricTexture, 'srv'),
          this._volumetricFilteredUav,
          0,
        ],
        [
          Math.ceil(this._volumeWidth / 8),
          Math.ceil(this._volumeHeight / 8),
          1,
        ],
        [this._volumetricSmoothTexture],
      );
    };
    const dispatchDlssRr = () => {
      dispatchUpscalerGuides();
      const descriptor = {
        backend: 'dlss_rr',
        colorIn: this._compositeOut,
        colorOut: this._dlssColorOut,
        depth: this._dlssDepth,
        mvec: this._dlssMotion,
        diffAlbedo: this._dlssDiffuseAlbedo,
        specAlbedo: this._dlssSpecularAlbedo,
        normalRough: this._dlssNormalRough,
        specHitDist: this._dlssHitDistance,
        depthInverted: true,
        dlssMode: this._dlssMode,
        resetHistory: this._dlssResetHistory,
        jitterX: this._frameJitterX,
        jitterY: this._frameJitterY,
        frameTimeDeltaMs: this._dlssFrameTimeMs,
        sharpness: this._upscalerSharpness,
        viewMatrix: this._dlssViewMatrix,
        projMatrix: this._dlssProjectionMatrix,
        prevViewMatrix: this._dlssPreviousViewForFrame,
        prevProjMatrix: this._dlssPreviousProjectionForFrame,
        cameraPos: this._frameCameraPosition,
      };
      recordDenoiserPass(descriptor);
      releaseUpscalerGuides();
    };
    const dispatchDlssSr = () => {
      dispatchUpscalerGuides();
      recordDenoiserPass({
        backend: 'dlss_sr',
        colorIn: this._compositeOut,
        colorOut: this._dlssColorOut,
        depth: this._dlssDepth,
        mvec: this._dlssMotion,
        depthInverted: true,
        dlssMode: this._dlssMode,
        resetHistory: this._dlssResetHistory,
        jitterX: this._frameJitterX,
        jitterY: this._frameJitterY,
        frameTimeDeltaMs: this._dlssFrameTimeMs,
        sharpness: this._upscalerSharpness,
        viewMatrix: this._dlssViewMatrix,
        projMatrix: this._dlssProjectionMatrix,
        prevViewMatrix: this._dlssPreviousViewForFrame,
        prevProjMatrix: this._dlssPreviousProjectionForFrame,
        cameraPos: this._frameCameraPosition,
      });
      releaseUpscalerGuides();
    };
    const dispatchFsr3 = () => {
      dispatchUpscalerGuides();
      recordDenoiserPass({
        backend: 'fsr3',
        colorIn: this._compositeOut,
        colorOut: this._dlssColorOut,
        depth: this._dlssDepth,
        mvec: this._dlssMotion,
        depthInverted: true,
        dlssMode: this._dlssMode,
        resetHistory: this._dlssResetHistory,
        jitterX: this._frameJitterX,
        jitterY: this._frameJitterY,
        frameTimeDeltaMs: this._dlssFrameTimeMs,
        sharpness: this._upscalerSharpness,
        viewMatrix: this._dlssViewMatrix,
        projMatrix: this._dlssProjectionMatrix,
        prevViewMatrix: this._dlssPreviousViewForFrame,
        prevProjMatrix: this._dlssPreviousProjectionForFrame,
        cameraPos: this._frameCameraPosition,
      });
      releaseUpscalerGuides();
    };
    const dispatchDirectStats = () => {
      const capturingPairDetails =
        this._directPairDetailRequestId ===
          this._directDiagnosticsRequestId;
      dispatchCompute(
        this._directStatsPipeline,
        [
          this._frameSrv,
          this._descriptorIndex(this._compositeOut, 'srv'),
          this._directStatsUav,
          this._descriptorIndex(this._lightingOut, 'srv'),
          capturingPairDetails ? this._directPairCoordSrv : 0,
          this._descriptorIndex(
            this._useAtrousThisFrame
              ? this._giDenoiseA
              : this._denoiseGiSource,
            'srv',
          ),
          this._descriptorIndex(
            this._useAtrousThisFrame
              ? this._directDenoiseA
              : this._denoiseDirectSource,
            'srv',
          ),
          this._directStaticScope ? 1 : 0,
        ],
        [
          Math.ceil(this._targetWidth / 8),
          Math.ceil(this._targetHeight / 8),
          1,
        ],
        [this._directStatsBuffer],
      );
      if (capturingPairDetails &&
          this._directPairFramesRemaining > 1) {
        this._directPairFramesRemaining--;
        return;
      }
      const descriptor = {
        buffer: this._directStatsBuffer,
        offsetBytes: 0,
        dataBytes: DIRECT_STATS_BYTE_LENGTH,
        requestId: this._directDiagnosticsRequestId,
      };
      if (binary) this._writer.readbackBuffer(descriptor);
      else encoder.readbackBuffer(descriptor.buffer, descriptor);
      this._directPairFramesRemaining = 0;
      this._directDiagnosticsPending = false;
    };
    const skinningDispatches = frame?.skinningDispatches ?? [];
    if (skinningDispatches.length > 0) {
      this._lastRecordedPassStats.deformationPassCount = 1;
      this._lastRecordedPassStats.deformationConsumerViewCount =
        1 + (this._pendingCubeCameraUpdate ? CUBE_FACE_COUNT : 0) +
        (Number(frame?.shadowViewCount || 0) > 0 ? 1 : 0);
    }
    const skinningFrameSrv = dynamic?.frameSrv ?? this._frameSrv;
    const skinningInstanceSrv =
      frame?.tableState?.instanceSrv ?? 0;
    if (binary && skinningDispatches.length > 0) {
      this._writer.timestampMarker(10, 0, 'Skinning');
    }
    for (const skinning of skinningDispatches) {
      const motionCounterUav = captureMotionDiagnostics
        ? this._motionDiagnosticsUav
        : 0;
      dispatchCompute(
        this._skinningPipeline,
        [
          this._descriptorIndex(skinning.sourceBuffer, 'srv'),
          this._descriptorIndex(skinning.skinBuffer, 'srv'),
          this._descriptorIndex(skinning.boneBuffer, 'srv'),
          this._descriptorIndex(skinning.outputBuffer, 'uav'),
          skinning.sourceVertexOffset,
          skinning.vertexCount,
          skinning.boneBaseOffset,
          skinning.boneCount,
          this._descriptorIndex(skinning.morphBuffer, 'srv'),
          this._descriptorIndex(skinning.morphInfluenceBuffer, 'srv'),
          skinning.morphTargetCount,
          skinning.morphFlags,
          skinning.morphPositionBase,
          skinning.morphTargetStride,
          skinning.morphNormalBase,
          this._descriptorIndex(skinning.previousOutputBuffer, 'srv'),
          skinningFrameSrv,
          skinningInstanceSrv,
          skinning.instanceIndex,
          captureMotionDiagnostics ? 1 : 0,
          motionCounterUav,
          skinning.outputVertexOffset,
        ],
        [Math.max(1, Math.ceil(skinning.vertexCount / 64)), 1, 1],
        captureMotionDiagnostics
          ? [skinning.outputBuffer, this._motionDiagnosticsBuffer]
          : [skinning.outputBuffer],
      );
      this._lastRecordedPassStats.skinningDispatches++;
    }
    for (const skinning of skinningDispatches) {
      const updates = skinning.blasUpdates ?? (
        skinning.blasUpdate ? [skinning.blasUpdate] : []
      );
      for (const update of updates) {
        if (binary) {
          this._writer.updateBlas(update);
        } else {
          encoder.updateBLAS(update.handle, {
            vertexBuffer: update.vertexBuffer,
            vertexByteOffset: update.vertexByteOffset,
            vertexCount: update.vertexCount,
            vertexStride: update.vertexStride,
            indexBuffer: update.indexBuffer,
            indexByteOffset: update.indexByteOffset,
            indexCount: update.indexCount,
            geometryFlags: update.geometryFlags,
          });
        }
        this._lastRecordedPassStats.blasRefits++;
      }
    }
    if (captureMotionDiagnostics) {
      const descriptor = {
        buffer: this._motionDiagnosticsBuffer,
        offsetBytes: 0,
        dataBytes: 16,
        requestId: this._motionDiagnosticsRequestId,
      };
      if (binary) this._writer.readbackBuffer(descriptor);
      else encoder.readbackBuffer(descriptor.buffer, descriptor);
      this._motionDiagnosticsLastIssuedRequestId =
        this._motionDiagnosticsRequestId;
      this._motionDiagnosticsIssueCount++;
      this._motionDiagnosticsCapturePending = false;
    }
    if (binary && skinningDispatches.length > 0) {
      this._writer.timestampMarker(10, 1, 'Skinning');
    }
    const batchUpdates = frame?.tableState?.batchUpdates ?? [];
    const refreshRecreatedBatchSlots =
      frame?.tableState?.instanceBufferRecreated === true ||
      frame?.tableState?.instanceColorBufferRecreated === true;
    if (this._batchMeshUpdatePipeline?.handle) {
      for (const update of batchUpdates) {
        if (update.customSort || update.count <= 0) continue;
        if (update.idleSkip && !refreshRecreatedBatchSlots) continue;
        const state = update.state;
        dispatchCompute(
          this._batchMeshUpdatePipeline,
          [
            this._descriptorIndex(
              frame.tableState.instanceBuffer,
              'uav',
            ),
            this._descriptorIndex(
              frame.tableState.instanceColorBuffer,
              'uav',
            ),
            state.matrixSrv,
            state.metaSrv,
            state.objectWorldSrv,
            state.colorSrv || 0,
            update.count,
            0,
          ],
          [Math.max(1, Math.ceil(update.count / 64)), 1, 1],
          [
            frame.tableState.instanceBuffer,
            frame.tableState.instanceColorBuffer,
          ].filter(Boolean),
        );
        this._lastRecordedPassStats.batchMeshUpdateDispatchCount++;
        this._lastRecordedPassStats.batchMeshGpuInstanceCount +=
          update.count;
      }
    }
    this._recordDynamicCubeCameraPrepass(encoder, binary, frame);
    const rayTracingEnabled =
      this._layer2.dxrReflections ||
      this._layer2.dxrShadows ||
      this._layer2.restirGi ||
      this._layer2.rtao;
    let tlasUpdate =
      mergedRayTracing?.tlasUpdate ??
      frame?.tableState?.tlasUpdate ??
      frame?.tlasUpdate;
    if (rayTracingEnabled && this._forceTlasUpdateOnNextFrame) {
      tlasUpdate =
        this._bridge?.forceTlasUpdate?.(frame) ?? tlasUpdate;
      this._forceTlasUpdateOnNextFrame = false;
      if (tlasUpdate) {
        this._lastRecordedPassStats.forcedTlasUpdates =
          Number(this._lastRecordedPassStats.forcedTlasUpdates || 0) + 1;
      }
    }
    if (rayTracingEnabled && tlasUpdate) {
      if (binary) {
        this._writer.updateTlas(tlasUpdate);
      } else {
        encoder.updateTLAS(
          tlasUpdate.tlas,
          tlasUpdate.instances,
        );
      }
      this._lastRecordedPassStats.tlasUpdates =
        Number(this._lastRecordedPassStats.tlasUpdates || 0) + 1;
    }
    const runCull = (
      tableInfo,
      constants,
      count,
      visibleBuffers,
      visibleUavs,
      frameSrv,
      maxAsGroups,
      cullFlags = 0,
    ) => {
      if (this._canUseNativeAsPipeline(tableInfo)) {
        const instanceCount = Number(tableInfo.instanceCount) >>> 0;
        dispatchCull(
          this._instanceCullAsPipeline,
          [
            frameSrv >>> 0,
            visibleUavs[0],
            instanceCount,
            visibleUavs[1],
            visibleUavs[2],
            visibleUavs[3],
            this._enableSurfaceDecals ? 1 : 0,
            visibleUavs[4],
            Number(maxAsGroups) >>> 0,
            cullFlags,
            0,
            0,
          ],
          [Math.max(1, Math.ceil(instanceCount / 64)), 1, 1],
          visibleBuffers,
        );
        if (this._lastRecordedPassStats) {
          this._lastRecordedPassStats.asMeshletPipelineActive = true;
        }
        return;
      }
      if (count <= 0) return;
      dispatchCull(
        this._cullPipeline,
        constants,
        [Math.max(1, Math.ceil(count / 64)), 1, 1],
        visibleBuffers,
      );
    };
    runCull(
      batches?.tables,
      cullingConstants,
      drawCount,
      [
        this._visibleArgsBuffer,
        this._visibleDoubleArgsBuffer,
        this._visibleTransparentArgsBuffer,
        this._visibleDecalArgsBuffer,
        this._visibleWireframeArgsBuffer,
      ],
      [
        this._visibleArgsUav,
        this._visibleDoubleArgsUav,
        this._visibleTransparentArgsUav,
        this._visibleDecalArgsUav,
        this._visibleWireframeArgsUav,
      ],
      this._frameSrv,
      this._visibleArgsCapacity,
    );
    if (dynamic) {
      runCull(
        batches?.dynamicTables,
        dynamic.constants,
        dynamic.drawCount,
        [
          this._dynamicVisibleArgsBuffer,
          this._dynamicVisibleDoubleArgsBuffer,
          this._dynamicVisibleTransparentArgsBuffer,
          this._dynamicVisibleDecalArgsBuffer,
          this._dynamicVisibleWireframeArgsBuffer,
        ],
        [
          this._dynamicVisibleArgsUav,
          this._dynamicVisibleDoubleArgsUav,
          this._dynamicVisibleTransparentArgsUav,
          this._dynamicVisibleDecalArgsUav,
          this._dynamicVisibleWireframeArgsUav,
        ],
        dynamic.frameSrv,
        this._dynamicVisibleArgsCapacity,
      );
    }
    if (Number(frame?.lightCount || 0) > 8) {
      if (binary) this._writer.timestampMarker(2, 0, 'LightCluster');
      dispatchCompute(
        this._lightClusterPipeline,
        [this._frameSrv, this._lightClusterUav],
        [Math.ceil(16 / 8), Math.ceil(9 / 8), 24],
        [this._lightClusterBuffer],
      );
      this._lastRecordedPassStats.clusteredLightDispatchCount++;
      if (binary) this._writer.timestampMarker(2, 1, 'LightCluster');
    }
    if (this._currentPassState?.canvasOverlay === true) {
      const clearList = binary ? this._writer : encoder;
      clearList.beginRenderPass({
        colors: [{
          texture: this._compositeOut,
          loadOp: 'clear',
          clear: [0, 0, 0, 0],
        }],
      });
      clearList.endRenderPass();
    }
    if (binary) {
      this._writer.timestampMarker(1, 0, 'GBuffer');
      this._writer.beginRenderPass({
        colors: [
          { texture: this._rt0, loadOp: gbufferLoadOp, clear: [0, 0, 0, 0] },
          { texture: this._rt1, loadOp: gbufferLoadOp, clear: [0, 0, 0, 0] },
          { texture: this._rt2, loadOp: gbufferLoadOp, clear: [0, 0, 0, 0] },
          { texture: this._rt3, loadOp: gbufferLoadOp, clear: [0, 0, 0, 0] },
        ],
        depth: {
          texture: activeDepthTexture,
          loadOp: gbufferLoadOp,
          clear: 0,
        },
        stencil: {
          loadOp: stencilPathActive ? 'clear' : 'load',
          clear: 0,
        },
      });
      this._writer.setViewportScissor(
        this._passViewportScissorDescriptor(),
      );
      if (stencilPathActive) {
        this._recordStencilBatches(this._writer);
      } else {
      this._writer.executeIndirect({
        kind: 'mesh',
        pipeline: staticPipeline(
          this._gbufferPipeline,
          this._gbufferAsPipeline,
        ),
        argsBuffer: this._visibleArgsBuffer,
        maxCommandCount: 1,
        countBuffer: this._indirectCountBuffer,
        constants: [
          this._frameSrv,
          this._visibleArgsSrv,
          drawCount,
          this._directDiagnosticsPending ? 1 : 0,
        ],
      });
      this._writer.executeIndirect({
        kind: 'mesh',
        pipeline: staticPipeline(
          this._gbufferPipelineDouble,
          this._gbufferAsPipelineDouble,
        ),
        argsBuffer: this._visibleDoubleArgsBuffer,
        maxCommandCount: 1,
        countBuffer: this._indirectCountBuffer,
        constants: [
          this._frameSrv,
          this._visibleDoubleArgsSrv,
          drawCount,
          this._directDiagnosticsPending ? 1 : 0,
        ],
      });
      if (dynamic) {
        this._writer.executeIndirect({
          kind: 'mesh',
          pipeline: dynamicPipeline(
            this._gbufferPipeline,
            this._gbufferAsPipeline,
          ),
          argsBuffer: this._dynamicVisibleArgsBuffer,
          maxCommandCount: 1,
          countBuffer: this._indirectCountBuffer,
          constants: [
            dynamic.frameSrv,
            this._dynamicVisibleArgsSrv,
            dynamic.drawCount,
            this._directDiagnosticsPending ? 1 : 0,
          ],
        });
        this._writer.executeIndirect({
          kind: 'mesh',
          pipeline: dynamicPipeline(
            this._gbufferPipelineDouble,
            this._gbufferAsPipelineDouble,
          ),
          argsBuffer: this._dynamicVisibleDoubleArgsBuffer,
          maxCommandCount: 1,
          countBuffer: this._indirectCountBuffer,
          constants: [
            dynamic.frameSrv,
            this._dynamicVisibleDoubleArgsSrv,
            dynamic.drawCount,
            this._directDiagnosticsPending ? 1 : 0,
          ],
        });
      }
      }
      this._writer.endRenderPass();
      this._writer.timestampMarker(1, 1, 'GBuffer');
      this._writer.timestampMarker(3, 0, 'RayTracing_Lighting');
      this._writer.dispatchCompute({
        pipeline: this._lightingPipeline,
        workgroups: [
          Math.ceil(this._targetWidth / 8),
          Math.ceil(this._targetHeight / 8),
          1,
        ],
        constants: [
          this._frameSrv,
          this._lightingUav,
          this._directDiagnosticsPending ? this._directStatsUav : 0,
          this._directPairDetailRequestId ===
              this._directDiagnosticsRequestId
            ? this._directPairCoordSrv
            : 0,
        ],
        uavs: [this._lightingOut],
      });
      this._writer.timestampMarker(3, 1, 'RayTracing_Lighting');
      this._writer.timestampMarker(4, 0, 'ATrous_Denoise');
      if (this._useAtrousThisFrame && !lightweightRaster) {
        dispatchCompute(
        this._atrousPipeline,
        [
          this._frameSrv,
          this._descriptorIndex(this._denoiseGiSource, 'srv'),
          this._descriptorIndex(this._denoiseReflectionSource, 'srv'),
          this._descriptorIndex(this._giDenoiseA, 'uav'),
          this._descriptorIndex(this._reflectionDenoiseA, 'uav'),
          1,
          this._descriptorIndex(this._denoiseDirectSource, 'srv'),
          this._descriptorIndex(this._directDenoiseA, 'uav'),
        ],
        [
          Math.ceil(this._targetWidth / 8),
          Math.ceil(this._targetHeight / 8),
          1,
        ],
        [this._giDenoiseA, this._reflectionDenoiseA, this._directDenoiseA],
      );
      }
      if (this._useAtrousThisFrame && !lightweightRaster) {
        dispatchCompute(
        this._atrousPipeline,
        [
          this._frameSrv,
          this._descriptorIndex(this._giDenoiseA, 'srv'),
          this._descriptorIndex(this._reflectionDenoiseA, 'srv'),
          this._descriptorIndex(this._giDenoiseB, 'uav'),
          this._descriptorIndex(this._reflectionDenoiseB, 'uav'),
          2,
          this._descriptorIndex(this._directDenoiseA, 'srv'),
          this._descriptorIndex(this._directDenoiseB, 'uav'),
        ],
        [
          Math.ceil(this._targetWidth / 8),
          Math.ceil(this._targetHeight / 8),
          1,
        ],
        [this._giDenoiseB, this._reflectionDenoiseB, this._directDenoiseB],
      );
      }
      if (this._useAtrousThisFrame && !lightweightRaster) {
        dispatchCompute(
        this._atrousPipeline,
        [
          this._frameSrv,
          this._descriptorIndex(this._giDenoiseB, 'srv'),
          this._descriptorIndex(this._reflectionDenoiseB, 'srv'),
          this._descriptorIndex(this._giDenoiseA, 'uav'),
          this._descriptorIndex(this._reflectionDenoiseA, 'uav'),
          4,
          this._descriptorIndex(this._directDenoiseB, 'srv'),
          this._descriptorIndex(this._directDenoiseA, 'uav'),
        ],
        [
          Math.ceil(this._targetWidth / 8),
          Math.ceil(this._targetHeight / 8),
          1,
        ],
        [this._giDenoiseA, this._reflectionDenoiseA, this._directDenoiseA],
      );
      }
      this._writer.timestampMarker(4, 1, 'ATrous_Denoise');
      this._writer.timestampMarker(5, 0, 'Composite_Transparent');
      dispatchCompute(
        this._compositePipeline,
        [
          this._frameSrv,
          this._compositeUav,
          this._descriptorIndex(
            this._useDlssRrThisFrame || this._useDlssSrThisFrame ||
              lightweightRaster || !this._useAtrousThisFrame
              ? this._denoiseGiSource
              : this._giDenoiseA,
            'srv',
          ),
          this._descriptorIndex(
            this._useDlssRrThisFrame || this._useDlssSrThisFrame ||
              lightweightRaster || !this._useAtrousThisFrame
              ? this._denoiseReflectionSource
              : this._reflectionDenoiseA,
            'srv',
          ),
          this._descriptorIndex(
            this._useDlssRrThisFrame || this._useDlssSrThisFrame ||
              lightweightRaster || !this._useAtrousThisFrame
              ? this._denoiseDirectSource
              : this._directDenoiseA,
            'srv',
          ),
        ],
        [
          Math.ceil(this._targetWidth / 8),
          Math.ceil(this._targetHeight / 8),
          1,
        ],
        [this._compositeOut],
      );
      if (gpuParticleStates.length) {
        this._writer.timestampMarker(10, 0, 'GPU_ParticleSim');
        dispatchGpuParticleSimulations();
        this._writer.timestampMarker(10, 1, 'GPU_ParticleSim');
      }
      if (needsTransparentPass) {
        this._writer.beginRenderPass({
          colors: [{ texture: this._compositeOut, loadOp: 'load' }],
          depth: { texture: activeDepthTexture, loadOp: 'load' },
          stencil: { loadOp: 'load' },
        });
        this._writer.setViewportScissor(
          this._passViewportScissorDescriptor(),
        );
        this._writer.executeIndirect({
        kind: 'mesh',
        pipeline: staticPipeline(
          this._transparentPipeline,
          this._transparentAsPipeline,
        ),
        argsBuffer: this._visibleTransparentArgsBuffer,
        maxCommandCount: 1,
        countBuffer: this._indirectCountBuffer,
        constants: [
          this._frameSrv,
          this._visibleTransparentArgsSrv,
          drawCount,
          0,
        ],
        });
        if ((overlayTables.noDepthInstanceCount ?? 0) > 0) {
          this._writer.executeIndirect({
            kind: 'mesh',
            pipeline: staticPipeline(
              this._overlayNoDepthPipeline,
              this._overlayNoDepthAsPipeline,
            ),
            argsBuffer: this._visibleArgsBuffer,
            maxCommandCount: 1,
            countBuffer: this._indirectCountBuffer,
            constants: [
              this._frameSrv,
              this._visibleArgsSrv,
              drawCount,
              0,
              1,
            ],
          });
        }
        if (dynamic) {
          if ((overlayTables.noDepthInstanceCount ?? 0) > 0) {
            this._writer.executeIndirect({
              kind: 'mesh',
              pipeline: dynamicPipeline(
                this._overlayNoDepthPipeline,
                this._overlayNoDepthAsPipeline,
              ),
              argsBuffer: this._dynamicVisibleArgsBuffer,
              maxCommandCount: 1,
              countBuffer: this._indirectCountBuffer,
              constants: [
                dynamic.frameSrv,
                this._dynamicVisibleArgsSrv,
                dynamic.drawCount,
                0,
                1,
              ],
            });
          }
          this._writer.executeIndirect({
          kind: 'mesh',
          pipeline: dynamicPipeline(
            this._transparentPipeline,
            this._transparentAsPipeline,
          ),
          argsBuffer: this._dynamicVisibleTransparentArgsBuffer,
          maxCommandCount: 1,
          countBuffer: this._indirectCountBuffer,
          constants: [
            dynamic.frameSrv,
            this._dynamicVisibleTransparentArgsSrv,
            dynamic.drawCount,
            0,
          ],
          });
        }
        if ((overlayTables.alphaParticleCount ?? 0) > 0 &&
            overlayTables.particleAlphaSrv) {
          this._writer.dispatchMesh({
          pipeline: this._particleAlphaPipeline,
          workgroups: [Math.ceil(overlayTables.alphaParticleCount / 16), 1, 1],
          constants: [
            this._frameSrv,
            overlayTables.particleAlphaSrv,
            overlayTables.alphaParticleCount,
            0,
          ],
          });
        }
        if ((overlayTables.additiveParticleCount ?? 0) > 0 &&
            overlayTables.particleAdditiveSrv) {
          this._writer.dispatchMesh({
          pipeline: this._particleAdditivePipeline,
          workgroups: [
            Math.ceil(overlayTables.additiveParticleCount / 16),
            1,
            1,
          ],
          constants: [
            this._frameSrv,
            overlayTables.particleAdditiveSrv,
            overlayTables.additiveParticleCount,
            0,
          ],
          });
        }
        if ((overlayTables.lineDepthCount ?? 0) > 0 &&
            overlayTables.lineSrv) {
          this._writer.dispatchMesh({
          pipeline: this._linePipeline,
          workgroups: [Math.ceil(overlayTables.lineDepthCount / 16), 1, 1],
          constants: [
            this._frameSrv,
            overlayTables.lineSrv,
            overlayTables.lineDepthCount,
            0,
            0,
          ],
          });
        }
        if ((overlayTables.lineNoDepthCount ?? 0) > 0 &&
            overlayTables.lineSrv) {
          this._writer.dispatchMesh({
            pipeline: this._lineNoDepthPipeline,
            workgroups: [Math.ceil(overlayTables.lineNoDepthCount / 16), 1, 1],
            constants: [
              this._frameSrv,
              overlayTables.lineSrv,
              overlayTables.lineNoDepthCount,
              0,
              overlayTables.lineDepthCount ?? 0,
            ],
          });
        }
        for (const state of gpuParticleStates) {
          this._writer.dispatchMesh({
          pipeline: state.blending === 'additive'
            ? this._particleAdditivePipeline
            : this._particleAlphaPipeline,
          workgroups: [Math.ceil(state.maxParticles / 16), 1, 1],
          constants: [
            this._frameSrv,
            state.renderSrv,
            state.maxParticles,
            0,
          ],
          });
        }
        if (needsDecalPass) {
          this._writer.executeIndirect({
            kind: 'mesh',
            pipeline: staticPipeline(
              this._decalPipeline,
              this._decalAsPipeline,
            ),
            argsBuffer: this._visibleDecalArgsBuffer,
            maxCommandCount: 1,
            countBuffer: this._indirectCountBuffer,
            constants: [
              this._frameSrv,
              this._visibleDecalArgsSrv,
              drawCount,
              0,
              0,
              0x3b23d70a,
            ],
          });
          if (dynamic) {
            this._writer.executeIndirect({
              kind: 'mesh',
              pipeline: dynamicPipeline(
                this._decalPipeline,
                this._decalAsPipeline,
              ),
              argsBuffer: this._dynamicVisibleDecalArgsBuffer,
              maxCommandCount: 1,
              countBuffer: this._indirectCountBuffer,
              constants: [
                dynamic.frameSrv,
                this._dynamicVisibleDecalArgsSrv,
                dynamic.drawCount,
                0,
                0,
                0x3b23d70a,
              ],
            });
          }
        }
        if (wireframeDrawCount > 0) {
          this._writer.executeIndirect({
            kind: 'mesh',
            pipeline: staticPipeline(
              this._wireframePipeline,
              this._wireframeAsPipeline,
            ),
            argsBuffer: this._visibleWireframeArgsBuffer,
            maxCommandCount: 1,
            countBuffer: this._indirectCountBuffer,
            constants: [
              this._frameSrv,
              this._visibleWireframeArgsSrv,
              drawCount,
              0,
              0,
              0x3b23d70a,
            ],
          });
          if (dynamic &&
              Number(batches?.dynamicTables?.wireframeInstanceCount || 0) > 0) {
            this._writer.executeIndirect({
              kind: 'mesh',
              pipeline: dynamicPipeline(
                this._wireframePipeline,
                this._wireframeAsPipeline,
              ),
              argsBuffer: this._dynamicVisibleWireframeArgsBuffer,
              maxCommandCount: 1,
              countBuffer: this._indirectCountBuffer,
              constants: [
                dynamic.frameSrv,
                this._dynamicVisibleWireframeArgsSrv,
                dynamic.drawCount,
                0,
                0,
                0x3b23d70a,
              ],
            });
          }
        }
        this._writer.endRenderPass();
      }
      this._recordCustomForwardPass(this._writer, customDraws, drawCount === 0);
      if (this._directDiagnosticsPending &&
          (this._debugView === 'direct' || this._debugView === 'final')) {
        this._writer.timestampMarker(9, 0, 'DirectStatsProbe');
        dispatchDirectStats();
        this._writer.timestampMarker(9, 1, 'DirectStatsProbe');
      }
      this._writer.timestampMarker(5, 1, 'Composite_Transparent');
      const recordFinalOutput = (present = true) => {
      this._writer.timestampMarker(6, 0, 'Upscaler_DLSS_FSR');
      if (this._useDlssRrThisFrame) dispatchDlssRr();
      else if (this._useDlssSrThisFrame) dispatchDlssSr();
      else if (this._useFsr3ThisFrame) dispatchFsr3();
      this._writer.timestampMarker(6, 1, 'Upscaler_DLSS_FSR');
      this._writer.timestampMarker(7, 0, 'Volumetric_Fog');
      if (this._enableVolumetric && !rawDebugOutput &&
          !this._recordingRenderTarget) {
        acquireTransient(this._volumetricTexture);
        acquireTransient(this._volumetricSmoothTexture);
        this._writer.dispatchCompute({
          pipeline: this._volumetricPipeline,
          workgroups: [
            Math.ceil(this._targetWidth / 16),
            Math.ceil(this._targetHeight / 16),
            1,
          ],
          constants: [this._frameSrv, this._volumetricUav],
          uavs: [this._volumetricTexture],
        });
        dispatchVolumetricSmooth();
        releaseTransient(this._volumetricTexture);
      }
      this._writer.timestampMarker(7, 1, 'Volumetric_Fog');
      this._writer.timestampMarker(8, 0, 'Bloom_PostAgX');
      if (this._enablePostProcessing && !this._recordingRenderTarget) {
        if (this._bloomActiveThisFrame && !rawDebugOutput) {
          dispatchBloom();
        }
        this._writer.dispatchCompute({
          pipeline: this._postOutputPipeline,
          workgroups: [
            Math.ceil(this._outputWidth / 8),
            Math.ceil(this._outputHeight / 8),
            1,
          ],
          constants: [this._frameSrv, this._recordUav, this._canvasUav],
          srvs: [
            this._useUpscalerThisFrame
              ? this._dlssColorOut
              : this._compositeOut,
            activeDepthTexture,
          ].filter(Boolean),
          uavs: this._recordTarget
            ? [this._recordTarget, this._canvasTarget]
            : [this._canvasTarget],
        });
        if (this._bloomActiveThisFrame && !rawDebugOutput) {
          releaseTransient(this._bloomUpsample0);
        }
        if (this._enableVolumetric && !rawDebugOutput) {
          releaseTransient(this._volumetricSmoothTexture);
        }
      }
      this._writer.timestampMarker(8, 1, 'Bloom_PostAgX');
      dispatchDryRunValidation();
      if (present &&
          (!this._dryRunThisFrame || this._recordingRenderTarget)) {
        if (!this._recordNativeRenderTargetCopy(true, null)) {
          if (!this._dryRunThisFrame) {
            this._writer.compositeToCanvas({
              source: this._canvasTarget,
              mode: 'replace',
              opacity: 1,
            });
          }
        }
        if (!this._recordingRenderTarget &&
            this._frameBatch?.active === true) {
          this._frameBatch.canvasTargetCommitted = true;
          this._frameBatch.touchedDefaultBackbuffer = true;
        }
      }
      this._recordCubeCaptureProbe(null, true);
      return true;
      };
      const finalizeOutput = () => {
      if (!recordFinalOutput(true)) return false;
      if (this._disposed ||
          this._readGpuResetGeneration() !== this._gpuResetGeneration) {
        return false;
      }
      return this._gpu.submitBinaryCommands(
        this._writer.toUint8Array(),
        this._binarySubmissionActive(this._frameBatch),
      );
      };
      const commitCanvasOnly = () => {
        if (!this._dryRunThisFrame) {
          this._writer.compositeToCanvas({
            source: this._canvasTarget,
            mode: 'replace',
            opacity: 1,
          });
        }
        if (this._disposed ||
            this._readGpuResetGeneration() !== this._gpuResetGeneration) {
          return false;
        }
        return this._gpu.submitBinaryCommands(
          this._writer.toUint8Array(),
          true,
        );
      };
      if (this._frameBatch?.active === true) {
        if (this._currentPassState?.canvasOverlay === true) {
          this._recordOverlayCanvasComposite(this._writer);
          this._frameBatch.canvasTargetCommitted = true;
          this._frameBatch.finalize = commitCanvasOnly;
          return true;
        }
        if (!this._recordingRenderTarget &&
            this._currentPassState?.isPrimary3dPass === true &&
            (this._useUpscalerThisFrame || this._enableVolumetric ||
             this._bloomActiveThisFrame)) {
          if (!recordFinalOutput(false)) return false;
          this._frameBatch.canvasTargetCommitted = true;
          this._frameBatch.finalize = commitCanvasOnly;
          return true;
        }
        if (this._recordingRenderTarget) {
          if (this._dryRunThisFrame) {
            if (!this._recordNativeRenderTargetCopy(true, null)) return false;
            this._recordCubeCaptureProbe(null, true);
            this._frameBatch.finalize = commitCanvasOnly;
            return true;
          }
          if (!this._recordNativeRenderTargetCopy(true, null)) return false;
          this._recordCubeCaptureProbe(null, true);
          if (!this._frameBatch.finalize) {
            this._frameBatch.finalize = () =>
              this._gpu.submitBinaryCommands(
                this._writer.toUint8Array(),
                this._binarySubmissionActive(this._frameBatch),
              );
          }
          return true;
        }
        this._frameBatch.finalize = finalizeOutput;
        return true;
      }
      return finalizeOutput();
    }
    encoder.beginRenderPass({
      colors: [
        { texture: this._rt0, loadOp: gbufferLoadOp, clear: [0, 0, 0, 0] },
        { texture: this._rt1, loadOp: gbufferLoadOp, clear: [0, 0, 0, 0] },
        { texture: this._rt2, loadOp: gbufferLoadOp, clear: [0, 0, 0, 0] },
        { texture: this._rt3, loadOp: gbufferLoadOp, clear: [0, 0, 0, 0] },
      ],
      depth: {
        texture: activeDepthTexture,
        loadOp: gbufferLoadOp,
        clear: 0,
      },
      stencil: {
        loadOp: stencilPathActive ? 'clear' : 'load',
        clear: 0,
      },
    });
    encoder.setViewportScissor(
      this._passViewportScissorDescriptor(),
    );
    if (stencilPathActive) {
      this._recordStencilBatches(encoder);
    } else {
    encoder.executeIndirect({
      kind: 'mesh',
      pipeline: staticPipeline(
        this._gbufferPipeline,
        this._gbufferAsPipeline,
      ),
      argsBuffer: this._visibleArgsBuffer,
      maxCommandCount: 1,
      countBuffer: this._indirectCountBuffer,
      constants: [
        this._frameSrv,
        this._visibleArgsSrv,
        drawCount,
        this._directDiagnosticsPending ? 1 : 0,
      ],
    });
    encoder.executeIndirect({
      kind: 'mesh',
      pipeline: staticPipeline(
        this._gbufferPipelineDouble,
        this._gbufferAsPipelineDouble,
      ),
      argsBuffer: this._visibleDoubleArgsBuffer,
      maxCommandCount: 1,
      countBuffer: this._indirectCountBuffer,
      constants: [
        this._frameSrv,
        this._visibleDoubleArgsSrv,
        drawCount,
        this._directDiagnosticsPending ? 1 : 0,
      ],
    });
    if (dynamic) {
      encoder.executeIndirect({
        kind: 'mesh',
        pipeline: dynamicPipeline(
          this._gbufferPipeline,
          this._gbufferAsPipeline,
        ),
        argsBuffer: this._dynamicVisibleArgsBuffer,
        maxCommandCount: 1,
        countBuffer: this._indirectCountBuffer,
        constants: [
          dynamic.frameSrv,
          this._dynamicVisibleArgsSrv,
          dynamic.drawCount,
          this._directDiagnosticsPending ? 1 : 0,
        ],
      });
      encoder.executeIndirect({
        kind: 'mesh',
        pipeline: dynamicPipeline(
          this._gbufferPipelineDouble,
          this._gbufferAsPipelineDouble,
        ),
        argsBuffer: this._dynamicVisibleDoubleArgsBuffer,
        maxCommandCount: 1,
        countBuffer: this._indirectCountBuffer,
        constants: [
          dynamic.frameSrv,
          this._dynamicVisibleDoubleArgsSrv,
          dynamic.drawCount,
          this._directDiagnosticsPending ? 1 : 0,
        ],
      });
    }
    }
    encoder.endRenderPass();
    encoder.dispatchCompute({
      pipeline: this._lightingPipeline,
      workgroups: [
        Math.ceil(this._targetWidth / 8),
        Math.ceil(this._targetHeight / 8),
        1,
      ],
      constants: [
        this._frameSrv,
        this._lightingUav,
        this._directDiagnosticsPending ? this._directStatsUav : 0,
        this._directPairDetailRequestId ===
            this._directDiagnosticsRequestId
          ? this._directPairCoordSrv
          : 0,
      ],
      uavs: [this._lightingOut],
    });
    if (this._useAtrousThisFrame && !lightweightRaster) {
      dispatchCompute(
      this._atrousPipeline,
      [
        this._frameSrv,
        this._descriptorIndex(this._denoiseGiSource, 'srv'),
        this._descriptorIndex(this._denoiseReflectionSource, 'srv'),
        this._descriptorIndex(this._giDenoiseA, 'uav'),
        this._descriptorIndex(this._reflectionDenoiseA, 'uav'),
        1,
        this._descriptorIndex(this._denoiseDirectSource, 'srv'),
        this._descriptorIndex(this._directDenoiseA, 'uav'),
      ],
      [
        Math.ceil(this._targetWidth / 8),
        Math.ceil(this._targetHeight / 8),
        1,
      ],
      [this._giDenoiseA, this._reflectionDenoiseA, this._directDenoiseA],
    );
    }
    if (this._useAtrousThisFrame && !lightweightRaster) {
      dispatchCompute(
      this._atrousPipeline,
      [
        this._frameSrv,
        this._descriptorIndex(this._giDenoiseA, 'srv'),
        this._descriptorIndex(this._reflectionDenoiseA, 'srv'),
        this._descriptorIndex(this._giDenoiseB, 'uav'),
        this._descriptorIndex(this._reflectionDenoiseB, 'uav'),
        2,
        this._descriptorIndex(this._directDenoiseA, 'srv'),
        this._descriptorIndex(this._directDenoiseB, 'uav'),
      ],
      [
        Math.ceil(this._targetWidth / 8),
        Math.ceil(this._targetHeight / 8),
        1,
      ],
      [this._giDenoiseB, this._reflectionDenoiseB, this._directDenoiseB],
    );
    }
    if (this._useAtrousThisFrame && !lightweightRaster) {
      dispatchCompute(
      this._atrousPipeline,
      [
        this._frameSrv,
        this._descriptorIndex(this._giDenoiseB, 'srv'),
        this._descriptorIndex(this._reflectionDenoiseB, 'srv'),
        this._descriptorIndex(this._giDenoiseA, 'uav'),
        this._descriptorIndex(this._reflectionDenoiseA, 'uav'),
        4,
        this._descriptorIndex(this._directDenoiseB, 'srv'),
        this._descriptorIndex(this._directDenoiseA, 'uav'),
      ],
      [
        Math.ceil(this._targetWidth / 8),
        Math.ceil(this._targetHeight / 8),
        1,
      ],
      [this._giDenoiseA, this._reflectionDenoiseA, this._directDenoiseA],
    );
    }
    dispatchCompute(
      this._compositePipeline,
      [
        this._frameSrv,
        this._compositeUav,
        this._descriptorIndex(
          this._useDlssRrThisFrame || this._useDlssSrThisFrame ||
            lightweightRaster || !this._useAtrousThisFrame
            ? this._denoiseGiSource
            : this._giDenoiseA,
          'srv',
        ),
        this._descriptorIndex(
          this._useDlssRrThisFrame || this._useDlssSrThisFrame ||
            lightweightRaster || !this._useAtrousThisFrame
            ? this._denoiseReflectionSource
            : this._reflectionDenoiseA,
          'srv',
        ),
        this._descriptorIndex(
          this._useDlssRrThisFrame || this._useDlssSrThisFrame ||
            lightweightRaster || !this._useAtrousThisFrame
            ? this._denoiseDirectSource
            : this._directDenoiseA,
          'srv',
        ),
      ],
      [
        Math.ceil(this._targetWidth / 8),
        Math.ceil(this._targetHeight / 8),
        1,
      ],
      [this._compositeOut],
    );
    if (gpuParticleStates.length) {
      dispatchGpuParticleSimulations();
    }
    if (needsTransparentPass) {
      encoder.beginRenderPass({
        colors: [{ texture: this._compositeOut, loadOp: 'load' }],
        depth: { texture: activeDepthTexture, loadOp: 'load' },
        stencil: { loadOp: 'load' },
      });
      encoder.setViewportScissor(
        this._passViewportScissorDescriptor(),
      );
      if ((overlayTables.noDepthInstanceCount ?? 0) > 0) {
        encoder.executeIndirect({
          kind: 'mesh',
          pipeline: staticPipeline(
            this._overlayNoDepthPipeline,
            this._overlayNoDepthAsPipeline,
          ),
          argsBuffer: this._visibleArgsBuffer,
          maxCommandCount: 1,
          countBuffer: this._indirectCountBuffer,
          constants: [
            this._frameSrv,
            this._visibleArgsSrv,
            drawCount,
            0,
            1,
          ],
        });
      }
      encoder.executeIndirect({
      kind: 'mesh',
      pipeline: staticPipeline(
        this._transparentPipeline,
        this._transparentAsPipeline,
      ),
      argsBuffer: this._visibleTransparentArgsBuffer,
      maxCommandCount: 1,
      countBuffer: this._indirectCountBuffer,
      constants: [
        this._frameSrv,
        this._visibleTransparentArgsSrv,
        drawCount,
        0,
      ],
      });
      if (dynamic) {
        if ((overlayTables.noDepthInstanceCount ?? 0) > 0) {
          encoder.executeIndirect({
            kind: 'mesh',
            pipeline: dynamicPipeline(
              this._overlayNoDepthPipeline,
              this._overlayNoDepthAsPipeline,
            ),
            argsBuffer: this._dynamicVisibleArgsBuffer,
            maxCommandCount: 1,
            countBuffer: this._indirectCountBuffer,
            constants: [
              dynamic.frameSrv,
              this._dynamicVisibleArgsSrv,
              dynamic.drawCount,
              0,
              1,
            ],
          });
        }
        encoder.executeIndirect({
        kind: 'mesh',
        pipeline: dynamicPipeline(
          this._transparentPipeline,
          this._transparentAsPipeline,
        ),
        argsBuffer: this._dynamicVisibleTransparentArgsBuffer,
        maxCommandCount: 1,
        countBuffer: this._indirectCountBuffer,
        constants: [
          dynamic.frameSrv,
          this._dynamicVisibleTransparentArgsSrv,
          dynamic.drawCount,
          0,
        ],
        });
      }
      if ((overlayTables.alphaParticleCount ?? 0) > 0 &&
          overlayTables.particleAlphaSrv) {
        encoder.dispatchMesh({
        pipeline: this._particleAlphaPipeline,
        workgroups: [Math.ceil(overlayTables.alphaParticleCount / 16), 1, 1],
        constants: [
          this._frameSrv,
          overlayTables.particleAlphaSrv,
          overlayTables.alphaParticleCount,
          0,
        ],
        });
      }
      if ((overlayTables.additiveParticleCount ?? 0) > 0 &&
          overlayTables.particleAdditiveSrv) {
        encoder.dispatchMesh({
        pipeline: this._particleAdditivePipeline,
        workgroups: [
          Math.ceil(overlayTables.additiveParticleCount / 16),
          1,
          1,
        ],
        constants: [
          this._frameSrv,
          overlayTables.particleAdditiveSrv,
          overlayTables.additiveParticleCount,
          0,
        ],
        });
      }
      if ((overlayTables.lineDepthCount ?? 0) > 0 &&
          overlayTables.lineSrv) {
        encoder.dispatchMesh({
        pipeline: this._linePipeline,
        workgroups: [Math.ceil(overlayTables.lineDepthCount / 16), 1, 1],
        constants: [
          this._frameSrv,
          overlayTables.lineSrv,
          overlayTables.lineDepthCount,
          0,
          0,
        ],
        });
      }
      if ((overlayTables.lineNoDepthCount ?? 0) > 0 &&
          overlayTables.lineSrv) {
        encoder.dispatchMesh({
          pipeline: this._lineNoDepthPipeline,
          workgroups: [Math.ceil(overlayTables.lineNoDepthCount / 16), 1, 1],
          constants: [
            this._frameSrv,
            overlayTables.lineSrv,
            overlayTables.lineNoDepthCount,
            0,
            overlayTables.lineDepthCount ?? 0,
          ],
        });
      }
      for (const state of gpuParticleStates) {
        encoder.dispatchMesh({
        pipeline: state.blending === 'additive'
          ? this._particleAdditivePipeline
          : this._particleAlphaPipeline,
        workgroups: [Math.ceil(state.maxParticles / 16), 1, 1],
        constants: [
          this._frameSrv,
          state.renderSrv,
          state.maxParticles,
          0,
        ],
        });
      }
      if (needsDecalPass) {
        encoder.executeIndirect({
          kind: 'mesh',
          pipeline: staticPipeline(
            this._decalPipeline,
            this._decalAsPipeline,
          ),
          argsBuffer: this._visibleDecalArgsBuffer,
          maxCommandCount: 1,
          countBuffer: this._indirectCountBuffer,
          constants: [
            this._frameSrv,
            this._visibleDecalArgsSrv,
            drawCount,
            0,
            0,
            0x3b23d70a,
          ],
        });
        if (dynamic) {
          encoder.executeIndirect({
            kind: 'mesh',
            pipeline: dynamicPipeline(
              this._decalPipeline,
              this._decalAsPipeline,
            ),
            argsBuffer: this._dynamicVisibleDecalArgsBuffer,
            maxCommandCount: 1,
            countBuffer: this._indirectCountBuffer,
            constants: [
              dynamic.frameSrv,
              this._dynamicVisibleDecalArgsSrv,
              dynamic.drawCount,
              0,
              0,
              0x3b23d70a,
            ],
          });
        }
      }
      if (wireframeDrawCount > 0) {
        encoder.executeIndirect({
          kind: 'mesh',
          pipeline: staticPipeline(
            this._wireframePipeline,
            this._wireframeAsPipeline,
          ),
          argsBuffer: this._visibleWireframeArgsBuffer,
          maxCommandCount: 1,
          countBuffer: this._indirectCountBuffer,
          constants: [
            this._frameSrv,
            this._visibleWireframeArgsSrv,
            drawCount,
            0,
            0,
            0x3b23d70a,
          ],
        });
        if (dynamic &&
            Number(batches?.dynamicTables?.wireframeInstanceCount || 0) > 0) {
          encoder.executeIndirect({
            kind: 'mesh',
            pipeline: dynamicPipeline(
              this._wireframePipeline,
              this._wireframeAsPipeline,
            ),
            argsBuffer: this._dynamicVisibleWireframeArgsBuffer,
            maxCommandCount: 1,
            countBuffer: this._indirectCountBuffer,
            constants: [
              dynamic.frameSrv,
              this._dynamicVisibleWireframeArgsSrv,
              dynamic.drawCount,
              0,
              0,
              0x3b23d70a,
            ],
          });
        }
      }
      encoder.endRenderPass();
    }
    this._recordCustomForwardPass(encoder, customDraws, drawCount === 0);
    if (this._directDiagnosticsPending &&
        (this._debugView === 'direct' || this._debugView === 'final')) {
      dispatchDirectStats();
    }
    if (this._currentPassState?.canvasOverlay === true) {
      this._recordOverlayCanvasComposite(encoder);
      if (!this._dryRunThisFrame) {
        encoder.compositeToCanvas({
          source: this._canvasTarget,
          mode: 'replace',
          opacity: 1,
        });
        if (this._frameBatch?.active === true) {
          this._frameBatch.canvasTargetCommitted = true;
          this._frameBatch.touchedDefaultBackbuffer = true;
        }
      }
      if (this._disposed ||
          this._readGpuResetGeneration() !== this._gpuResetGeneration) {
        return false;
      }
      this._presentCommittedShellFrame();
      return encoder.submit(true);
    }
    if (this._useDlssRrThisFrame) dispatchDlssRr();
    else if (this._useDlssSrThisFrame) dispatchDlssSr();
    else if (this._useFsr3ThisFrame) dispatchFsr3();
    if (this._enableVolumetric && !rawDebugOutput &&
        !this._recordingRenderTarget) {
      acquireTransient(this._volumetricTexture);
      acquireTransient(this._volumetricSmoothTexture);
      encoder.dispatchCompute({
        pipeline: this._volumetricPipeline,
        workgroups: [
          Math.ceil(this._targetWidth / 16),
          Math.ceil(this._targetHeight / 16),
          1,
        ],
        constants: [this._frameSrv, this._volumetricUav],
        uavs: [this._volumetricTexture],
      });
      dispatchVolumetricSmooth();
      releaseTransient(this._volumetricTexture);
    }
      if (this._enablePostProcessing && !this._recordingRenderTarget) {
      if (this._bloomActiveThisFrame && !rawDebugOutput) {
        dispatchBloom();
      }
      encoder.dispatchCompute({
        pipeline: this._postOutputPipeline,
        workgroups: [
          Math.ceil(this._outputWidth / 8),
          Math.ceil(this._outputHeight / 8),
          1,
        ],
        constants: [this._frameSrv, this._recordUav, this._canvasUav],
        srvs: [
          this._useUpscalerThisFrame
            ? this._dlssColorOut
            : this._compositeOut,
          activeDepthTexture,
        ].filter(Boolean),
        uavs: this._recordTarget
          ? [this._recordTarget, this._canvasTarget]
          : [this._canvasTarget],
      });
      if (this._bloomActiveThisFrame && !rawDebugOutput) {
        releaseTransient(this._bloomUpsample0);
      }
      if (this._enableVolumetric && !rawDebugOutput &&
          !this._recordingRenderTarget) {
        releaseTransient(this._volumetricSmoothTexture);
      }
    }
    dispatchDryRunValidation();
    if (!this._dryRunThisFrame || this._recordingRenderTarget) {
      if (!this._recordNativeRenderTargetCopy(false, encoder)) {
        if (!this._dryRunThisFrame) {
          encoder.compositeToCanvas({
            source: this._canvasTarget,
            mode: 'replace',
            opacity: 1,
          });
        }
        if (!this._recordingRenderTarget && this._frameBatch?.active === true) {
          this._frameBatch.canvasTargetCommitted = true;
          this._frameBatch.touchedDefaultBackbuffer = true;
        }
      }
    }
    this._recordCubeCaptureProbe(encoder, false);
    if (this._disposed ||
        this._readGpuResetGeneration() !== this._gpuResetGeneration) {
      return false;
    }
    this._presentCommittedShellFrame();
    return encoder.submit(true);
  }

  _recordNativeRenderTargetCopy(binary, encoder) {
    const target = this._recordingRenderTarget;
    const record = target
      ? this._nativeRenderTargets.get(target)
      : null;
    const pipeline = record?.isCube
      ? this._cubeFaceCopyPipeline
      : this._targetCopyPipeline;
    if (!target || !record || !pipeline?.handle) {
      return false;
    }
    const dispatch = (descriptor) => {
      if (binary) this._writer.dispatchCompute(descriptor);
      else encoder.dispatchCompute(descriptor);
    };
    const flipY = !record.isCube;
    const colorFlags = (flipY ? 1 : 0) |
      (record.colorSpace === 'srgb' ? 4 : 0);
    const descriptor = {
      pipeline,
      uavs: [record.gpuTexture],
      workgroups: [
        Math.ceil(record.width / 8),
        Math.ceil(record.height / 8),
        1,
      ],
      constants: new Uint32Array([
        this._descriptorIndex(this._compositeOut, 'srv'),
        record.uav,
        record.width,
        record.height,
        this._targetWidth,
        this._targetHeight,
        colorFlags,
        record.isCube
          ? Math.max(0, Math.min(5, this._activeCubeFace))
          : 0,
      ]),
    };
    dispatch(descriptor);
    if (record.depthSrvTexture) {
      const depthSource = this._stencilPathActive && this._depthStencil
        ? this._depthStencil
        : this._depth;
      dispatch({
        pipeline: this._depthTargetCopyPipeline,
        uavs: [record.depthSrvTexture],
        workgroups: [
          Math.ceil(record.width / 8),
          Math.ceil(record.height / 8),
          1,
        ],
        constants: new Uint32Array([
          this._descriptorIndex(depthSource, 'srv'),
          record.depthUav,
          record.width,
          record.height,
          record.width,
          record.height,
          (flipY ? 1 : 0) | 2,
          0,
        ]),
      });
    }
    record.version++;
    record.authoritativeSurface = 'gpuTexture';
    record.gpuTextureSyncedVersion = record.version;
    if (!this._dryRunThisFrame) {
      target.__casimirD3d12RenderedVersion =
        Math.trunc(Number(target.__casimirD3d12RenderedVersion) || 0) + 1;
    }
    this._stats.nativeRenderTargetCopyCount =
      Number(this._stats.nativeRenderTargetCopyCount || 0) + 1;
    if (target.texture?.__casimirExternalColor) {
      target.texture.__casimirExternalColor.version = record.version;
      target.texture.version =
        (Number(target.texture.version) || 0) + 1;
    }
    if (target.depthTexture?.__casimirExternalColor) {
      target.depthTexture.__casimirExternalColor.version = record.version;
      target.depthTexture.version =
        (Number(target.depthTexture.version) || 0) + 1;
    }
    return true;
  }

  _updateDiagnostics() {
    const diagnostic = this._gpu.getLastShaderDiag();
    const name = this._compileHandles.get(diagnostic?.shaderHandle);
    if (name && diagnostic.seq > 0) {
      this._compileDiagnostics.set(name, {
        ok: diagnostic.ok === true,
        warningCount: diagnostic.warningCount || 0,
        message: diagnostic.message || '',
      });
    }
    return diagnostic;
  }

  primeFrame(options = {}) {
    if (this._disposed) return false;
    if (!this.isNative) {
      this._fallback?.render?.({ children: [] }, {});
      return false;
    }
    if (options?.preserveWebGlState === true) {
      const width = Math.max(1, Math.trunc(this._width * this._pixelRatio));
      const height = Math.max(1, Math.trunc(this._height * this._pixelRatio));
      this._gpu?.setTargetCanvasSize?.(width, height);
      this._lastTargetCanvasW = width;
      this._lastTargetCanvasH = height;
    } else {
      this._presentShellFrame();
    }
    if (!this._initialized) {
      if (this._pendingPipelineModules) {
        if (performance.now() >= this._shaderCompileNotBefore) {
          this._createPipelinesFromModules(this._pendingPipelineModules);
        } else {
          this._gpu.createCommandEncoder().submit(true);
        }
      } else {
        this._createNativeResources();
        if (
          this._pendingPipelineModules &&
          performance.now() >= this._shaderCompileNotBefore
        ) {
          this._createPipelinesFromModules(
            this._pendingPipelineModules);
        }
      }
      return false;
    }
    this._updateDiagnostics();
    this._reportNativeDiagnostics();
    if (this._resourceWarmup > 0) this._resourceWarmup--;
    const submitted =
      this._gpu.createCommandEncoder().submit(true);
    this._maybeCompletePipelineWarmup();
    return submitted;
  }

  _publishRuntimeHealth() {
    const stats = this.getStats();
    const activeDxrPasses = Array.isArray(stats?.passTimings?.passes)
      ? stats.passTimings.passes
        .map((pass) => String(pass?.name || ''))
        .filter((name) =>
          /RayTracing|DXR|ReSTIR|PathTracing/i.test(name),
        )
      : [];
    return publishRuntimeHealth({
      presentationBackend: stats.presentationBackend,
      dxrActive: this.isNative && activeDxrPasses.length > 0,
      activeDxrPasses,
      rendererErrorSeq: Number(stats.errorSeq || 0),
      physicsErrorSeq: Number(
        globalThis.__casimirPhysicsDiagnostics?.errorSeq || 0,
      ),
    });
  }

  getRuntimeHealth() {
    this._publishRuntimeHealth();
    return collectRuntimeHealth();
  }

  get frameBatchActive() {
    return this._frameBatch?.active === true;
  }

  beginFrameBatch() {
    if (this._frameBatch?.active === true) return false;
    this._harvestCompletedRenderTargetReadbacks();
    this._writer?.reset?.();
    this._frameBatch = {
      active: true,
      passIndex: 0,
      bridges: new Set(),
      previousBridge: this._bridge,
      finalize: null,
      pendingCompositeFinalize: null,
      canvasTargetCommitted: false,
      primary3dPassRecorded: false,
      primary3dPassIndex: -1,
      layer2AnchoredPassCount: 0,
      primaryActiveUpscaler: 'off',
      primaryAtrousActive: false,
      primaryRenderWidth: 0,
      primaryRenderHeight: 0,
      shellPresented: false,
      touchedDefaultBackbuffer: false,
      renderTargets: new Set(),
      pendingReadbacks: [],
      readbackBytesUsed: 0,
    };
    return true;
  }

  recordPass(scene, camera) {
    if (!this.frameBatchActive) this.beginFrameBatch();
    return this.render(scene, camera);
  }

  endFrameBatch() {
    const batch = this._frameBatch;
    if (!batch?.active) return false;
    let submitted = false;
    const isDryRunBatch = this._dryRunThisFrame === true;
    try {
      this._harvestCompletedRenderTargetReadbacks();
      const hasGpuWork =
        batch.touchedDefaultBackbuffer ||
        batch.passIndex > 0;
      const hasPendingReadbacks =
        this._useBinaryFastPath &&
        batch.pendingReadbacks?.length > 0 &&
        batch.readbackBytesUsed > 0 &&
        Boolean(this._renderTargetReadbackBuffer?.buffer?.handle);
      if (hasPendingReadbacks) {
        for (const entry of batch.pendingReadbacks) {
          if (entry.recordedInline) continue;
          this._writer.dispatchCompute({
            pipeline: this._readRenderTargetPipeline,
            workgroups: [
              Math.ceil(entry.copyWidth / 8),
              Math.ceil(entry.copyHeight / 8),
              1,
            ],
            srvs: [entry.sourceTexture].filter(Boolean),
            uavs: [this._renderTargetReadbackBuffer.buffer],
            constants: new Uint32Array([
              entry.sourceSrv,
              entry.destinationUav,
              entry.copyWidth,
              entry.copyHeight,
              entry.sourceX,
              entry.sourceY,
              entry.face,
              entry.rawFloat ? 1 : 0,
              entry.offsetBytes,
              0,
              0,
              0,
            ]),
          });
        }
        const nextSequence =
          (((this._renderTargetReadbackRequestId || 0) & 0x3fffffff) + 1) &
          0x3fffffff;
        const requestId = (0x40000000 | Math.max(1, nextSequence)) >>> 0;
        this._renderTargetReadbackRequestId = requestId;
        this._pendingReadbackBatches.set(requestId, batch.pendingReadbacks);
        if (this._pendingReadbackBatches.size > 16) {
          const oldest = this._pendingReadbackBatches.keys().next().value;
          this._pendingReadbackBatches.delete(oldest);
        }
        this._writer.readbackBuffer({
          buffer: this._renderTargetReadbackBuffer.buffer,
          offsetBytes: 0,
          dataBytes: batch.readbackBytesUsed,
          requestId,
        });
      }
      if (typeof batch.finalize === 'function') {
        submitted = batch.finalize() === true;
      } else if (this._useBinaryFastPath &&
                 this._writer.byteLength > 0) {
        submitted = this._gpu.submitBinaryCommands(
          this._writer.toUint8Array(),
          this._binarySubmissionActive(batch, hasPendingReadbacks),
        );
      }
      if (!isDryRunBatch && submitted) {
        this._presentCommittedShellFrame(batch);
      }
      if (submitted && hasPendingReadbacks) {
        this._stats.renderTargetReadbackSubmitted++;
      }
      if (submitted) {
        for (const bridge of batch.bridges) bridge?.commitFrame?.();
        for (const target of batch.renderTargets) {
          const baked = Math.max(
            0,
            Math.trunc(Number(target.__casimirWebGlBakedVersion) || 0),
          );
          target.__casimirD3d12RenderedVersion = Math.max(
            1,
            Math.trunc(
              Number(target.__casimirD3d12RenderedVersion) || 0,
            ),
            baked,
          );
        }
        this._stats.submitResult = true;
        this._stats.framesExecuted++;
        this._frameIndex++;
      } else {
        this._stats.submitResult = false;
      }
    } finally {
      this._stats.lastFramePassCount = Number(batch.passIndex || 0);
      this._stats.lastFramePrimary3dPassIndex =
        batch.primary3dPassIndex == null ? -1 : batch.primary3dPassIndex;
      this._stats.layer2AnchoredPassCount =
        Number(batch.layer2AnchoredPassCount || 0);
      this._stats.lastFrameActiveUpscaler =
        batch.primaryActiveUpscaler || 'off';
      this._stats.lastFrameAtrousActive =
        batch.primaryAtrousActive === true;
      this._stats.lastFramePrimaryRenderWidth =
        Number(batch.primaryRenderWidth || 0);
      this._stats.lastFramePrimaryRenderHeight =
        Number(batch.primaryRenderHeight || 0);
      this._frameBatch = null;
      this._currentPassState = null;
      this._currentTileRect = null;
      this._currentViewportRect = null;
      this._currentScissorRect = null;
      this._activateTransientSlot(this._baseTransientSlot);
      this._bridge = batch.previousBridge || this._bridge;
      this._writer.reset();
    }
    return submitted;
  }

  flushFrameBatch() {
    return this.endFrameBatch();
  }

  _binarySubmissionActive(batch = this._frameBatch, hasPendingReadbacks = false) {
    if (this._dryRunThisFrame === true || this._dryRunDispatchIssued === true) {
      this._gpu?.setTargetCanvasSize?.(this._outputWidth, this._outputHeight);
    }
    return batch?.touchedDefaultBackbuffer === true ||
      Number(batch?.passIndex || 0) > 0 ||
      this._dryRunThisFrame === true ||
      this._dryRunDispatchIssued === true ||
      hasPendingReadbacks === true;
  }

  _recordDryRunCounterReset(command) {
    if (!command || !this._dryRunPipeline || !this._dryRunCounterBuffer) return;
    command.dispatchCompute({
      pipeline: this._dryRunPipeline,
      workgroups: [1, 1, 1],
      uavs: [this._dryRunCounterBuffer],
      constants: new Uint32Array([
        0,
        this._dryRunCounterUav,
        0,
        0,
        1,
      ]),
    });
  }

  async renderAsync(scene, camera) {
    if (!this._initialized) await this.init();
    return this.render(scene, camera);
  }

  render(scene, camera) {
    if (!this.frameBatchActive) {
      this.beginFrameBatch();
      let recorded = false;
      try {
        recorded = this._renderBatchPass(scene, camera);
      } finally {
        const flushed = this.endFrameBatch();
        if (recorded) recorded = flushed;
      }
      return recorded;
    }
    return this._renderBatchPass(scene, camera);
  }

  _scopeToLayer1PassState() {
    const savedBridgeJitter = this._bridge?._jitterEnabled === true;
    this._layer2 = normalizeLayer2({});
    this._enableVolumetric = false;
    this._bloomActiveThisFrame = false;
    this._useDlssRrThisFrame = false;
    this._useDlssSrThisFrame = false;
    this._useFsr3ThisFrame = false;
    this._useUpscalerThisFrame = false;
    this._useAtrousThisFrame = false;
    if (this._bridge) {
      this._bridge._rayTracingEnabled = false;
      this._bridge._jitterEnabled = false;
    }
    return savedBridgeJitter;
  }

  _capturePassReentryState(transientSlot = this._baseTransientSlot) {
    const resources = {
      rt0: this._rt0,
      rt1: this._rt1,
      rt2: this._rt2,
      rt3: this._rt3,
      depth: this._depth,
      depthStencil: this._depthStencil,
      lightingOut: this._lightingOut,
      compositeOut: this._compositeOut,
    };
    return {
      passState: this._currentPassState,
      recordingRenderTarget: this._recordingRenderTarget,
      tileRect: this._currentTileRect,
      viewportRect: this._currentViewportRect,
      scissorRect: this._currentScissorRect,
      bridge: this._bridge,
      renderWorkspace: this._activeRenderWorkspace,
      resources,
      targetWidth: this._targetWidth,
      targetHeight: this._targetHeight,
      transientSlot,
      frameUniformBuffer: this._frameUniformBuffer,
      frameSrv: this._frameSrv,
    };
  }

  _restorePassReentryState(saved) {
    if (!saved) return;
    this._currentPassState = saved.passState;
    this._recordingRenderTarget = saved.recordingRenderTarget;
    this._currentTileRect = saved.tileRect;
    this._currentViewportRect = saved.viewportRect;
    this._currentScissorRect = saved.scissorRect;
    this._bridge = saved.bridge;
    this._activateRenderWorkspaceResources(
      saved.resources,
      saved.targetWidth,
      saved.targetHeight,
    );
    this._activeRenderWorkspace = saved.renderWorkspace;
    this._activateTransientSlot(saved.transientSlot);
    this._frameUniformBuffer = saved.frameUniformBuffer;
    this._frameSrv = saved.frameSrv;
  }

  _renderBatchPass(scene, camera) {
    const previousInRenderBatchPass = this._inRenderBatchPass;
    this._inRenderBatchPass = true;
    try {
      return this._renderBatchPassImpl(scene, camera);
    } finally {
      this._inRenderBatchPass = previousInRenderBatchPass;
    }
  }

  _renderBatchPassImpl(scene, camera) {
    if (this._disposed) return false;
    registerTslNodeBuilder(this.THREE?.NodeBuilder, this._sourceRenderer);
    const renderStartedAt = performance.now();
    const resetGeneration = this._readGpuResetGeneration();
    if (resetGeneration !== this._gpuResetGeneration) {
      this._gpuResetDetectedCount++;
      this._lastRenderOutcome = 'gpu-reset-generation-changed';
      return false;
    }
    if (scene) this._lastScene = scene;
    if (camera) this._lastCamera = camera;
    if (!this.isNative) {
      const rendered = this._fallback?.render?.(scene, camera);
      this._publishRuntimeHealth();
      return rendered;
    }
    this._recordingRenderTarget = this._renderTarget;
    if (this._recordingRenderTarget &&
        !this._ensureNativeRenderTarget(this._recordingRenderTarget)) {
      this._renderTargetFallbackReason = 'native-render-target-allocation-failed';
      return false;
    }
    if (!this._initialized) {
      this._lastRenderOutcome = 'renderer-not-initialized';
      if (this._pendingPipelineModules) {
        if (performance.now() >= this._shaderCompileNotBefore) {
          this._createPipelinesFromModules(this._pendingPipelineModules);
        } else {
          this._gpu.createCommandEncoder().submit(true);
        }
      } else {
        this._createNativeResources();
        if (
          this._pendingPipelineModules &&
          performance.now() >= this._shaderCompileNotBefore
        ) {
          this._createPipelinesFromModules(
            this._pendingPipelineModules);
        }
      }
      return false;
    }
    this._maybeCompletePipelineWarmup();
    const refreshDiagnostics = (this._frameIndex % 60) === 0;
    if (refreshDiagnostics) {
      this._updateDiagnostics();
      this._reportNativeDiagnostics();
    }
    if (this._resourceWarmup > 0) {
      this._lastRenderOutcome = 'resource-warmup';
      this._resourceWarmup--;
      this._gpu.createCommandEncoder().submit(true);
      const warmupError = this._gpu.getLastError();
      if (warmupError?.seq > 0) {
        this._warmupError = {
          seq: Number(warmupError.seq),
          code: String(warmupError.code || ''),
          phase: String(warmupError.phase || ''),
          context: String(warmupError.context || ''),
          message: String(warmupError.message || ''),
        };
      }
      this._reportNativeDiagnostics();
      return false;
    }
    if (!this._activateRenderTargetWorkspace(this._recordingRenderTarget)) {
      this._renderTargetFallbackReason = 'render-target-workspace-unavailable';
      return false;
    }
    if (this._targetWidth <= 0 || this._targetHeight <= 0) return false;
    this._lastRenderOutcome = 'target-not-ready';
    const batch = this._frameBatch;
    if (this._recordingRenderTarget &&
        this._dryRunThisFrame !== true) {
      batch.renderTargets.add(this._recordingRenderTarget);
    }
    const passIndex = batch.passIndex++;
    const effectiveClearColor =
      (this.autoClear === true && this.autoClearColor === true) ||
      this._pendingClear.color === true;
    const effectiveClearDepth =
      (this.autoClear === true && this.autoClearDepth === true) ||
      this._pendingClear.depth === true;
    const effectiveClearStencil =
      (this.autoClear === true && this.autoClearStencil === true) ||
      this._pendingClear.stencil === true;
    const overrideMaterial = scene?.overrideMaterial ?? null;
    const perspectiveCamera =
      camera?.isPerspectiveCamera === true ||
      (camera?.isArrayCamera === true &&
       Array.isArray(camera.cameras) &&
       camera.cameras.some((entry) => entry?.isPerspectiveCamera === true));
    const isCanvasOverlayPass =
      !this._recordingRenderTarget &&
      batch.canvasTargetCommitted === true &&
      effectiveClearColor === false &&
      batch.primary3dPassRecorded === true &&
      perspectiveCamera &&
      overrideMaterial == null;
    if (isCanvasOverlayPass) {
      const resources = this._renderWidth === this._outputWidth &&
          this._renderHeight === this._outputHeight
        ? this._baseRenderWorkspace
        : this._ensureRenderTargetWorkspace(
            this._outputWidth, this._outputHeight, false);
      if (!resources) return false;
      this._activateRenderWorkspaceResources(
        resources,
        this._outputWidth,
        this._outputHeight,
      );
    }
    const passState = {
      passIndex,
      effectiveClearColor,
      effectiveClearDepth,
      effectiveClearStencil,
      canvasOverlay: isCanvasOverlayPass,
    };
    this._currentPassState = passState;
    const passView = this._resolvePassViewState(
      this._recordingRenderTarget,
    );
    passState.tileRect = passView.tileRect;
    this._currentTileRect = passView.tileRect;
    this._currentViewportRect = passView.viewport;
    this._currentScissorRect = passView.scissor;
    const passTransientSlot =
      this._ensurePassTransientSlot(passIndex, false);
    this._activateTransientSlot(passTransientSlot);
    this._pendingClear = { color: false, depth: false, stencil: false };
    const passReentryState =
      this._capturePassReentryState(passTransientSlot);
    if (this._renderTarget == null && this._dryRunThisFrame !== true) {
      batch.touchedDefaultBackbuffer = true;
    }
    this._pmremGenerator?.advanceDeferredPrepass?.();
    if (scene) {
      scene._casimirWidth = this._recordingRenderTarget?.width ||
        this._targetWidth;
      scene._casimirHeight = this._recordingRenderTarget?.height ||
        this._targetHeight;
      this._ensureScenePmremEnvironment(scene);
    }
    if ((this._frameIndex % 30) === 0) {
      this._refreshLayer2FromHost();
    }
    const nativeTargetRecord = this._recordingRenderTarget
      ? this._nativeRenderTargets.get(this._recordingRenderTarget)
      : null;
    const outputArea = Math.max(
      1, this._outputWidth * this._outputHeight);
    const passViewportArea =
      passView.viewport.width * passView.viewport.height;
    const targetRecord = this._recordingRenderTarget != null;
    const primary3dPassCandidate =
      batch.primary3dPassRecorded !== true &&
      perspectiveCamera &&
      overrideMaterial == null &&
      nativeTargetRecord?.isCube !== true &&
      camera?.isCubeCamera !== true &&
      (targetRecord
        ? passViewportArea >= 0.5 * outputArea
        : passViewportArea >=
          0.5 * this._targetWidth * this._targetHeight);
    let isPrimary3dPass = false;
    let layer1Scoped = false;
    const savedLayer2 = this._layer2;
    const savedEnableVolumetric = this._enableVolumetric;
    const savedBloomActive = this._bloomActiveThisFrame;
    let savedBridgeJitter = false;
    try {
    const profileStart = performance.now();
    const sceneBridge = this._bridgeForScene(scene, overrideMaterial);
    this._bridge = sceneBridge;
    batch.bridges.add(sceneBridge);
    if (!primary3dPassCandidate && !layer1Scoped) {
      savedBridgeJitter = this._scopeToLayer1PassState();
      layer1Scoped = true;
    }
    this._resolveScenePassTier(scene);
    if (primary3dPassCandidate && this._bridge) {
      this._bridge._jitterEnabled = this._upscaler !== 'off';
    }
    if (this._bridge) {
      this._bridge._rayTracingEnabled =
        this._layer2.restirGi ||
        this._layer2.dxrReflections ||
        this._layer2.rtao ||
        this._layer2.dxrShadows;
      this._bridge.clippingPlanes = Array.isArray(this.clippingPlanes)
        ? this.clippingPlanes.slice()
        : [];
      this._bridge.localClippingEnabled =
        this.localClippingEnabled === true;
    }
    const frame = this._bridge.sync(scene, camera);
    this._restorePassReentryState(passReentryState);
    this._prepareStencilFrame(frame, passReentryState);
    const profileAfterSync = performance.now();
    const particleNow = performance.now();
    const particleDelta = this._lastGpuParticleTimestamp > 0
      ? Math.max(
        0.0,
        Math.min(0.05, (particleNow - this._lastGpuParticleTimestamp) / 1000),
      )
      : 1 / 60;
    this._lastGpuParticleTimestamp = particleNow;
    this._gpuParticleFrameStates =
      (frame.tableState?.gpuParticleSystems ?? [])
        .map((system) => system._getFrameState?.(particleDelta))
        .filter(Boolean);
    const capabilities = this._host?.getCapabilities?.() ?? {};
    const dlssRrCapable = capabilities.dlssRR !== false;
    const dlssSrCapable = capabilities.dlssSr !== false;
    const requestsDlss = this._upscaler === 'auto' ||
        this._upscaler === 'dlss_sr' || this._upscaler === 'dlss_rr';
    const wantsRr = this._denoiserMode === 'dlss_rr' ||
        (this._denoiserMode === 'auto' && dlssRrCapable);
    this._useDlssRrThisFrame =
        primary3dPassCandidate &&
        !this._recordingRenderTarget &&
        this._scenePassTier === 'full' &&
        this._dlssRrAvailable && requestsDlss &&
        wantsRr && dlssRrCapable &&
        this._debugView === 'final';
    this._useDlssSrThisFrame =
        primary3dPassCandidate &&
        !this._useDlssRrThisFrame &&
        !this._recordingRenderTarget &&
        this._scenePassTier === 'full' &&
        this.isNative && requestsDlss && dlssSrCapable &&
        this._upscaler !== 'dlss_rr' &&
        this._debugView === 'final';
    this._useFsr3ThisFrame =
        primary3dPassCandidate &&
        !this._useDlssRrThisFrame && !this._useDlssSrThisFrame &&
        !this._recordingRenderTarget &&
        this._scenePassTier === 'full' &&
        (this._upscaler === 'fsr3' ||
         (this._upscaler === 'auto' &&
          !this._useDlssRrThisFrame && !this._useDlssSrThisFrame)) &&
        this._debugView === 'final';
    this._useUpscalerThisFrame =
        this._useDlssRrThisFrame || this._useDlssSrThisFrame ||
        this._useFsr3ThisFrame;
    const anyRayTracingEnabled =
      this._layer2.restirGi || this._layer2.dxrReflections ||
      this._layer2.rtao || this._layer2.dxrShadows;
    const denoiseBuffersFitTarget =
      this._targetWidth <=
        Math.max(this._renderWidth, this._outputWidth) &&
      this._targetHeight <=
        Math.max(this._renderHeight, this._outputHeight);
    this._useAtrousThisFrame =
        primary3dPassCandidate &&
        (!this._recordingRenderTarget ||
         (anyRayTracingEnabled && denoiseBuffersFitTarget)) &&
        (this._denoiserMode === 'atrous' ||
        (this._denoiserMode === 'auto' && !this._useDlssRrThisFrame));
    if (this._useUpscalerThisFrame) {
      const view = camera.matrixWorldInverse?.elements
        ? new Float32Array(camera.matrixWorldInverse.elements)
        : new Float32Array(frame.cameraState.viewMatrix);
      const projection = new Float32Array(
        frame.cameraState.standardGlProjMatrix,
      );
      this._dlssViewMatrix = view;
      this._dlssProjectionMatrix = projection;
      this._dlssPreviousViewForFrame =
          this._dlssPreviousView ?? new Float32Array(view);
      this._dlssPreviousProjectionForFrame =
          this._dlssPreviousProjection ?? new Float32Array(projection);
      const jitterX = Number(frame.cameraState.jitterPx?.[0]);
      const jitterY = Number(frame.cameraState.jitterPx?.[1]);
      this._frameJitterX =
          Number.isFinite(jitterX) ? jitterX : 0;
      this._frameJitterY =
          Number.isFinite(jitterY) ? jitterY : 0;
      this._frameCameraPosition = [
        ...frame.cameraState.cameraPos,
        1,
      ];
      const now = performance.now();
      this._dlssFrameTimeMs = this._lastRenderTimestamp > 0
        ? Math.min(100, Math.max(1, now - this._lastRenderTimestamp))
        : 16.67;
      this._lastRenderTimestamp = now;
    }
    const tables = this._activeTables(frame);
    const hasMeshWork = !!tables && tables.drawCount > 0 &&
      !!tables.vertexSrv && !!tables.materialSrv && !!tables.instanceSrv;
    const hasOverlayWork = !!tables &&
      ((tables.particleCount ?? 0) > 0 ||
       (tables.lineSegmentCount ?? 0) > 0 ||
       (tables.gpuParticleSystemCount ?? 0) > 0);
    const customShaderDraws =
      this._collectCustomShaderDraws(
        scene,
        camera,
        overrideMaterial,
        {
          outputEncodingMode:
            !this._recordingRenderTarget &&
            this._enablePostProcessing ? 1 : 0,
        },
      );
    this._restorePassReentryState(passReentryState);
    const hasCustomWork = customShaderDraws.length > 0;
    if (!tables || (!hasMeshWork && !hasOverlayWork && !hasCustomWork)) {
      this._lastRenderOutcome = 'no-renderable-work';
      if (!effectiveClearColor) return false;
      const cleared = this._submitExplicitEmptyClear();
      if (!cleared) this._lastRenderOutcome = 'explicit-clear-submit-failed';
      return cleared;
    }
    const fullscreenCustomQuadPass = this._isFullscreenCustomQuadPass(
      scene,
      camera,
      tables,
      customShaderDraws,
      hasOverlayWork,
      hasMeshWork,
    );
    if (fullscreenCustomQuadPass) {
      if (!layer1Scoped) {
        savedBridgeJitter = this._scopeToLayer1PassState();
        layer1Scoped = true;
      }
    } else if (primary3dPassCandidate) {
      isPrimary3dPass = true;
      batch.primary3dPassRecorded = true;
      batch.primary3dPassIndex = passIndex;
      if (layer2Bits(this._layer2) !== 0 || this._upscaler !== 'off') {
        batch.layer2AnchoredPassCount++;
      }
      batch.primaryActiveUpscaler = this._useDlssRrThisFrame
        ? 'dlss_rr'
        : this._useDlssSrThisFrame
          ? 'dlss_sr'
          : this._useFsr3ThisFrame ? 'fsr3' : 'off';
      batch.primaryAtrousActive = this._useAtrousThisFrame === true;
      batch.primaryRenderWidth = this._targetWidth || this._renderWidth || 0;
      batch.primaryRenderHeight = this._targetHeight || this._renderHeight || 0;
      passState.isPrimary3dPass = true;
      if (this._customGiPass) {
        this._customGiPass(frame);
      } else if (typeof this._engineGiHook === 'function') {
        this._engineGiHook(frame);
      }
    }
    if (fullscreenCustomQuadPass) {
      const targetRecord = this._recordingRenderTarget
        ? this._nativeRenderTargets.get(this._recordingRenderTarget)
        : null;
      const hasFastDepthAttachment = Boolean(
        targetRecord?.workspace?.depth?.handle &&
        this._recordingRenderTarget?.depthBuffer !== false,
      );
      const fastDraws = this._collectCustomShaderDraws(
        scene,
        camera,
        overrideMaterial,
        {
          colorFormat: targetRecord?.format ?? 'rgba16float',
          depthFormat: hasFastDepthAttachment ? 'depth32float' : 'none',
          outputEncodingMode: 0,
        },
      );
      this._restorePassReentryState(passReentryState);
      const binary = this._useBinaryFastPath;
      if (!this._frameBatch?.active) {
        this._writer.reset();
      }
      const encoder = binary ? null : this._gpu.createCommandEncoder();
      const command = binary ? this._writer : encoder;
      const prepassOps = this._pendingPrepassOps;
      this._pendingPrepassOps = [];
      for (const op of prepassOps) {
        if (op.op === 'casimirComputePass') {
          op.pass.record(command, this._gpu, op.overrides || {});
        } else if (op.op === 'dispatchCompute') {
          command.dispatchCompute({
            pipeline: op.pipeline,
            srvs: op.srvs ?? [],
            uavs: op.uavs ?? [],
            workgroups: op.workgroups ?? [1, 1, 1],
            constants: op.constants ?? null,
          });
        } else if (op.op === 'readbackBuffer') {
          const descriptor = {
            buffer: op.buffer,
            offsetBytes: op.offsetBytes ?? 0,
            dataBytes: op.dataBytes ?? 0,
            requestId: op.requestId ?? 0,
          };
          if (binary) command.readbackBuffer(descriptor);
          else encoder.readbackBuffer(op.buffer, descriptor);
        }
      }
      this._lastRecordedPassStats = {
        customDrawCount: fastDraws.length,
        visibleMeshlets: fastDraws.length,
        fullscreenFastPass: null,
      };
      const recorded = this._recordFullscreenCustomFastPass(
        command,
        fastDraws,
        {
          clear: effectiveClearColor,
          clearDepth: effectiveClearDepth,
        },
      );
      if (!recorded) return false;
      this._stats.customDrawCount = fastDraws.length;
      this._stats.visibleMeshlets = fastDraws.length;
      this._stats.binaryFastPath = binary;
      if (binary) {
        if (this._frameBatch?.active) {
          this._lastRenderOutcome = 'recorded-in-batch';
          return true;
        }
        const submitted = this._gpu.submitBinaryCommands(
          this._writer.toUint8Array(),
          true,
        );
        this._stats.submitResult = submitted === true;
        this._lastRenderOutcome =
          submitted ? 'submitted' : 'native-submit-rejected';
        return submitted;
      }
      const submitted = encoder.submit(true);
      this._stats.submitResult = submitted === true;
      this._lastRenderOutcome =
        submitted ? 'submitted' : 'native-submit-rejected';
      return submitted;
    }
    const dynamicTables = this._dynamicTables(frame);
    if (dynamicTables) {
      this._activateTransientSlot(
        this._ensurePassTransientSlot(passIndex, true),
      );
    }
    const primaryMeshletAsset = getMeshletAssets(frame)[0] ?? null;
    this._stats.staticDeformedVertexOffsetSrv =
      primaryMeshletAsset
        ? tables.deformedVertexOffsetSrv ?? 0
        : 0;
    this._stats.dynamicDeformedVertexOffsetSrv =
      dynamicTables?.deformedVertexOffsetSrv ??
      (primaryMeshletAsset
        ? 0
        : tables.deformedVertexOffsetSrv ?? 0);
    const mergedRayTracing = this._prepareMergedRayTracing(
      frame,
      tables,
      dynamicTables,
    );
    this._ensureVisibleArgsCapacity(tables.drawCount);
    this._gpu.writeBuffer(
      this._visibleArgsBuffer,
      0,
      ZERO_INDIRECT_ARGS,
    );
    this._gpu.writeBuffer(
      this._visibleDoubleArgsBuffer,
      0,
      ZERO_INDIRECT_ARGS,
    );
    const decalDrawCount = Number(frame.surfaceDecalCount || 0);
    const wireframeDrawCount = Number(frame.wireframeInstanceCount || 0);
    const transparentDrawCount = Math.max(
      0,
      Number(frame.transparentInstanceCount || 0) -
        decalDrawCount -
        wireframeDrawCount,
    );
    const overlayDrawCount =
      Number(frame.alphaParticleCount || 0) +
      Number(frame.additiveParticleCount || 0) +
      Number(frame.lineSegmentCount || 0) +
      Number(frame.spriteCount || 0) +
      Number(frame.gpuParticleSystemCount || 0);
    if (transparentDrawCount > 0 ||
        Number(frame.transparentInstanceCount || 0) > 0) {
      this._gpu.writeBuffer(
        this._visibleTransparentArgsBuffer,
        0,
        ZERO_INDIRECT_ARGS,
      );
    }
    if (decalDrawCount > 0) {
      this._gpu.writeBuffer(
        this._visibleDecalArgsBuffer,
        0,
        ZERO_INDIRECT_ARGS,
      );
    }
    if (wireframeDrawCount > 0) {
      this._gpu.writeBuffer(
        this._visibleWireframeArgsBuffer,
        0,
        ZERO_INDIRECT_ARGS,
      );
    }
    let dynamic = null;
    if (dynamicTables) {
      this._ensureDynamicVisibleArgsCapacity(dynamicTables.drawCount);
      for (const buffer of [
        this._dynamicVisibleArgsBuffer,
        this._dynamicVisibleDoubleArgsBuffer,
      ]) {
        this._gpu.writeBuffer(
          buffer,
          0,
          ZERO_INDIRECT_ARGS,
        );
      }
      if (Number(dynamicTables.transparentInstanceCount || 0) > 0) {
        this._gpu.writeBuffer(
          this._dynamicVisibleTransparentArgsBuffer,
          0,
          ZERO_INDIRECT_ARGS,
        );
      }
      if (decalDrawCount > 0) {
        this._gpu.writeBuffer(
          this._dynamicVisibleDecalArgsBuffer,
          0,
          ZERO_INDIRECT_ARGS,
        );
      }
      if (Number(dynamicTables.wireframeInstanceCount || 0) > 0) {
        this._gpu.writeBuffer(
          this._dynamicVisibleWireframeArgsBuffer,
          0,
          ZERO_INDIRECT_ARGS,
        );
      }
    }
    const arrayCameras = [];
    if (camera?.isArrayCamera === true &&
        Array.isArray(camera.cameras) && camera.cameras.length > 0) {
      const count = Math.min(ARRAY_CAMERA_MAX, camera.cameras.length);
      const fullWidth = this._targetWidth;
      const fullHeight = this._targetHeight;
      for (let index = 0; index < count; index++) {
        const subcamera = camera.cameras[index];
        subcamera.updateMatrixWorld?.();
        subcamera.matrixWorldInverse?.copy?.(subcamera.matrixWorld);
        subcamera.matrixWorldInverse?.invert?.();
        const viewport = subcamera.viewport;
        const view = subcamera.view?.enabled === true ? subcamera.view : null;
        let left = Number(viewport?.x ?? view?.offsetX ?? 0);
        let bottom = Number(viewport?.y ?? view?.offsetY ?? 0);
        let width = Number(viewport?.z ?? view?.width ?? fullWidth);
        let height = Number(viewport?.w ?? view?.height ?? fullHeight);
        if (!viewport && view) {
          const scaleX = fullWidth /
            Math.max(1e-6, Number(view.fullWidth) || fullWidth);
          const scaleY = fullHeight /
            Math.max(1e-6, Number(view.fullHeight) || fullHeight);
          left *= scaleX;
          width *= scaleX;
          bottom *= scaleY;
          height *= scaleY;
        }
        const x = Math.max(0, Math.min(fullWidth - 1, Math.floor(left)));
        const tileWidth = Math.max(
          1,
          Math.min(fullWidth - x, Math.ceil(width)),
        );
        const tileHeight = Math.max(
          1,
          Math.min(fullHeight, Math.ceil(height)),
        );
        const y = Math.max(
          0,
          Math.min(fullHeight - tileHeight,
            fullHeight - Math.floor(bottom) - tileHeight),
        );
        const cameraState = this._bridge.buildCameraState(
          subcamera,
          fullWidth,
          fullHeight,
        );
        cameraState.prevViewProj = cameraState.prevUnjitteredViewProj;
        cameraState.prevStandardGlProjMatrix =
          cameraState.standardGlProjMatrix;
        const encoded = this._buildFrameUniform(
          { ...frame, cameraState },
          tables,
          mergedRayTracing,
          { tileRect: [x, y, tileWidth, tileHeight] },
        );
        this._gpu.writeBuffer(
          this._arrayCameraFrameSlots[index],
          0,
          encoded.data,
        );
        arrayCameras.push({
          frameSrv: this._arrayCameraFrameSrvs[index],
          viewport: {
            x,
            y,
            width: tileWidth,
            height: tileHeight,
            minDepth: 0,
            maxDepth: 1,
            scissorLeft: x,
            scissorTop: y,
            scissorRight: x + tileWidth,
            scissorBottom: y + tileHeight,
          },
        });
      }
    }
    const constants = this._writeFrameUniform(
      frame,
      tables,
      mergedRayTracing,
    );
    if (dynamicTables) {
      dynamic = {
        frameSrv: this._dynamicFrameSrv,
        constants: this._writeDynamicFrameUniform(
          frame,
          dynamicTables,
          mergedRayTracing,
        ),
        drawCount: dynamicTables.drawCount,
      };
    }
    if (isPrimary3dPass) {
      this._historyParity++;
      this._historyConvergence =
        Math.min(16, this._historyConvergence + 1);
    }
    const submitted = this._recordCommands(
      constants,
      tables.drawCount,
      frame,
      {
        tables,
        dynamicTables,
        dynamic,
        mergedRayTracing,
        transparentDrawCount:
          transparentDrawCount +
          Number(dynamicTables?.transparentInstanceCount || 0),
        decalDrawCount,
        wireframeDrawCount,
        overlayDrawCount,
        arrayCameras,
        customDraws: customShaderDraws,
      },
    );
    const profileAfterRecord = performance.now();
    this._frameBreakdownMs = {
      sceneSync: profileAfterSync - profileStart,
      commandRecord: profileAfterRecord - profileAfterSync,
      submit: Number(this._lastRecordedPassStats?.cpuSubmitMs || 0),
    };
    if (this._useUpscalerThisFrame) {
      this._dlssPreviousView = new Float32Array(this._dlssViewMatrix);
      this._dlssPreviousProjection =
        new Float32Array(this._dlssProjectionMatrix);
      this._dlssResetHistory = false;
    }
    this._stats.submitResult = submitted === true;
    this._lastRenderOutcome = submitted
      ? 'submitted'
      : 'native-submit-rejected';
    this._stats.binaryFastPath = this._useBinaryFastPath;
    const asMeshletPipelineActive =
      this._lastRecordedPassStats?.asMeshletPipelineActive === true;
    this._stats.asMeshletPipelineActive = asMeshletPipelineActive;
    if (asMeshletPipelineActive && submitted === true) {
      this._stats.asMeshletFrames =
        Number(this._stats.asMeshletFrames || 0) + 1;
    }
    this._stats.visibleMeshlets =
      tables.drawCount + (dynamic?.drawCount || 0) +
      Number(this._lastRecordedPassStats?.customDrawCount || 0);
    this._stats.customDrawCount =
      Number(this._lastRecordedPassStats?.customDrawCount || 0);
    this._stats.dynamicDrawCount = dynamic?.drawCount || 0;
    this._stats.tlasInstanceCount = mergedRayTracing.tlasInstanceCount || 0;
    this._stats.staticTlasInstanceCount =
      mergedRayTracing.staticTlasInstanceCount || 0;
    this._stats.dynamicTlasMask02Count =
      mergedRayTracing.dynamicTlasMask02Count || 0;
    this._stats.dynamicTlasMaskInvalidCount =
      mergedRayTracing.dynamicTlasMaskInvalidCount || 0;
    this._stats.staticTlasMaskFFCount =
      mergedRayTracing.staticTlasMaskFFCount || 0;
    this._stats.dynamicReceiverFlagCount =
      mergedRayTracing.dynamicReceiverFlagCount || 0;
    this._stats.mergedTlasHandle =
      mergedRayTracing.mergedTlasHandle || 0;
    this._stats.staticTlasHandle =
      mergedRayTracing.staticTlasHandle || 0;
    this._stats.skinnedMeshCount = frame.skinnedMeshCount || 0;
    this._stats.morphMeshCount = frame.morphMeshCount || 0;
    this._stats.deformedMeshCount = frame.deformedMeshCount || 0;
    this._stats.deformedVertexSlotCount =
      frame.deformedVertexSlotCount || 0;
    this._stats.deformedBlasCount = frame.deformedBlasCount || 0;
    this._stats.morphActiveMeshCount = frame.morphActiveMeshCount || 0;
    this._stats.morphInfluenceUploads =
      frame.morphInfluenceUploads || 0;
    this._stats.morphIdleSkips = frame.morphIdleSkips || 0;
    this._stats.renderInstanceCount = frame.instanceCount || 0;
    this._stats.lightCount = frame.lightCount || 0;
    this._stats.batchedMeshCount = frame.batchedMeshCount || 0;
    this._stats.batchedMeshGpuInstanceCount =
      frame.batchedMeshGpuInstanceCount || 0;
    this._stats.instancedInstanceCount =
      frame.instancedInstanceCount || 0;
    this._stats.materialGroupInstanceCount =
      frame.materialGroupInstanceCount || 0;
    this._stats.transparentInstanceCount =
      frame.transparentInstanceCount || 0;
    this._stats.alphaCutoutInstanceCount =
      frame.alphaCutoutInstanceCount || 0;
    this._stats.textureUploads = frame.textureUploads || 0;
    this._stats.textureCacheHits = frame.textureCacheHits || 0;
    this._stats.texturePendingSources =
      frame.texturePendingSources || 0;
    this._stats.geometryPendingUploads =
      frame.geometryPendingUploads || 0;
    this._stats.compressedUploads = frame.compressedUploads || 0;
    this._stats.cTranscodedUploads = frame.cTranscodedUploads || 0;
    this._stats.textureInPlaceUpdates =
      frame.textureInPlaceUpdates || 0;
    this._stats.textureUploadStats = frame.textureUploadStats || {};
    this._stats.ownedAutoTextureCount =
      frame.ownedAutoTextureCount || 0;
    this._stats.vertexColorEnabled = frame.vertexColorEnabled === true;
    this._stats.unlitInstanceCount = frame.unlitInstanceCount || 0;
    this._stats.physicalMaterialCount =
      frame.physicalMaterialCount || 0;
    this._stats.uvTransformMaterialCount =
      frame.uvTransformMaterialCount || 0;
    this._stats.envMapActive = frame.envMapActive === true;
    this._stats.bgMapActive = frame.bgMapActive === true;
    this._stats.legacyLightsCompensated =
      frame.legacyLightsCompensated === true;
    this._stats.syncPhaseMs = frame.syncPhaseMs || null;
    this._stats.gpuParticleSystemCount =
      frame.gpuParticleSystemCount || 0;
    this._stats.gpuParticleCount = frame.gpuParticleCount || 0;
    this._stats.gpuParticleCpuBytesUploadedPerFrame = 0;
    this._stats.particleCount = frame.particleCount || 0;
    this._stats.alphaParticleCount = frame.alphaParticleCount || 0;
    this._stats.additiveParticleCount = frame.additiveParticleCount || 0;
    this._stats.spriteCount = frame.spriteCount || 0;
    this._stats.lineSegmentCount = frame.lineSegmentCount || 0;
    this._stats.lineDepthCount = frame.lineDepthCount || 0;
    this._stats.lineNoDepthCount = frame.lineNoDepthCount || 0;
    this._stats.materialBindings =
      frame.tableState?.materialBindings ?? [];
    this._stats.gbufferFeatureFlags =
      frame.tableState?.gbufferFeatureFlags ?? [];
    this._stats.blasUpdateEnabledGeometryCount =
      frame.blasUpdateEnabledGeometryCount || 0;
    if (submitted) {
      this._stats.skinningDispatches +=
        this._lastRecordedPassStats?.skinningDispatches || 0;
      this._stats.deformationPassCount =
        Number(this._stats.deformationPassCount || 0) +
        Number(this._lastRecordedPassStats?.deformationPassCount || 0);
      this._stats.deformationConsumerViewCount =
        Number(this._lastRecordedPassStats?.deformationConsumerViewCount || 0);
      this._stats.clusteredLightDispatchCount =
        Number(this._stats.clusteredLightDispatchCount || 0) +
        Number(
          this._lastRecordedPassStats?.clusteredLightDispatchCount || 0,
        );
      if (Number(frame?.lightCount || 0) <= 8) {
        this._stats.clusteredLightFastPathSkipCount =
          Number(this._stats.clusteredLightFastPathSkipCount || 0) + 1;
      }
      this._stats.batchMeshUpdateDispatchCount =
        Number(this._stats.batchMeshUpdateDispatchCount || 0) +
        Number(
          this._lastRecordedPassStats?.batchMeshUpdateDispatchCount || 0,
        );
      this._stats.batchMeshGpuInstanceCount =
        Number(this._lastRecordedPassStats?.batchMeshGpuInstanceCount || 0);
      this._stats.blasRefits +=
        this._lastRecordedPassStats?.blasRefits || 0;
    }
    if (refreshDiagnostics) {
      const lastError = this._gpu.getLastError();
      this._stats.errorSeq = Number(lastError?.seq || 0);
    }
    if (submitted && !this.frameBatchActive && this._adaptiveProfiles) {
      const adaptive = this._fpsWatchdog.sample({
        frameMs: performance.now() - renderStartedAt,
        gpuMs: Number(
          this._lastRecordedPassStats?.totalGpuMs ||
          this._lastRecordedPassStats?.cpuSubmitMs ||
          0,
        ),
      });
      if (adaptive.profile !== this._adaptiveProfile) {
        this.setRenderProfile(adaptive.profile, 'fps-watchdog');
      }
    }
    if (!this.frameBatchActive) this._frameIndex++;
    if ((this._frameIndex % 60) === 0 &&
        this._runtimeHealthPublishQueued !== true) {
      this._runtimeHealthPublishQueued = true;
      const scheduled = globalThis.setTimeout;
      if (typeof scheduled === 'function') {
        scheduled(() => {
          this._runtimeHealthPublishQueued = false;
          this._publishRuntimeHealth();
        }, 0);
      } else {
        this._runtimeHealthPublishQueued = false;
      }
    }
    return submitted;
    } finally {
      this._restorePassReentryState(passReentryState);
      if (layer1Scoped) {
        this._layer2 = savedLayer2;
        this._enableVolumetric = savedEnableVolumetric;
        this._bloomActiveThisFrame = savedBloomActive;
        if (this._bridge) {
          this._bridge._jitterEnabled = savedBridgeJitter;
        }
      }
    }
  }

  getStats() {
    return buildRendererStats(this);
  }

  dispose(options = {}) {
    if (this._disposed) return;
    this._disposed = true;
    this._animationLoop?.dispose();
    this._pendingPipelineModules = null;
    const discardGpuResources =
      options?.discardGpuResources === true;
    if (this.isNative && !discardGpuResources) {
      try {
        this._gpu?.createCommandEncoder?.().submit(false);
      } catch {}
    }
    const originalGpuDestroy = this._gpu?.destroy;
    if (discardGpuResources && this._gpu &&
        typeof originalGpuDestroy === 'function') {
      // ResetAll already retired these handles in the GPU process. Suppress
      // stale destroy commands while the JS-side renderer graph is discarded.
      this._gpu.destroy = () => {};
    }
    try {
      try {
        this._gpu?.setTargetCanvasSize?.(0, 0);
      } catch {}
      this._lastTargetCanvasW = 0;
      this._lastTargetCanvasH = 0;
      if (this.isNative) {
      // The scene bridge owns the final references created by the last sync.
      // Retire those first while all renderer-owned transient handles are
      // still a coherent teardown set.
      this._nativeMaterialBridge?.dispose();
      this._nativeMaterialBridge = null;
      this._bridge?.dispose();
      for (const bridge of this._ownedSceneBridges) {
        bridge?.dispose?.();
      }
      this._ownedSceneBridges.clear();
      for (const slot of this._passTransientSlots) {
        if (!slot) continue;
        for (const resource of [
          slot.frameUniformBuffer,
          slot.indirectCountBuffer,
          slot.dynamicFrameUniformBuffer,
          ...(slot.args ?? []).map((entry) => entry.buffer),
          ...(slot.dynamicArgs ?? []).map((entry) => entry.buffer),
        ]) {
          if (resource) this._gpu.destroy(resource);
        }
      }
      this._passTransientSlots.length = 0;
      for (const pipeline of this._stencilPsoCache.values()) {
        if (pipeline) this._gpu.destroy(pipeline);
      }
      this._stencilPsoCache.clear();
      if (this._stencilPairsBuffer) {
        this._gpu.destroy(this._stencilPairsBuffer);
      }
      this._stencilPairsBuffer = null;
      this._stencilPairsSrv = 0;
      this._stencilPairsBytes = 0;
      this._stencilBatches = [];
      this._destroyTargets();
      for (const record of this._nativeRenderTargetsList) {
        const ownerTarget = record?.target;
        if (ownerTarget) {
          if (ownerTarget.texture?.__casimirExternalColor?.gpuTexture ===
              record.gpuTexture) {
            try { delete ownerTarget.texture.__casimirExternalColor; } catch {}
          }
          if (ownerTarget.texture?.__casimirExternalEnvironment?.gpuTexture ===
              record.gpuTexture) {
            try {
              delete ownerTarget.texture.__casimirExternalEnvironment;
            } catch {}
          }
          const firstTex = Array.isArray(ownerTarget.textures)
            ? ownerTarget.textures[0]
            : null;
          if (firstTex?.__casimirExternalColor?.gpuTexture ===
              record.gpuTexture) {
            try { delete firstTex.__casimirExternalColor; } catch {}
          }
          if (ownerTarget.depthTexture?.__casimirExternalColor?.gpuTexture ===
              record.depthSrvTexture) {
            try {
              delete ownerTarget.depthTexture.__casimirExternalColor;
            } catch {}
          }
          try { delete ownerTarget.__casimirSeededWebGlVersion; } catch {}
          this._nativeRenderTargets.delete(ownerTarget);
        }
        if (record?.gpuTexture?.handle) this._gpu.destroy(record.gpuTexture);
        if (record?.fastColor?.handle) this._gpu.destroy(record.fastColor);
        if (record?.depthSrvTexture?.handle) {
          this._gpu.destroy(record.depthSrvTexture);
        }
      }
      this._nativeRenderTargetsList.clear();
      for (const workspace of this._renderTargetWorkspaces.values()) {
        for (const variant of workspace?.variants?.values?.() ?? []) {
          for (const resource of [
            variant?.rt0,
            variant?.rt1,
            variant?.rt2,
            variant?.rt3,
            variant?.depth,
            variant?.depthStencil,
            variant?.lightingOut,
            variant?.compositeOut,
          ]) {
            if (resource?.handle) this._gpu.destroy(resource);
          }
        }
      }
      this._renderTargetWorkspaces.clear();
      if (this._renderTargetReadbackBuffer?.buffer?.handle) {
        this._gpu.destroy(this._renderTargetReadbackBuffer.buffer);
      }
      this._renderTargetReadbackBuffer = null;
      this._pendingReadbackBatches.clear();
      this._completedRenderTargetReadbacks.clear();
      if (this._dynamicCubeCapture) {
        for (const resource of [
          this._dynamicCubeCapture.color,
          this._dynamicCubeCapture.depth,
          this._dynamicCubeCapture.environment,
          this._dynamicCubeCapture.mipTable,
          ...(this._dynamicCubeCapture.mipCubes ?? []),
          this._dynamicCubeCapture.visiblePairs,
          ...(this._dynamicCubeCapture.faceVisiblePairs ?? [])
            .map((entry) => entry?.buffer),
        ]) {
          if (resource) this._gpu.destroy(resource);
        }
        this._dynamicCubeCapture = null;
      }
      for (const resource of [
        this._dfgLutTexture,
        ...this._frameUniformSlots,
        this._dynamicFrameUniformBuffer,
        this._visibleArgsBuffer,
        this._visibleDoubleArgsBuffer,
        this._visibleTransparentArgsBuffer,
        this._visibleDecalArgsBuffer,
        this._visibleWireframeArgsBuffer,
        this._dynamicVisibleArgsBuffer,
        this._dynamicVisibleDoubleArgsBuffer,
        this._dynamicVisibleTransparentArgsBuffer,
        this._dynamicVisibleDecalArgsBuffer,
        this._dynamicVisibleWireframeArgsBuffer,
        this._cubeCaptureProbeBuffer,
        this._mergedRtMetaBuffer,
        this._mergedTlas,
        this._indirectCountBuffer,
        this._motionDiagnosticsBuffer,
        this._gbufferPipeline,
        this._overlayCanvasCompositePipeline,
        this._gbufferAsPipeline,
        this._cubeFaceCopyPipeline,
        this._cubeSkyPipeline,
        this._cubeForwardPipeline,
        this._gbufferPipelineDouble,
        this._gbufferAsPipelineDouble,
        this._decalPipeline,
        this._decalAsPipeline,
        this._wireframePipeline,
        this._wireframeAsPipeline,
        this._transparentPipeline,
        this._transparentAsPipeline,
        this._particleAlphaPipeline,
        this._particleAdditivePipeline,
        this._linePipeline,
        this._lineNoDepthPipeline,
        this._overlayNoDepthPipeline,
        this._overlayNoDepthAsPipeline,
        this._batchMeshUpdatePipeline,
        this._gpuParticleSimPipeline,
        this._instanceCullAsPipeline,
        this._cullPipeline,
        this._skinningPipeline,
        this._directStatsPipeline,
        this._lightingPipeline,
        this._lightClusterPipeline,
        this._dlssGuidePipeline,
        this._atrousPipeline,
        this._compositePipeline,
        this._postOutputPipeline,
        this._volumetricPipeline,
        this._bloomPipeline,
        this._volumetricSmoothPipeline,
        ...Object.values(this._compileModules ?? {}),
      ]) {
        if (resource) this._gpu.destroy(resource);
      }
      this._dfgLutTexture = null;
      this._dfgLutSrv = 0;
      this._dfgLutBytes = null;
      try {
        if (this._wgpuOwnsDevice) {
          this._wgpuContext?.unconfigure?.();
        }
      } catch (error) {
        warnDegraded('WebGPU canvas teardown', error);
      }
      try {
      if (this._wgpuOwnsDevice) this._wgpuDevice?.destroy?.();
      } catch (error) {
        // Ignore device destroy errors during teardown.
        warnDegraded('WebGPU device teardown', error);
      }
      this._wgpuAdapter = null;
      this._wgpuDevice = null;
      this._wgpuContext = null;
      this._wgpuConfiguredWidth = 0;
      this._wgpuConfiguredHeight = 0;
      this._gl = null;
      this._initPromise = null;
      this._presentationBackend = 'none';
      this._initialized = false;
      } else {
        this._fallback?.dispose?.();
      }
    } finally {
      if (discardGpuResources && this._gpu &&
          typeof originalGpuDestroy === 'function') {
        this._gpu.destroy = originalGpuDestroy;
      }
      this._gpuResetGeneration = this._readGpuResetGeneration();
    }
  }
}

export function createCasimirRenderer(options = {}) {
  return createCasimirRendererWithClass(CasimirD3D12Renderer, options);
}

export { DEBUG_VIEWS, FRAME_OFFSET, RENDER_MODES, redactHostPaths };
