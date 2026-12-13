// Canonical Three.js compatibility vocabulary shared by extraction, runtime
// routing, SDK types, and the pure-Node parity tests.

export const THREE_BUILTIN_MATERIALS = Object.freeze([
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
  'RawShaderMaterial',
]);

export const THREE_NODE_MATERIALS = Object.freeze(
  THREE_BUILTIN_MATERIALS.map((name) =>
    name === 'RawShaderMaterial'
      ? 'ShaderMaterial'
      : name.replace(/Material$/, 'NodeMaterial'),
  ),
);

export const THREE_LIGHT_TYPES = Object.freeze([
  'AmbientLight',
  'HemisphereLight',
  'DirectionalLight',
  'PointLight',
  'SpotLight',
  'RectAreaLight',
  'LightProbe',
]);

export const THREE_RENDER_OBJECTS = Object.freeze([
  'Mesh',
  'InstancedMesh',
  'BatchedMesh',
  'SkinnedMesh',
  'Points',
  'Line',
  'LineSegments',
  'LineLoop',
  'Sprite',
  'LOD',
  'ClippingGroup',
]);

export const THREE_CAMERA_TYPES = Object.freeze([
  'PerspectiveCamera',
  'OrthographicCamera',
  'CubeCamera',
  'ArrayCamera',
  'StereoCamera',
]);

export const THREE_POST_PASS_TYPES = Object.freeze([
  'RenderPass',
  'UnrealBloomPass',
  'OutputPass',
  'FXAAPass',
  'SMAAPass',
]);

export const THREE_TONE_MAPPING = Object.freeze({
  NoToneMapping: 0,
  LinearToneMapping: 1,
  ReinhardToneMapping: 2,
  CineonToneMapping: 3,
  ACESFilmicToneMapping: 4,
  AgXToneMapping: 6,
  NeutralToneMapping: 7,
});

export const RENDER_PROFILE = Object.freeze({
  A: 'A',
  B: 'B',
  C: 'C',
});

export const PROFILE_CONFIG = Object.freeze({
  A: Object.freeze({
    scenePassTier: 'raster_light',
    volumetric: false,
    denoiser: false,
    rayTracedShadows: false,
    bloom: false,
  }),
  B: Object.freeze({
    scenePassTier: 'raster_dxr',
    volumetric: false,
    denoiser: true,
    rayTracedShadows: true,
    bloom: true,
  }),
  C: Object.freeze({
    scenePassTier: null,
    volumetric: true,
    denoiser: true,
    rayTracedShadows: true,
    bloom: true,
  }),
});

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

/**
 * Three.js-compatible orthographic projection with Casimir's reversed-Z
 * convention. Near maps to +1 and far maps to 0.
 */
export function createReversedZOrthographicProjection(camera = {}) {
  const near = Math.max(1e-4, finite(camera.near, 0.1));
  const far = Math.max(near + 1e-3, finite(camera.far, 1000));
  const zoom = Math.max(1e-4, finite(camera.zoom, 1));
  const left = finite(camera.left, -1);
  const right = Math.max(left + 1e-4, finite(camera.right, 1));
  const bottom = finite(camera.bottom, -1);
  const top = Math.max(bottom + 1e-4, finite(camera.top, 1));
  const out = new Float32Array(16);
  const width = right - left;
  const height = top - bottom;
  out[0] = 2 * zoom / width;
  out[5] = 2 * zoom / height;
  out[10] = 1 / (far - near);
  out[12] = -(right + left) * zoom / width;
  out[13] = -(top + bottom) * zoom / height;
  out[14] = far / (far - near);
  out[15] = 1;
  return out;
}

/**
 * Low-cost closed-loop profile governor. It uses a bounded sample window,
 * requires sustained pressure before downshifting, and uses hysteresis before
 * reclaiming image quality. Hardware errors are recorded but never translated
 * into an automatic native fallback.
 */
export class CasimirFpsWatchdog {
  constructor(options = {}) {
    this.targetFrameMs = Math.max(0.1, finite(options.targetFrameMs, 5.5));
    this.windowSize = Math.max(4, Math.trunc(finite(options.windowSize, 90)));
    this.downshiftFrames = Math.max(
      1,
      Math.trunc(finite(options.downshiftFrames, 45)),
    );
    this.upshiftFrames = Math.max(
      this.downshiftFrames,
      Math.trunc(finite(options.upshiftFrames, 240)),
    );
    this.headroomRatio = Math.max(
      0.1,
      Math.min(1, finite(options.headroomRatio, 0.78)),
    );
    this.profile = Object.hasOwn(RENDER_PROFILE, options.profile)
      ? options.profile
      : RENDER_PROFILE.C;
    this._samples = [];
    this._overBudget = 0;
    this._underBudget = 0;
    this._events = [];
    this._lastError = null;
  }

