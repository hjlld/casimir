import { CasimirD3D12Renderer } from './casimir_d3d12_renderer.mjs';
import { setCubeUvReadback } from './environment_texture_cache.mjs';

export const THREE_HIJACK_MODES = Object.freeze([
  'auto',
  'force-d3d12',
  'track1-only',
  'off',
]);
export const THREE_HIJACK_CAPTURE_CHANNELS = Object.freeze([
  'devtools',
  'window-three',
]);

const MODE_SET = new Set(THREE_HIJACK_MODES);
const DEFAULT_REINSPECT_FRAMES = 30;
let nextRendererId = 1;

function isObject(value) {
  return value !== null && typeof value === 'object';
}

function isCanvas(value) {
  return isObject(value) &&
    (value instanceof globalThis.HTMLCanvasElement ||
      value?.tagName === 'CANVAS');
}

function isWebGLRenderer(value) {
  return isObject(value) &&
    (value.isWebGLRenderer === true ||
      (typeof value.render === 'function' && isCanvas(value.domElement)));
}

function asFiniteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function materialList(object) {
  const material = object?.material;
  if (Array.isArray(material)) return material;
  return material ? [material] : [];
}

function hasCustomOnBeforeCompile(material) {
  const callback = material?.onBeforeCompile;
  if (typeof callback !== 'function') return false;
  const prototypeCallback =
    Object.getPrototypeOf(material)?.onBeforeCompile;
  if (typeof prototypeCallback === 'function' &&
      callback === prototypeCallback) {
    return false;
  }
  const source = Function.prototype.toString.call(callback)
    .replace(/\s+/g, '');
  return !/^(?:async)?(?:function[^{]*|\([^)]*\)=>|[A-Za-z_$][\w$]*=>)?\{\}$/
    .test(source);
}

function scenePixelArea(renderer) {
  const canvas = renderer?.domElement;
  return Math.max(0, Number(canvas?.width) || 0) *
    Math.max(0, Number(canvas?.height) || 0);
}

function propertyDescriptor(value, name) {
  let current = value;
  while (current) {
    const descriptor = Object.getOwnPropertyDescriptor(current, name);
    if (descriptor) return descriptor;
    current = Object.getPrototypeOf(current);
  }
  return null;
}

function readPmremTexture(renderer, texture) {
  const gl = renderer?.getContext?.();
  const source = renderer?.properties?.get?.(texture)?.__webglTexture;
  const width = Math.max(1, Math.trunc(Number(texture?.image?.width) || 0));
  const height = Math.max(1, Math.trunc(Number(texture?.image?.height) || 0));
  if (!gl || !source || !texture?.image?.width || !texture?.image?.height) {
    return null;
  }
  const previousFramebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING);
  const previousViewport = gl.getParameter(gl.VIEWPORT);
  const previousProgram = gl.getParameter(gl.CURRENT_PROGRAM);
  const previousArrayBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
  const previousVertexArray = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
  const previousActiveTexture = gl.getParameter(gl.ACTIVE_TEXTURE);
  const previousBlend = gl.isEnabled(gl.BLEND);
  const previousDepth = gl.isEnabled(gl.DEPTH_TEST);
  const previousCull = gl.isEnabled(gl.CULL_FACE);
  const previousScissor = gl.isEnabled(gl.SCISSOR_TEST);
  const program = gl.createProgram();
  const vertex = gl.createShader(gl.VERTEX_SHADER);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  const framebuffer = gl.createFramebuffer();
  const destination = gl.createTexture();
  const buffer = gl.createBuffer();
  try {
    gl.activeTexture(gl.TEXTURE0);
    const previousTexture = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.shaderSource(
      vertex,
      `#version 300 es
       in vec2 aPosition;
       void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }`,
    );
    gl.compileShader(vertex);
    gl.shaderSource(
      fragment,
      `#version 300 es
       precision highp float;
       uniform sampler2D sourceTexture;
       out vec4 color;
       void main() { color = texelFetch(sourceTexture, ivec2(gl_FragCoord.xy), 0); }`,
    );
    gl.compileShader(fragment);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.bindTexture(gl.TEXTURE_2D, destination);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      width,
      height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      destination,
      0,
    );
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !==
        gl.FRAMEBUFFER_COMPLETE) {
      gl.bindTexture(gl.TEXTURE_2D, previousTexture);
      return null;
    }
    gl.viewport(0, 0, width, height);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const location = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, source);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, source);
    gl.uniform1i(gl.getUniformLocation(program, 'sourceTexture'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const rgba = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    gl.bindTexture(gl.TEXTURE_2D, previousTexture);
    return { width, height, rgba };
  } catch {
    return null;
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, previousFramebuffer);
    gl.viewport(
      previousViewport[0],
      previousViewport[1],
      previousViewport[2],
      previousViewport[3],
    );
    gl.useProgram(previousProgram);
    gl.bindBuffer(gl.ARRAY_BUFFER, previousArrayBuffer);
    gl.bindVertexArray(previousVertexArray);
    gl.activeTexture(previousActiveTexture);
    if (previousBlend) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
    if (previousDepth) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
    if (previousCull) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE);
    if (previousScissor) gl.enable(gl.SCISSOR_TEST); else gl.disable(gl.SCISSOR_TEST);
    gl.deleteProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    gl.deleteFramebuffer(framebuffer);
    gl.deleteTexture(destination);
    gl.deleteBuffer(buffer);
  }
}

function isFullscreenPostScene(scene) {
  let meshCount = 0;
  let fullscreenQuad = true;
  if (!scene || typeof scene.traverse !== 'function') return false;
  scene.traverse((object) => {
    if (!object || object.visible === false) return;
    if (object.isMesh !== true && object.isPoints !== true &&
        object.isLine !== true && object.isSprite !== true) {
      return;
    }
    meshCount++;
    const material = Array.isArray(object.material)
      ? object.material[0]
      : object.material;
    if (object.geometry?.type !== 'PlaneGeometry' ||
        material?.isShaderMaterial !== true) {
      fullscreenQuad = false;
    }
  });
  return meshCount === 1 && fullscreenQuad;
}

