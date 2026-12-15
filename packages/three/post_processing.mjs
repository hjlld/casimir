import {
  THREE_TONE_MAPPING,
} from './three_parity.mjs';

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function passKind(pass) {
  const candidates = [
    pass?.type,
    pass?.constructor?.name,
    pass?.name,
  ].filter((value) => typeof value === 'string');
  for (const candidate of candidates) {
    const normalized = candidate.replace(/^Casimir/, '');
    if (normalized.includes('RenderPass')) return 'render';
    if (normalized.includes('UnrealBloomPass') ||
        normalized.includes('BloomPass')) {
      return 'bloom';
    }
    if (normalized.includes('OutputPass')) return 'output';
    if (normalized.includes('FXAAPass')) return 'fxaa';
    if (normalized.includes('SMAAPass')) return 'smaa';
  }
  return 'unknown';
}

function resolveNativeRenderer(renderer) {
  if (!renderer) return null;
  if (renderer.isNative === true &&
      typeof renderer.render === 'function') {
    return renderer;
  }
  return renderer.casimirRenderer ??
    renderer.__casimirRenderer ??
    renderer.nativeRenderer ??
    null;
}

export class RenderPass {
  constructor(scene = null, camera = null, overrideMaterial = null) {
    this.scene = scene;
    this.camera = camera;
    this.overrideMaterial = overrideMaterial;
    this.enabled = true;
    this.needsSwap = true;
    this.clear = false;
    this.clearDepth = false;
    this.type = 'RenderPass';
  }
}

export class UnrealBloomPass {
  constructor(resolution = null, strength = 0.075, radius = 1, threshold = 1) {
    this.resolution = resolution;
    this.strength = Math.max(0, finite(strength, 0.075));
    this.radius = Math.max(0.25, Math.min(4, finite(radius, 1)));
    this.threshold = Math.max(0, finite(threshold, 1));
    this.enabled = true;
    this.needsSwap = true;
    this.type = 'UnrealBloomPass';
  }
}

export class OutputPass {
  constructor(options = {}) {
    this.toneMapping = Number.isInteger(Number(options.toneMapping))
      ? Number(options.toneMapping)
      : THREE_TONE_MAPPING.AgXToneMapping;
    this.toneMappingExposure = Math.max(
      0,
      finite(options.toneMappingExposure, 1),
    );
    this.outputColorSpace = options.outputColorSpace === 'srgb-linear'
      ? 'srgb-linear'
      : 'srgb';
    this.enabled = true;
    this.needsSwap = false;
    this.type = 'OutputPass';
  }
}

export class FXAAPass {
  constructor() {
    this.enabled = true;
    this.needsSwap = true;
    this.type = 'FXAAPass';
  }
}

export class SMAAPass {
  constructor(width = 1, height = 1) {
    this.width = Math.max(1, Math.trunc(finite(width, 1)));
    this.height = Math.max(1, Math.trunc(finite(height, 1)));
    this.enabled = true;
    this.needsSwap = true;
    this.type = 'SMAAPass';
  }
}

export class CasimirEffectComposer {
  constructor(renderer, renderTarget = null) {
    this.renderer = renderer;
    this.renderTarget1 = renderTarget;
    this.renderTarget2 = null;
    this.writeBuffer = renderTarget;
    this.readBuffer = renderTarget;
    this.passes = [];
    this.swapBuffers = false;
    this._size = {
      width: Math.max(1, Math.trunc(finite(renderTarget?.width, 1))),
      height: Math.max(1, Math.trunc(finite(renderTarget?.height, 1))),
    };
    this._lastScene = null;
    this._lastCamera = null;
    this._lastRenderResult = false;
    this._fxaa = false;
    this._smaa = false;
    this._toneMapping = THREE_TONE_MAPPING.AgXToneMapping;
    this._toneMappingExposure = 1;
    this._outputColorSpace = 'srgb';
    this._bloom = null;
  }

  addPass(pass, index = this.passes.length) {
    if (!pass || typeof pass !== 'object') {
      throw new TypeError('CasimirEffectComposer.addPass requires a pass');
    }
    const current = this.passes.indexOf(pass);
    if (current >= 0) this.passes.splice(current, 1);
    const target = Math.max(0, Math.min(this.passes.length, index));
    this.passes.splice(target, 0, pass);
    if (passKind(pass) === 'bloom') this._bloom = pass;
    return this;
  }