  setProfile(profile, reason = 'external') {
    if (!Object.hasOwn(RENDER_PROFILE, profile) ||
        profile === this.profile) {
      return this.profile;
    }
    const previous = this.profile;
    this.profile = profile;
    this._overBudget = 0;
    this._underBudget = 0;
    this._recordEvent(previous, profile, String(reason));
    return this.profile;
  }

  sample(sample = {}) {
    const frameMs = Math.max(
      0,
      finite(sample.frameMs, this.targetFrameMs),
    );
    const gpuMs = Math.max(0, finite(sample.gpuMs, frameMs));
    const effectiveMs = Math.max(frameMs, gpuMs);
    this._samples.push({
      frameMs,
      gpuMs,
      effectiveMs,
    });
    if (this._samples.length > this.windowSize) this._samples.shift();
    if (sample.hardwareError === true) {
      this._lastError = String(sample.error || 'hardware-error');
    }

    if (effectiveMs > this.targetFrameMs) this._overBudget++;
    else this._overBudget = 0;
    if (effectiveMs <= this.targetFrameMs * this.headroomRatio) {
      this._underBudget++;
    } else {
      this._underBudget = 0;
    }

    if (this._overBudget >= this.downshiftFrames) {
      if (this.profile === RENDER_PROFILE.C) {
        this.setProfile(RENDER_PROFILE.B, 'frame-budget-pressure');
      } else if (this.profile === RENDER_PROFILE.B) {
        this.setProfile(RENDER_PROFILE.A, 'frame-budget-pressure');
      }
    } else if (this._underBudget >= this.upshiftFrames) {
      if (this.profile === RENDER_PROFILE.A) {
        this.setProfile(RENDER_PROFILE.B, 'stable-headroom');
      } else if (this.profile === RENDER_PROFILE.B) {
        this.setProfile(RENDER_PROFILE.C, 'stable-headroom');
      }
    }
    return this.getState();
  }

  _recordEvent(previous, next, reason) {
    this._events.push(Object.freeze({
      previous,
      profile: next,
      reason,
      atMs: globalThis.performance?.now?.() ?? Date.now(),
      sampleCount: this._samples.length,
      averageFrameMs: this.averageFrameMs,
    }));
    if (this._events.length > 32) this._events.shift();
  }

  get averageFrameMs() {
    if (this._samples.length === 0) return 0;
    return this._samples.reduce(
      (sum, sample) => sum + sample.effectiveMs,
      0,
    ) / this._samples.length;
  }

  getState() {
    return Object.freeze({
      profile: this.profile,
      targetFrameMs: this.targetFrameMs,
      averageFrameMs: this.averageFrameMs,
      sampleCount: this._samples.length,
      overBudgetFrames: this._overBudget,
      underBudgetFrames: this._underBudget,
      profileConfig: PROFILE_CONFIG[this.profile],
      events: this._events.map((event) => ({ ...event })),
      lastError: this._lastError,
    });
  }

  reset(profile = this.profile) {
    this._samples.length = 0;
    this._overBudget = 0;
    this._underBudget = 0;
    this.profile = Object.hasOwn(RENDER_PROFILE, profile)
      ? profile
      : RENDER_PROFILE.C;
    this._lastError = null;
  }
}

export function getThreeParityManifest() {
  return Object.freeze({
    schema: 'casimir-three-parity-v1',
    materialCount: THREE_BUILTIN_MATERIALS.length,
    nodeMaterialCount: THREE_NODE_MATERIALS.length,
    lightCount: THREE_LIGHT_TYPES.length,
    renderObjectCount: THREE_RENDER_OBJECTS.length,
    cameraCount: THREE_CAMERA_TYPES.length,
    postPassCount: THREE_POST_PASS_TYPES.length,
    toneMappingCount: Object.keys(THREE_TONE_MAPPING).length,
    materials: THREE_BUILTIN_MATERIALS,
    nodeMaterials: THREE_NODE_MATERIALS,
    lights: THREE_LIGHT_TYPES,
    renderObjects: THREE_RENDER_OBJECTS,
    cameras: THREE_CAMERA_TYPES,
    postPasses: THREE_POST_PASS_TYPES,
    toneMapping: THREE_TONE_MAPPING,
  });
}