function inspectSceneEligibility(scene, previous = null, force = false) {
  if (!scene || typeof scene.traverse !== 'function') {
    return Object.freeze({
      revision: (previous?.revision || 0) + 1,
      inspectedAtFrame: previous?.inspectedAtFrame || 0,
      sceneNodeCount: 0,
      supportedObjectCount: 0,
      supportedMaterialCount: 0,
      customShaderMaterialCount: 0,
      customOnBeforeCompileCount: 0,
      unknownMaterialCount: 0,
    });
  }
  if (!force && previous) return previous;
  const seenMaterials = new WeakSet();
  let sceneNodeCount = 0;
  let supportedObjectCount = 0;
  let supportedMaterialCount = 0;
  let customShaderMaterialCount = 0;
  let customOnBeforeCompileCount = 0;
  let unknownMaterialCount = 0;
  scene.traverse((object) => {
    if (!object) return;
    sceneNodeCount++;
    const supportedObject =
      object.isMesh === true ||
      object.isInstancedMesh === true ||
      object.isSkinnedMesh === true ||
      object.isMorphMesh === true ||
      object.isPoints === true ||
      object.isSprite === true ||
      object.isLine === true ||
      object.isLineSegments === true;
    if (supportedObject) supportedObjectCount++;
    for (const material of materialList(object)) {
      if (!isObject(material) || seenMaterials.has(material)) continue;
      seenMaterials.add(material);
      const customShader =
        material.isShaderMaterial === true ||
        material.isRawShaderMaterial === true;
      if (customShader && !material.casimirMaterial) {
        customShaderMaterialCount++;
        continue;
      }
      if (hasCustomOnBeforeCompile(material)) {
        customOnBeforeCompileCount++;
      }
      const supportedMaterial =
        material.isMeshStandardMaterial === true ||
        material.isMeshPhysicalMaterial === true ||
        material.isMeshBasicMaterial === true ||
        material.isMeshLambertMaterial === true ||
        material.isMeshPhongMaterial === true ||
        material.isPointsMaterial === true ||
        material.isSpriteMaterial === true ||
        material.isLineBasicMaterial === true ||
        material.isLineDashedMaterial === true ||
        customShader;
      if (supportedMaterial) supportedMaterialCount++;
      else unknownMaterialCount++;
    }
  });
  return Object.freeze({
    revision: (previous?.revision || 0) + 1,
    inspectedAtFrame: 0,
    sceneNodeCount,
    supportedObjectCount,
    supportedMaterialCount,
    customShaderMaterialCount,
    customOnBeforeCompileCount,
    unknownMaterialCount,
  });
}

function copyMatrix(elements, target) {
  if (!elements || typeof elements.length !== 'number') return false;
  const count = Math.min(16, elements.length);
  for (let index = 0; index < count; index++) {
    target[index] = asFiniteNumber(elements[index]);
  }
  for (let index = count; index < 16; index++) target[index] = 0;
  return count === 16;
}

function rotateCameraMatrices(state) {
  state.previousView.set(state.currentView);
  state.previousProjection.set(state.currentProjection);
}

function updateCameraMatrices(state, camera) {
  const viewReady = copyMatrix(
    camera?.matrixWorldInverse?.elements,
    state.nextView,
  );
  const projectionReady = copyMatrix(
    camera?.projectionMatrix?.elements,
    state.nextProjection,
  );
  if (!viewReady || !projectionReady) return false;
  state.previousView.set(state.currentView);
  state.previousProjection.set(state.currentProjection);
  state.currentView.set(state.nextView);
  state.currentProjection.set(state.nextProjection);
  const position = camera?.position;
  state.cameraPosition[0] = asFiniteNumber(position?.x);
  state.cameraPosition[1] = asFiniteNumber(position?.y);
  state.cameraPosition[2] = asFiniteNumber(position?.z);
  state.near = asFiniteNumber(camera?.near, 0.1);
  state.far = asFiniteNumber(camera?.far, 1000);
  state.fovY = camera?.isOrthographicCamera
    ? Math.PI / 3
    : asFiniteNumber(camera?.fov, 60) * Math.PI / 180;
  state.isOrthographic = camera?.isOrthographicCamera ? 1 : 0;
  return true;
}

function submitTrack1Camera(controller, entry, camera) {
  const api = globalThis.casimir;
  if (typeof api?.submitCamera !== 'function') {
    entry.fallbackReason = entry.fallbackReason || 'track1-unavailable';
    return false;
  }
  if (!entry.track1Initialized) {
    entry.track1Initialized = true;
    entry.track1.currentView = new Float32Array(16);
    entry.track1.currentProjection = new Float32Array(16);
    entry.track1.previousView = new Float32Array(16);
    entry.track1.previousProjection = new Float32Array(16);
    entry.track1.nextView = new Float32Array(16);
    entry.track1.nextProjection = new Float32Array(16);
    entry.track1.cameraPosition = new Float32Array(3);
    entry.track1.near = 0.1;
    entry.track1.far = 1000;
    entry.track1.fovY = Math.PI / 3;
    entry.track1.isOrthographic = 0;
  } else {
    rotateCameraMatrices(entry.track1);
  }
  if (!updateCameraMatrices(entry.track1, camera)) return false;
  const accepted = api.submitCamera({
    viewMatrix: entry.track1.currentView,
    projMatrix: entry.track1.currentProjection,
    prevViewMatrix: entry.track1.previousView,
    prevProjMatrix: entry.track1.previousProjection,
    cameraPos: entry.track1.cameraPosition,
    near: entry.track1.near,
    far: entry.track1.far,
    fovY: entry.track1.fovY,
    isOrthographic: entry.track1.isOrthographic,
  });
  if (accepted !== false) entry.track1CameraSubmitCount++;
  else entry.fallbackReason = entry.fallbackReason || 'track1-submit-rejected';
  return accepted !== false;
}

