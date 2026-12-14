function finiteNumber(value, fallback) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function vector3(value, fallback = [0, 1, 0]) {
  if (!value) return [...fallback];
  return [
    finiteNumber(value.x, fallback[0]),
    finiteNumber(value.y, fallback[1]),
    finiteNumber(value.z, fallback[2]),
  ];
}

function normalized3(value, fallback = [0, 1, 0]) {
  const source = vector3(value, fallback);
  const length = Math.hypot(source[0], source[1], source[2]);
  return length > 1e-8
    ? source.map((component) => component / length)
    : [...fallback];
}

export function isThreeSkyObject(object) {
  const material = Array.isArray(object?.material)
    ? object.material[0]
    : object?.material;
  const uniforms = material?.uniforms;
  return object?.isSky === true ||
    (material?.isShaderMaterial === true &&
      !!uniforms?.sunPosition &&
      !!uniforms?.rayleigh &&
      !!uniforms?.mieCoefficient);
}

export function findThreeSkyObject(scene) {
  let result = null;
  if (!scene || typeof scene.traverse !== 'function') return result;
  scene.traverse((object) => {
    if (result || object?.visible === false || !isThreeSkyObject(object)) {
      return;
    }
    result = object;
  });
  return result;
}

export function extractThreeSkyParameters(object) {
  if (!isThreeSkyObject(object)) return null;
  const material = Array.isArray(object.material)
    ? object.material[0]
    : object.material;
  const uniforms = material?.uniforms ?? {};
  const uniformValue = (name, fallback) =>
    uniforms[name]?.value ?? fallback;
  const showSunDisc = uniformValue('showSunDisc', 1);
  const sunPosition = normalized3(
    uniformValue('sunPosition', { x: 0, y: 1, z: 0 }),
  );
  const up = normalized3(
    uniformValue('up', object?.up ?? { x: 0, y: 1, z: 0 }),
    [0, 1, 0],
  );
  const mieColor = vector3(
    uniformValue('mieColor', { x: 0.451084, y: 0.681483, z: 1 }),
    [0.451084, 0.681483, 1],
  );
  const mieAlbedo = vector3(
    uniformValue('mieAlbedo', { x: 1, y: 1, z: 1 }),
    [1, 1, 1],
  );
  const absorptionColor = vector3(
    uniformValue('absorptionColor', { x: 0.3125, y: 1, z: 0.04375 }),
    [0.3125, 1, 0.04375],
  );
  const turbidity = Math.max(
    0,
    finiteNumber(uniformValue('turbidity', 2), 2),
  );
  const rayleigh = Math.max(
    0,
    finiteNumber(uniformValue('rayleigh', 1), 1),
  );
  const mieCoefficient = Math.max(
    0,
    finiteNumber(uniformValue('mieCoefficient', 0.005), 0.005),
  );
  const mieDirectionalG = Math.max(
    -0.99,
    Math.min(0.99, finiteNumber(
      uniformValue('mieDirectionalG', 0.8),
      0.8,
    )),
  );
  const result = Object.freeze({
    sunPosition,
    rayleigh,
    mieCoefficient,
    mieDirectionalG,
    turbidity,
    up,
    showSunDisc: Number(showSunDisc) >= 0.5,
    mieColor,
    mieAlbedo,
    absorptionScale: Math.max(
      0,
      finiteNumber(uniformValue('absorptionScale', 1), 1),
    ),
    absorptionColor,
    signature: '',
  });
  const signature = [
    ...sunPosition,
    rayleigh,
    mieCoefficient,
    mieDirectionalG,
    turbidity,
    ...up,
    result.showSunDisc ? 1 : 0,
    ...mieColor,
    ...mieAlbedo,
    result.absorptionScale,
    ...absorptionColor,
  ].map((value) => finiteNumber(value).toPrecision(8)).join(',');
  return Object.freeze({ ...result, signature });
}

