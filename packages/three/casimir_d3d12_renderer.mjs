import {
  CASIMIR_GPU_USAGE,
  CASIMIR_TEXTURE_USAGE,
  requestCasimirGpuDevice,
} from '../gpu/index.mjs';
import { BinaryFrameCommandWriter } from './binary_frame_writer.mjs';
import { SceneSyncBridge } from './scene_sync_bridge.mjs';
import {
  CasimirHLSLNodeBuilder,
  buildRpdEmissiveGBufferPixelShader,
  buildRpdGlassForwardPixelShader,
  buildRpdPbrGBufferPixelShader,
} from './tsl/index.mjs';
import { CASIMIR_LEVEL, createCasimirClient } from '../sdk/index.mjs';

const DEBUG_VIEWS = Object.freeze({
  final: 0,
  albedo: 1,
  normal: 2,
  roughness: 3,
  depth: 4,
  motion: 5,
  meshlet: 6,
});

const RENDER_MODES = Object.freeze({ pbr: 0, whitebox: 1 });

const FRAME_OFFSET = Object.freeze({
  viewProj: 0,
  invViewProj: 64,
  prevViewProj: 128,
  cameraPos: 192,
  jitterCurr: 208,
  jitterPrev: 216,
  screenSize: 224,
  invScreenSize: 232,
  lightCount: 240,
  instanceCount: 244,
  meshletInstanceCount: 248,
  renderMode: 252,
  debugView: 256,
  exposure: 260,
  lightIntensityScale: 264,
  ambientFill: 268,
  tlasSrv: 272,
  vertexSrv: 276,
  meshletDescSrv: 280,
  meshletVertexSrv: 284,
  meshletTriSrv: 288,
  materialSrv: 292,
  instanceSrv: 296,
  meshletDrawTableSrv: 300,
  lightSrv: 304,
  rt0Srv: 308,
  rt1Srv: 312,
  rt2Srv: 316,
  rt3Srv: 320,
  depthSrv: 324,
  presentFlipY: 328,
});

const MESH_SHADER_HLSL = `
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
  uint2 pair = visible.Load2(16u + groupId.x * 8u);
  ByteAddressBuffer descriptors =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(280))];
  uint4 counts = descriptors.Load4(pair.y * 60u);
  uint vertexOffset = counts.x;
  uint triangleOffset = counts.y;
  uint vertexCount = counts.z;
  uint triangleCount = counts.w;
  SetMeshOutputCounts(vertexCount, triangleCount);
  uint instanceIndex = pair.x;
  uint meshletIndex = pair.y;
  if (vertexCount == 0u || triangleCount == 0u) return;

  ByteAddressBuffer instances =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(296))];
  uint instanceOffset = instanceIndex * 176u;
  float4 world0 = asfloat(instances.Load4(instanceOffset + 0u));
  float4 world1 = asfloat(instances.Load4(instanceOffset + 16u));
  float4 world2 = asfloat(instances.Load4(instanceOffset + 32u));
  float4 world3 = asfloat(instances.Load4(instanceOffset + 48u));
  float4 inverse0 = asfloat(instances.Load4(instanceOffset + 64u));
  float4 inverse1 = asfloat(instances.Load4(instanceOffset + 80u));
  float4 inverse2 = asfloat(instances.Load4(instanceOffset + 96u));
  float4 inverse3 = asfloat(instances.Load4(instanceOffset + 112u));
  uint materialIndex = instances.Load(instanceOffset + 168u);
  uint flags = instances.Load(instanceOffset + 172u);

  ByteAddressBuffer meshletVertices =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(284))];
  ByteAddressBuffer meshletTriangles =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(288))];
  ByteAddressBuffer packedVertices =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(276))];
  float4 vp0 = asfloat(frame.Load4(0u));
  float4 vp1 = asfloat(frame.Load4(16u));
  float4 vp2 = asfloat(frame.Load4(32u));
  float4 vp3 = asfloat(frame.Load4(48u));
  float4 prev0 = asfloat(frame.Load4(128u));
  float4 prev1 = asfloat(frame.Load4(144u));
  float4 prev2 = asfloat(frame.Load4(160u));
  float4 prev3 = asfloat(frame.Load4(176u));

  for (uint vertexIndex = groupThread.x; vertexIndex < vertexCount; vertexIndex += 32u) {
    uint globalVertex = meshletVertices.Load((vertexOffset + vertexIndex) * 4u);
    uint byteOffset = globalVertex * 48u;
    float3 position = asfloat(packedVertices.Load3(byteOffset + 0u));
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
    float4 previousClip = TransformColumnMajor(worldPosition, prev0, prev1, prev2, prev3);
    float2 currentNdc = clip.xy / max(abs(clip.w), 1e-6);
    float2 previousNdc = previousClip.xy / max(abs(previousClip.w), 1e-6);
    VertexOut output;
    output.position = clip;
    output.worldPosition = worldPosition.xyz;
    output.worldNormal = transformedNormal;
    output.worldTangent = float4(normalize(worldTangent.xyz), tangent.w);
    output.uv0 = uv;
    output.motionVector = (currentNdc - previousNdc) * 0.5;
    output.materialIndex = materialIndex;
    output.meshletId = meshletIndex;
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

const CULL_COMPUTE_HLSL = `
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

bool SphereOutsidePlane(float4 plane, float3 center, float radius) {
  return dot(plane.xyz, center) + plane.w < -radius;
}