function recordRenderError(entry, phase, error) {
  entry.renderErrorCount++;
  if (entry.renderErrors.length >= 8) entry.renderErrors.shift();
  entry.renderErrors.push({
    phase,
    message: String(error?.stack || error?.message || error),
  });
  console.error(`[Casimir/three-hijack] ${phase}`, error);
}

export class ThreeHijackController {
  constructor(options = {}) {
    this._window = globalThis.window;
    if (!this._window) {
      throw new Error('installThreeHijack requires a browser window');
    }
    this._options = {
      customShaderThreshold: Math.max(
        0,
        Math.trunc(asFiniteNumber(options.customShaderThreshold, 0)),
      ),
      reinspectEveryFrames: Math.max(
        1,
        Math.trunc(asFiniteNumber(
          options.reinspectEveryFrames,
          DEFAULT_REINSPECT_FRAMES,
        )),
      ),
      casimirRendererOptions: isObject(options.casimirRendererOptions)
        ? { ...options.casimirRendererOptions }
        : {},
      captureChannels: (
        Array.from(new Set(
          (Array.isArray(options.captureChannels)
            ? options.captureChannels
            : THREE_HIJACK_CAPTURE_CHANNELS
          ).filter((channel) =>
            channel === 'devtools' || channel === 'window-three'),
        ))
      ),
      ignoreOnBeforeCompile: options.ignoreOnBeforeCompile === true,
      bypassPostProcessing: options.bypassPostProcessing === true,
      maxNativeRenderers: Math.max(
        0,
        Math.trunc(asFiniteNumber(options.maxNativeRenderers, 1)),
      ),
    };
    this._mode = MODE_SET.has(options.mode) ? options.mode : 'auto';
    this._installed = true;
    this._renderers = new Map();
    this._attachedRenderers = new WeakSet();
    this._eligibilityCache = new WeakMap();
    this._threeNamespaces = new WeakMap();
    this._threeNamespacePatches = [];
    this._devtools = null;
    this._threeProperty = null;
    this._isThreeHijackController = true;
  }

  install() {
    if (this._options.captureChannels.includes('devtools')) {
      this._installDevtoolsChannel();
    }
    if (this._options.captureChannels.includes('window-three')) {
      this._installWindowThreeChannel();
    }
    return this;
  }

  getMode() {
    return this._mode;
  }

  get installed() {
    return this._installed;
  }

  setMode(mode) {
    if (!MODE_SET.has(mode)) {
      throw new TypeError(`Unsupported Three hijack mode: ${String(mode)}`);
    }
    this._mode = mode;
    return this;
  }

  getStatus() {
    return {
      installed: this._installed,
      mode: this._mode,
      options: {
        ignoreOnBeforeCompile: this._options.ignoreOnBeforeCompile,
        bypassPostProcessing: this._options.bypassPostProcessing,
        maxNativeRenderers: this._options.maxNativeRenderers,
        customShaderThreshold: this._options.customShaderThreshold,
      },
      renderers: [...this._renderers.values()]
        .sort((left, right) =>
          Number(right.nativeBudgetAllowed) -
            Number(left.nativeBudgetAllowed) ||
          scenePixelArea(right.renderer) - scenePixelArea(left.renderer))
        .map((entry) => ({
        id: entry.id,
        captureChannel: entry.captureChannel,
        activeBackend: entry.activeBackend,
        eligibility: { ...entry.eligibility },
        d3d12Frames: entry.d3d12Frames,
        webglFrames: entry.webglFrames,
        renderTargetPassthroughCount:
          entry.renderTargetPassthroughCount,
        postProcessBypassCount: entry.postProcessBypassCount,
        track1CameraSubmitCount: entry.track1CameraSubmitCount,
        nativeBudgetAllowed: entry.nativeBudgetAllowed,
        fallbackReason: entry.fallbackReason,
        renderErrorCount: entry.renderErrorCount,
        errors: entry.renderErrors.map((error) => ({ ...error })),
        stats: this._safeRendererStats(entry),
        })),
    };
  }

  setOptions(partialOptions = {}) {
    if (!isObject(partialOptions)) return this;
    if (Number.isFinite(Number(partialOptions.customShaderThreshold))) {
      this._options.customShaderThreshold = Math.max(
        0,
        Math.trunc(Number(partialOptions.customShaderThreshold)),
      );
    }
    if (Number.isFinite(Number(partialOptions.reinspectEveryFrames))) {
      this._options.reinspectEveryFrames = Math.max(
        1,
        Math.trunc(Number(partialOptions.reinspectEveryFrames)),
      );
    }
    if (typeof partialOptions.ignoreOnBeforeCompile === 'boolean') {
      this._options.ignoreOnBeforeCompile =
        partialOptions.ignoreOnBeforeCompile;
    }
    if (typeof partialOptions.bypassPostProcessing === 'boolean') {
      this._options.bypassPostProcessing =
        partialOptions.bypassPostProcessing;
    }
    if (Number.isFinite(Number(partialOptions.maxNativeRenderers))) {
      this._options.maxNativeRenderers = Math.max(
        0,
        Math.trunc(Number(partialOptions.maxNativeRenderers)),
      );
    }
    if (isObject(partialOptions.casimirRendererOptions)) {
      this._options.casimirRendererOptions = {
        ...this._options.casimirRendererOptions,
        ...partialOptions.casimirRendererOptions,
      };
    }
    for (const entry of this._renderers.values()) {
      entry.inspectedFrame = -Infinity;
      entry.lastScene = null;
      entry.bypassFrameActive = false;
    }
    this._updateNativeBudget();
    return this;
  }

