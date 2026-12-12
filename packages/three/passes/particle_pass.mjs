export const PARTICLE_MS_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };
SamplerState CasimirLinearClamp : register(s0);

struct ParticleVertex {
  float4 position : SV_Position;
  float2 uv : TEXCOORD0;
  float4 color : TEXCOORD1;
  float softFadeRange : TEXCOORD2;
  float viewDepth : TEXCOORD3;
  uint flags : TEXCOORD4;
  uint textureSrv : TEXCOORD5;
};

float4x4 CasimirParticleLoadMatrix(ByteAddressBuffer frame, uint offset) {
  return float4x4(
      asfloat(frame.Load4(offset + 0u)),
      asfloat(frame.Load4(offset + 16u)),
      asfloat(frame.Load4(offset + 32u)),
      asfloat(frame.Load4(offset + 48u)));
}

[outputtopology("triangle")]
[numthreads(16, 1, 1)]
void MSMain(in uint3 groupId : SV_GroupID,
            in uint3 groupThread : SV_GroupThreadID,
            out vertices ParticleVertex vertices[64],
            out indices uint3 triangles[32]) {
  uint frameSrv = gParams[0].x;
  uint particleSrv = gParams[0].y;
  uint particleCount = gParams[0].z;
  uint particleIndex = groupId.x * 16u + groupThread.x;
  uint localCount = min(16u, particleCount - groupId.x * 16u);
  SetMeshOutputCounts(localCount * 4u, localCount * 2u);
  if (groupThread.x >= localCount) return;

  ByteAddressBuffer frame =
      ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  ByteAddressBuffer particles =
      ResourceDescriptorHeap[NonUniformResourceIndex(particleSrv)];
  uint offset = particleIndex * 64u;
  float3 worldPosition = asfloat(particles.Load3(offset));
  float sizeX = asfloat(particles.Load(offset + 12u));
  float sizeY = asfloat(particles.Load(offset + 16u));
  float rotation = asfloat(particles.Load(offset + 20u));
  float4 color = asfloat(particles.Load4(offset + 24u));
  uint textureSrv = particles.Load(offset + 40u);
  uint flags = particles.Load(offset + 44u);
  float softFadeRange = max(asfloat(particles.Load(offset + 48u)), 0.001);
  float4x4 viewProjection =
      CasimirParticleLoadMatrix(frame, 0u);
  float4 centerClip = mul(float4(worldPosition, 1.0), viewProjection);
  float3 cameraPosition = asfloat(frame.Load3(192u));
  uint baseVertex = groupThread.x * 4u;
  uint triangleBase = groupThread.x * 2u;
  float3 toParticle = worldPosition - cameraPosition;
  if (dot(toParticle, toParticle) < 1.0e-8) {
    ParticleVertex emptyVertex;
    emptyVertex.position = 0.0;
    emptyVertex.uv = 0.0;
    emptyVertex.color = 0.0;
    emptyVertex.softFadeRange = 0.0;
    emptyVertex.viewDepth = 0.0;
    emptyVertex.flags = 0u;
    emptyVertex.textureSrv = 0u;
    for (uint particleVertex = 0u;
         particleVertex < 4u;
         ++particleVertex) {
      vertices[baseVertex + particleVertex] = emptyVertex;
    }
    triangles[triangleBase] = uint3(0u, 0u, 0u);
    triangles[triangleBase + 1u] = uint3(0u, 0u, 0u);
    return;
  }
  float3 forward = normalize(toParticle);
  float3 refUp = abs(forward.y) > 0.99
      ? float3(1.0, 0.0, 0.0)
      : float3(0.0, 1.0, 0.0);
  float3 right = normalize(cross(forward, refUp));
  float3 up = normalize(cross(right, forward));
  float cosine = cos(rotation);
  float sine = sin(rotation);
  float3 rotatedRight = right * cosine + up * sine;
  float3 rotatedUp = -right * sine + up * cosine;
  uint2 screenSize = max(asuint(frame.Load2(224u)), 1u);
  bool sizeAttenuation = (flags & 2u) != 0u;
  float2 corners[4] = {
    float2(-1.0, -1.0),
    float2( 1.0, -1.0),
    float2( 1.0,  1.0),
    float2(-1.0,  1.0)
  };
  for (uint corner = 0u; corner < 4u; ++corner) {
    float2 local = corners[corner];
    float4 clip;
    if (sizeAttenuation) {
      float3 cornerWorld = worldPosition +
          rotatedRight * local.x * sizeX * 0.5 +
          rotatedUp * local.y * sizeY * 0.5;
      clip = mul(float4(cornerWorld, 1.0), viewProjection);
    } else {
      clip = centerClip;
      float2 pixelOffset = float2(local.x * sizeX, local.y * sizeY) *
          0.5;
      float2 ndcOffset = pixelOffset * 2.0 / float2(screenSize);
      clip.xy += ndcOffset * centerClip.w;
    }
    ParticleVertex output;
    output.position = clip;
    output.uv = local * 0.5 + 0.5;
    output.color = color;
    output.softFadeRange = softFadeRange;
    output.viewDepth = centerClip.w;
    output.flags = flags;
    output.textureSrv = textureSrv;
    vertices[baseVertex + corner] = output;
  }
  triangles[triangleBase] = uint3(baseVertex, baseVertex + 1u, baseVertex + 2u);
  triangles[triangleBase + 1u] = uint3(baseVertex, baseVertex + 2u, baseVertex + 3u);
}

float4 PSMain(ParticleVertex input) : SV_Target {
  uint frameSrv = gParams[0].x;
  ByteAddressBuffer frame =
      ResourceDescriptorHeap[NonUniformResourceIndex(frameSrv)];
  uint flags = input.flags;
  float4 sampled = float4(1.0, 1.0, 1.0, 1.0);
  if ((flags & 1u) != 0u && input.textureSrv != 0u) {
    Texture2D<float4> texture =
        ResourceDescriptorHeap[NonUniformResourceIndex(input.textureSrv)];
    sampled = texture.SampleLevel(CasimirLinearClamp, input.uv, 0.0);
  } else {
    float radialDistance = length(input.uv * 2.0 - 1.0);
    sampled.a = 1.0 - smoothstep(0.42, 1.0, radialDistance);
  }
  float softFade = 1.0;
  if ((flags & 4u) != 0u) {
    Texture2D<float> depthTexture = ResourceDescriptorHeap[
        NonUniformResourceIndex(frame.Load(324u))];
    uint2 depthSize = max(asuint(frame.Load2(224u)), 1u);
    int2 depthPixel = clamp(
        (int2)input.position.xy,
        int2(0, 0),
        int2(depthSize) - 1);
    float sceneDepth = depthTexture.Load(int3(depthPixel, 0));
    if (sceneDepth > 0.0) {
      float nearZ = max(asfloat(frame.Load(476u)), 1.0e-5);
      float farZ = max(asfloat(frame.Load(480u)), nearZ + 1.0e-3);
      float depthA = nearZ / max(farZ - nearZ, 1.0e-5);
      float depthB = farZ * nearZ / max(farZ - nearZ, 1.0e-5);
      float sceneViewDepth =
          depthB / max(sceneDepth + depthA, 1.0e-5);
      float deltaZ = sceneViewDepth - input.viewDepth;
      softFade = saturate(
          deltaZ / max(input.softFadeRange, 1.0e-4));
    }
  }
  float alpha = saturate(input.color.a * sampled.a * softFade);
  if (alpha <= 1.0e-5) discard;
  float3 color = input.color.rgb * sampled.rgb;
  if ((flags & 8u) != 0u) color *= alpha;
  return float4(color, alpha);
}
`;
