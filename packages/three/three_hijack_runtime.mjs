import { CasimirD3D12Renderer } from './casimir_d3d12_renderer.mjs';
import { setCubeUvReadback } from './environment_texture_cache.mjs';
import { UnsupportedFeatureRegistry } from './unsupported_feature_registry.mjs';
import {
  ThreeDialectExtractor,
  materialFamily,
} from './three_dialect_extractor.mjs';
import { CasimirEffectComposer } from './post_processing.mjs';
import { isThreeSkyObject } from './three_sky.mjs';
import {
  installOnBeforeCompileCapture,
} from './custom_shader_bridge.mjs';
import tierACapabilityManifest from './tier_a_capability_manifest.json' with {
  type: 'json',
};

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
const TIER_A_NODES = new Set(
  tierACapabilityManifest.supported?.nodes ?? [],
);
const TIER_A_MATERIALS = new Set(
  tierACapabilityManifest.supported?.materials ?? [],
);
const TIER_A_CAMERAS = new Set(
  tierACapabilityManifest.supported?.cameras ?? [],
);
const H7_FEATURES = new Set(
  (tierACapabilityManifest.requiresHybridH7 ?? [])
    .map((feature) => feature.key),
);
let nextRendererId = 1;
const observedWebGpuDevices = new WeakSet();

function observeWebGpuDevice(device, target = globalThis) {
  if (!device || typeof device.addEventListener !== 'function' ||
      observedWebGpuDevices.has(device)) {
    return;
  }
  observedWebGpuDevices.add(device);
  const errors = target.__casimirWebGpuUncapturedErrors ||
    (target.__casimirWebGpuUncapturedErrors = []);
  device.addEventListener('uncapturederror', (event) => {
    errors.push(String(
      event?.error?.message ||
      event?.error ||
      'WebGPU uncaptured validation error',
    ));
  });
}

function isObject(value) {
  return value !== null && typeof value === 'object';
}

function isCanvas(value) {
  return isObject(value) &&
    (value instanceof globalThis.HTMLCanvasElement ||
      value?.tagName === 'CANVAS');
}

function isThreeRenderer(value) {
  return isObject(value) &&
    (value.isWebGLRenderer === true ||
      value.isWebGPURenderer === true ||
      (typeof value.render === 'function' && isCanvas(value.domElement)));
}

function rendererApi(value) {
  if (value?.isWebGPURenderer === true) return 'webgpu';
  if (value?.isWebGLRenderer === true) return 'webgl';
  if (value?.backend?.isWebGPUBackend === true) return 'webgpu';
  if (value?.backend?.isWebGLBackend === true) return 'webgl';
  return 'unknown';
}

function webGpuRendererResources(renderer) {
  const backend = renderer?.backend;
  if (backend?.isWebGPUBackend !== true) return null;
  const device = backend.device;
  const context = typeof renderer.getContext === 'function'
    ? renderer.getContext()
    : null;
  if (!device || !context) return null;
  observeWebGpuDevice(device);
  return {
    device,
    context,
    format: String(
      backend.format ||
      globalThis.navigator?.gpu?.getPreferredCanvasFormat?.() ||
      'bgra8unorm',
    ),
  };
}