  attachRenderer(renderer, captureChannel = 'devtools') {
    if (!this._installed || !isWebGLRenderer(renderer) ||
        this._attachedRenderers.has(renderer)) {
      return null;
    }
    this._attachedRenderers.add(renderer);
    const originalMethods = new Map();
    const entry = {
      id: nextRendererId++,
      renderer,
      captureChannel,
      activeBackend: 'webgl-passthrough',
      eligibility: inspectSceneEligibility(null),
      d3d12Frames: 0,
      webglFrames: 0,
      renderTargetPassthroughCount: 0,
      postProcessBypassCount: 0,
      track1CameraSubmitCount: 0,
      fallbackReason: null,
      renderErrorCount: 0,
      renderErrors: [],
      frameCount: 0,
      inspectedFrame: -Infinity,
      lastScene: null,
      casimirRenderer: null,
      initialized: false,
      initializedFallback: false,
      initPromise: null,
      disposed: false,
      originalMethods,
      clearColorTarget: null,
      clearColor: [NaN, NaN, NaN],
      clearAlpha: NaN,
      toneMapping: NaN,
      toneMappingExposure: NaN,
      outputColorSpace: '',
      track1Initialized: false,
      track1: {},
      nativeBudgetAllowed: true,
      bypassFrameActive: false,
      canvasMethods: new Map(),
      nativeWarmStarted: false,
      nativeWarmUntil: 0,
      captureScene: null,
      captureCamera: null,
      legacyLightsFlag: false,
      legacyProbe: new Map(),
      pmremCache: new WeakMap(),
    };
    this._renderers.set(entry.id, entry);
    this._updateNativeBudget();
    this._hookRendererMethods(entry);
    this._installLegacyLightProbe(entry);
    try {
      this._window.casimir?.reportThreeDetected?.(JSON.stringify({
        rendererCount: this._renderers.size,
      }));
    } catch {}
    return entry;
  }

  uninstall() {
    if (!this._installed) return;
    this._installed = false;
    for (const entry of [...this._renderers.values()]) {
      this._releaseRenderer(entry, false);
    }
    this._renderers.clear();
    this._updateNativeBudget();
    this._restoreWindowThreeChannel();
    this._restoreDevtoolsChannel();
    if (this._window.__casimirHijack === this) {
      delete this._window.__casimirHijack;
    }
  }

  _safeRendererStats(entry) {
    if (!entry.casimirRenderer) return null;
    try {
      entry.renderer.getContext?.()?.finish?.();
      return entry.casimirRenderer?.getStats?.() || {};
    } catch (error) {
      return {
        error: String(error?.message || error),
      };
    }
  }

  _initializeCasimirRenderer(entry) {
    const canvas = entry.renderer.domElement;
    const width = Math.max(
      1,
      Math.trunc(canvas?.width || canvas?.clientWidth || 1),
    );
    const height = Math.max(
      1,
      Math.trunc(canvas?.height || canvas?.clientHeight || 1),
    );
    try {
      const contextAlpha =
        entry.renderer.getContext?.()?.getContextAttributes?.()?.alpha;
      entry.casimirRenderer = new CasimirD3D12Renderer({
        ...this._options.casimirRendererOptions,
        canvas,
        width,
        height,
        presentationContext: 'webgl2',
        alpha: contextAlpha === true,
      });
      entry.casimirRenderer.setSize(
        Math.max(1, Math.trunc(canvas?.clientWidth || width)),
        Math.max(1, Math.trunc(canvas?.clientHeight || height)),
      );
      entry.casimirRenderer.setPixelRatio(
        Math.max(0.1, asFiniteNumber(entry.renderer.getPixelRatio?.(), 1)),
      );
      entry.clearColorTarget = {
        r: 0,
        g: 0,
        b: 0,
        copy(color) {
          this.r = asFiniteNumber(color?.r);
          this.g = asFiniteNumber(color?.g);
          this.b = asFiniteNumber(color?.b);
          return this;
        },
      };
      const initialColor = typeof entry.renderer.getClearColor === 'function'
        ? entry.renderer.getClearColor(entry.clearColorTarget)
        : null;
      const initialAlpha = entry.renderer.getClearAlpha?.();
      if (initialColor) {
        entry.casimirRenderer.setClearColor(initialColor, initialAlpha);
      }
      entry.initPromise = Promise.resolve(entry.casimirRenderer.init())
        .then(() => {
          if (!entry.disposed) {
            entry.initialized = true;
            entry.casimirRenderer.primeFrame?.();
          }
        })
        .catch((error) => {
          entry.initializedFallback = true;
          entry.fallbackReason = 'd3d12-init-error';
          entry.activeBackend = 'webgl-passthrough';
          recordRenderError(entry, 'd3d12-init', error);
        });
    } catch (error) {
      entry.initializedFallback = true;
      entry.fallbackReason = 'd3d12-init-error';
      recordRenderError(entry, 'd3d12-init', error);
    }
  }

  _ensureCasimirRenderer(entry) {
    if (entry.disposed ||
        !entry.nativeBudgetAllowed ||
        this._mode === 'off' ||
        this._mode === 'track1-only' ||
        !globalThis.casimir?.gpu) {
      return false;
    }
    if (!entry.casimirRenderer) this._initializeCasimirRenderer(entry);
    return !!entry.casimirRenderer;
  }

  _releaseCasimirRenderer(entry) {
    if (!entry.casimirRenderer) return;
    try {
      entry.casimirRenderer.dispose?.();
    } catch (error) {
      recordRenderError(entry, 'budget-dispose', error);
    }
    entry.casimirRenderer = null;
    entry.initialized = false;
    entry.initializedFallback = false;
    entry.initPromise = null;
    entry.nativeWarmStarted = false;
    entry.nativeWarmUntil = 0;
  }