export const THREE_SKY_HLSL = String.raw`
struct CasimirThreeSkyParams {
  float3 sunDirection;
  float turbidity;
  float3 rayleigh;
  float mieCoefficient;
  float3 up;
  float mieDirectionalG;
  float showSunDisc;
  float3 mieColor;
  float3 mieAlbedo;
  float3 absorptionColor;
  float absorptionScale;
};

CasimirThreeSkyParams CasimirLoadThreeSky(ByteAddressBuffer frame) {
  const float4 sunTurbidity = asfloat(frame.Load4(1260u));
  const float4 rayleighMie = asfloat(frame.Load4(1276u));
  const float4 upDirectional = asfloat(frame.Load4(1292u));
  const float4 mieColorAlbedo = asfloat(frame.Load4(1308u));
  const float4 absorption = asfloat(frame.Load4(1324u));
  const float4 absorptionColor = asfloat(frame.Load4(1340u));
  CasimirThreeSkyParams sky;
  sky.sunDirection = normalize(sunTurbidity.xyz);
  sky.turbidity = max(sunTurbidity.w, 0.0);
  sky.rayleigh = max(rayleighMie.xyz, 0.0);
  sky.mieCoefficient = max(rayleighMie.w, 0.0);
  sky.up = normalize(upDirectional.xyz);
  sky.mieDirectionalG = clamp(upDirectional.w, -0.99, 0.99);
  sky.showSunDisc = saturate(mieColorAlbedo.w);
  sky.mieColor = max(mieColorAlbedo.xyz, 0.0);
  sky.mieAlbedo = max(absorption.xyz, float3(0.0, 0.0, 0.0));
  sky.absorptionScale = max(absorption.w, 0.0);
  sky.absorptionColor = max(absorptionColor.xyz, 0.0);
  return sky;
}

float CasimirThreeSkySunIntensity(float zenithAngleCos) {
  const float cutoffAngle = 1.6110731556870734;
  const float steepness = 1.5;
  const float sunEnergy = 1000.0;
  zenithAngleCos = clamp(zenithAngleCos, -1.0, 1.0);
  return sunEnergy * max(
      0.0,
      1.0 - exp(-((cutoffAngle - acos(zenithAngleCos)) / steepness)));
}

float CasimirThreeSkyTotalMie(float turbidity) {
  const float mieConst = 4.0790479543861094e14;
  const float c = (0.2 * turbidity) * 10.0e-18;
  return 0.434 * c * mieConst;
}

float CasimirThreeSkyRayleighPhase(float cosTheta) {
  return 0.05968310365946075 * (1.0 + cosTheta * cosTheta);
}

float3 CasimirThreeSkyMiePhase(float cosTheta, float g) {
  float g2 = g * g;
  float inverse = rsqrt(max(1.0e-4, 1.0 - 2.0 * g * cosTheta + g2));
  return (1.0 / (4.0 * 3.14159265359)) *
      (1.0 - g2) * inverse * inverse * inverse;
}

float3 CasimirThreeSkyRadiance(
    float3 direction,
    CasimirThreeSkyParams sky) {
  static const float3 totalRayleigh =
      float3(5.804542996261093e-6, 1.3562911419845635e-5,
             3.0265902468824876e-5);
  const float sunCos = max(0.0, sky.sunDirection.y);
  const float sunOzoneAirMass = rsqrt(sunCos * sunCos + 0.004);
  const float3 sunE = CasimirThreeSkySunIntensity(sky.sunDirection.y) *
      exp(-(sky.absorptionScale * 0.016) *
          sky.absorptionColor * sunOzoneAirMass);
  const float sunFade = 1.0 -
      saturate(1.0 - exp(sky.sunDirection.y));
  const float rayleighCoefficient =
      max(0.0, sky.rayleigh.x - (1.0 - sunFade));
  const float3 betaR = totalRayleigh * rayleighCoefficient;
  const float3 betaMExt = CasimirThreeSkyTotalMie(sky.turbidity) *
      sky.mieCoefficient * sky.mieColor;
  const float3 betaM = betaMExt * sky.mieAlbedo;

  direction = normalize(direction);
  const float upCosine = dot(direction, sky.up);
  const float positiveUp = max(0.0, upCosine);
  const float inverseAirMass = 1.0 / (
      positiveUp + 0.02739 /
      (1.0 + positiveUp * (18.6 + 26.0 * positiveUp)));
  const float rayleighDistance = 8.4e3 * inverseAirMass;
  const float mieDistance = 1.25e3 * inverseAirMass;
  const float3 extinction = exp(
      -(betaR * rayleighDistance + betaMExt * mieDistance));
  const float cosTheta = dot(direction, sky.sunDirection);
  const float horizonMask = smoothstep(-0.15, 0.0, upCosine);
  const float rayleighPhase =
      CasimirThreeSkyRayleighPhase(cosTheta * horizonMask * 0.5 + 0.5);
  const float3 betaRTheta = betaR * rayleighPhase;
  const float3 miePhase = CasimirThreeSkyMiePhase(
      cosTheta, sky.mieDirectionalG) *
      smoothstep(-0.06, 0.0, upCosine);
  const float3 betaMTheta = betaM * miePhase;
  const float3 scatterOverExtinction =
      (betaRTheta + betaMTheta) /
      max(betaR + betaMExt, 1.0e-12);
  float3 linearBase = max(
      0.0,
      sunE * scatterOverExtinction * (1.0 - extinction));
  float3 skyLinear = linearBase * sqrt(linearBase);
  const float sunHorizon = saturate(1.0 - sky.sunDirection.y);
  const float sunHorizonPower =
      sunHorizon * sunHorizon * sunHorizon * sunHorizon * sunHorizon;
  skyLinear *= lerp(
      1.0,
      sqrt(max(
          0.0,
          sunE * scatterOverExtinction * extinction)),
      sunHorizonPower);

  const float sunAngularRadius = 0.009308389071322325;
  const float mu2 = saturate(
      1.0 - 2.0 * (1.0 - cosTheta) /
      (sunAngularRadius * sunAngularRadius));
  const float mu = sqrt(mu2);
  const float3 sunDisc =
      smoothstep(0.0, 0.1, mu2) *
      (float3(0.561, 0.479, 0.3568) +
       float3(0.6585, 0.7815, 0.9648) * mu) *
      sky.showSunDisc * smoothstep(-0.002, 0.002, upCosine);
  const float3 sunDiscColor =
      (760.0 * sunDisc) * min(sunE * extinction, 80.0);
  return skyLinear * 0.04 + float3(0.0, 0.0003, 0.00075) +
      0.004 * extinction + sunDiscColor;
}
`;