[numthreads(64, 1, 1)]
void CSMain(uint3 dispatchThreadId : SV_DispatchThreadID) {
  uint drawIndex = dispatchThreadId.x;
  uint drawCount = gParams[0].z;
  if (drawIndex >= drawCount) return;

  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  ByteAddressBuffer drawTable =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(300))];
  ByteAddressBuffer descriptors =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(280))];
  ByteAddressBuffer instances =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(296))];
  ByteAddressBuffer materials =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(292))];
  uint2 pair = drawTable.Load2(drawIndex * 8u);
  uint instanceOffset = pair.x * 176u;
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
  float radius = radiusLocal * max(scaleX, max(scaleY, scaleZ));
  uint materialIndex = instances.Load(instanceOffset + 168u);
  uint flags = materials.Load(materialIndex * 64u + 44u);

  float4 vp0 = asfloat(frame.Load4(0u));
  float4 vp1 = asfloat(frame.Load4(16u));
  float4 vp2 = asfloat(frame.Load4(32u));
  float4 vp3 = asfloat(frame.Load4(48u));
  float4 r0 = float4(vp0.x, vp1.x, vp2.x, vp3.x);
  float4 r1 = float4(vp0.y, vp1.y, vp2.y, vp3.y);
  float4 r3 = float4(vp0.w, vp1.w, vp2.w, vp3.w);
  bool outside = SphereOutsidePlane(r3 + r0, center, radius) ||
                 SphereOutsidePlane(r3 - r0, center, radius) ||
                 SphereOutsidePlane(r3 + r1, center, radius) ||
                 SphereOutsidePlane(r3 - r1, center, radius);

  float3 cameraPosition = asfloat(frame.Load3(192));
  float3 coneApexLocal = asfloat(descriptors.Load3(descOffset + 32u));
  float3 coneAxisLocal = normalize(asfloat(descriptors.Load3(descOffset + 44u)));
  float coneCutoff = asfloat(descriptors.Load(descOffset + 56u));
  float3 coneApex = world0.xyz * coneApexLocal.x +
                    world1.xyz * coneApexLocal.y +
                    world2.xyz * coneApexLocal.z + world3.xyz;
  float3 coneAxis = normalize(
      world0.xyz * coneAxisLocal.x +
      world1.xyz * coneAxisLocal.y +
      world2.xyz * coneAxisLocal.z);
  float3 viewDirection = normalize(coneApex - cameraPosition);
  bool doubleSided = (flags & 16u) != 0u;
  bool transparent = ((flags >> 2u) & 3u) == 2u || (flags & 3u) == 1u;
  bool coneBackFace = !doubleSided && radius < 0.85 &&
      coneCutoff > -0.85 && dot(viewDirection, coneAxis) < coneCutoff;
  if (outside || coneBackFace) return;

  uint targetArg = transparent
      ? gParams[1].x
      : (doubleSided ? gParams[0].w : gParams[0].y);
  RWByteAddressBuffer visibleArgs =
      ResourceDescriptorHeap[NonUniformResourceIndex(targetArg)];
  uint slot;
  visibleArgs.InterlockedAdd(0u, 1u, slot);
  visibleArgs.Store2(16u + slot * 8u, pair);
}
`;

const LIGHTING_COMPUTE_HLSL = `
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

float4x4 LoadMatrix(ByteAddressBuffer data, uint offset) {
  return float4x4(
    asfloat(data.Load4(offset + 0)),
    asfloat(data.Load4(offset + 16)),
    asfloat(data.Load4(offset + 32)),
    asfloat(data.Load4(offset + 48)));
}

float3 DecodeOctahedral(float2 encoded) {
  float2 f = encoded * 2.0 - 1.0;
  float3 n = float3(f, 1.0 - abs(f.x) - abs(f.y));
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * sign(f.xy);
  return normalize(n);
}