  _installLegacyLightProbe(entry) {
    const renderer = entry.renderer;
    const initialLegacy =
      renderer._useLegacyLights === true ||
      propertyDescriptor(renderer, 'useLegacyLights')?.value === true ||
      propertyDescriptor(renderer, 'physicallyCorrectLights')?.value === false;
    entry.legacyLightsFlag = initialLegacy;
    for (const name of ['useLegacyLights', 'physicallyCorrectLights']) {
      const own = Object.getOwnPropertyDescriptor(renderer, name);
      entry.legacyProbe.set(name, own);
      try {
        Object.defineProperty(renderer, name, {
          configurable: true,
          enumerable: own?.enumerable ?? false,
          get: () => name === 'useLegacyLights'
            ? entry.legacyLightsFlag
            : !entry.legacyLightsFlag,
          set: (value) => {
            if (name === 'useLegacyLights') {
              entry.legacyLightsFlag = value === true;
            } else {
              entry.legacyLightsFlag = value === false;
            }
          },
        });
      } catch {}
    }
  }

  _restoreLegacyLightProbe(entry) {
    for (const [name, descriptor] of entry.legacyProbe) {
      try {
        if (descriptor) {
          Object.defineProperty(entry.renderer, name, descriptor);
        } else {
          delete entry.renderer[name];
        }
      } catch {}
    }
    entry.legacyProbe.clear();
  }

  _hookRendererMethods(entry) {
    const renderer = entry.renderer;
    this._replaceMethod(entry, 'render', function hijackedRender(scene, camera) {
      return entry.renderer.__casimirHijackController
        ._renderRenderer(entry, scene, camera);
    });
    this._replaceMethod(entry, 'setSize', function hijackedSetSize(
      width, height, updateStyle,
    ) {
      const result = entry.originalMethods.get('setSize')
        .call(entry.renderer, width, height, updateStyle);
      entry.casimirRenderer?.setSize?.(
        Math.max(1, Math.trunc(width)),
        Math.max(1, Math.trunc(height)),
      );
      return result;
    });
    this._replaceMethod(entry, 'setPixelRatio', function hijackedSetPixelRatio(
      ratio,
    ) {
      const result = entry.originalMethods.get('setPixelRatio')
        .call(entry.renderer, ratio);
      entry.casimirRenderer?.setPixelRatio?.(ratio);
      return result;
    });
    this._replaceMethod(entry, 'setClearColor', function hijackedSetClearColor(
      color, alpha,
    ) {
      const result = entry.originalMethods.get('setClearColor')
        .call(entry.renderer, color, alpha);
      entry.casimirRenderer?.setClearColor?.(color, alpha);
      entry.clearColor[0] = NaN;
      return result;
    });
    this._replaceMethod(entry, 'dispose', function hijackedDispose() {
      const controller = entry.renderer.__casimirHijackController;
      return controller._disposeRenderer(entry);
    });
    Object.defineProperty(renderer, '__casimirHijackController', {
      configurable: true,
      value: this,
    });
    this._hookCanvasCapture(entry);
  }

  _hookCanvasCapture(entry) {
    const canvas = entry.renderer.domElement;
    for (const name of ['toDataURL', 'toBlob']) {
      if (!canvas || typeof canvas[name] !== 'function') continue;
      const original = canvas[name];
      const ownDescriptor = Object.getOwnPropertyDescriptor(canvas, name);
      entry.canvasMethods.set(name, { original, ownDescriptor });
      const controller = this;
      Object.defineProperty(canvas, name, {
        configurable: true,
        writable: true,
        value: function casimirCaptureWrapper(...args) {
          if (entry.activeBackend === 'd3d12') {
            try {
              entry.casimirRenderer?.flushPresentation?.();
              if (entry.captureScene && entry.captureCamera) {
                entry.originalMethods.get('render')?.call(
                  entry.renderer,
                  entry.captureScene,
                  entry.captureCamera,
                );
              }
            } catch (error) {
              recordRenderError(entry, 'capture-flush', error);
            }
          }
          return original.apply(this, args);
        },
      });
    }
  }

  _replaceMethod(entry, name, replacement) {
    const renderer = entry.renderer;
    if (typeof renderer[name] !== 'function') return;
    const ownDescriptor = Object.getOwnPropertyDescriptor(renderer, name);
    entry.originalMethods.set(name, renderer[name]);
    Object.defineProperty(renderer, name, {
      configurable: true,
      writable: true,
      value: replacement,
    });
    entry.originalMethods.set(`${name}:ownDescriptor`, ownDescriptor);
  }

  _restoreMethod(entry, name) {
    const renderer = entry.renderer;
    const original = entry.originalMethods.get(name);
    if (typeof original !== 'function') return;
    const ownDescriptor = entry.originalMethods.get(`${name}:ownDescriptor`);
    if (ownDescriptor) {
      Object.defineProperty(renderer, name, ownDescriptor);
    } else {
      try {
        delete renderer[name];
      } catch {
        renderer[name] = original;
      }
    }
  }

