export const LIGHT_STRIDE = 64;

function finite(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function clamp(value, lower, upper) {
  return Math.max(lower, Math.min(upper, value));
}

function normalize3(x, y, z) {
  const length = Math.hypot(x, y, z);
  return length > 1e-8
    ? [x / length, y / length, z / length]
    : [0, -1, 0];
}

export function objectWorldPosition(object, fallback = [0, 0, 0]) {
  const elements = object?.matrixWorld?.elements;
  if (elements?.length >= 16 &&
      Number.isFinite(elements[12]) &&
      Number.isFinite(elements[13]) &&
      Number.isFinite(elements[14])) {
    return [elements[12], elements[13], elements[14]];
  }
  return [
    finite(object?.position?.x, fallback[0]),
    finite(object?.position?.y, fallback[1]),
    finite(object?.position?.z, fallback[2]),
  ];
}

export function lightType(light) {
  if (light?.isDirectionalLight) return 2;
  if (light?.isRectAreaLight) return 3;
  if (light?.isSpotLight) return 1;
  if (light?.isIesLight) return 4;
  return 0;
}

function iesLobe(light) {
  return {
    none: 0,
    'vertical-bicone': 1,
    downward: 2,
    symmetric: 3,
  }[light?.iesLobe] ?? (Number.isFinite(light?.iesLobe)
    ? light.iesLobe
    : light?.isIesLight
      ? 1
      : light?.isSpotLight
        ? 2
        : light?.isRectAreaLight
          ? 3
          : 0);
}

export function extractLightShadowParameters(light) {
  const shadow = light?.shadow;
  return {
    castShadow: light?.castShadow === true,
    intensity: Math.max(0, finite(shadow?.intensity, 1)),
    bias: finite(shadow?.bias),
    normalBias: finite(shadow?.normalBias),
    radius: Math.max(0, finite(shadow?.radius)),
    blurSamples: Math.max(1, Math.trunc(finite(shadow?.blurSamples, 8))),
    width: Math.max(1, Math.trunc(finite(shadow?.mapSize?.x, 512))),
    height: Math.max(1, Math.trunc(finite(shadow?.mapSize?.y, 512))),
    cameraNear: Math.max(0, finite(shadow?.camera?.near, 0.5)),
    cameraFar: Math.max(0, finite(shadow?.camera?.far, 500)),
  };
}

export function extractLightParameters(light, options = {}) {
  light?.updateMatrixWorld?.(true);
  const position = objectWorldPosition(light);
  const color = light?.color ?? { r: 1, g: 1, b: 1 };
  let direction = [0, -1, 0];
  if (light?.target) {
    light.target.updateMatrixWorld?.(true);
    const targetPosition = objectWorldPosition(
      light.target,
      [
        light.target.position?.x,
        light.target.position?.y,
        light.target.position?.z,
      ],
    );
    direction = normalize3(
      targetPosition[0] - position[0],
      targetPosition[1] - position[1],
      targetPosition[2] - position[2],
    );
  }
  const type = lightType(light);
  const authoredRange = finite(light?.distance, 0);
  // Three.js uses distance === 0 for inverse-square light with no cutoff.
  const range = authoredRange > 1e-4 ? authoredRange : 1e6;
  const radius = light?.isRectAreaLight
    ? Math.max(
        0,
        Math.max(finite(light?.width), finite(light?.height)) * 0.5,
      )
    : Math.max(
        0,
        finite(
          light?.radius,
          finite(
            light?.sourceRadius,
            Math.min(
              0.35,
              Math.max(0.025, finite(light?.distance, 25) * 0.03),
            ),
          ),
        ),
      );
  const scatter = clamp(
    finite(
      light?.volumetricScatter,
      light?.isDirectionalLight ? 0 : 0.12,
    ),
    0,
    1,
  );
  const decay = Number.isFinite(Number(light?.decay))
    ? clamp(Number(light.decay), 0, 8)
    : 2;
  const lobe = clamp(iesLobe(light), 0, 3);
  const packedParameters = (
    lobe |
    (Math.round(scatter * 15) << 4) |
    ((Math.round(decay * 31) & 0xff) << 8) |
    (1 << 16)
  ) >>> 0;
  return {
    position,
    type,
    direction,
    range,
    color: [
      finite(color.r, 1),
      finite(color.g, 1),
      finite(color.b, 1),
    ],
    intensity:
      Math.max(0, finite(light?.intensity)) *
      Math.max(0, finite(options.legacyLightCompensation, 1)),
    innerCosine: Math.cos(finite(light?.angle, Math.PI / 8)),
    outerCosine: Math.cos(finite(light?.angle, Math.PI / 4)),
    radius,
    iesLobe: lobe,
    scatter,
    decay,
    packedParameters,
    shadow: extractLightShadowParameters(light),
  };
}

export function packLight(light, options = {}) {
  const parameters = extractLightParameters(light, options);
  const bytes = new Uint8Array(LIGHT_STRIDE);
  const view = new DataView(bytes.buffer);
  view.setFloat32(0, parameters.position[0], true);
  view.setFloat32(4, parameters.position[1], true);
  view.setFloat32(8, parameters.position[2], true);
  view.setFloat32(12, parameters.type, true);
  view.setFloat32(16, parameters.direction[0], true);
  view.setFloat32(20, parameters.direction[1], true);
  view.setFloat32(24, parameters.direction[2], true);
  view.setFloat32(28, parameters.range, true);
  view.setFloat32(32, parameters.color[0], true);
  view.setFloat32(36, parameters.color[1], true);
  view.setFloat32(40, parameters.color[2], true);
  view.setFloat32(44, parameters.intensity, true);
  view.setFloat32(48, parameters.innerCosine, true);
  view.setFloat32(52, parameters.outerCosine, true);
  view.setFloat32(56, parameters.radius, true);
  view.setUint32(60, parameters.packedParameters, true);
  return bytes;
}

export function packLights(lights, options = {}) {
  const sources = Array.isArray(lights) ? lights : [];
  const bytes = new Uint8Array(
    Math.max(1, sources.length) * LIGHT_STRIDE,
  );
  for (let index = 0; index < sources.length; index++) {
    bytes.set(
      packLight(sources[index], options),
      index * LIGHT_STRIDE,
    );
  }
  return {
    bytes,
    stride: LIGHT_STRIDE,
    count: sources.length,
  };
}

export function lightPropertySignature(light) {
  return [
    finite(light?.color?.r, 1),
    finite(light?.color?.g, 1),
    finite(light?.color?.b, 1),
    light?.intensity,
    light?.distance,
    light?.decay,
    light?.angle,
    light?.power,
    light?.visible === false ? 0 : 1,
    light?.target?.position?.x,
    light?.target?.position?.y,
    light?.target?.position?.z,
    light?.width,
    light?.height,
    light?.radius,
    light?.sourceRadius,
    light?.iesLobe,
    light?.volumetricScatter,
  ].join('|');
}