float3 AcesFilm(float3 x) {
  return saturate((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
}

float3 LinearToSrgb(float3 color) {
  float3 low = color * 12.92;
  float3 high = 1.055 * pow(max(color, 0.0), 1.0 / 2.4) - 0.055;
  return select(color <= 0.0031308, low, high);
}

float DistributionGGX(float nDotH, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float d = nDotH * nDotH * (a2 - 1.0) + 1.0;
  return a2 / max(3.14159265 * d * d, 1e-6);
}

float GeometrySchlickGGX(float nDotV, float roughness) {
  float r = roughness + 1.0;
  float k = r * r / 8.0;
  return nDotV / max(nDotV * (1.0 - k) + k, 1e-6);
}

float3 HashColor(float3 value) {
  float3 p = frac(value * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return frac((p.xxy + p.yzz) * p.zyx);
}

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame = ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  uint2 screenSize = asuint(frame.Load2(224));
  if (threadId.x >= screenSize.x || threadId.y >= screenSize.y) return;
  uint presentFlipY = frame.Load(328);
  uint2 outPixel = uint2(
      threadId.x,
      presentFlipY != 0u ? (screenSize.y - 1u - threadId.y) : threadId.y);

  Texture2D<float4> rt0 =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(308))];
  Texture2D<float4> rt1 =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(312))];
  Texture2D<float4> rt2 =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(316))];
  Texture2D<float4> rt3 =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(320))];
  Texture2D<float> depthTexture =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(324))];
  ByteAddressBuffer lights =
      ResourceDescriptorHeap[NonUniformResourceIndex(frame.Load(304))];
  RWTexture2D<float4> output =
      ResourceDescriptorHeap[NonUniformResourceIndex(gParams[0].y)];

  int3 pixel = int3(threadId.xy, 0);
  float depth = depthTexture.Load(pixel);
  if (depth <= 0.0) {
    output[outPixel] = float4(0.012, 0.020, 0.035, 1.0);
    return;
  }

  float4 material0 = rt0.Load(pixel);
  float4 normalRough = rt1.Load(pixel);
  float4 emissiveAo = rt2.Load(pixel);
  float4 motion = rt3.Load(pixel);
  uint debugView = frame.Load(256);
  uint renderMode = frame.Load(252);
  float2 uv = (float2(threadId.xy) + 0.5) / max(float2(screenSize), 1.0);
  float2 ndc = uv * 2.0 - 1.0;
  ndc.y = -ndc.y;
  float4 worldClip = float4(ndc, depth, 1.0);
  float4 worldPosition = mul(worldClip, LoadMatrix(frame, 64));
  worldPosition.xyz /= max(abs(worldPosition.w), 1e-6);
  float3 normal = DecodeOctahedral(normalRough.xy);

  if (debugView == 1u) {
    output[outPixel] = float4(material0.rgb, 1.0);
    return;
  }
  if (debugView == 2u) {
    output[outPixel] = float4(normal * 0.5 + 0.5, 1.0);
    return;
  }
  if (debugView == 3u) {
    output[outPixel] = float4(normalRough.z.xxx, 1.0);
    return;
  }
  if (debugView == 4u) {
    float depthView = saturate(log2(max(depth, 1e-6) * 64.0 + 1.0));
    output[outPixel] = float4(depthView.xxx, 1.0);
    return;
  }
  if (debugView == 5u) {
    output[outPixel] = float4(saturate(motion.xy * 32.0 + 0.5), 0.0, 1.0);
    return;
  }
  if (debugView == 6u) {
    output[outPixel] = float4(material0.rgb, 1.0);
    return;
  }

  float3 V = normalize(asfloat(frame.Load3(192)) - worldPosition.xyz);
  float roughness = clamp(normalRough.z, 0.035, 1.0);
  float metallic = saturate(material0.a);
  float ao = saturate(emissiveAo.a);
  float3 albedo = max(material0.rgb, 0.0);

  if (renderMode == 1u) {
    float3 white = float3(0.42, 0.43, 0.45);
    float hemi = 0.22 + 0.34 * (normal.y * 0.5 + 0.5);
    float edge = pow(1.0 - saturate(abs(dot(normal, V))), 2.0);
    float3 whitebox = white * (hemi + 0.05) + edge * 0.06;
    output[outPixel] = float4(LinearToSrgb(AcesFilm(whitebox)), 1.0);
    return;
  }

  float3 F0 = lerp(0.04.xxx, albedo, metallic);
  float3 direct = 0.0;
  uint lightCount = frame.Load(240);
  float3 cameraPosition = asfloat(frame.Load3(192));
  float intensityScale = asfloat(frame.Load(264));
  for (uint lightIndex = 0u; lightIndex < lightCount; ++lightIndex) {
    uint offset = lightIndex * 64u;
    float4 posAndType = asfloat(lights.Load4(offset));
    float4 dirAndRange = asfloat(lights.Load4(offset + 16u));
    float4 colorAndIntensity = asfloat(lights.Load4(offset + 32u));
    float4 cone = asfloat(lights.Load4(offset + 48u));
    float3 toLight;
    float attenuation = 1.0;
    if (posAndType.w > 1.5) {
      toLight = -normalize(dirAndRange.xyz);
    } else {
      float3 delta = posAndType.xyz - worldPosition.xyz;
      float distanceSquared = max(dot(delta, delta), 1e-5);
      toLight = delta * rsqrt(distanceSquared);
      float rangeWindow = saturate(1.0 - pow(distanceSquared / max(dirAndRange.w * dirAndRange.w, 1e-6), 2.0));
      attenuation = rangeWindow * rangeWindow / max(distanceSquared, 0.25);
      if (posAndType.w > 0.5 && posAndType.w < 1.5) {
        attenuation *= smoothstep(cone.y, cone.x, dot(-toLight, dirAndRange.xyz));
      }
    }
    float nDotL = saturate(dot(normal, toLight));
    if (nDotL <= 0.0 || attenuation <= 0.0) continue;
    float3 H = normalize(V + toLight);
    float nDotV = max(dot(normal, V), 1e-4);
    float nDotH = saturate(dot(normal, H));
    float hDotV = saturate(dot(H, V));
    float D = DistributionGGX(nDotH, roughness);
    float G = GeometrySchlickGGX(nDotV, roughness) *
              GeometrySchlickGGX(nDotL, roughness);
    float3 F = F0 + (1.0 - F0) * pow(1.0 - hDotV, 5.0);
    float3 specular = D * G * F / max(4.0 * nDotV * nDotL, 1e-5);
    float3 kD = (1.0 - F) * (1.0 - metallic);
    float3 radiance = colorAndIntensity.rgb * max(colorAndIntensity.w, 0.0) *
                      intensityScale;
    direct += (kD * albedo / 3.14159265 + specular) * radiance * nDotL * attenuation;
  }
  float3 hemisphere = lerp(
    float3(0.18, 0.22, 0.28),
    float3(0.60, 0.68, 0.78),
    normal.y * 0.5 + 0.5);
  float ambientFill = asfloat(frame.Load(268));
  float3 ambient = hemisphere * ambientFill * albedo * ao;
  float3 reflected = reflect(-V, normal);
  float3 specularEnvironment = lerp(
    float3(0.22, 0.27, 0.34),
    float3(0.78, 0.86, 0.96),
    reflected.y * 0.5 + 0.5);
  float3 fresnelRoughness =
      F0 + (max(float3(1.0 - roughness, 1.0 - roughness, 1.0 - roughness), F0) - F0) *
      pow(1.0 - max(dot(normal, V), 0.0), 5.0);
  float3 specularAmbient =
      specularEnvironment * fresnelRoughness * ambientFill * 2.2 *
      (1.0 - roughness * 0.35);
  float3 color = direct + emissiveAo.rgb + ambient + specularAmbient;
  color *= max(asfloat(frame.Load(260)), 0.001);
  color = LinearToSrgb(AcesFilm(color));
  output[outPixel] = float4(color, 1.0);
}
`;

function handleOf(value) {
  return Number(value?.handle ?? value ?? 0) >>> 0;
}

function getElements(value) {
  if (!value) return null;
  if (value.elements) return value.elements;
  if (typeof value.length === 'number') return value;
  return null;
}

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
    this._gpu = requestCasimirGpuDevice();
    this._host = createCasimirClient();
    this.isNative = this._gpu.isNative === true;
    this._width = Math.max(1, Math.trunc(options.width ?? this.domElement?.clientWidth ?? 1));
    this._height = Math.max(1, Math.trunc(options.height ?? this.domElement?.clientHeight ?? 1));
    this._pixelRatio = 1;
    this._renderMode = options.renderMode === 'whitebox' ? 'whitebox' : 'pbr';
    this._debugView = Object.hasOwn(DEBUG_VIEWS, options.debugView)
      ? options.debugView
      : 'final';
    this._giMode = options.giMode ?? 'auto';
    this._exposure = Number.isFinite(options.exposure) ? options.exposure : 1.15;
    this._lightIntensityScale = Number.isFinite(options.lightIntensityScale)
      ? options.lightIntensityScale
      : 9.0;
    this._ambientFill = Number.isFinite(options.ambientFill)
      ? options.ambientFill
      : 0.08;
    this._useBinaryFastPath = options.useBinaryFastPath !== false;
    this._preferredPresentationContext =
      options.presentationContext === 'webgl2' ||
      options.presentationContext === 'webgpu'
        ? options.presentationContext
        : 'auto';
    this._presentationBackend = this.isNative ? 'none' : 'fallback';
    this._gl = null;
    this._wgpuAdapter = null;
    this._wgpuDevice = null;
    this._wgpuContext = null;
    this._wgpuFormat = 'bgra8unorm';
    this._wgpuConfiguredWidth = 0;
    this._wgpuConfiguredHeight = 0;
    this._initPromise = null;
    this._fallbackFactory = options.fallbackRendererFactory;
    this._fallback = null;
    this._bridge = null;
    this._writer = new BinaryFrameCommandWriter(8192);
    this._customGiPass = null;
    this._engineGiHook = null;
    this._initialized = false;
    this._resourceWarmup = 0;
    this._targetWidth = 0;
    this._targetHeight = 0;
    this._frameIndex = 0;
    this._stats = {
      framesExecuted: 0,
      errorSeq: 0,
      binaryFastPath: false,
      submitResult: false,
      visibleMeshlets: 0,
    };
    this._compileHandles = new Map();
    this._compileDiagnostics = new Map();
    if (!this.isNative) {
      this._fallback = typeof this._fallbackFactory === 'function'
        ? this._fallbackFactory(this.domElement)
        : new CanvasFallbackRenderer(this.domElement, this._width, this._height);
      if (this._fallback && !this._fallback.domElement) {
        this._fallback.domElement = this.domElement;
      }
      this._fallback?.setSize?.(this._width, this._height);
    } else {
      this._bridge = new SceneSyncBridge(this._gpu);
    }
    this._applyEnhanceLevel();
  }

  get presentationBackend() {
    return this._presentationBackend;
  }

  async init() {
    if (this._initPromise) return this._initPromise;
    this._initPromise = (async () => {
      if (!this.isNative) {
        if (typeof this._fallback?.init === 'function') {
          await this._fallback.init();
        }
        this._presentationBackend = 'fallback';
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
                Math.max(1, Math.round(this._width * this._pixelRatio)),
                Math.max(1, Math.round(this._height * this._pixelRatio)),
              );
              return this;
            }
            device?.destroy?.();
          }
        } catch {
          // Fall back cleanly to WebGL2 below when WebGPU context setup fails.
        }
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

  _configureWebGpuCanvas(width, height) {
    if (!this._wgpuContext || !this._wgpuDevice || !this.domElement) return;
    if (this.domElement.width !== width) this.domElement.width = width;
    if (this.domElement.height !== height) this.domElement.height = height;
    if (
      this._wgpuConfiguredWidth !== width ||
      this._wgpuConfiguredHeight !== height
    ) {
      this._wgpuContext.configure({
        device: this._wgpuDevice,
        format: this._wgpuFormat,
        alphaMode: 'opaque',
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

  _presentShellFrame() {
    if (!this.domElement) return;
    const width = Math.max(1, Math.round(this._width * this._pixelRatio));
    const height = Math.max(1, Math.round(this._height * this._pixelRatio));
    if (
      this._presentationBackend === 'webgpu' &&
      this._wgpuContext &&
      this._wgpuDevice
    ) {
      this._configureWebGpuCanvas(width, height);
      const ce = this._wgpuDevice.createCommandEncoder();
      const pass = ce.beginRenderPass({
        colorAttachments: [
          {
            view: this._wgpuContext.getCurrentTexture().createView(),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: { r: 0.01, g: 0.015, b: 0.025, a: 1 },
          },
        ],
      });
      pass.end();
      this._wgpuDevice.queue.submit([ce.finish()]);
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
      if (this.domElement.width !== width) this.domElement.width = width;
      if (this.domElement.height !== height) this.domElement.height = height;
      gl.viewport(0, 0, width, height);
      gl.clearColor(0.01, 0.015, 0.025, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    }
  }

  _applyEnhanceLevel() {
    if (!this.isNative) return;
    this._host.setEnhanceLevel(CASIMIR_LEVEL.L0_PASSTHROUGH, 0);
  }

  setSize(width, height) {
    this._width = Math.max(1, Math.trunc(width));
    this._height = Math.max(1, Math.trunc(height));
    if (!this.isNative) {
      this._fallback?.setSize?.(this._width, this._height);
    } else if (this._initialized) {
      this._destroyTargets();
    }
  }

  setPixelRatio(value) {
    this._pixelRatio = Math.max(0.1, Number(value) || 1);
    if (!this.isNative) this._fallback?.setPixelRatio?.(this._pixelRatio);
  }

  setRenderMode(mode) {
    this._renderMode = mode === 'whitebox' ? 'whitebox' : 'pbr';
  }

  setDebugView(view) {
    if (Object.hasOwn(DEBUG_VIEWS, view)) this._debugView = view;
  }

  setGiMode(mode) {
    this._giMode = mode;
    this._applyEnhanceLevel();
  }

  getResolvedGiMode() {
    if (this._customGiPass || this._giMode === 'custom') return 'mode-a-custom';
    if (this._giMode === 'off') return 'off';
    return 'mode-b-engine-auto';
  }

  registerCustomGiPass(passFn) {
    this._customGiPass = typeof passFn === 'function' ? passFn : null;
    this._applyEnhanceLevel();
  }

  _createTexture(width, height, format, usage) {
    return this._gpu.createTexture({
      width,
      height,
      format,
      mipLevels: 1,
      arrayLayers: 1,
      usage,
    });
  }

  _createNativeResources() {
    const width = Math.max(1, Math.round(this._width * this._pixelRatio));
    const height = Math.max(1, Math.round(this._height * this._pixelRatio));
    this._targetWidth = width;
    this._targetHeight = height;
    this._rt0 = this._createTexture(
      width, height, 'rgba8unorm',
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
      width, height, 'rg16float',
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
    this._frameUniformBuffer = this._gpu.createBuffer({
      size: 512,
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
      data: new Uint8Array(512),
    });
    this._frameSrv = this._gpu.getDescriptorIndex(this._frameUniformBuffer, 'srv');
    this._lightingUav = this._gpu.getDescriptorIndex(this._lightingOut, 'uav');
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
    this._indirectCountBuffer = this._gpu.createBuffer({
      size: 4,
      usage: CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT | CASIMIR_GPU_USAGE.COPY_DST,
      data: new Uint32Array([1]),
    });

    const builder = new CasimirHLSLNodeBuilder();
    const pbr = buildRpdPbrGBufferPixelShader();
    const emissive = buildRpdEmissiveGBufferPixelShader();
    const glass = buildRpdGlassForwardPixelShader();
    const modules = {
      mesh: this._gpu.createShaderModule({
        hlsl: MESH_SHADER_HLSL,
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
      cull: this._gpu.createShaderModule({
        hlsl: CULL_COMPUTE_HLSL,
        entryPoint: 'CSMain',
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      }),
      lighting: this._gpu.createShaderModule({
        hlsl: LIGHTING_COMPUTE_HLSL,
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
    this._gbufferPipeline = this._gpu.createMeshPipeline({
      meshShader: modules.mesh,
      pixelShader: modules.pbr,
      colorFormats: ['rgba8unorm', 'rgba16float', 'rgba16float', 'rg16float'],
      depthFormat: 'depth32float',
      blendMode: 'replace',
      cullMode: 'front',
      depthWrite: true,
      depthCompare: 'greater',
    });
    this._gbufferPipelineDouble = this._gpu.createMeshPipeline({
      meshShader: modules.mesh,
      pixelShader: modules.pbr,
      colorFormats: ['rgba8unorm', 'rgba16float', 'rgba16float', 'rg16float'],
      depthFormat: 'depth32float',
      blendMode: 'replace',
      cullMode: 'none',
      depthWrite: true,
      depthCompare: 'greater',
    });
    this._transparentPipeline = this._gpu.createMeshPipeline({
      meshShader: modules.mesh,
      pixelShader: modules.glass,
      colorFormats: ['rgba16float'],
      depthFormat: 'depth32float',
      blendMode: 'alpha',
      cullMode: 'none',
      depthWrite: false,
      depthCompare: 'greater',
    });
    this._cullPipeline = this._gpu.createComputePipeline({
      shader: modules.cull,
      bindless: true,
    });
    this._lightingPipeline = this._gpu.createComputePipeline({
      shader: modules.lighting,
      bindless: true,
    });
    this._compileModules = modules;
    this._initialized = true;
    this._resourceWarmup = 2;
  }

  _destroyTargets() {
    if (!this.isNative) return;
    for (const resource of [
      this._rt0,
      this._rt1,
      this._rt2,
      this._rt3,
      this._depth,
      this._lightingOut,
    ]) {
      if (resource) this._gpu.destroy(resource);
    }
    this._rt0 = null;
    this._rt1 = null;
    this._rt2 = null;
    this._rt3 = null;
    this._depth = null;
    this._lightingOut = null;
  }

  _activeTables(frame) {
    const asset = frame.meshletAsset;
    if (asset?.meshPack && asset?.sceneTables && asset?.materialTable) {
      return {
        vertexSrv: asset.meshPack.srv.vertex,
        meshletDescSrv: asset.meshPack.srv.meshletDesc,
        meshletVertexSrv: asset.meshPack.srv.meshletVertex,
        meshletTriSrv: asset.meshPack.srv.meshletTri,
        materialSrv: asset.materialTable.srv,
        instanceSrv: asset.sceneTables.instanceSrv,
        drawTableSrv: asset.sceneTables.drawTableSrv,
        lightSrv: asset.sceneTables.lightSrv,
        tlasSrv: asset.tlas ? this._gpu.getDescriptorIndex(asset.tlas, 'srv') : 0,
        drawCount: asset.sceneTables.drawTable.length / 2,
        instanceCount: asset.sceneTables.instances.length,
        lightCount: asset.sceneTables.lightBytes.byteLength / 64,
      };
    }
    const tables = frame.tableState;
    if (!tables) return null;
    return {
      vertexSrv: tables.vertexSrv,
      meshletDescSrv: tables.meshletDescSrv,
      meshletVertexSrv: tables.meshletVertexSrv,
      meshletTriSrv: tables.meshletTriSrv,
      materialSrv: tables.materialSrv,
      instanceSrv: tables.instanceSrv,
      drawTableSrv: tables.drawTableSrv,
      lightSrv: tables.lightSrv,
      tlasSrv: 0,
      drawCount: tables.drawCount,
      instanceCount: tables.instanceCount,
      lightCount: tables.lightCount,
    };
  }

  _ensureVisibleArgsCapacity(drawCount) {
    if (drawCount <= this._visibleArgsCapacity) return;
    this._gpu.destroy(this._visibleArgsBuffer);
    this._gpu.destroy(this._visibleDoubleArgsBuffer);
    this._gpu.destroy(this._visibleTransparentArgsBuffer);
    this._visibleArgsCapacity = Math.max(
      65_535,
      1 << Math.ceil(Math.log2(Math.max(1, drawCount))),
    );
    this._visibleArgsBuffer = this._gpu.createBuffer({
      size: 16 + this._visibleArgsCapacity * 8,
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT |
        CASIMIR_GPU_USAGE.COPY_DST,
      data: new Uint32Array([0, 1, 1, 0]),
    });
    this._visibleArgsSrv =
      this._gpu.getDescriptorIndex(this._visibleArgsBuffer, 'srv');
    this._visibleArgsUav =
      this._gpu.getDescriptorIndex(this._visibleArgsBuffer, 'uav');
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
  }

  _writeFrameUniform(frame, tables) {
    const camera = frame.cameraState;
    const data = new ArrayBuffer(512);
    const view = new DataView(data);
    const writeFloatArray = (values, offset) => {
      for (let index = 0; index < values.length; index++) {
        view.setFloat32(offset + index * 4, Number(values[index]) || 0, true);
      }
    };
    writeFloatArray(camera.viewProj, FRAME_OFFSET.viewProj);
    writeFloatArray(camera.invViewProj, FRAME_OFFSET.invViewProj);
    writeFloatArray(camera.prevViewProj, FRAME_OFFSET.prevViewProj);
    writeFloatArray(camera.cameraPos, FRAME_OFFSET.cameraPos);
    writeFloatArray(camera.jitterCurr, FRAME_OFFSET.jitterCurr);
    writeFloatArray(camera.jitterPrev, FRAME_OFFSET.jitterPrev);
    view.setUint32(FRAME_OFFSET.screenSize, this._targetWidth, true);
    view.setUint32(FRAME_OFFSET.screenSize + 4, this._targetHeight, true);
    writeFloatArray(
      [1 / this._targetWidth, 1 / this._targetHeight],
      FRAME_OFFSET.invScreenSize,
    );
    view.setUint32(FRAME_OFFSET.lightCount, tables.lightCount, true);
    view.setUint32(FRAME_OFFSET.instanceCount, tables.instanceCount, true);
    view.setUint32(FRAME_OFFSET.meshletInstanceCount, tables.drawCount, true);
    view.setUint32(FRAME_OFFSET.renderMode, RENDER_MODES[this._renderMode], true);
    view.setUint32(FRAME_OFFSET.debugView, DEBUG_VIEWS[this._debugView], true);
    view.setFloat32(FRAME_OFFSET.exposure, this._exposure, true);
    view.setFloat32(FRAME_OFFSET.lightIntensityScale, this._lightIntensityScale, true);
    view.setFloat32(FRAME_OFFSET.ambientFill, this._ambientFill, true);
    view.setUint32(FRAME_OFFSET.tlasSrv, tables.tlasSrv, true);
    view.setUint32(FRAME_OFFSET.vertexSrv, tables.vertexSrv, true);
    view.setUint32(FRAME_OFFSET.meshletDescSrv, tables.meshletDescSrv, true);
    view.setUint32(FRAME_OFFSET.meshletVertexSrv, tables.meshletVertexSrv, true);
    view.setUint32(FRAME_OFFSET.meshletTriSrv, tables.meshletTriSrv, true);
    view.setUint32(FRAME_OFFSET.materialSrv, tables.materialSrv, true);
    view.setUint32(FRAME_OFFSET.instanceSrv, tables.instanceSrv, true);
    view.setUint32(FRAME_OFFSET.meshletDrawTableSrv, tables.drawTableSrv, true);
    view.setUint32(FRAME_OFFSET.lightSrv, tables.lightSrv, true);
    view.setUint32(FRAME_OFFSET.rt0Srv, this._gpu.getDescriptorIndex(this._rt0, 'srv'), true);
    view.setUint32(FRAME_OFFSET.rt1Srv, this._gpu.getDescriptorIndex(this._rt1, 'srv'), true);
    view.setUint32(FRAME_OFFSET.rt2Srv, this._gpu.getDescriptorIndex(this._rt2, 'srv'), true);
    view.setUint32(FRAME_OFFSET.rt3Srv, this._gpu.getDescriptorIndex(this._rt3, 'srv'), true);
    view.setUint32(FRAME_OFFSET.depthSrv, this._gpu.getDescriptorIndex(this._depth, 'srv'), true);
    view.setUint32(
      FRAME_OFFSET.presentFlipY,
      this._presentationBackend === 'webgl2' ? 1 : 0,
      true,
    );
    this._gpu.writeBuffer(this._frameUniformBuffer, 0, data);
    return new Uint32Array([
      this._frameSrv,
      this._visibleArgsUav,
      tables.drawCount >>> 0,
      this._visibleDoubleArgsUav,
      this._visibleTransparentArgsUav,
    ]);
  }

  _recordCommands(cullingConstants, drawCount) {
    const binary = this._useBinaryFastPath;
    const encoder = binary ? null : this._gpu.createCommandEncoder();
    this._writer.reset();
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
    dispatchCull(
      this._cullPipeline,
      cullingConstants,
      [Math.max(1, Math.ceil(drawCount / 64)), 1, 1],
      [
        this._visibleArgsBuffer,
        this._visibleDoubleArgsBuffer,
        this._visibleTransparentArgsBuffer,
      ],
    );
    if (binary) {
      this._writer.beginRenderPass({
        colors: [
          { texture: this._rt0, loadOp: 'clear', clear: [0, 0, 0, 0] },
          { texture: this._rt1, loadOp: 'clear', clear: [0, 0, 0, 0] },
          { texture: this._rt2, loadOp: 'clear', clear: [0, 0, 0, 0] },
          { texture: this._rt3, loadOp: 'clear', clear: [0, 0, 0, 0] },
        ],
        depth: { texture: this._depth, loadOp: 'clear', clear: 0 },
      });
      this._writer.executeIndirect({
        kind: 'mesh',
        pipeline: this._gbufferPipeline,
        argsBuffer: this._visibleArgsBuffer,
        maxCommandCount: 1,
        countBuffer: this._indirectCountBuffer,
        constants: [this._frameSrv, this._visibleArgsSrv, drawCount, 0],
      });
      this._writer.executeIndirect({
        kind: 'mesh',
        pipeline: this._gbufferPipelineDouble,
        argsBuffer: this._visibleDoubleArgsBuffer,
        maxCommandCount: 1,
        countBuffer: this._indirectCountBuffer,
        constants: [this._frameSrv, this._visibleDoubleArgsSrv, drawCount, 0],
      });
      this._writer.endRenderPass();
      this._writer.dispatchCompute({
        pipeline: this._lightingPipeline,
        workgroups: [
          Math.ceil(this._targetWidth / 8),
          Math.ceil(this._targetHeight / 8),
          1,
        ],
        constants: [this._frameSrv, this._lightingUav],
        uavs: [this._lightingOut],
      });
      this._writer.beginRenderPass({
        colors: [{ texture: this._lightingOut, loadOp: 'load' }],
        depth: { texture: this._depth, loadOp: 'load' },
      });
      this._writer.executeIndirect({
        kind: 'mesh',
        pipeline: this._transparentPipeline,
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
      this._writer.endRenderPass();
      this._writer.compositeToCanvas({
        source: this._lightingOut,
        mode: 'replace',
        opacity: 1,
      });
      return this._gpu.submitBinaryCommands(this._writer.toUint8Array(), true);
    }
    encoder.beginRenderPass({
      colors: [
        { texture: this._rt0, loadOp: 'clear', clear: [0, 0, 0, 0] },
        { texture: this._rt1, loadOp: 'clear', clear: [0, 0, 0, 0] },
        { texture: this._rt2, loadOp: 'clear', clear: [0, 0, 0, 0] },
        { texture: this._rt3, loadOp: 'clear', clear: [0, 0, 0, 0] },
      ],
      depth: { texture: this._depth, loadOp: 'clear', clear: 0 },
    });
    encoder.executeIndirect({
      kind: 'mesh',
      pipeline: this._gbufferPipeline,
      argsBuffer: this._visibleArgsBuffer,
      maxCommandCount: 1,
      countBuffer: this._indirectCountBuffer,
      constants: [this._frameSrv, this._visibleArgsSrv, drawCount, 0],
    });
    encoder.executeIndirect({
      kind: 'mesh',
      pipeline: this._gbufferPipelineDouble,
      argsBuffer: this._visibleDoubleArgsBuffer,
      maxCommandCount: 1,
      countBuffer: this._indirectCountBuffer,
      constants: [this._frameSrv, this._visibleDoubleArgsSrv, drawCount, 0],
    });
    encoder.endRenderPass();
    encoder.dispatchCompute({
      pipeline: this._lightingPipeline,
      workgroups: [
        Math.ceil(this._targetWidth / 8),
        Math.ceil(this._targetHeight / 8),
        1,
      ],
      constants: [this._frameSrv, this._lightingUav],
      uavs: [this._lightingOut],
    });
    encoder.beginRenderPass({
      colors: [{ texture: this._lightingOut, loadOp: 'load' }],
      depth: { texture: this._depth, loadOp: 'load' },
    });
    encoder.executeIndirect({
      kind: 'mesh',
      pipeline: this._transparentPipeline,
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
    encoder.endRenderPass();
    encoder.compositeToCanvas({
      source: this._lightingOut,
      mode: 'replace',
      opacity: 1,
    });
    return encoder.submit(true);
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

  primeFrame() {
    if (!this.isNative) {
      this._fallback?.render?.({ children: [] }, {});
      return false;
    }
    this._presentShellFrame();
    if (!this._initialized) this._createNativeResources();
    this._updateDiagnostics();
    if (this._resourceWarmup > 0) this._resourceWarmup--;
    return this._gpu.createCommandEncoder().submit(true);
  }

  render(scene, camera) {
    if (!this.isNative) {
      return this._fallback?.render?.(scene, camera);
    }
    this._presentShellFrame();
    if (!this._initialized) this._createNativeResources();
    this._updateDiagnostics();
    if (this._resourceWarmup > 0) {
      this._resourceWarmup--;
      this._gpu.createCommandEncoder().submit(true);
      return false;
    }
    if (this._targetWidth <= 0 || this._targetHeight <= 0) return false;
    if (scene) {
      scene._casimirWidth = this._targetWidth;
      scene._casimirHeight = this._targetHeight;
    }
    const frame = this._bridge.sync(scene, camera);
    if (this._customGiPass) {
      this._customGiPass(frame);
    } else if (typeof this._engineGiHook === 'function') {
      this._engineGiHook(frame);
    }
    const tables = this._activeTables(frame);
    if (!tables || tables.drawCount <= 0 || !tables.vertexSrv ||
        !tables.materialSrv || !tables.instanceSrv) {
      return this._gpu.createCommandEncoder().submit(true);
    }
    this._ensureVisibleArgsCapacity(tables.drawCount);
    this._gpu.writeBuffer(
      this._visibleArgsBuffer,
      0,
      new Uint32Array([0, 1, 1, 0]),
    );
    this._gpu.writeBuffer(
      this._visibleDoubleArgsBuffer,
      0,
      new Uint32Array([0, 1, 1, 0]),
    );
    this._gpu.writeBuffer(
      this._visibleTransparentArgsBuffer,
      0,
      new Uint32Array([0, 1, 1, 0]),
    );
    const constants = this._writeFrameUniform(frame, tables);
    const submitted = this._recordCommands(constants, tables.drawCount);
    const lastError = this._gpu.getLastError();
    this._stats.errorSeq = Number(lastError?.seq || 0);
    this._stats.submitResult = submitted === true;
    this._stats.binaryFastPath = this._useBinaryFastPath;
    this._stats.framesExecuted++;
    this._stats.visibleMeshlets = tables.drawCount;
    this._frameIndex++;
    return submitted;
  }

  getStats() {
    if (!this.isNative) {
      return {
        isNative: false,
        presentationBackend: this._presentationBackend,
        renderMode: this._renderMode,
        debugView: this._debugView,
        resolvedGiMode: this.getResolvedGiMode(),
        framesExecuted: this._fallback?.framesExecuted || 0,
        errorSeq: 0,
        binaryFastPath: false,
        width: this._width,
        height: this._height,
      };
    }
    const lastDiag = this._gpu.getLastShaderDiag();
    return {
      isNative: true,
      presentationBackend: this._presentationBackend,
      renderMode: this._renderMode,
      debugView: this._debugView,
      resolvedGiMode: this.getResolvedGiMode(),
      framesExecuted: this._stats.framesExecuted,
      errorSeq: this._stats.errorSeq,
      binaryFastPath: this._stats.binaryFastPath,
      submitResult: this._stats.submitResult,
      visibleMeshlets: this._stats.visibleMeshlets,
      width: this._targetWidth || this._width,
      height: this._targetHeight || this._height,
      adapter: this._gpu.getAdapterInfo(),
      shaderDiag: {
        ok: lastDiag?.ok === true,
        warningCount: lastDiag?.warningCount || 0,
        message: lastDiag?.message || '',
      },
      shaderDiagnostics: [...this._compileDiagnostics.entries()].map(
        ([name, value]) => ({ name, ...value }),
      ),
    };
  }

  dispose() {
    if (this.isNative) {
      this._destroyTargets();
      for (const resource of [
        this._frameUniformBuffer,
        this._visibleArgsBuffer,
        this._visibleDoubleArgsBuffer,
        this._visibleTransparentArgsBuffer,
        this._indirectCountBuffer,
        this._gbufferPipeline,
        this._gbufferPipelineDouble,
        this._transparentPipeline,
        this._cullPipeline,
        this._lightingPipeline,
        ...Object.values(this._compileModules ?? {}),
      ]) {
        if (resource) this._gpu.destroy(resource);
      }
      this._bridge?.dispose();
      try {
        this._wgpuContext?.unconfigure?.();
      } catch {
        // Ignore unconfigure errors during teardown.
      }
      try {
        this._wgpuDevice?.destroy?.();
      } catch {
        // Ignore device destroy errors during teardown.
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
  }
}

export { DEBUG_VIEWS, FRAME_OFFSET, RENDER_MODES };