  _renderRenderer(entry, scene, camera) {
    const originalRender = entry.originalMethods.get('render');
    if (!originalRender || entry.disposed) return undefined;
    if (scene) entry.captureScene = scene;
    if (camera) entry.captureCamera = camera;
    entry.frameCount++;
    const renderTarget = typeof entry.renderer.getRenderTarget === 'function'
      ? entry.renderer.getRenderTarget()
      : null;
    if (this._mode === 'off') {
      return this._renderWebGl(entry, scene, camera, false);
    }
    this._refreshEligibility(entry, scene);
    if (!entry.nativeBudgetAllowed) {
      entry.activeBackend = 'webgl-track1';
      entry.fallbackReason = 'secondary-canvas-budget';
      return this._renderWebGl(entry, scene, camera, true);
    }
    if (this._mode !== 'off' && this._mode !== 'track1-only' &&
        !entry.initializedFallback) {
      this._ensureCasimirRenderer(entry);
    }
    const bypassPost =
      this._mode === 'auto' && this._options.bypassPostProcessing;
    if (bypassPost && entry.bypassFrameActive &&
        isFullscreenPostScene(scene)) {
      entry.postProcessBypassCount++;
      return undefined;
    }
    if (renderTarget != null && !(
      bypassPost &&
      entry.eligibility.customShaderMaterialCount === 0 &&
      entry.eligibility.customOnBeforeCompileCount === 0
    )) {
      entry.renderTargetPassthroughCount++;
      return this._renderWebGl(entry, scene, camera, false);
    }
    if (renderTarget != null && bypassPost) {
      entry.bypassFrameActive = true;
      queueMicrotask(() => {
        entry.bypassFrameActive = false;
      });
    }
    if (this._mode === 'track1-only') {
      return this._renderWebGl(entry, scene, camera, true);
    }
    if (!globalThis.casimir?.gpu) {
      entry.activeBackend = 'webgl-passthrough';
      entry.fallbackReason = entry.fallbackReason || 'native-gpu-unavailable';
      return this._renderWebGl(entry, scene, camera, false);
    }
    if (this._mode === 'auto' &&
        entry.eligibility.customShaderMaterialCount >
          this._options.customShaderThreshold) {
      entry.activeBackend = 'webgl-track1';
      entry.fallbackReason = 'custom-shader-material';
      return this._renderWebGl(entry, scene, camera, true);
    }
    if (this._mode === 'auto' &&
        !this._options.ignoreOnBeforeCompile &&
        entry.eligibility.customOnBeforeCompileCount > 0) {
      entry.activeBackend = 'webgl-track1';
      entry.fallbackReason = 'custom-on-before-compile';
      return this._renderWebGl(entry, scene, camera, true);
    }
    if (entry.initializedFallback ||
        (!entry.initialized && !entry.casimirRenderer)) {
      entry.activeBackend = 'webgl-passthrough';
      return this._renderWebGl(entry, scene, camera, false);
    }
    if (!entry.initialized) {
      entry.activeBackend = 'd3d12-warmup';
      return this._renderWebGl(entry, scene, camera, false);
    }
    this._syncRendererState(entry);
    this._captureEnvironmentReadback(entry, scene);
    if (renderTarget != null) {
      const gl = entry.renderer.getContext?.();
      gl?.bindFramebuffer?.(gl.FRAMEBUFFER, null);
      gl?.disable?.(gl.SCISSOR_TEST);
    }
    const before = asFiniteNumber(
      entry.casimirRenderer.getStats?.().framesExecuted,
      0,
    );
    try {
      const result = entry.casimirRenderer.render(scene, camera);
      const after = asFiniteNumber(
        entry.casimirRenderer.getStats?.().framesExecuted,
        before,
      );
      if (after > before) {
        entry.d3d12Frames++;
        entry.activeBackend = 'd3d12';
        entry.fallbackReason = null;
        this._reportWarmup(entry);
        return result;
      }
      entry.activeBackend = 'd3d12-warmup';
      return this._renderWebGl(entry, scene, camera, false);
    } catch (error) {
      recordRenderError(entry, 'd3d12-render', error);
      entry.fallbackReason = 'd3d12-render-error';
      entry.activeBackend = 'webgl-fallback';
      return this._renderWebGl(entry, scene, camera, false);
    }
  }

  _updateNativeBudget() {
    const entries = [...this._renderers.values()]
      .sort((left, right) => scenePixelArea(right.renderer) -
        scenePixelArea(left.renderer));
    const limit = Math.max(0, this._options.maxNativeRenderers);
    entries.forEach((entry, index) => {
      const allowed = index < limit;
      if (entry.nativeBudgetAllowed && !allowed &&
          entry.casimirRenderer) {
        this._releaseCasimirRenderer(entry);
      }
      entry.nativeBudgetAllowed = allowed;
      if (!entry.nativeBudgetAllowed &&
          entry.fallbackReason == null) {
        entry.fallbackReason = 'secondary-canvas-budget';
      }
    });
  }

  _renderWebGl(entry, scene, camera, submitCamera) {
    const originalRender = entry.originalMethods.get('render');
    if (!entry.nativeWarmStarted && entry.casimirRenderer?.primeFrame) {
      entry.nativeWarmStarted = true;
      entry.nativeWarmUntil = performance.now() + 3500;
    }
    if (entry.casimirRenderer?.primeFrame &&
        entry.activeBackend !== 'd3d12' &&
        performance.now() <= entry.nativeWarmUntil) {
      entry.casimirRenderer.primeFrame();
    }
    if (submitCamera) entry.activeBackend = 'webgl-track1';
    entry.webglFrames++;
    const result = originalRender.call(entry.renderer, scene, camera);
    if (submitCamera) submitTrack1Camera(this, entry, camera);
    return result;
  }

  _refreshEligibility(entry, scene, force = false) {
    if (entry.inspectedFrame === entry.frameCount &&
        this._eligibilityCache.has(scene)) {
      entry.eligibility = this._eligibilityCache.get(scene);
      return;
    }
    const shouldInspect =
      force ||
      entry.lastScene !== scene ||
      !Number.isFinite(entry.inspectedFrame) ||
      entry.frameCount - entry.inspectedFrame >=
        this._options.reinspectEveryFrames;
    if (!shouldInspect) return;
    const previous = this._eligibilityCache.get(scene) || null;
    const eligibility = inspectSceneEligibility(scene, previous, true);
    const frozen = Object.freeze({
      ...eligibility,
      inspectedAtFrame: entry.frameCount,
    });
    this._eligibilityCache.set(scene, frozen);
    entry.eligibility = frozen;
    entry.inspectedFrame = entry.frameCount;
    entry.lastScene = scene;
  }

