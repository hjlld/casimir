export const GPU_PARTICLE_SIM_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

float4x4 CasimirParticleConfigMatrix(ByteAddressBuffer config, uint offset) {
  return float4x4(
      asfloat(config.Load4(offset + 0u)),
      asfloat(config.Load4(offset + 16u)),
      asfloat(config.Load4(offset + 32u)),
      asfloat(config.Load4(offset + 48u)));
}

uint CasimirParticlePcg(uint value) {
  uint state = value * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

float CasimirParticleRandom(uint index, uint frame, uint seed, uint salt) {
  uint value = CasimirParticlePcg(
      index ^ (frame * 0x9E3779B9u) ^ seed ^ (salt * 0x85EBCA6Bu));
  return (float)(value & 0x00FFFFFFu) * (1.0 / 16777215.0);
}

float4 CasimirParticleUnpackRgba(uint packed) {
  return float4(
      (float)(packed & 0xFFu),
      (float)((packed >> 8u) & 0xFFu),
      (float)((packed >> 16u) & 0xFFu),
      (float)((packed >> 24u) & 0xFFu)) * (1.0 / 255.0);
}

[numthreads(256, 1, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint frameSrv = gParams[0].x;
  uint simulationUav = gParams[0].y;
  uint renderUav = gParams[0].z;
  uint maxParticles = gParams[0].w;
  uint configSrv = gParams[1].x;
  uint frameIndex = gParams[1].y;
  uint particleIndex = threadId.x;
  if (particleIndex >= maxParticles) return;

  ByteAddressBuffer frame = ResourceDescriptorHeap[
      NonUniformResourceIndex(frameSrv)];
  ByteAddressBuffer config = ResourceDescriptorHeap[
      NonUniformResourceIndex(configSrv)];
  RWByteAddressBuffer simulation = ResourceDescriptorHeap[
      NonUniformResourceIndex(simulationUav)];
  RWByteAddressBuffer render = ResourceDescriptorHeap[
      NonUniformResourceIndex(renderUav)];
  uint simOffset = particleIndex * 64u;
  float3 position = asfloat(simulation.Load3(simOffset + 0u));
  float age = asfloat(simulation.Load(simOffset + 12u));
  float3 velocity = asfloat(simulation.Load3(simOffset + 16u));
  float lifetime = asfloat(simulation.Load(simOffset + 28u));
  uint colorStartPacked = simulation.Load(simOffset + 32u);
  uint colorEndPacked = simulation.Load(simOffset + 36u);
  float sizeStart = asfloat(simulation.Load(simOffset + 40u));
  float sizeEnd = asfloat(simulation.Load(simOffset + 44u));
  uint seed = simulation.Load(simOffset + 48u);
  uint flags = simulation.Load(simOffset + 52u);

  float3 emitterPosition = asfloat(config.Load3(0u));
  float emitRadius = max(asfloat(config.Load(12u)), 0.001);
  float3 gravity = asfloat(config.Load3(16u));
  float drag = max(asfloat(config.Load(28u)), 0.0);
  float turbulence = max(asfloat(config.Load(32u)), 0.0);
  float speedMin = max(asfloat(config.Load(36u)), 0.0);
  float speedMax = max(asfloat(config.Load(40u)), speedMin);
  float lifetimeMin = max(asfloat(config.Load(44u)), 0.01);
  float lifetimeMax = max(asfloat(config.Load(48u)), lifetimeMin);
  float configSizeStart = max(asfloat(config.Load(52u)), 0.0001);
  float configSizeEnd = max(asfloat(config.Load(56u)), 0.0001);
  float softFadeRange = max(asfloat(config.Load(60u)), 0.001);
  uint configColorStart = config.Load(64u);
  uint configColorEnd = config.Load(68u);
  uint textureSrv = config.Load(72u);
  uint renderFlags = config.Load(76u);
  float restitution = saturate(asfloat(config.Load(80u)));
  float collisionThickness = max(asfloat(config.Load(84u)), 0.001);
  float deltaTime = clamp(asfloat(gParams[1].z), 0.0, 0.05);
  uint emitterSeed = config.Load(92u);
  float4x4 emitterMatrix = CasimirParticleConfigMatrix(config, 96u);

  if (lifetime <= 0.0 || age >= lifetime) {
    float random0 = CasimirParticleRandom(
        particleIndex, frameIndex, emitterSeed, 1u);
    float random1 = CasimirParticleRandom(
        particleIndex, frameIndex, emitterSeed, 2u);
    float random2 = CasimirParticleRandom(
        particleIndex, frameIndex, emitterSeed, 3u);
    float theta = random0 * 6.28318530718;
    float z = random1 * 2.0 - 1.0;
    float radial = sqrt(max(1.0 - z * z, 0.0));
    float3 localOffset = float3(
        cos(theta) * radial, z, sin(theta) * radial) *
        emitRadius * pow(random2, 1.0 / 3.0);
    float4 localWorld = mul(float4(localOffset, 1.0), emitterMatrix);
    float3 direction = normalize(localOffset + float3(0.0, emitRadius * 1.8, 0.0));
    float speed = lerp(
        speedMin,
        speedMax,
        CasimirParticleRandom(particleIndex, frameIndex, emitterSeed, 4u));
    float3 localVelocity = direction * speed;
    velocity = mul(float4(localVelocity, 0.0), emitterMatrix).xyz;
    position = localWorld.xyz;
    age = 0.0;
    lifetime = lerp(
        lifetimeMin,
        lifetimeMax,
        CasimirParticleRandom(particleIndex, frameIndex, emitterSeed, 5u));
    seed = CasimirParticlePcg(
        particleIndex ^ emitterSeed ^ frameIndex);
    flags = renderFlags;
    colorStartPacked = configColorStart;
    colorEndPacked = configColorEnd;
    sizeStart = configSizeStart;
    sizeEnd = configSizeEnd;
    (void)emitterPosition;
  } else {
    float turbulencePhase = age * 1.7 + (float)seed * 1.0e-6;
    float3 turbulenceVelocity = float3(
        sin(turbulencePhase + position.y * 2.3),
        cos(turbulencePhase * 0.83 + position.z * 1.9),
        sin(turbulencePhase * 1.17 + position.x * 2.1)) * turbulence;
    velocity += (gravity + turbulenceVelocity) * deltaTime;
    velocity *= exp(-drag * deltaTime);
    position += velocity * deltaTime;
    age += deltaTime;

    uint collisionFlag = renderFlags & 4u;
    if (collisionFlag != 0u) {
      float4x4 viewProjection =
          CasimirParticleConfigMatrix(frame, 0u);
      float4 clip = mul(float4(position, 1.0), viewProjection);
      if (clip.w > 1.0e-4) {
        float2 ndc = clip.xy / clip.w;
        if (all(abs(ndc) < 0.99)) {
          uint2 screenSize = max(asuint(frame.Load2(224u)), 1u);
          float2 uv = float2(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
          int2 depthPixel = clamp(
              (int2)(uv * float2(screenSize)),
              int2(0, 0), int2(screenSize) - 1);
          Texture2D<float> depthTexture = ResourceDescriptorHeap[
              NonUniformResourceIndex(frame.Load(324u))];
          float sceneDepth = depthTexture.Load(int3(depthPixel, 0));
          if (sceneDepth > 0.0) {
            float nearZ = max(asfloat(frame.Load(476u)), 1.0e-5);
            float farZ = max(asfloat(frame.Load(480u)), nearZ + 1.0e-3);
            float depthA = nearZ / max(farZ - nearZ, 1.0e-5);
            float depthB = farZ * nearZ / max(farZ - nearZ, 1.0e-5);
            float sceneViewDepth =
                depthB / max(sceneDepth + depthA, 1.0e-5);
            float penetration = clip.w - sceneViewDepth;
            if (penetration > 0.0 &&
                penetration < collisionThickness) {
              velocity = -velocity * restitution;
              velocity.y = abs(velocity.y) + 0.08;
            }
          }
        }
      }
    }
  }

  float lifeT = saturate(age / max(lifetime, 0.001));
  float size = lerp(sizeStart, sizeEnd, lifeT);
  float fadeIn = saturate(lifeT * 12.0);
  float fadeOut = saturate((1.0 - lifeT) * 4.0);
  float4 color = lerp(
      CasimirParticleUnpackRgba(colorStartPacked),
      CasimirParticleUnpackRgba(colorEndPacked),
      lifeT);
  color.a *= fadeIn * fadeOut;
  if ((renderFlags & 8u) != 0u) color.rgb *= 2.8;

  simulation.Store3(simOffset + 0u, asuint(position));
  simulation.Store(simOffset + 12u, asuint(age));
  simulation.Store3(simOffset + 16u, asuint(velocity));
  simulation.Store(simOffset + 28u, asuint(lifetime));
  simulation.Store(simOffset + 32u, colorStartPacked);
  simulation.Store(simOffset + 36u, colorEndPacked);
  simulation.Store(simOffset + 40u, asuint(sizeStart));
  simulation.Store(simOffset + 44u, asuint(sizeEnd));
  simulation.Store(simOffset + 48u, seed);
  simulation.Store(simOffset + 52u, flags);

  uint renderOffset = particleIndex * 64u;
  render.Store3(renderOffset + 0u, asuint(position));
  render.Store(renderOffset + 12u, asuint(size));
  render.Store(renderOffset + 16u, asuint(size));
  render.Store(
      renderOffset + 20u,
      asuint(lerp(-3.14159265359, 3.14159265359, lifeT) *
          ((seed & 1u) != 0u ? 1.0 : -1.0)));
  render.Store4(renderOffset + 24u, asuint(color));
  render.Store(renderOffset + 40u, textureSrv);
  render.Store(renderOffset + 44u, flags);
  render.Store(renderOffset + 48u, asuint(softFadeRange));
  render.Store(renderOffset + 52u, 0u);
  render.Store(renderOffset + 56u, 0u);
  render.Store(renderOffset + 60u, 0u);
}
`;