function bindExternalWebGpuResources(entry) {
  if (entry?.rendererApi !== 'webgpu' || !entry.casimirRenderer) return false;
  const resources = webGpuRendererResources(entry.renderer);
  if (!resources) return false;
  return entry.casimirRenderer.setExternalWebGpuResources?.(resources) === true;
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

function runtimeObjectType(object) {
  if (!object) return 'Object3D';
  if (object.isClippingGroup === true ||
      object.type === 'ClippingGroup') {
    return 'ClippingGroup';
  }
  if (object.isLOD === true) return 'LOD';
  if (object.isBatchedMesh === true) return 'BatchedMesh';
  if (object.isInstancedMesh === true) return 'InstancedMesh';
  if (object.isSkinnedMesh === true) return 'SkinnedMesh';
  if (object.isMesh === true) return 'Mesh';
  if (object.isPoints === true) return 'Points';
  if (object.isLineSegments === true) return 'LineSegments';
  if (object.isLineLoop === true) return 'LineLoop';
  if (object.isLine === true) return 'Line';
  if (object.isSprite === true) return 'Sprite';
  return String(object.type || 'Object3D');
}

function runtimeMaterialType(material) {
  if (!material) return '';
  if (material.isRawShaderMaterial === true) return 'RawShaderMaterial';
  if (material.isShaderMaterial === true) return 'ShaderMaterial';
  return materialFamily(material);
}

function hasCustomNodeMaterial(material) {
  if (!material || typeof material !== 'object') return false;
  for (const name of [
    'colorNode',
    'positionNode',
    'normalNode',
    'emissiveNode',
    'roughnessNode',
    'metalnessNode',
    'opacityNode',
    'alphaTestNode',
    'outputNode',
    'fragmentNode',
    'vertexNode',
    'backdropNode',
    'backdropAlphaNode',
  ]) {
    if (material[name] != null) return true;
  }
  return false;
}

function runtimeCameraType(camera) {
  if (camera?.isCubeCamera === true || camera?.type === 'CubeCamera') {
    return 'CubeCamera';
  }
  if (camera?.isOrthographicCamera === true) return 'OrthographicCamera';
  if (camera?.isArrayCamera === true) return 'ArrayCamera';
  if (camera?.isPerspectiveCamera === true) return 'PerspectiveCamera';
  if (camera?.isStereoCamera === true) return 'StereoCamera';
  return String(camera?.type || 'UnknownCamera');
}

function isObjectVisibleInHierarchy(object) {
  for (let current = object; current; current = current.parent) {
    if (current.visible === false) return false;
  }
  return true;
}

function isRenderableObject(object) {
  return object?.isMesh === true ||
    object?.isPoints === true ||
    object?.isSprite === true ||
    object?.isLine === true ||
    object?.isSkinnedMesh === true;
}

function prepareSceneMatrices(scene, camera) {
  const sceneAutoUpdate =
    scene?.matrixWorldAutoUpdate !== false &&
    scene?.autoUpdate !== false;
  if (sceneAutoUpdate && typeof scene?.updateMatrixWorld === 'function') {
    scene.updateMatrixWorld();
  }
  const cameraAutoUpdate = camera?.matrixWorldAutoUpdate !== false;
  if (camera?.parent === null && cameraAutoUpdate &&
      typeof camera?.updateMatrixWorld === 'function') {
    camera.updateMatrixWorld();
  }
  if (camera?.matrixWorld && camera?.matrixWorldInverse?.copy &&
      typeof camera.matrixWorldInverse.invert === 'function') {
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  }
}

function nextRenderFrameInfo(renderer) {
  const info = renderer?.info?.render;
  if (info) {
    info.frame = Math.max(0, Number(info.frame) || 0) + 1;
  }
}

function invokeRenderCallbacks(entry, phase, frame, scene, camera) {
  const seenByObject = new WeakMap();
  for (const item of frame?.entries ?? []) {
    const object = item.object;
    const key = `${item.groupIndex}`;
    let groups = seenByObject.get(object);
    if (!groups) {
      groups = new Set();
      seenByObject.set(object, groups);
    }
    if (groups.has(key)) continue;
    groups.add(key);
    const callback = object?.[phase];
    if (typeof callback !== 'function') continue;
    try {
      if (phase === 'onBeforeRender') {
        callback.call(
          object,
          entry.renderer,
          scene,
          camera,
          object.geometry,
          item.material,
          item.groupIndex >= 0
            ? object.geometry?.groups?.[item.groupIndex]
            : null,
        );
      } else {
        callback.call(
          object,
          entry.renderer,
          scene,
          camera,
          object.geometry,
          item.material,
          item.groupIndex >= 0
            ? object.geometry?.groups?.[item.groupIndex]
            : null,
        );
      }
    } catch (error) {
      recordRenderError(entry, `${phase}-callback`, error);
    }
  }
}

function cacheRenderCallbacks(entry, scene) {
  const callbacks = [];
  if (typeof scene?.traverse !== 'function') {
    entry.fastPathCallbacks = callbacks;
    return;
  }
  scene.traverse((object) => {
    if (typeof object?.onBeforeRender === 'function' ||
        typeof object?.onAfterRender === 'function') {
      callbacks.push(object);
    }
  });
  entry.fastPathCallbacks = callbacks;
}

function invokeCachedRenderCallbacks(entry, phase, scene, camera) {
  for (const object of entry.fastPathCallbacks) {
    const callback = object?.[phase];
    if (typeof callback !== 'function') continue;
    try {
      callback.call(
        object,
        entry.renderer,
        scene,
        camera,
        object.geometry,
        object.material,
        null,
      );
    } catch (error) {
      recordRenderError(entry, `${phase}-callback`, error);
    }
  }
}

function sceneStructureSignature(scene) {
  let signature = Number(scene?.children?.length) || 0;
  for (const child of scene?.children ?? []) {
    signature = Math.imul(
      signature ^
        (Number(child?.children?.length) || 0) ^
        (child?.visible === false ? 1 : 0),
      16777619,
    );
  }
  return signature >>> 0;
}

function readEep(window) {
  const candidates = [
    window?.__casimirEEP,
    globalThis.__casimirEEP,
    window?.casimir?.getEnhancementPlan?.(),
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (typeof candidate === 'string') {
      try {
        const parsed = JSON.parse(candidate);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch {}
      continue;
    }
    if (typeof candidate === 'object') return candidate;
  }
  return null;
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

function inspectSceneEligibility(
  scene,
  previous = null,
  force = false,
  nativeCubeCameraSupported = false,
) {
  if (!scene || typeof scene.traverse !== 'function') {
    return Object.freeze({
      revision: (previous?.revision || 0) + 1,
      inspectedAtFrame: previous?.inspectedAtFrame || 0,
      sceneNodeCount: 0,
      supportedObjectCount: 0,
      supportedMaterialCount: 0,
      customShaderMaterialCount: 0,
      customOnBeforeCompileCount: 0,
      dynamicCubeCameraCount: 0,
      unknownMaterialCount: 0,
      unsupportedRenderableCount: 0,
      unsupportedFeatures: [],
    });
  }
  if (!force && previous) return previous;
  const seenMaterials = new WeakSet();
  let sceneNodeCount = 0;
  let supportedObjectCount = 0;
  let supportedMaterialCount = 0;
  let customShaderMaterialCount = 0;
  let customOnBeforeCompileCount = 0;
  let dynamicCubeCameraCount = 0;
  let unknownMaterialCount = 0;
  let unsupportedRenderableCount = 0;
  const unsupportedFeatures = new Map();
  const addUnsupported = (featureKey, detail, objectType = '') => {
    const key = `${featureKey}|${detail}|${objectType}`;
    if (!unsupportedFeatures.has(key)) {
      unsupportedFeatures.set(key, {
        featureKey,
        detail,
        objectType,
      });
    }
  };
  for (const texture of [scene.background, scene.environment]) {
    if (texture?.isCubeTexture === true &&
        texture?.isRenderTargetTexture === true &&
        texture?.isPMREMTexture !== true &&
        Number(texture?.mapping) !== 306 &&
        texture?.name !== 'PMREM.cubeUv') {
      dynamicCubeCameraCount++;
      if (!nativeCubeCameraSupported) {
        addUnsupported(
          'WebGLCubeRenderTarget',
          'Dynamic cube render-target textures require the H7 hybrid compositor',
          'SceneEnvironment',
        );
      }
    }
  }
  scene.traverse((object) => {
    if (!object) return;
    sceneNodeCount++;
    if (object.isCubeCamera === true || object.type === 'CubeCamera') {
      dynamicCubeCameraCount++;
      if (!nativeCubeCameraSupported) {
        addUnsupported(
          'CubeCamera',
          'Dynamic CubeCamera updates require the H7 hybrid compositor',
          'CubeCamera',
        );
      }
    }
    if (!isObjectVisibleInHierarchy(object) ||
        !isRenderableObject(object)) return;
    const objectType = runtimeObjectType(object);
    if (isThreeSkyObject(object)) {
      supportedObjectCount++;
      return;
    }
    const supportedObject = TIER_A_NODES.has(objectType);
    if (supportedObject) supportedObjectCount++;
    else {
      unsupportedRenderableCount++;
      addUnsupported(
        objectType,
        `Renderable object ${objectType} requires the H7 hybrid compositor`,
        objectType,
      );
    }
    for (const material of materialList(object)) {
      if (!isObject(material) || material.visible === false ||
          seenMaterials.has(material)) continue;
      seenMaterials.add(material);
      const customShader =
        material.isShaderMaterial === true ||
        material.isRawShaderMaterial === true;
      if (typeof material.onBeforeCompile === 'function') {
        installOnBeforeCompileCapture(material);
      }
      if (customShader && !material.casimirMaterial) {
        customShaderMaterialCount++;
      } else if (hasCustomOnBeforeCompile(material)) {
        customOnBeforeCompileCount++;
      }
      if (hasCustomNodeMaterial(material) &&
          material.casimirMaterial == null) {
        customShaderMaterialCount++;
      }
      const materialType = runtimeMaterialType(material);
      for (const texture of [material.envMap, material.background]) {
        if (texture?.isCubeTexture === true &&
            texture?.isRenderTargetTexture === true &&
            texture?.isPMREMTexture !== true &&
            Number(texture?.mapping) !== 306 &&
            texture?.name !== 'PMREM.cubeUv') {
          dynamicCubeCameraCount++;
          if (!nativeCubeCameraSupported) {
            addUnsupported(
              'WebGLCubeRenderTarget',
              'Dynamic cube render-target textures require the H7 hybrid compositor',
              objectType,
            );
          }
        }
      }
      const supportedMaterial = TIER_A_MATERIALS.has(materialType) ||
        (customShader && !material.casimirMaterial) ||
        hasCustomOnBeforeCompile(material) ||
        material.isNodeMaterial === true;
      if (supportedMaterial) supportedMaterialCount++;
      else {
        unknownMaterialCount++;
        addUnsupported(
          materialType || 'UnknownMaterial',
          `Material ${materialType || '(unknown)'} requires the H7 hybrid compositor`,
          objectType,
        );
      }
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
    dynamicCubeCameraCount,
    unknownMaterialCount,
    unsupportedRenderableCount,
    unsupportedFeatures: unsupportedFeatures.size,
    unsupportedFeatureDetails: [...unsupportedFeatures.values()],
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
    this._dialectExtractor = new ThreeDialectExtractor(this._window);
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
      detectedObjects: isObject(options.detectedObjects)
        ? {
          cubeCameras: Array.isArray(options.detectedObjects.cubeCameras)
            ? options.detectedObjects.cubeCameras.slice(0, 64)
            : [],
          pmremGenerators:
            Array.isArray(options.detectedObjects.pmremGenerators)
              ? options.detectedObjects.pmremGenerators.slice(0, 64)
              : [],
          effectComposers:
            Array.isArray(options.detectedObjects.effectComposers)
              ? options.detectedObjects.effectComposers.slice(0, 64)
              : [],
          renderPipelines:
            Array.isArray(options.detectedObjects.renderPipelines)
              ? options.detectedObjects.renderPipelines.slice(0, 64)
              : [],
        }
        : {
          cubeCameras: [],
          pmremGenerators: [],
          effectComposers: [],
          renderPipelines: [],
        },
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
    this._unsupported = new UnsupportedFeatureRegistry(
      (signal) => this._publishUnsupportedFeature(signal),
    );
    this._devtools = null;
    this._threeProperty = null;
    this._contextCanvases = new Set();
    this._contextGate = null;
    this._cubeCameraPatches = [];
    this._ledgerCubeCameras = new WeakSet();
    this._multiCanvasBypass = false;
    this._isThreeHijackController = true;
  }

  get unsupportedSignalCount() {
    return this._unsupported.signalCount;
  }

  _publishUnsupportedFeature(signal) {
    const payload = {
      ...signal,
      routeDecision: 'hybrid_d3d12',
    };
    try {
      this._window.casimir?.reportUnsupportedFeature?.(
        JSON.stringify(payload),
      );
    } catch {}
    try {
      this._window.dispatchEvent(new CustomEvent(
        'casimir-unsupported-feature',
        { detail: payload },
      ));
    } catch {}
  }

  _signalUnsupported(entry, featureKey, detail, extra = {}) {
    const signal = this._unsupported.emit(featureKey, detail, {
      phase: 'three-hijack',
      frame: entry?.frameCount || 0,
      ...extra,
    });
    if (entry && !entry.unsupportedSignals.some(
      (candidate) =>
        candidate.featureKey === signal.featureKey &&
        candidate.detail === signal.detail,
    )) {
      entry.unsupportedSignals.push(signal);
    }
    if (entry) entry.eepRoute = 'hybrid_d3d12';
    return signal;
  }

  _latchWebGlFallback(entry, reason) {
    if (!entry || entry.disposed) return;
    if (entry.stickyWebglFallback !== true) {
      entry.stickyWebglFallback = true;
      entry.stickyWebglFallbackReason = String(reason || 'native-unsupported-pass');
    }
    entry.steadyFastPathActive = false;
    entry.stateDirty = true;
    entry.demandWarmupDriver = false;
    entry.demandWarmupDriverGeneration =
      Number(entry.demandWarmupDriverGeneration || 0) + 1;
    entry.activeBackend = 'webgl-h7-protected';
    entry.fallbackReason = entry.stickyWebglFallbackReason;
    try {
      entry.casimirRenderer?.discardPresentation?.();
    } catch {}
    try {
      this._releaseCasimirRenderer(entry);
    } catch {}
    this._reportStableFallback(entry, entry.stickyWebglFallbackReason);
  }

  _scheduleStickyWebglRepaint(entry, scene, camera) {
    if (!entry || entry.disposed || entry.stickyWebglRepaintPending) return;
    // Never replay a single sub-scene on a multi-pass/composite page:
    // replaying only the final overlay scene (e.g. a hair/HUD pass) with
    // autoClear=true wipes out earlier render-target/post-process passes.
    if (entry.observedMultiPassFrame ||
        entry.observedCompositePass ||
        entry.observedDepthTextureTarget ||
        entry.observedOverrideMaterial) {
      return;
    }
    const requestFrame = this._window.requestAnimationFrame?.bind(this._window);
    if (!requestFrame || !scene || !camera) return;
    entry.stickyWebglRepaintPending = true;
    requestFrame(() => {
      entry.stickyWebglRepaintPending = false;
      if (entry.disposed || entry.stickyWebglFallback !== true) return;
      const original = entry.originalMethods.get('render');
      if (typeof original !== 'function') return;
      try {
        entry.casimirRenderer?.discardPresentation?.();
        this._releaseCasimirRenderer(entry);
        this._releaseNativeCanvasState(entry);
        original.call(entry.renderer, scene, camera);
        entry.webglFrames++;
        entry.stickyWebglRepaintCount =
          Number(entry.stickyWebglRepaintCount || 0) + 1;
        entry.activeBackend = 'webgl-h7-protected';
      } catch (error) {
        recordRenderError(entry, 'sticky-webgl-repaint', error);
      }
    });
  }

  install() {
    this._installCanvasContextGate();
    const document = this._window.document;
    if (!this._visibilityListener &&
        typeof document?.addEventListener === 'function') {
      this._visibilityListener = () => {
        if (document.visibilityState === 'visible') {
          this.resume();
        }
      };
      document.addEventListener(
        'visibilitychange', this._visibilityListener);
    }
    if (this._options.captureChannels.includes('devtools')) {
      this._installDevtoolsChannel();
    }
    if (this._options.captureChannels.includes('window-three')) {
      this._installWindowThreeChannel();
    }
    this.adoptDetectedObjects(this._options.detectedObjects);
    return this;
  }

  adoptDetectedObjects(objects = {}) {
    const entry = [...this._renderers.values()]
      .filter((candidate) => !candidate.disposed)
      .sort((left, right) =>
        Number(right.nativeBudgetAllowed) -
          Number(left.nativeBudgetAllowed) ||
        scenePixelArea(right.renderer) - scenePixelArea(left.renderer),
      )[0];
    if (!entry) return 0;
    let adopted = 0;
    for (const cubeCamera of objects?.cubeCameras ?? []) {
      if (!cubeCamera ||
          (cubeCamera.isCubeCamera !== true &&
           cubeCamera.type !== 'CubeCamera')) {
        continue;
      }
      if (!this._ledgerCubeCameras.has(cubeCamera)) {
        this._ledgerCubeCameras.add(cubeCamera);
      }
      this._patchCubeCameraPrototype(entry, cubeCamera);
      entry.detectedCubeCameras.add(cubeCamera);
      entry.pendingLedgerCubeCapture = true;
      adopted++;
    }
    for (const generator of objects?.pmremGenerators ?? []) {
      if (!generator || generator.__casimirSourceHook ||
          typeof generator.fromScene !== 'function') {
        continue;
      }
      const originalFromScene = generator.fromScene.bind(generator);
      generator.fromScene = (...args) => {
        const result = originalFromScene(...args);
        const texture = result?.texture ?? result;
        if (texture && args[0] && typeof texture === 'object') {
          try {
            Object.defineProperty(
              texture,
              '__casimirPmremSourceScene',
              { configurable: true, value: args[0] },
            );
          } catch {}
        }
        return result;
      };
      try {
        Object.defineProperty(generator, '__casimirSourceHook', {
          value: true,
        });
      } catch {}
      adopted++;
    }
    return adopted;
  }

  _installCanvasContextGate() {
    const prototype = this._window.HTMLCanvasElement?.prototype;
    if (!prototype || typeof prototype.getContext !== 'function' ||
        this._contextGate) {
      return;
    }
    const original = prototype.getContext;
    const controller = this;
    const wrapped = function casimirTrackCanvasContext(type, ...args) {
      const context = original.call(this, type, ...args);
      const normalized = String(type || '').toLowerCase();
      if (context &&
          (normalized === 'webgl' ||
           normalized === 'webgl2' ||
           normalized === 'experimental-webgl' ||
           normalized === 'webgpu')) {
        controller._contextCanvases.add(this);
      }
      return context;
    };
    try {
      Object.defineProperty(prototype, 'getContext', {
        configurable: true,
        writable: true,
        value: wrapped,
      });
      this._contextGate = { prototype, original, wrapped };
    } catch {
      this._contextGate = null;
    }
  }

  _restoreCanvasContextGate() {
    const gate = this._contextGate;
    if (!gate) return;
    if (gate.prototype.getContext === gate.wrapped) {
      try {
        Object.defineProperty(gate.prototype, 'getContext', {
          configurable: true,
          writable: true,
          value: gate.original,
        });
      } catch {}
    }
    this._contextGate = null;
    this._contextCanvases.clear();
  }

  getMode() {
    return this._mode;
  }

  resume() {
    if (!this._installed || this._mode === 'off') return 0;
    let resumed = 0;
    for (const entry of this._renderers.values()) {
      if (entry.disposed) continue;
      const scene = entry.captureScene ?? entry.fastPathScene;
      const camera = entry.captureCamera;
      this._recoverCasimirRendererAfterGpuReset(entry, scene, camera);
      if (!entry.casimirRenderer) this._ensureCasimirRenderer(entry);
      const renderer = entry.casimirRenderer;
      if (!renderer) continue;
      renderer.resumePresentation?.();
      if (scene && camera && entry.initialized) {
        entry.stateDirty = true;
        entry.steadyFastPathActive = false;
        this._renderRenderer(entry, scene, camera);
      }
      resumed++;
    }
    return resumed;
  }

  get installed() {
    return this._installed;
  }

  setMode(mode) {
    if (!MODE_SET.has(mode)) {
      throw new TypeError(`Unsupported Three hijack mode: ${String(mode)}`);
    }
    const previousMode = this._mode;
    this._mode = mode;
    if (mode === 'off' && previousMode !== 'off') {
      for (const entry of this._renderers.values()) {
        entry.stateDirty = true;
        entry.steadyFastPathActive = false;
        this._restoreNativeRendererState(entry);
      }
    } else if (mode !== 'off') {
      for (const entry of this._renderers.values()) {
        if (entry.disposed) continue;
        entry.nativePassthrough =
          entry.threeSupport?.supported === false;
        if (previousMode === 'off') {
          entry.warmupReady = false;
          entry.lastWarmupReport = '';
          entry.fallbackReported = false;
          entry.initializedFallback = false;
          entry.lastStatsFramesExecuted = 0;
          entry.stateDirty = true;
          entry.fallbackReason = null;
        }
        if (entry.observedDepthTextureTarget ||
            entry.observedOverrideMaterial ||
            entry.observedCompositePass) {
          const reason = entry.observedDepthTextureTarget
            ? 'depth-texture-render-target'
            : (entry.observedOverrideMaterial
              ? 'override-material-pass'
              : 'composite-viewport-native');
          this._latchWebGlFallback(entry, reason);
          continue;
        }
        this._startDemandWarmupDriver(entry);
      }
    }
    return this;
  }

  _startDemandWarmupDriver(entry) {
    if (entry.demandWarmupDriver || entry.disposed) return;
    if (entry.stickyWebglFallback === true ||
        entry.observedMultiPassFrame === true ||
        entry.observedCompositePass === true ||
        entry.observedDepthTextureTarget === true ||
        entry.observedOverrideMaterial === true) {
      return;
    }
    const requestFrame =
      this._window.requestAnimationFrame?.bind(this._window);
    if (!requestFrame) return;
    entry.demandWarmupDriver = true;
    const driverGeneration =
      Number(entry.demandWarmupDriverGeneration || 0) + 1;
    entry.demandWarmupDriverGeneration = driverGeneration;
    let observedFrame = entry.frameCount;
    const tick = () => {
      if (entry.disposed ||
          entry.demandWarmupDriver !== true ||
          entry.demandWarmupDriverGeneration !== driverGeneration ||
          this._mode === 'off' ||
          entry.nativePassthrough === true ||
          entry.stickyWebglFallback === true ||
          entry.observedMultiPassFrame === true ||
          entry.observedCompositePass === true ||
          entry.observedDepthTextureTarget === true ||
          entry.observedOverrideMaterial === true ||
          entry.initializedFallback === true ||
          (entry.warmupReady && entry.hotSwapSucceeded && entry.d3d12Frames > 0)) {
        entry.demandWarmupDriver = false;
        return;
      }
      if (!entry.captureScene && Array.isArray(entry.renderer?.__casimirLastRenderArgs) &&
          entry.renderer.__casimirLastRenderArgs.length >= 2) {
        entry.captureScene = entry.renderer.__casimirLastRenderArgs[0];
        entry.captureCamera = entry.renderer.__casimirLastRenderArgs[1];
      }
      const scene = entry.captureScene;
      const camera = entry.captureCamera;
      if (scene && camera && entry.frameCount === observedFrame &&
          typeof entry.renderer?.render === 'function') {
        try {
          // On-demand examples stop after their first draw. During native
          // warmup the controller must supply frames, otherwise shader/PSO
          // readiness never advances. Animated pages keep frameCount moving
          // and are not driven a second time here.
          entry.renderer.render(scene, camera);
        } catch {}
      }
      observedFrame = entry.frameCount;
      requestFrame(tick);
    };
    requestFrame(tick);
  }

  getStatus() {
    return {
      installed: this._installed,
      mode: this._mode,
      multiCanvasBypass: this._multiCanvasBypass,
      active3dCanvasCount: Number(this._active3dCanvasCount || 0),
      activeContextCount: Number(this._activeContextCount || 0),
      fallbackReason: this._multiCanvasBypass
        ? 'multi-canvas-unsupported'
        : null,
      activeBackend: this._multiCanvasBypass
        ? 'native-multi-canvas-bypass'
        : null,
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
        rendererApi: entry.rendererApi,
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
        stickyWebglFallback: entry.stickyWebglFallback === true,
        stickyWebglFallbackReason: entry.stickyWebglFallbackReason || null,
        stickyWebglRepaintCount: Number(entry.stickyWebglRepaintCount || 0),
        renderErrorCount: entry.renderErrorCount,
        errors: entry.renderErrors.map((error) => ({ ...error })),
        baselineFps: entry.baselineFps,
        baselineComplete: entry.baselineComplete,
        eep: entry.eep,
        eepRoute: entry.eepRoute,
        warmupReady: entry.warmupReady,
        dryRunPassed: entry.dryRunPassed,
        dryRunFailure: entry.dryRunFailure,
        hotSwapSucceeded: entry.hotSwapSucceeded,
        hotSwapFrame: entry.hotSwapFrame,
        steadyFastPathActive: entry.steadyFastPathActive,
        hybridImportCount: entry.hybridImports.size,
        hybridImportFailures: entry.hybridImportFailures,
        detectedCubeCameraCount: entry.detectedCubeCameras.size,
        pendingLedgerCubeCapture: entry.pendingLedgerCubeCapture === true,
        renderPhaseMs: { ...entry.renderPhaseMs },
        silentDropCount: 0,
        unsupportedSignals: [...entry.unsupportedSignals],
        stats: this._safeRendererStats(entry),
        })),
      unsupportedSignalCount: this._unsupported.signalCount,
      unsupportedSignals: this._unsupported.signals,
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
      for (const entry of this._renderers.values()) {
        const rendererOptions = this._options.casimirRendererOptions;
        entry.casimirRenderer?.setEnhanceTier?.(
          rendererOptions.enhanceTier,
        );
        if (isObject(rendererOptions.layer2)) {
          entry.casimirRenderer?.setLayer2?.(rendererOptions.layer2);
        }
      }
    }
    if (isObject(partialOptions.detectedObjects)) {
      this._options.detectedObjects = {
        cubeCameras: Array.isArray(partialOptions.detectedObjects.cubeCameras)
          ? partialOptions.detectedObjects.cubeCameras.slice(0, 64)
          : this._options.detectedObjects.cubeCameras,
        pmremGenerators:
          Array.isArray(partialOptions.detectedObjects.pmremGenerators)
            ? partialOptions.detectedObjects.pmremGenerators.slice(0, 64)
            : this._options.detectedObjects.pmremGenerators,
        effectComposers:
          Array.isArray(partialOptions.detectedObjects.effectComposers)
            ? partialOptions.detectedObjects.effectComposers.slice(0, 64)
            : this._options.detectedObjects.effectComposers,
        renderPipelines:
          Array.isArray(partialOptions.detectedObjects.renderPipelines)
            ? partialOptions.detectedObjects.renderPipelines.slice(0, 64)
            : this._options.detectedObjects.renderPipelines,
      };
      this.adoptDetectedObjects(this._options.detectedObjects);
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
    if (!this._installed || !isThreeRenderer(renderer) ||
        this._attachedRenderers.has(renderer)) {
      return null;
    }
    this._attachedRenderers.add(renderer);
    const originalMethods = new Map();
    const entry = {
      id: nextRendererId++,
      renderer,
      rendererApi: rendererApi(renderer),
      threeSupport: this._dialectExtractor.classifyRenderer(renderer),
      captureChannel,
      activeBackend: 'webgl-passthrough',
      eligibility: inspectSceneEligibility(null),
      d3d12Frames: 0,
      webglFrames: 0,
      renderTargetPassthroughCount: 0,
      postProcessBypassCount: 0,
      track1CameraSubmitCount: 0,
      fallbackReason: null,
      stickyWebglFallback: false,
      stickyWebglFallbackReason: null,
      stickyWebglRepaintCount: 0,
      observedCompositePass: renderer.__casimirObservedComposite === true,
      observedDepthTextureTarget:
        renderer.__casimirObservedDepthTextureTarget === true,
      observedOverrideMaterial:
        renderer.__casimirObservedOverrideMaterial === true,
      observedMultiPassFrame: renderer.__casimirObservedMultiPass === true,
      lastRenderSceneInTick: null,
      lastRenderTickStamp: -Infinity,
      renderErrorCount: 0,
      renderErrors: [],
      frameCount: 0,
      renderInvocation: 'render',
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
      stateDirty: true,
      drawingBufferWidth:
        Math.max(0, Number(renderer.domElement?.width) || 0),
      drawingBufferHeight:
        Math.max(0, Number(renderer.domElement?.height) || 0),
      cachedRenderTarget: null,
      renderTargetFace: 0,
      renderTargetMip: 0,
      nativeCubeCaptureActive: false,
      cachedViewport: null,
      cachedScissor: null,
      cachedScissorTest: false,
      steadyFastPathActive: false,
      fastPathScene: null,
      fastPathSceneSignature: -1,
      fastPathCallbacks: [],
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
      captureScene:
        Array.isArray(renderer.__casimirLastRenderArgs)
          ? (renderer.__casimirLastRenderArgs[0] ?? null)
          : null,
      captureCamera:
        Array.isArray(renderer.__casimirLastRenderArgs)
          ? (renderer.__casimirLastRenderArgs[1] ?? null)
          : null,
      capturedScenes: [],
      detectedCubeCameras: new Set(),
      pendingLedgerCubeCapture: false,
      legacyLightsFlag: false,
      legacyProbe: new Map(),
      pmremCache: new WeakMap(),
      pmremLoadObservers: new WeakSet(),
      baselineStartedAt: performance.now(),
      baselineFirstAt: 0,
      baselineFirstRaf: -1,
      baselineRafFrames: 0,
      baselineFrames: 0,
      baselineFps: 0,
      baselineComplete: false,
      eep: null,
      eepRoute: 'pending_eep',
      warmupReady: false,
      dryRunPassed: false,
      dryRunFailure: '',
      hotSwapSucceeded: false,
      nativePassthrough: false,
      hotSwapFrame: -1,
      unsupportedSignals: [],
      frameStatsCache: null,
      lastStatsFramesExecuted: 0,
      renderPhaseMs: { sync: 0, environment: 0, render: 0, total: 0 },
      hybridImports: new Map(),
      hybridImportFailures: [],
      fallbackReported: false,
      demandWarmupDriver: false,
      demandWarmupDriverGeneration: 0,
    };
    if (entry.threeSupport.supported === false) {
      entry.nativePassthrough = true;
      entry.activeBackend = 'native-three-unsupported';
      entry.fallbackReason = entry.threeSupport.code;
      this._reportStableFallback(entry, entry.threeSupport.code);
    }
    this._renderers.set(entry.id, entry);
    if (this._mode !== 'off') this._startDemandWarmupDriver(entry);
    this._evaluateMultiCanvasSupport();
    this._updateNativeBudget();
    this._hookRendererMethods(entry);
    this._installLegacyLightProbe(entry);
    this._startBaselineSampler(entry);
    try {
      this._window.casimir?.reportThreeDetected?.(JSON.stringify({
        rendererCount: this._renderers.size,
      }));
    } catch {}
    this.adoptDetectedObjects(this._options.detectedObjects);
    return entry;
  }

  uninstall() {
    if (!this._installed) return;
    this._installed = false;
    if (this._visibilityListener &&
        typeof this._window.document?.removeEventListener === 'function') {
      this._window.document.removeEventListener(
        'visibilitychange', this._visibilityListener);
    }
    this._visibilityListener = null;
    for (const entry of [...this._renderers.values()]) {
      this._releaseRenderer(entry, false);
    }
    this._renderers.clear();
    this._evaluateMultiCanvasSupport();
    this._updateNativeBudget();
    this._restoreCanvasContextGate();
    this._restoreCubeCameraPatches();
    this._restoreWindowThreeChannel();
    this._restoreDevtoolsChannel();
    if (this._window.__casimirHijack === this) {
      delete this._window.__casimirHijack;
    }
  }

  _safeRendererStats(entry) {
    if (!entry.casimirRenderer) return null;
    try {
      return this._nativeStats(entry);
    } catch (error) {
      return {
        error: String(error?.message || error),
      };
    }
  }

  _nativeStats(entry) {
    if (!entry.casimirRenderer) return null;
    if (entry.frameStatsCache &&
        entry.frameStatsCacheFrame === entry.frameCount) {
      return entry.frameStatsCache;
    }
    entry.frameStatsCache = entry.casimirRenderer.getStats?.() || {};
    entry.frameStatsCacheFrame = entry.frameCount;
    return entry.frameStatsCache;
  }

  _startBaselineSampler(entry) {
    const requestFrame =
      this._window.requestAnimationFrame?.bind(this._window);
    if (!requestFrame) return;
    const tick = (timestamp) => {
      if (entry.disposed || entry.baselineComplete) return;
      const now = Number(timestamp);
      if (!Number.isFinite(now)) return;
      if (entry.baselineFirstRaf < 0) entry.baselineFirstRaf = now;
      entry.baselineRafFrames++;
      const elapsed = now - entry.baselineFirstRaf;
      if (elapsed >= 1000 && entry.baselineRafFrames >= 31) {
        entry.baselineFps =
          (entry.baselineRafFrames - 1) * 1000 / Math.max(1, elapsed);
        entry.baselineComplete = true;
        try {
          this._window.casimir?.reportThreePerformance?.(
            JSON.stringify({
              baselineFps: entry.baselineFps,
              baselineFrames: entry.baselineRafFrames,
              baselineDurationMs: elapsed,
            }),
          );
        } catch {}
        return;
      }
      requestFrame(tick);
    };
    requestFrame(tick);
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
      const wgpu = entry.rendererApi === 'webgpu'
        ? webGpuRendererResources(entry.renderer)
        : null;
      const contextAlpha =
        entry.renderer.getContext?.()?.getContextAttributes?.()?.alpha;
      entry.casimirRenderer = new CasimirD3D12Renderer({
        ...this._options.casimirRendererOptions,
        canvas,
        width,
        height,
        sourceRenderer: entry.renderer,
        presentationContext: wgpu ? 'webgpu' : 'webgl2',
        webgpuDevice: wgpu?.device ?? null,
        webgpuContext: wgpu?.context ?? null,
        webgpuFormat: wgpu?.format ?? null,
        externalWebgpuRenderer: entry.rendererApi === 'webgpu',
        alpha: contextAlpha === true,
        onUnsupportedFeature: (signal) => this._signalUnsupported(
          entry,
          signal?.featureKey || 'UnsupportedFeature',
          signal?.detail || 'Unsupported feature reported by native scene sync',
          {
            objectType: signal?.objectType || '',
            materialType: signal?.materialType || '',
          },
        ),
      });
      try {
        Object.defineProperty(entry.renderer, '__casimirRenderer', {
          configurable: true,
          enumerable: false,
          writable: true,
          value: entry.casimirRenderer,
        });
      } catch {}
      entry.casimirRenderer.setWarmupListener?.((warmup) => {
        entry.warmupReady = warmup?.phase === 'ready';
        this._reportWarmup(entry);
      });
      entry.casimirRenderer.setPixelRatio(
        Math.max(0.1, asFiniteNumber(entry.renderer.getPixelRatio?.(), 1)),
      );
      entry.casimirRenderer.setSize(
        Math.max(1, Math.trunc(canvas?.clientWidth || width)),
        Math.max(1, Math.trunc(canvas?.clientHeight || height)),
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
      const createdRenderer = entry.casimirRenderer;
      entry.initPromise = Promise.resolve(createdRenderer.init())
        .then(() => {
          if (!entry.disposed && entry.casimirRenderer === createdRenderer) {
            entry.initialized = true;
            createdRenderer.primeFrame?.();
          }
        })
        .catch((error) => {
          if (entry.casimirRenderer !== createdRenderer) return;
          recordRenderError(entry, 'd3d12-init', error);
          entry.activeBackend = 'webgl-passthrough';
          this._latchWebGlFallback(entry, 'd3d12-init-error');
        });
    } catch (error) {
      recordRenderError(entry, 'd3d12-init', error);
      this._latchWebGlFallback(entry, 'd3d12-init-error');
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

  _releaseCasimirRenderer(entry, discardGpuResources = false) {
    if (!entry.casimirRenderer) return;
    if (entry.renderer?.__casimirRenderer === entry.casimirRenderer) {
      try {
        delete entry.renderer.__casimirRenderer;
      } catch {}
    }
    try {
      entry.casimirRenderer.dispose?.({ discardGpuResources });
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

  _recoverCasimirRendererAfterGpuReset(entry, scene, camera) {
    const renderer = entry.casimirRenderer;
    if (!renderer?.hasGpuResetGenerationChanged?.()) return false;
    if (scene) entry.captureScene = scene;
    if (camera) entry.captureCamera = camera;
    this._releaseHybridImports(entry, false);
    this._releaseCasimirRenderer(entry, true);
    this._releaseNativeCanvasState(entry);
    entry.activeBackend = 'd3d12-warmup';
    entry.fallbackReason = 'gpu-reset-generation';
    entry.stateDirty = true;
    entry.steadyFastPathActive = false;
    entry.fastPathScene = scene ?? entry.fastPathScene;
    entry.fastPathSceneSignature = -1;
    entry.hotSwapSucceeded = false;
    entry.hotSwapFrame = -1;
    entry.dryRunPassed = false;
    entry.dryRunFailure = '';
    entry.gpuResetRecoveryCount =
      Number(entry.gpuResetRecoveryCount || 0) + 1;
    this._ensureCasimirRenderer(entry);
    return true;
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
      entry.stateDirty = true;
      const result = entry.originalMethods.get('setSize')
        .call(entry.renderer, width, height, updateStyle);
      entry.drawingBufferWidth = Math.max(
        0,
        Number(entry.renderer.domElement?.width) || 0,
      );
      entry.drawingBufferHeight = Math.max(
        0,
        Number(entry.renderer.domElement?.height) || 0,
      );
      entry.casimirRenderer?.setSize?.(
        Math.max(1, Math.trunc(width)),
        Math.max(1, Math.trunc(height)),
      );
      return result;
    });
    this._replaceMethod(entry, 'setPixelRatio', function hijackedSetPixelRatio(
      ratio,
    ) {
      entry.stateDirty = true;
      const result = entry.originalMethods.get('setPixelRatio')
        .call(entry.renderer, ratio);
      entry.drawingBufferWidth = Math.max(
        0,
        Number(entry.renderer.domElement?.width) || 0,
      );
      entry.drawingBufferHeight = Math.max(
        0,
        Number(entry.renderer.domElement?.height) || 0,
      );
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
    for (const name of [
      'setViewport',
      'setScissor',
      'setScissorTest',
    ]) {
      if (typeof renderer[name] !== 'function') continue;
      this._replaceMethod(
        entry,
        name,
        function hijackedRenderState(...args) {
          entry.stateDirty = true;
          return entry.originalMethods.get(name)
            .call(entry.renderer, ...args);
        },
      );
    }
    if (typeof renderer.setRenderTarget === 'function') {
      this._replaceMethod(
        entry,
        'setRenderTarget',
        function hijackedSetRenderTarget(target, face = 0, mip = 0) {
          entry.stateDirty = true;
          entry.renderTargetFace = Math.max(
            0,
            Math.trunc(Number(face) || 0),
          );
          entry.renderTargetMip = Math.max(
            0,
            Math.trunc(Number(mip) || 0),
          );
          if (entry.rendererApi === 'webgpu') {
            const result = entry.originalMethods.get('setRenderTarget')
              .call(entry.renderer, target, face, mip);
            entry.cachedRenderTarget = target ?? null;
            return result;
          }
          const cubeTarget = target?.isCubeRenderTarget === true ||
            target?.isWebGLCubeRenderTarget === true ||
            target?.texture?.isCubeTexture === true;
          const controller = entry.renderer.__casimirHijackController;
          if (target && cubeTarget &&
              controller?._mode !== 'off' &&
              entry.initialized &&
              entry.casimirRenderer?.nativeCubeCameraSupported === true) {
            entry.nativeCubeCaptureActive = true;
            entry.cachedRenderTarget = null;
            return undefined;
          }
          if (!target && entry.nativeCubeCaptureActive) {
            entry.nativeCubeCaptureActive = false;
            entry.cachedRenderTarget = null;
            return undefined;
          }
          const result = entry.originalMethods.get('setRenderTarget')
            .call(entry.renderer, target, face, mip);
          entry.cachedRenderTarget = target ?? null;
          if (target?.depthTexture != null) {
            entry.observedDepthTextureTarget = true;
          }
          entry.casimirRenderer?.setRenderTarget?.(
            target ?? null,
            entry.renderTargetFace,
            entry.renderTargetMip,
          );
          return result;
        },
      );
    }
    if (entry.rendererApi === 'webgpu') {
      if (typeof renderer.init === 'function') {
        this._replaceMethod(entry, 'init', function hijackedInit(...args) {
          const original = entry.originalMethods.get('init');
          const result = original.call(entry.renderer, ...args);
          return Promise.resolve(result).then((value) => {
            entry.webgpuInitialized = true;
            bindExternalWebGpuResources(entry);
            entry.casimirRenderer?.setPixelRatio?.(
              Math.max(0.1, asFiniteNumber(
                entry.renderer.getPixelRatio?.(),
                1,
              )),
            );
            return value;
          });
        });
      }
      if (typeof renderer.renderAsync === 'function') {
        this._replaceMethod(
          entry,
          'renderAsync',
          function hijackedRenderAsync(scene, camera) {
            const controller =
              entry.renderer.__casimirHijackController;
            const previousInvocation = entry.renderInvocation;
            entry.renderInvocation = 'async';
            try {
              return Promise.resolve(
                controller._renderRenderer(entry, scene, camera),
              );
            } finally {
              entry.renderInvocation = previousInvocation;
            }
          },
        );
      }
      if (typeof renderer.setAnimationLoop === 'function') {
        this._replaceMethod(
          entry,
          'setAnimationLoop',
          function hijackedSetAnimationLoop(callback) {
            const original = entry.originalMethods.get('setAnimationLoop');
            const result = original.call(entry.renderer, callback);
            return Promise.resolve(result).then((value) => {
              entry.webgpuAnimationLoopSet = true;
              return value;
            });
          },
        );
      }
    }
    Object.defineProperty(renderer, '__casimirHijackController', {
      configurable: true,
      value: this,
    });
    this._hookCanvasCapture(entry);
  }

  _patchCubeCameraPrototype(entry, cubeCamera) {
    const prototype = cubeCamera && Object.getPrototypeOf(cubeCamera);
    if (!prototype || typeof prototype.update !== 'function' ||
        prototype.update.__casimirNativeCubeCamera === true) {
      return;
    }
    const controller = this;
    const originalUpdate = prototype.update;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'update');
    const wrapped = function casimirNativeCubeCameraUpdate(
      renderer, scene,
    ) {
      if (entry.casimirRenderer) {
        entry.casimirRenderer._cubeCameraUpdateInterceptCount++;
      }
      if (controller._mode !== 'off' &&
          renderer === entry.renderer &&
          entry.casimirRenderer?.nativeCubeCameraSupported === true) {
        if (entry.initialized) {
          entry.casimirRenderer.requestCubeCameraUpdate(
            renderer,
            scene,
            this,
          );
        }
        if (entry.hotSwapSucceeded === true) {
          this.updateMatrixWorld?.(true);
          return undefined;
        }
      }
      return originalUpdate.call(this, renderer, scene);
    };
    wrapped.__casimirNativeCubeCamera = true;
    try {
      Object.defineProperty(prototype, 'update', {
        configurable: true,
        enumerable: descriptor?.enumerable ?? false,
        writable: true,
        value: wrapped,
      });
      this._cubeCameraPatches.push({
        prototype,
        descriptor,
        original: originalUpdate,
        wrapped,
      });
    } catch {}
  }

  _restoreCubeCameraPatches() {
    for (const patch of this._cubeCameraPatches.reverse()) {
      if (patch.prototype.update !== patch.wrapped) continue;
      try {
        if (patch.descriptor) {
          Object.defineProperty(
            patch.prototype,
            'update',
            patch.descriptor,
          );
        } else {
          patch.prototype.update = patch.original;
        }
      } catch {}
    }
    this._cubeCameraPatches.length = 0;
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

  _releaseHybridImports(entry, releaseGpu = true) {
    const gpu = globalThis.casimir?.gpu;
    for (const imported of entry.hybridImports.values()) {
      if (imported.texture?.__casimirExternalEnvironment ===
          imported.external) {
        try {
          delete imported.texture.__casimirExternalEnvironment;
        } catch {}
      }
      if (releaseGpu) gpu?.destroy?.(imported.handle);
    }
    entry.hybridImports.clear();
  }

  _releaseNativeCanvasState(entry) {
    const renderer = entry.renderer;
    try {
      renderer.resetState?.();
    } catch {}
    const gl = renderer.getContext?.();
    if (!gl || typeof gl.viewport !== 'function') return;
    try {
      gl.bindFramebuffer?.(gl.FRAMEBUFFER, null);
      gl.disable?.(gl.SCISSOR_TEST);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.colorMask?.(true, true, true, true);
      gl.depthMask?.(true);
      gl.enable?.(gl.DEPTH_TEST);
      gl.depthFunc?.(gl.LEQUAL);
      gl.enable?.(gl.CULL_FACE);
      gl.cullFace?.(gl.BACK);
      gl.frontFace?.(gl.CCW);
      gl.disable?.(gl.BLEND);
    } catch {}
  }

  _restoreNativeRendererState(entry) {
    if (!entry || entry.disposed) return;
    // Stop both presentation ownership and every imported Dawn/D3D12 handle
    // before the next original renderer call. Releasing the renderer ensures a
    // later auto/track1 transition performs a fresh warmup instead of reviving
    // stale command-stream or texture state.
    this._releaseHybridImports(entry);
    entry.casimirRenderer?.discardPresentation?.();
    this._releaseCasimirRenderer(entry);
    this._releaseNativeCanvasState(entry);
    entry.activeBackend = 'webgl-passthrough';
    entry.fallbackReason = null;
    entry.stickyWebglFallback = false;
    entry.stickyWebglFallbackReason = null;
    entry.stateDirty = true;
    entry.steadyFastPathActive = false;
    entry.fastPathScene = null;
    entry.fastPathSceneSignature = -1;
    entry.fastPathCallbacks = [];
    entry.hotSwapSucceeded = false;
    entry.hotSwapFrame = -1;
    entry.dryRunPassed = false;
    entry.dryRunFailure = '';
    entry.warmupReady = false;
    entry.lastWarmupReport = '';
    entry.fallbackReported = false;
    entry.lastStatsFramesExecuted = 0;
    entry.initialized = false;
    entry.initializedFallback = false;
  }

  _importWebGpuHybridEnvironments(entry, scene) {
    if (entry.rendererApi !== 'webgpu' || !scene) return 0;
    const gpu = globalThis.casimir?.gpu;
    const backend = entry.renderer?.backend;
    if (!gpu ||
        globalThis.casimir?.isNative === false ||
        typeof gpu.importWebGPUTexture !== 'function' ||
        typeof gpu.getDescriptorIndex !== 'function' ||
        backend?.isWebGPUBackend !== true ||
        typeof backend.get !== 'function') {
      return 0;
    }
    const textures = new Set();
    for (const texture of [scene.environment, scene.background]) {
      if (texture?.isRenderTargetTexture === true) textures.add(texture);
    }
    scene.traverse?.((object) => {
      for (const material of materialList(object)) {
        if (material?.envMap?.isRenderTargetTexture === true) {
          textures.add(material.envMap);
        }
      }
    });
    let importedCount = 0;
    for (const texture of textures) {
      const backendTexture = backend.get(texture)?.texture;
      if (!backendTexture) {
        entry.hybridImportFailures.push({
          reason: 'backend-texture-unavailable',
          label: String(texture?.name || texture?.uuid || ''),
        });
        continue;
      }
      let imported = entry.hybridImports.get(texture);
      if (imported?.gpuTexture !== backendTexture) {
        if (imported) {
          if (imported.texture?.__casimirExternalEnvironment ===
              imported.external) {
            try {
              delete imported.texture.__casimirExternalEnvironment;
            } catch {}
          }
          gpu.destroy?.(imported.handle);
          entry.hybridImports.delete(texture);
        }
        const importId = `${entry.id}_${entry.hybridImports.size + 1}`;
        const label = `casimir:import:hybrid_${importId}`;
        try {
          backendTexture.label = label;
        } catch {}
        const handle = gpu.importWebGPUTexture(backendTexture);
        const srv = handle
          ? Number(gpu.getDescriptorIndex(handle, 'srv')) >>> 0
          : 0;
        if (!handle || !srv) {
          entry.hybridImportFailures.push({
            reason: 'descriptor-import-failed',
            label,
          });
          continue;
        }
        const arrayLayers = Math.max(
          1,
          Math.trunc(Number(backendTexture.depthOrArrayLayers) || 1),
        );
        imported = {
          texture,
          gpuTexture: backendTexture,
          label,
          handle,
          external: {
            srv,
            gpuTexture: null,
            width: Math.max(
              1,
              Math.trunc(Number(backendTexture.width) || 1),
            ),
            height: Math.max(
              1,
              Math.trunc(Number(backendTexture.height) || 1),
            ),
            mipLevels: Math.max(
              1,
              Math.trunc(Number(backendTexture.mipLevelCount) || 1),
            ),
            arrayLayers,
            isCube: texture.isCubeTexture === true || arrayLayers === 6,
            version: 1,
            uploadReported: false,
          },
        };
        entry.hybridImports.set(texture, imported);
        entry.casimirRenderer?._bridge?.invalidateEnvironmentSync?.();
      }
      try {
        Object.defineProperty(
          texture,
          '__casimirExternalEnvironment',
          {
            configurable: true,
            enumerable: false,
            writable: true,
            value: imported.external,
          },
        );
      } catch {
        texture.__casimirExternalEnvironment = imported.external;
      }
      importedCount++;
    }
    if (entry.hybridImportFailures.length > 32) {
      entry.hybridImportFailures.splice(
        0,
        entry.hybridImportFailures.length - 32,
      );
    }
    return importedCount;
  }

  _renderRenderer(entry, scene, camera) {
    const originalRender = entry.originalMethods.get('render');
    if (!originalRender || entry.disposed) return undefined;
    this._recoverCasimirRendererAfterGpuReset(entry, scene, camera);
    const ledgerCube = [...entry.detectedCubeCameras]
      .find((candidate) =>
        candidate === camera ||
        candidate?.parent === camera ||
        Array.isArray(candidate?.children) &&
          candidate.children.includes(camera));
    const cubeCamera =
      camera?.isCubeCamera === true ||
      camera?.type === 'CubeCamera'
        ? camera
        : (camera?.parent?.isCubeCamera === true ||
            camera?.parent?.type === 'CubeCamera'
            ? camera.parent
            : ledgerCube);
    if (cubeCamera && this._mode !== 'off') {
      this._patchCubeCameraPrototype(entry, cubeCamera);
      if (entry.casimirRenderer) {
        entry.casimirRenderer._cubeCameraFaceInterceptCount++;
      }
      if (entry.initialized &&
          entry.casimirRenderer?.nativeCubeCameraSupported === true) {
        const face = Array.isArray(cubeCamera.children)
          ? cubeCamera.children.indexOf(camera)
          : -1;
        if (face === 0 &&
            entry.casimirRenderer.requestCubeCameraUpdate(
              entry.renderer,
              scene,
              cubeCamera,
            )) {
          return undefined;
        }
        if (face > 0 && face < 6) return undefined;
      }
    }
    if (!cubeCamera &&
        entry.pendingLedgerCubeCapture === true &&
        entry.initialized &&
        scene &&
        entry.casimirRenderer?.nativeCubeCameraSupported === true) {
      let pending = false;
      for (const detectedCamera of entry.detectedCubeCameras) {
        this._patchCubeCameraPrototype(entry, detectedCamera);
        if (!entry.casimirRenderer.requestCubeCameraUpdate(
          entry.renderer,
          scene,
          detectedCamera,
        )) {
          pending = true;
        }
      }
      entry.pendingLedgerCubeCapture = pending;
    }
    if (entry.nativePassthrough === true) {
      if (scene) entry.captureScene = scene;
      if (camera) entry.captureCamera = camera;
      entry.webglFrames++;
      return originalRender.call(entry.renderer, scene, camera);
    }
    if (entry.stickyWebglFallback === true) {
      entry.activeBackend = 'webgl-h7-protected';
      return this._renderWebGl(entry, scene, camera, false);
    }
    if (scene) entry.captureScene = scene;
    if (camera) entry.captureCamera = camera;
    if (scene && entry.capturedScenes &&
        !entry.capturedScenes.includes(scene) &&
        entry.capturedScenes.length < 64) {
      entry.capturedScenes.push(scene);
    }
    // autoClear=false is commonly toggled only around an overlay pass. It is
    // state outside the cached fast-path signature, so inspect it before the
    // steady fast path can present another native frame over the WebGL pass.
    if (entry.casimirRenderer) {
      let liveViewport = null;
      let liveScissor = null;
      let liveScissorTest = false;
      try {
        liveViewport = entry.renderer.getViewport?.() || null;
        liveScissor = entry.renderer.getScissor?.() || null;
        liveScissorTest = entry.renderer.getScissorTest?.() === true;
      } catch {
        liveViewport = null;
        liveScissor = null;
      }
      const drawingWidth = Number(
        entry.renderer.getContext?.().drawingBufferWidth ||
        entry.renderer.domElement?.width || 0,
      );
      const drawingHeight = Number(
        entry.renderer.getContext?.().drawingBufferHeight ||
        entry.renderer.domElement?.height || 0,
      );
      const liveCompositePass =
        entry.renderer.autoClear === false ||
        liveScissorTest ||
        (liveViewport && (
          liveViewport.x !== 0 || liveViewport.y !== 0 ||
          liveViewport.width !== drawingWidth ||
          liveViewport.height !== drawingHeight
        )) ||
        (liveScissor && (
          liveScissor.x !== 0 || liveScissor.y !== 0 ||
          liveScissor.width !== drawingWidth ||
          liveScissor.height !== drawingHeight
        ));
      if (liveCompositePass) {
        entry.observedCompositePass = true;
        this._signalUnsupported(
          entry,
          'compositeViewport',
          'Manual viewport/scissor or autoClear=false requires a compositor; falling back to one stable WebGL renderer.',
          { objectType: 'WebGLRenderer' },
        );
        this._latchWebGlFallback(entry, 'composite-viewport-native');
        const result = this._renderWebGl(entry, scene, camera, false);
        this._scheduleStickyWebglRepaint(entry, scene, camera);
        return result;
      }
    }
    const structureSignature = sceneStructureSignature(scene);
    const nativeFrame = entry.casimirRenderer?.getLastFrame?.() || null;
    const sceneSynchronizationPending =
      Number(nativeFrame?.texturePendingSources || 0) > 0 ||
      Number(nativeFrame?.environmentMaterialPendingCount || 0) > 0;
    if (sceneSynchronizationPending) {
      entry.stateDirty = true;
      entry.steadyFastPathActive = false;
    }
    const canUseSteadyFastPath =
      entry.steadyFastPathActive === true &&
      entry.hotSwapSucceeded === true &&
      String(entry.activeBackend).startsWith('d3d12') &&
      entry.stateDirty !== true &&
      entry.eepRoute !== 'hybrid_d3d12' &&
      this._mode !== 'off' &&
      this._mode !== 'track1-only' &&
      entry.fastPathScene === scene &&
      entry.fastPathSceneSignature === structureSignature &&
      sceneSynchronizationPending !== true &&
      !entry.casimirRenderer?._dryRunPending;
    if (canUseSteadyFastPath) {
      entry.frameCount++;
      entry.frameStatsCache = null;
      entry.frameStatsCacheFrame = -1;
      const fastStart = performance.now();
      try {
        entry.casimirRenderer.localClippingEnabled =
          entry.renderer.localClippingEnabled === true;
        entry.casimirRenderer.clippingPlanes =
          Array.isArray(entry.renderer.clippingPlanes)
            ? entry.renderer.clippingPlanes.slice()
            : [];
        prepareSceneMatrices(scene, camera);
        invokeCachedRenderCallbacks(
          entry,
          'onBeforeRender',
          scene,
          camera,
        );
        const result = entry.casimirRenderer.render(scene, camera);
        const fastEnd = performance.now();
        entry.renderPhaseMs = {
          sync: 0,
          environment: 0,
          render: fastEnd - fastStart,
          total: fastEnd - fastStart,
        };
        invokeCachedRenderCallbacks(
          entry,
          'onAfterRender',
          scene,
          camera,
        );
        if (entry.casimirRenderer?._customShaderBridge?.permanentFailure === true) {
          this._signalUnsupported(
            entry,
            'customShaderResource',
            entry.casimirRenderer._customShaderBridge.permanentFailureReason ||
              'Custom shader requires an unsupported GPU-only texture binding.',
            { objectType: 'ShaderMaterial' },
          );
          this._latchWebGlFallback(entry, 'custom-shader-unsupported-resource');
          return this._renderWebGl(entry, scene, camera, false);
        }
        entry.d3d12Frames++;
        return result;
      } catch (error) {
        entry.stateDirty = true;
        entry.steadyFastPathActive = false;
        recordRenderError(entry, 'steady-fast-path', error);
        this._latchWebGlFallback(entry, 'd3d12-render-error');
        const result = this._renderWebGl(entry, scene, camera, false);
        this._scheduleStickyWebglRepaint(entry, scene, camera);
        return result;
      }
    }
    entry.frameCount++;
    entry.frameStatsCache = null;
    entry.frameStatsCacheFrame = -1;
    prepareSceneMatrices(scene, camera);
    if (entry.stateDirty) {
      entry.cachedRenderTarget =
        typeof entry.renderer.getRenderTarget === 'function'
          ? entry.renderer.getRenderTarget()
          : null;
      try {
        entry.cachedViewport =
          entry.renderer.getViewport?.() || null;
        entry.cachedScissor =
          entry.renderer.getScissor?.() || null;
      } catch {
        entry.cachedViewport = null;
        entry.cachedScissor = null;
      }
      entry.cachedScissorTest =
        entry.renderer.getScissorTest?.() === true;
      entry.drawingBufferWidth = Number(
        entry.renderer.getContext?.().drawingBufferWidth ||
        entry.renderer.domElement?.width ||
        0,
      );
      entry.drawingBufferHeight = Number(
        entry.renderer.getContext?.().drawingBufferHeight ||
        entry.renderer.domElement?.height ||
        0,
      );
      entry.stateDirty = false;
    }
    const renderTarget = entry.cachedRenderTarget;
    const viewport = entry.cachedViewport;
    const scissor = entry.cachedScissor;
    const scissorTest = entry.cachedScissorTest;
    const drawingWidth = entry.drawingBufferWidth;
    const drawingHeight = entry.drawingBufferHeight;
    const compositeViewport = scissorTest ||
      entry.renderer.autoClear === false ||
      (viewport && (
        viewport.x !== 0 ||
        viewport.y !== 0 ||
        viewport.width !== drawingWidth ||
        viewport.height !== drawingHeight
      )) ||
      (scissor && (
        scissor.x !== 0 ||
        scissor.y !== 0 ||
        scissor.width !== drawingWidth ||
        scissor.height !== drawingHeight
      ));
    if (compositeViewport) entry.observedCompositePass = true;
    if (scene?.overrideMaterial != null) entry.observedOverrideMaterial = true;
    if (renderTarget?.depthTexture != null) entry.observedDepthTextureTarget = true;
    const renderTickNow = performance.now();
    if (entry.lastRenderSceneInTick &&
        entry.lastRenderSceneInTick !== scene &&
        (renderTickNow - entry.lastRenderTickStamp) < 8) {
      entry.observedMultiPassFrame = true;
    }
    entry.lastRenderSceneInTick = scene ?? null;
    entry.lastRenderTickStamp = renderTickNow;
    if (this._mode === 'off') {
      return this._renderWebGl(entry, scene, camera, false);
    }
    if (entry.observedDepthTextureTarget || entry.observedOverrideMaterial) {
      const reason = entry.observedDepthTextureTarget
        ? 'depth-texture-render-target'
        : 'override-material-pass';
      this._signalUnsupported(
        entry,
        reason,
        'Offscreen DepthTexture render targets or scene.overrideMaterial passes require WebGL/H7 protection.',
        { objectType: 'WebGLRenderer' },
      );
      this._latchWebGlFallback(entry, reason);
      return this._renderWebGl(entry, scene, camera, false);
    }
    if (renderTarget != null && entry.rendererApi === 'webgpu') {
      return this._renderWebGl(entry, scene, camera, false);
    }
    bindExternalWebGpuResources(entry);
    const currentEep = readEep(this._window);
    if (currentEep) {
      entry.eep = currentEep;
      entry.eepRoute = String(
        currentEep.routeDecision || 'pending_eep',
      );
    }
    this._refreshEligibility(entry, scene);
    if (compositeViewport) {
      this._signalUnsupported(
        entry,
        'compositeViewport',
        'Manual viewport/scissor or autoClear=false requires the native ' +
          'compositor until CU_GPU render-pass regions are available.',
        { objectType: 'WebGLRenderer' },
      );
      entry.activeBackend = 'webgl-h7-protected';
      entry.fallbackReason = 'composite-viewport-native';
      this._latchWebGlFallback(entry, entry.fallbackReason);
      return this._renderWebGl(entry, scene, camera, false);
    }
    const cameraType = runtimeCameraType(camera);
    if (this._mode !== 'off' && this._mode !== 'track1-only' &&
        !entry.initializedFallback && entry.nativeBudgetAllowed) {
      this._ensureCasimirRenderer(entry);
    }
    const nativeRenderTargetCapable =
      entry.casimirRenderer?.nativeRenderTargetSupported === true;
    const nativeCubeCameraCapable =
      entry.casimirRenderer?.nativeCubeCameraSupported === true;
    const hybridRoute =
      entry.rendererApi === 'webgpu' &&
      entry.eepRoute === 'hybrid_d3d12';
    const strictGateFailed =
      (renderTarget != null && !nativeRenderTargetCapable) ||
      !TIER_A_CAMERAS.has(cameraType) ||
      Number(entry.eligibility.unsupportedRenderableCount || 0) > 0 ||
      Number(entry.eligibility.unknownMaterialCount || 0) > 0 ||
      (!hybridRoute &&
        !nativeCubeCameraCapable &&
        Number(entry.eligibility.dynamicCubeCameraCount || 0) > 0);
    if (entry.casimirRenderer?._dryRunPending) {
      if (strictGateFailed) {
        entry.casimirRenderer.cancelOffscreenDryRun(
          'dry-run-superseded-by-h7',
        );
        entry.dryRunPassed = false;
        entry.dryRunFailure = 'dry-run-superseded-by-h7';
      } else {
        const pendingResult =
          entry.casimirRenderer.renderOffscreenDryRun(scene, camera);
        entry.dryRunPassed = pendingResult?.passed === true;
        entry.dryRunFailure = entry.dryRunPassed
          ? ''
          : String(pendingResult?.reason || 'dry-run-pending');
      }
    }
    if (!entry.nativeBudgetAllowed) {
      entry.activeBackend = 'webgl-track1';
      entry.fallbackReason = 'secondary-canvas-budget';
      return this._renderWebGl(entry, scene, camera, true);
    }
    if (!TIER_A_CAMERAS.has(cameraType)) {
      this._signalUnsupported(
        entry,
        cameraType,
        `Camera ${cameraType} requires the H7 hybrid compositor`,
        { objectType: cameraType },
      );
    }
    if (renderTarget != null && !nativeRenderTargetCapable) {
      this._signalUnsupported(
        entry,
        'setRenderTarget',
        'Non-null render targets require the H7 hybrid compositor',
        { objectType: 'WebGLRenderTarget' },
      );
    }
    for (const feature of entry.eligibility.unsupportedFeatureDetails ?? []) {
      if ((hybridRoute || entry.rendererApi === 'webgpu') &&
          (feature.featureKey === 'CubeCamera' ||
           feature.featureKey === 'WebGLCubeRenderTarget' ||
           feature.featureKey === 'CubeRenderTarget' ||
           feature.featureKey === 'WebGPURenderTarget')) {
        if (nativeCubeCameraCapable || nativeRenderTargetCapable) {
          continue;
        }
      }
      this._signalUnsupported(
        entry,
        feature.featureKey,
        feature.detail,
        { objectType: feature.objectType },
      );
    }
    if (strictGateFailed &&
        this._mode !== 'track1-only') {
      if (!entry.eep) {
        entry.activeBackend = 'webgl-eep-pending';
        entry.fallbackReason = 'eep-not-ready';
        return this._renderWebGl(entry, scene, camera, false);
      }
      entry.activeBackend = 'webgl-h7-protected';
      entry.fallbackReason = 'hybrid-compositor-required';
      entry.eepRoute = 'hybrid_d3d12';
      this._reportStableFallback(entry, entry.fallbackReason);
      return this._renderWebGl(entry, scene, camera, false);
    }
    if (this._mode !== 'off' && this._mode !== 'track1-only' &&
        !entry.initializedFallback) {
      this._ensureCasimirRenderer(entry);
    }
    if (this._mode === 'track1-only') {
      return this._renderWebGl(entry, scene, camera, true);
    }
    if (!globalThis.casimir?.gpu) {
      entry.activeBackend = 'webgl-passthrough';
      entry.fallbackReason = entry.fallbackReason || 'native-gpu-unavailable';
      return this._renderWebGl(entry, scene, camera, false);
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
    const eep = currentEep || readEep(this._window);
    if (eep) {
      entry.eep = eep;
      entry.eepRoute = String(eep.routeDecision || 'pending_eep');
    }
    if (!eep) {
      entry.activeBackend = 'webgl-eep-pending';
      entry.fallbackReason = 'eep-not-ready';
      return this._renderWebGl(entry, scene, camera, false);
    }
    let routeDecision = String(eep.routeDecision || 'pending_eep');
    const nativeResolvedHybrid =
      routeDecision === 'hybrid_d3d12' &&
      nativeRenderTargetCapable &&
      Number(entry.eligibility.unsupportedFeatures || 0) === 0 &&
      (Number(entry.eligibility.dynamicCubeCameraCount || 0) > 0 ||
       Number(entry.eligibility.customShaderMaterialCount || 0) > 0 ||
       Number(entry.eligibility.customOnBeforeCompileCount || 0) > 0);
    if (nativeResolvedHybrid) {
      routeDecision = 'native_d3d12';
      entry.eepRoute = routeDecision;
      entry.hybridCapabilityResolved = true;
    }
    if (routeDecision !== 'native_d3d12' &&
        routeDecision !== 'hybrid_d3d12') {
      entry.activeBackend = 'webgl-h7-protected';
      entry.fallbackReason = 'eep-route-pending';
      return this._renderWebGl(entry, scene, camera, true);
    }
    if (routeDecision === 'hybrid_d3d12' &&
        entry.rendererApi === 'webgl' &&
        !nativeCubeCameraCapable) {
      entry.activeBackend = 'webgl-hybrid-protected';
      entry.eepRoute = 'hybrid_d3d12';
      this._reportStableFallback(
        entry,
        'angle-shared-texture-unavailable',
      );
      return this._renderWebGl(entry, scene, camera, false);
    }
    if (!entry.baselineComplete) {
      entry.activeBackend = 'webgl-baseline';
      entry.fallbackReason = 'baseline-sampling';
      return this._renderWebGl(entry, scene, camera, false);
    }
    if (!entry.warmupReady) {
      entry.activeBackend = 'd3d12-warmup';
      entry.fallbackReason = 'warmup-pending';
      return this._renderWebGl(entry, scene, camera, false);
    }
      const phaseStart = performance.now();
    this._syncRendererState(entry);
    const phaseSync = performance.now();
    this._captureEnvironmentReadback(entry, scene);
    if (routeDecision === 'hybrid_d3d12' &&
        entry.rendererApi === 'webgpu') {
      const importedEnvironments =
        this._importWebGpuHybridEnvironments(entry, scene);
      if (importedEnvironments > 0) {
        entry.casimirRenderer?._bridge?.invalidateEnvironmentSync?.();
      }
    }
    const phaseEnvironment = performance.now();
    nextRenderFrameInfo(entry.renderer);
    try {
      if (!entry.dryRunPassed && !entry.hotSwapSucceeded &&
          Number(entry.eligibility.supportedObjectCount || 0) === 0) {
        entry.activeBackend = 'webgl-content-loading';
        entry.fallbackReason = 'supported-content-not-ready';
        return this._renderWebGl(entry, scene, camera, false);
      }
      if (!entry.dryRunPassed && !entry.hotSwapSucceeded) {
        const dryRun =
          entry.casimirRenderer.renderOffscreenDryRun?.(scene, camera);
        entry.dryRunPassed = dryRun?.passed === true;
        entry.dryRunFailure = entry.dryRunPassed
          ? ''
          : String(dryRun?.reason || 'dry-run-unavailable');
        if (!entry.dryRunPassed) {
          const pending = dryRun?.pending === true;
          entry.activeBackend = pending
            ? 'webgl-dry-run-pending'
            : 'webgl-dry-run-protected';
          entry.fallbackReason = entry.dryRunFailure;
          if (!pending) {
            this._latchWebGlFallback(entry, entry.dryRunFailure);
          }
          return this._renderWebGl(entry, scene, camera, false);
        }
      }
      const frame = entry.casimirRenderer.getLastFrame?.() ??
        entry.casimirRenderer._bridge?.sync(scene, camera);
      const environmentReady =
        Number(frame?.texturePendingSources || 0) === 0 &&
        Number(frame?.environmentMaterialPendingCount || 0) === 0;
      invokeRenderCallbacks(entry, 'onBeforeRender', frame, scene, camera);
      const before = asFiniteNumber(entry.lastStatsFramesExecuted, 0);
      const result = entry.casimirRenderer.render(scene, camera);
      const phaseRender = performance.now();
      entry.renderPhaseMs = {
        sync: phaseSync - phaseStart,
        environment: phaseEnvironment - phaseSync,
        render: phaseRender - phaseEnvironment,
        total: phaseRender - phaseStart,
      };
      const stats = this._nativeStats(entry);
      const after = asFiniteNumber(stats?.framesExecuted, before);
      invokeRenderCallbacks(entry, 'onAfterRender', frame, scene, camera);
      if (entry.casimirRenderer?._customShaderBridge?.permanentFailure === true) {
        this._signalUnsupported(
          entry,
          'customShaderResource',
          entry.casimirRenderer._customShaderBridge.permanentFailureReason ||
            'Custom shader requires an unsupported GPU-only texture binding.',
          { objectType: 'ShaderMaterial' },
        );
        this._latchWebGlFallback(entry, 'custom-shader-unsupported-resource');
        return this._renderWebGl(entry, scene, camera, false);
      }
      if (after > before) {
        entry.lastStatsFramesExecuted = after;
        entry.d3d12Frames++;
        entry.activeBackend = routeDecision === 'hybrid_d3d12'
          ? 'd3d12-hybrid'
          : 'd3d12';
        entry.fallbackReason = null;
        entry.eepRoute = routeDecision;
        entry.hotSwapSucceeded = true;
        entry.hotSwapFrame = entry.frameCount;
        entry.steadyFastPathActive = environmentReady;
        entry.fastPathScene = scene;
        entry.fastPathSceneSignature =
          sceneStructureSignature(scene);
        cacheRenderCallbacks(entry, scene);
        this._reportWarmup(entry);
        return result;
      }
      entry.activeBackend = 'd3d12-warmup';
      return this._renderWebGl(entry, scene, camera, false);
    } catch (error) {
      recordRenderError(entry, 'd3d12-render', error);
      entry.fallbackReason = 'd3d12-render-error';
      this._latchWebGlFallback(entry, entry.fallbackReason);
      const result = this._renderWebGl(entry, scene, camera, false);
      this._scheduleStickyWebglRepaint(entry, scene, camera);
      return result;
    }
  }

  _updateNativeBudget() {
    if (this._multiCanvasBypass) {
      for (const entry of this._renderers.values()) {
        entry.nativeBudgetAllowed = false;
      }
      return;
    }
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

  _evaluateMultiCanvasSupport() {
    const document = this._window.document;
    const activeEntries = [...this._renderers.values()].filter((entry) => {
      const canvas = entry.renderer?.domElement;
      return !entry.disposed &&
        scenePixelArea(entry.renderer) >= 64 * 64 &&
        canvas?.ownerDocument === document &&
        canvas.isConnected !== false;
    });
    const contexts = new Set();
    for (const entry of activeEntries) {
      contexts.add(entry.renderer.domElement);
    }
    for (const canvas of this._contextCanvases) {
      if (canvas?.ownerDocument === document &&
          canvas.isConnected !== false &&
          Math.max(0, Number(canvas.width) || 0) >= 64 &&
          Math.max(0, Number(canvas.height) || 0) >= 64) {
        contexts.add(canvas);
      }
    }
    const multiCanvas =
      activeEntries.length >= 2 || contexts.size >= 2;
    if (multiCanvas && !this._multiCanvasBypass) {
      this._multiCanvasBypass = true;
      for (const entry of this._renderers.values()) {
        this._releaseHybridImports(entry);
        this._restoreNativeRendererState(entry);
        entry.nativePassthrough = true;
        entry.activeBackend = 'native-multi-canvas-bypass';
        entry.fallbackReason = 'multi-canvas-unsupported';
        entry.steadyFastPathActive = false;
        entry.stateDirty = true;
        this._reportStableFallback(
          entry,
          'multi-canvas-unsupported',
        );
      }
      try {
        this._window.casimir?.reportThreeWarmup?.(JSON.stringify({
          phase: 'fallback',
          ready: false,
          stable: true,
          activeBackend: 'native-multi-canvas-bypass',
          fallbackReason: 'multi-canvas-unsupported',
          active3dCanvasCount: activeEntries.length,
          activeContextCount: contexts.size,
          debuggerCanDetach: true,
        }));
      } catch {}
    } else if (multiCanvas) {
      for (const entry of this._renderers.values()) {
        if (entry.activeBackend === 'native-multi-canvas-bypass') continue;
        this._releaseHybridImports(entry);
        this._restoreNativeRendererState(entry);
        entry.nativePassthrough = true;
        entry.activeBackend = 'native-multi-canvas-bypass';
        entry.fallbackReason = 'multi-canvas-unsupported';
        entry.steadyFastPathActive = false;
        entry.stateDirty = true;
      }
    } else if (!multiCanvas && this._multiCanvasBypass) {
      this._multiCanvasBypass = false;
      for (const entry of this._renderers.values()) {
        entry.nativePassthrough = false;
        entry.fallbackReported = false;
        entry.fallbackReason = null;
        entry.stateDirty = true;
      }
    }
    this._active3dCanvasCount = activeEntries.length;
    this._activeContextCount = contexts.size;
  }

  _renderWebGl(entry, scene, camera, submitCamera) {
    const invocation = entry.renderInvocation === 'async'
      ? 'renderAsync'
      : 'render';
    const originalRender = entry.originalMethods.get(invocation) ||
      entry.originalMethods.get('render');
    if (!entry.nativeWarmStarted && entry.casimirRenderer?.primeFrame) {
      entry.nativeWarmStarted = true;
      entry.nativeWarmUntil = performance.now() + 20000;
    }
    if (entry.stickyWebglFallback !== true &&
        entry.casimirRenderer?.primeFrame &&
        entry.activeBackend !== 'd3d12' &&
        !entry.casimirRenderer?._dryRunPending &&
        performance.now() <= entry.nativeWarmUntil) {
      entry.casimirRenderer.primeFrame();
    }
    if (submitCamera) entry.activeBackend = 'webgl-track1';
    entry.webglFrames++;
    const result = originalRender.call(entry.renderer, scene, camera);
    if (submitCamera && invocation === 'render') {
      submitTrack1Camera(this, entry, camera);
    }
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
    const eligibility = inspectSceneEligibility(
      scene,
      previous,
      true,
      entry.casimirRenderer?.nativeCubeCameraSupported === true,
    );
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
    if (casimir?.nativeRenderTargetSupported === true) {
      const target = entry.cachedRenderTarget ?? null;
      if (casimir.getRenderTarget?.() !== target) {
        casimir.setRenderTarget(
          target,
          entry.renderTargetFace || 0,
          entry.renderTargetMip || 0,
        );
      }
    }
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
    casimir.clippingPlanes = Array.isArray(renderer.clippingPlanes)
      ? renderer.clippingPlanes.slice()
      : [];
    casimir.localClippingEnabled =
      renderer.localClippingEnabled === true;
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
      if (!entry.pmremLoadObservers.has(texture)) {
        entry.pmremLoadObservers.add(texture);
        const source = texture.image;
        if (source && typeof source.addEventListener === 'function') {
          const bumpVersion = () => {
            texture.version = (Number(texture.version) || 0) + 1;
          };
          source.addEventListener('load', bumpVersion, { once: true });
          source.addEventListener('decode', bumpVersion, { once: true });
        }
      }
      const readback = readPmremTexture(entry.renderer, texture);
      if (!readback) {
        entry.pmremCache.set(texture, { version, failed: true });
        continue;
      }
      setCubeUvReadback(texture, readback);
      entry.pmremCache.set(texture, { version, failed: false });
    }
  }

  _reportWarmup(entry) {
    const warmup = entry.casimirRenderer?.getWarmupState?.() || {};
    const ready = warmup.phase === 'ready';
    entry.warmupReady = ready;
    const payload = {
      phase: ready ? 'ready' : (warmup.phase || 'starting'),
      completed: Number(warmup.completed || 0),
      total: Number(warmup.total || 5),
      label: String(warmup.label || ''),
      ready,
      activeBackend: entry.activeBackend,
      steadyFastPathActive: ready &&
        entry.steadyFastPathActive === true,
      debuggerCanDetach: ready &&
        entry.steadyFastPathActive === true,
    };
    const serialized = JSON.stringify(payload);
    if (serialized === entry.lastWarmupReport) return;
    entry.lastWarmupReport = serialized;
    try {
      this._window.casimir?.reportThreeWarmup?.(serialized);
    } catch {}
  }

  _reportStableFallback(entry, reason) {
    if (entry.fallbackReported) return;
    entry.fallbackReported = true;
    entry.fallbackReason = reason;
    try {
      this._window.casimir?.reportThreeWarmup?.(JSON.stringify({
        phase: 'fallback',
        completed: 0,
        total: 5,
        label: 'Native full-speed mode',
        ready: false,
        stable: true,
        activeBackend: entry.activeBackend,
        fallbackReason: reason,
        debuggerCanDetach: true,
      }));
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
    this._releaseHybridImports(entry);
    for (const name of [
      'render',
      'renderAsync',
      'init',
      'setAnimationLoop',
      'setSize',
      'setPixelRatio',
      'setClearColor',
      'setViewport',
      'setScissor',
      'setScissorTest',
      'setRenderTarget',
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
    this._evaluateMultiCanvasSupport();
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
    const patched = [];
    const controller = this;
    for (const rendererName of ['WebGLRenderer', 'WebGPURenderer']) {
      const Original = namespace[rendererName];
      if (typeof Original !== 'function') continue;
      const descriptor = Object.getOwnPropertyDescriptor(
        namespace,
        rendererName,
      );
      try {
        const Wrapped = function CasimirHijackedRenderer(...args) {
          if (!new.target) {
            throw new TypeError(
              `Class constructor ${rendererName} cannot be invoked without 'new'`,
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
          value: Original.name || rendererName,
        });
        Object.defineProperty(namespace, rendererName, {
          configurable: descriptor?.configurable ?? true,
          enumerable: descriptor?.enumerable ?? false,
          writable: descriptor?.writable ?? true,
          value: Wrapped,
        });
        patched.push({
          namespace,
          rendererName,
          Original,
          Wrapped,
          descriptor,
        });
      } catch {}
    }
    const OriginalPMREM = namespace.PMREMGenerator;
    if (typeof OriginalPMREM === 'function') {
      const descriptor = Object.getOwnPropertyDescriptor(
        namespace,
        'PMREMGenerator',
      );
      try {
        const WrappedPMREM = function CasimirHijackedPMREMGenerator(
          ...args
        ) {
          if (!new.target) {
            throw new TypeError(
              "Class constructor PMREMGenerator cannot be invoked " +
              "without 'new'",
            );
          }
          const instance = Reflect.construct(OriginalPMREM, args, new.target);
          const markPmremSource = (result, methodArgs) => {
            const texture = result?.texture ?? result;
            const sourceScene = methodArgs?.[0];
            if (!texture || !sourceScene ||
                typeof texture !== 'object') return result;
            try {
              Object.defineProperty(
                texture,
                '__casimirPmremSourceScene',
                {
                  configurable: true,
                  value: sourceScene,
                },
              );
            } catch {}
            return result;
          };
          if (typeof instance.fromScene === 'function') {
            const originalFromScene = instance.fromScene.bind(instance);
            instance.fromScene = (...methodArgs) =>
              markPmremSource(
                originalFromScene(...methodArgs),
                methodArgs,
              );
          }
          const sourceRenderer = instance._renderer ?? instance.renderer;
          const entry = [...controller._renderers.values()].find(
            (candidate) => candidate.renderer === sourceRenderer,
          );
          let nativeGenerator = null;
          try {
            nativeGenerator =
              entry?.casimirRenderer?.createPmremGenerator?.() ?? null;
          } catch {
            nativeGenerator = null;
          }
          if (nativeGenerator &&
              String(entry?.activeBackend || '').startsWith('d3d12')) {
            for (const method of [
              'fromEquirectangular',
              'fromCubemap',
              'fromScene',
            ]) {
              if (typeof instance[method] !== 'function') continue;
              const original = instance[method].bind(instance);
              instance[method] = (...methodArgs) => {
                if (method === 'fromScene') {
                  const originalResult = original(...methodArgs);
                  let nativeResult = null;
                  try {
                    nativeResult = nativeGenerator[method](...methodArgs);
                  } catch {}
                  const texture =
                    originalResult?.texture ?? originalResult;
                  if (texture && nativeResult) {
                    try {
                      Object.defineProperty(
                        texture,
                        '__casimirNativePmremFacade',
                        {
                          configurable: true,
                          value: nativeResult,
                        },
                      );
                    } catch {}
                  }
                  return markPmremSource(
                    originalResult ?? nativeResult,
                    methodArgs,
                  );
                }
                const result = nativeGenerator[method](...methodArgs);
                return markPmremSource(
                  result ?? original(...methodArgs),
                  methodArgs,
                );
              };
            }
            const originalDispose =
              typeof instance.dispose === 'function'
                ? instance.dispose.bind(instance)
                : null;
            instance.dispose = () => {
              nativeGenerator.dispose();
              originalDispose?.();
            };
            instance.casimirNativePmrem = nativeGenerator;
          }
          return instance;
        };
        WrappedPMREM.prototype = OriginalPMREM.prototype;
        Object.setPrototypeOf(WrappedPMREM, OriginalPMREM);
        Object.defineProperty(WrappedPMREM, 'name', {
          configurable: true,
          value: OriginalPMREM.name || 'PMREMGenerator',
        });
        Object.defineProperty(namespace, 'PMREMGenerator', {
          configurable: descriptor?.configurable ?? true,
          enumerable: descriptor?.enumerable ?? false,
          writable: descriptor?.writable ?? true,
          value: WrappedPMREM,
        });
        patched.push({
          namespace,
          rendererName: 'PMREMGenerator',
          Original: OriginalPMREM,
          Wrapped: WrappedPMREM,
          descriptor,
        });
      } catch {}
    }
    const OriginalEffectComposer = namespace.EffectComposer;
    if (typeof OriginalEffectComposer === 'function') {
      const descriptor = Object.getOwnPropertyDescriptor(
        namespace,
        'EffectComposer',
      );
      try {
        const WrappedEffectComposer =
          function CasimirHijackedEffectComposer(...args) {
            if (!new.target) {
              throw new TypeError(
                "Class constructor EffectComposer cannot be invoked " +
                "without 'new'",
              );
            }
            const instance = Reflect.construct(
              OriginalEffectComposer,
              args,
              new.target,
            );
            const sourceRenderer = args[0];
            const entry = [...controller._renderers.values()].find(
              (candidate) => candidate.renderer === sourceRenderer,
            );
            const composer = new CasimirEffectComposer(
              entry?.casimirRenderer ?? sourceRenderer,
            );
            instance.passes = composer.passes;
            instance.addPass = composer.addPass.bind(composer);
            instance.insertPass = composer.insertPass.bind(composer);
            instance.removePass = composer.removePass.bind(composer);
            instance.isLastEnabledPass =
              composer.isLastEnabledPass.bind(composer);
            instance.render = composer.render.bind(composer);
            instance.setSize = composer.setSize.bind(composer);
            instance.setPixelRatio =
              composer.setPixelRatio.bind(composer);
            instance.dispose = composer.dispose.bind(composer);
            instance.__casimirComposer = composer;
            instance.__casimirNativeEffectComposer = true;
            return instance;
          };
        WrappedEffectComposer.prototype =
          OriginalEffectComposer.prototype;
        Object.setPrototypeOf(
          WrappedEffectComposer,
          OriginalEffectComposer,
        );
        Object.defineProperty(WrappedEffectComposer, 'name', {
          configurable: true,
          value: OriginalEffectComposer.name || 'EffectComposer',
        });
        Object.defineProperty(namespace, 'EffectComposer', {
          configurable: descriptor?.configurable ?? true,
          enumerable: descriptor?.enumerable ?? false,
          writable: descriptor?.writable ?? true,
          value: WrappedEffectComposer,
        });
        patched.push({
          namespace,
          rendererName: 'EffectComposer',
          Original: OriginalEffectComposer,
          Wrapped: WrappedEffectComposer,
          descriptor,
        });
      } catch {}
    }
    if (patched.length === 0) return namespace;
    this._threeNamespaces.set(namespace, {
      namespace,
      patched,
    });
    this._threeNamespacePatches.push(...patched);
    return namespace;
  }

  _restoreWindowThreeChannel() {
    for (const state of this._threeNamespacePatches.reverse()) {
      if (state.namespace[state.rendererName] !== state.Wrapped) continue;
      try {
        if (state.descriptor) {
          Object.defineProperty(
            state.namespace,
            state.rendererName,
            state.descriptor,
          );
        } else {
          state.namespace[state.rendererName] = state.Original;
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