  _syncRendererState(entry) {
    const renderer = entry.renderer;
    const casimir = entry.casimirRenderer;
    if (renderer.toneMapping !== entry.toneMapping) {
      entry.toneMapping = renderer.toneMapping;
      casimir.toneMapping = renderer.toneMapping;
    }
    if (renderer.toneMappingExposure !== entry.toneMappingExposure) {
      entry.toneMappingExposure = renderer.toneMappingExposure;
      casimir.toneMappingExposure = renderer.toneMappingExposure;
    }
    const outputColorSpace = renderer.outputColorSpace ||
      (Number(renderer.outputEncoding) === 3001 ? 'srgb' : '');
    if (outputColorSpace !== entry.outputColorSpace) {
      entry.outputColorSpace = outputColorSpace;
      casimir.outputColorSpace = outputColorSpace || 'srgb';
    }
    casimir.setLegacyLightsCompensated?.(entry.legacyLightsFlag);
    if (typeof renderer.getClearColor === 'function') {
      if (!entry.clearColorTarget) {
        entry.clearColorTarget = {
          r: 0,
          g: 0,
          b: 0,
          copy(color) {
            this.r = asFiniteNumber(color?.r);
            this.g = asFiniteNumber(color?.g);
            this.b = asFiniteNumber(color?.b);
            return this;
          },
        };
      }
      renderer.getClearColor(entry.clearColorTarget);
      const color = entry.clearColorTarget;
      const alpha = typeof renderer.getClearAlpha === 'function'
        ? renderer.getClearAlpha()
        : 1;
      if (color &&
          (color.r !== entry.clearColor[0] ||
            color.g !== entry.clearColor[1] ||
            color.b !== entry.clearColor[2] ||
            alpha !== entry.clearAlpha)) {
        entry.clearColor[0] = color.r;
        entry.clearColor[1] = color.g;
        entry.clearColor[2] = color.b;
        entry.clearAlpha = alpha;
        casimir.setClearColor(color, alpha);
      }
    }
  }

  _captureEnvironmentReadback(entry, scene) {
    for (const texture of [scene?.environment, scene?.background]) {
      if (!texture ||
          (texture.mapping !== 306 &&
           texture.isPMREMTexture !== true &&
           texture.name !== 'PMREM.cubeUv') ||
          texture.image?.data) {
        continue;
      }
      const version = Number(texture.version) || 0;
      const cached = entry.pmremCache.get(texture);
      if (cached?.version === version) continue;
      const readback = readPmremTexture(entry.renderer, texture);
      if (!readback) continue;
      setCubeUvReadback(texture, readback);
      entry.pmremCache.set(texture, { version });
    }
  }

  _reportWarmup(entry) {
    const warmup = entry.casimirRenderer?.getWarmupState?.() || {};
    const stats = entry.casimirRenderer?.getStats?.();
    const ready = warmup.phase === 'ready' &&
      Number(stats?.adapter?.framesExecuted || stats?.framesExecuted || 0) > 0;
    const payload = {
      phase: ready ? 'ready' : (warmup.phase || 'starting'),
      completed: Number(warmup.completed || 0),
      total: Number(warmup.total || 5),
      label: String(warmup.label || ''),
      ready,
      activeBackend: entry.activeBackend,
    };
    const serialized = JSON.stringify(payload);
    if (serialized === entry.lastWarmupReport) return;
    entry.lastWarmupReport = serialized;
    try {
      this._window.casimir?.reportThreeWarmup?.(serialized);
    } catch {}
  }

  _disposeRenderer(entry) {
    return this._releaseRenderer(entry, true);
  }

  _releaseRenderer(entry, callOriginalDispose) {
    if (entry.disposed) return undefined;
    entry.disposed = true;
    let result;
    if (callOriginalDispose) {
      try {
        result = entry.originalMethods.get('dispose')
          ?.call(entry.renderer);
      } catch (error) {
        recordRenderError(entry, 'webgl-dispose', error);
      }
    }
    try {
      entry.casimirRenderer?.dispose?.();
    } catch (error) {
      recordRenderError(entry, 'casimir-dispose', error);
    }
    for (const name of [
      'render',
      'setSize',
      'setPixelRatio',
      'setClearColor',
      'dispose',
    ]) {
      this._restoreMethod(entry, name);
    }
    const canvas = entry.renderer.domElement;
    for (const [name, state] of entry.canvasMethods) {
      if (state.ownDescriptor) {
        Object.defineProperty(canvas, name, state.ownDescriptor);
      } else {
        try {
          delete canvas[name];
        } catch {
          canvas[name] = state.original;
        }
      }
    }
    entry.canvasMethods.clear();
    this._restoreLegacyLightProbe(entry);
    try {
      delete entry.renderer.__casimirHijackController;
    } catch {}
    this._attachedRenderers.delete(entry.renderer);
    this._renderers.delete(entry.id);
    this._updateNativeBudget();
    return result;
  }

  _installDevtoolsChannel() {
    let target = this._window.__THREE_DEVTOOLS__;
    let created = false;
    if (!target) {
      target = new EventTarget();
      Object.defineProperty(this._window, '__THREE_DEVTOOLS__', {
        configurable: true,
        enumerable: true,
        writable: true,
        value: target,
      });
      created = true;
    }
    if (!isObject(target)) return;
    const ownDescriptor = Object.getOwnPropertyDescriptor(
      target,
      'dispatchEvent',
    );
    const originalDispatch = target.dispatchEvent;
    const captureListener = (event) => {
      this._captureDevtoolsEvent(event);
    };
    let listenerAttached = false;
    if (typeof target.addEventListener === 'function') {
      target.addEventListener('observe', captureListener);
      listenerAttached = true;
    }
    let wrappedDispatch = null;
    if (typeof originalDispatch === 'function') {
      const controller = this;
      wrappedDispatch = function casimirThreeDevtoolsDispatch(event) {
        try {
          controller._captureDevtoolsEvent(event);
        } finally {
          return originalDispatch.call(target, event);
        }
      };
      try {
        Object.defineProperty(target, 'dispatchEvent', {
          configurable: true,
          writable: true,
          value: wrappedDispatch,
        });
      } catch {
        wrappedDispatch = null;
      }
    }
    this._devtools = {
      target,
      created,
      captureListener,
      listenerAttached,
      wrappedDispatch,
      ownDescriptor,
    };
  }