  insertPass(pass, index) {
    return this.addPass(pass, index);
  }

  removePass(pass) {
    const index = this.passes.indexOf(pass);
    if (index >= 0) this.passes.splice(index, 1);
    if (this._bloom === pass) this._bloom = null;
    return this;
  }

  isLastEnabledPass(index) {
    for (let cursor = index + 1; cursor < this.passes.length; cursor++) {
      if (this.passes[cursor]?.enabled !== false) return false;
    }
    return true;
  }

  setSize(width, height) {
    this._size.width = Math.max(1, Math.trunc(finite(width, 1)));
    this._size.height = Math.max(1, Math.trunc(finite(height, 1)));
    const native = this._native();
    native?.setSize?.(this._size.width, this._size.height);
    for (const pass of this.passes) {
      if (typeof pass?.setSize === 'function' &&
          pass.type !== 'UnrealBloomPass') {
        pass.setSize(this._size.width, this._size.height);
      } else if (passKind(pass) === 'smaa') {
        pass.width = this._size.width;
        pass.height = this._size.height;
      }
    }
    return this;
  }

  setPixelRatio(ratio) {
    const native = this._native();
    native?.setPixelRatio?.(ratio);
    this.pixelRatio = Math.max(0.1, finite(ratio, 1));
    return this;
  }

  _native() {
    return resolveNativeRenderer(this.renderer);
  }

  render(deltaTime = 0, renderToScreen = false) {
    const native = this._native();
    if (!native || typeof native.render !== 'function') {
      throw new Error(
        'CasimirEffectComposer requires a Casimir D3D12 renderer',
      );
    }
    let activeBloom = null;
    this._fxaa = false;
    this._smaa = false;
    for (const pass of this.passes) {
      if (!pass || pass.enabled === false) continue;
      const kind = passKind(pass);
      if (kind === 'bloom') {
        activeBloom = pass;
      } else if (kind === 'output') {
        this._toneMapping = pass.toneMapping;
        this._toneMappingExposure = pass.toneMappingExposure;
        this._outputColorSpace = pass.outputColorSpace;
      } else if (kind === 'fxaa') {
        this._fxaa = true;
      } else if (kind === 'smaa') {
        this._smaa = true;
      }
    }
    if (activeBloom) {
      native.setBloom?.({
        enabled: true,
        strength: activeBloom.strength,
        radius: activeBloom.radius,
        threshold: activeBloom.threshold,
      });
    }
    native.toneMapping = this._toneMapping;
    native.toneMappingExposure = this._toneMappingExposure;
    native.outputColorSpace = this._outputColorSpace;
    if (typeof native.setPostProcess === 'function') {
      native.setPostProcess({
        bloomStrength: activeBloom?.strength ?? 0,
        bloomThreshold: activeBloom?.threshold ?? 1,
      });
    }
    native.postEffects = Object.freeze({
      fxaa: this._fxaa,
      smaa: this._smaa,
      bloom: activeBloom != null,
      deltaTime: Math.max(0, finite(deltaTime, 0)),
      renderToScreen: renderToScreen === true,
    });
    let rendered = false;
    for (const pass of this.passes) {
      if (!pass || pass.enabled === false || passKind(pass) !== 'render') {
        continue;
      }
      const scene = pass.scene ?? this._lastScene;
      const camera = pass.camera ?? this._lastCamera;
      if (!scene || !camera) {
        throw new Error('RenderPass requires scene and camera');
      }
      this._lastScene = scene;
      this._lastCamera = camera;
      native.render(scene, camera);
      rendered = true;
    }
    this._lastRenderResult = rendered;
    return this;
  }

  dispose() {
    for (const pass of this.passes) {
      try {
        pass.dispose?.();
      } catch {}
    }
    this.passes.length = 0;
    this.renderTarget1 = null;
    this.renderTarget2 = null;
    this.writeBuffer = null;
    this.readBuffer = null;
    this.renderer = null;
  }
}

export const EffectComposer = CasimirEffectComposer;