  _captureDevtoolsEvent(event) {
    if (event?.type !== 'observe') return;
    this.attachRenderer(event.detail, 'devtools');
  }

  _restoreDevtoolsChannel() {
    const state = this._devtools;
    if (!state) return;
    if (state.listenerAttached &&
        typeof state.target.removeEventListener === 'function') {
      state.target.removeEventListener('observe', state.captureListener);
    }
    if (state.wrappedDispatch &&
        state.target.dispatchEvent === state.wrappedDispatch) {
      if (state.ownDescriptor) {
        Object.defineProperty(
          state.target,
          'dispatchEvent',
          state.ownDescriptor,
        );
      } else {
        try {
          delete state.target.dispatchEvent;
        } catch {}
      }
    }
    if (state.created && this._window.__THREE_DEVTOOLS__ === state.target) {
      delete this._window.__THREE_DEVTOOLS__;
    }
    this._devtools = null;
  }

  _installWindowThreeChannel() {
    const hadOwn = Object.prototype.hasOwnProperty.call(
      this._window,
      'THREE',
    );
    const descriptor = Object.getOwnPropertyDescriptor(
      this._window,
      'THREE',
    );
    this._threeProperty = {
      hadOwn,
      descriptor,
      current: this._window.THREE,
      trapped: false,
    };
    const patchValue = (value) => {
      if (isObject(value)) this._patchThreeNamespace(value);
      return value;
    };
    if (!descriptor || descriptor.configurable) {
      let current = this._window.THREE;
      const controller = this;
      try {
        Object.defineProperty(this._window, 'THREE', {
          configurable: true,
          enumerable: descriptor?.enumerable ?? true,
          get() {
            return controller._patchThreeNamespace(current);
          },
          set(value) {
            if (descriptor && 'set' in descriptor &&
                typeof descriptor.set === 'function') {
              descriptor.set.call(controller._window, value);
              current = descriptor.get
                ? descriptor.get.call(controller._window)
                : value;
            } else {
              current = value;
            }
            current = patchValue(current);
            controller._threeProperty.current = current;
          },
        });
        this._threeProperty.trapped = true;
        current = patchValue(current);
        this._threeProperty.current = current;
      } catch {
        this._threeProperty.trapped = false;
      }
    }
    if (!this._threeProperty.trapped && isObject(this._window.THREE)) {
      this._patchThreeNamespace(this._window.THREE);
    }
  }

  _patchThreeNamespace(namespace) {
    if (!isObject(namespace)) return namespace;
    const cached = this._threeNamespaces.get(namespace);
    if (cached) return namespace;
    const Original = namespace.WebGLRenderer;
    if (typeof Original !== 'function') {
      return namespace;
    }
    const descriptor = Object.getOwnPropertyDescriptor(
      namespace,
      'WebGLRenderer',
    );
    let Wrapped;
    try {
      const controller = this;
      Wrapped = function CasimirHijackedWebGLRenderer(...args) {
        if (!new.target) {
          throw new TypeError(
            "Class constructor WebGLRenderer cannot be invoked without 'new'",
          );
        }
        const instance = Reflect.construct(Original, args, new.target);
        controller.attachRenderer(instance, 'window-three');
        return instance;
      };
      Wrapped.prototype = Original.prototype;
      Object.setPrototypeOf(Wrapped, Original);
      Object.defineProperty(Wrapped, 'name', {
        configurable: true,
        value: Original.name || 'WebGLRenderer',
      });
      Object.defineProperty(namespace, 'WebGLRenderer', {
        configurable: descriptor?.configurable ?? true,
        enumerable: descriptor?.enumerable ?? false,
        writable: descriptor?.writable ?? true,
        value: Wrapped,
      });
    } catch {
      return namespace;
    }
    this._threeNamespaces.set(namespace, {
      namespace,
      Original,
      Wrapped,
      descriptor,
    });
    this._threeNamespacePatches.push({
      namespace,
      Original,
      Wrapped,
      descriptor,
    });
    return namespace;
  }

  _restoreWindowThreeChannel() {
    for (const state of this._threeNamespacePatches.reverse()) {
      if (state.namespace.WebGLRenderer !== state.Wrapped) continue;
      try {
        if (state.descriptor) {
          Object.defineProperty(
            state.namespace,
            'WebGLRenderer',
            state.descriptor,
          );
        } else {
          state.namespace.WebGLRenderer = state.Original;
        }
      } catch {}
    }
    this._threeNamespacePatches.length = 0;
    const property = this._threeProperty;
    if (!property) return;
    if (property.trapped) {
      try {
        if (property.hadOwn && property.descriptor) {
          Object.defineProperty(
            this._window,
            'THREE',
            property.descriptor,
          );
        } else if (property.current !== undefined) {
          Object.defineProperty(this._window, 'THREE', {
            configurable: true,
            enumerable: true,
            writable: true,
            value: property.current,
          });
        } else {
          delete this._window.THREE;
        }
      } catch {}
    }
    this._threeProperty = null;
  }
}

export function installThreeHijack(options = {}) {
  const win = globalThis.window;
  if (!win) {
    throw new Error('installThreeHijack requires a browser window');
  }
  const existing = win.__casimirHijack;
  if (existing?._isThreeHijackController && existing._installed) {
    return existing;
  }
  const controller = new ThreeHijackController(options).install();
  Object.defineProperty(win, '__casimirHijack', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: controller,
  });
  return controller;
}
