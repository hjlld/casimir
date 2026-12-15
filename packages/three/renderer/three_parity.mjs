// Three.js WebGLRenderer / WebGPURenderer parity helpers for CasimirD3D12Renderer.

export function writeVector2(target, x, y) {
  const vx = Number.isFinite(Number(x)) ? Number(x) : 0;
  const vy = Number.isFinite(Number(y)) ? Number(y) : 0;
  if (target && typeof target.set === 'function') {
    target.set(vx, vy);
    return target;
  }
  if (target && typeof target === 'object') {
    target.x = vx;
    target.y = vy;
    return target;
  }
  return { x: vx, y: vy };
}

export function buildRendererInfo(renderer) {
  const stats = renderer?._lastStats ?? renderer?._stats ?? null;
  const drawCalls = Number(
    stats?.drawCalls ??
      stats?.visibleMeshlets ??
      stats?.staticDrawCalls ??
      0,
  );
  const triangles = Number(
    stats?.triangles ??
      stats?.visibleTriangles ??
      stats?.triangleCount ??
      0,
  );
  const points = Number(stats?.particleCount ?? stats?.pointCount ?? 0);
  const lines = Number(stats?.lineCount ?? 0);
  const geometries = Number(
    renderer?._bridge?._geometries?.size ??
      stats?.meshCount ??
      0,
  );
  const textures = Number(
    renderer?._bridge?._textureCache?._entries?.size ??
      stats?.textureCount ??
      0,
  );

  return {
    render: {
      frame: Number(renderer?._frameCount ?? renderer?._frameIndex ?? 0),
      calls: Number.isFinite(drawCalls) ? drawCalls : 0,
      triangles: Number.isFinite(triangles) ? triangles : 0,
      points: Number.isFinite(points) ? points : 0,
      lines: Number.isFinite(lines) ? lines : 0,
    },
    memory: {
      geometries: Number.isFinite(geometries) ? geometries : 0,
      textures: Number.isFinite(textures) ? textures : 0,
    },
    programs: null,
  };
}

export function buildRendererCapabilities(renderer) {
  const isNative = renderer?.isNative === true;
  const hostCaps = renderer?._host?.getCapabilities?.() ?? {};
  const adapter = renderer?._gpu?.getAdapterInfo?.() ?? {};
  const maxTextureSize = Number(adapter?.limits?.maxTextureDimension2D ?? 16384);
  return {
    isWebGL2: false,
    isCasimirD3D12: isNative,
    precision: 'highp',
    logarithmicDepthBuffer: false,
    reverseDepthBuffer: true,
    floatFragmentTextures: true,
    floatVertexTextures: true,
    maxTextures: isNative ? 1000000 : 16,
    maxVertexTextures: isNative ? 1000000 : 16,
    maxTextureSize: Number.isFinite(maxTextureSize) ? maxTextureSize : 16384,
    maxCubemapSize: Number.isFinite(maxTextureSize) ? maxTextureSize : 16384,
    maxAttributes: 16,
    maxSamples: 1,
    casimir: Object.freeze({
      isNative,
      dxr11: hostCaps.dxr11 === true,
      pathTracing: hostCaps.pathTracing === true,
      meshShaders: isNative && adapter?.features?.meshShaders !== false,
      bindlessSm66: isNative,
      dlssSr: hostCaps.dlssSr === true,
      dlssRR: hostCaps.dlssRR === true,
      dlssFrameGeneration: hostCaps.dlssFrameGeneration === true,
      fsr31: hostCaps.fsr31 === true,
      fsr31FrameGen: hostCaps.fsr31FrameGen === true,
      directStorage: hostCaps.directStorage === true,
      nvenc: hostCaps.nvenc === true,
    }),
  };
}

export function isCasimirNativeRuntime() {
  const host = globalThis.window?.casimir ?? globalThis.casimir ?? null;
  return host?.isNative === true;
}

/**
 * Lightweight progressive-enhancement helper.
 *
 * Inside Casimir (`isNative === true`), constructs and initializes a
 * `CasimirD3D12Renderer`. Outside Casimir, invokes `options.fallback(options)`
 * if provided (for example `() => new THREE.WebGLRenderer({ canvas })`),
 * or otherwise returns a non-native `CasimirD3D12Renderer` (`isNative === false`)
 * so callers can branch explicitly on `renderer.isNative`.
 */
export async function createCasimirRendererWithClass(RendererClass, options = {}) {
  const { fallback = null, ...rendererOptions } = options ?? {};
  if (isCasimirNativeRuntime()) {
    const renderer = new RendererClass(rendererOptions);
    await renderer.init();
    return renderer;
  }
  if (typeof fallback === 'function') {
    return await fallback(rendererOptions);
  }
  const renderer = new RendererClass(rendererOptions);
  await renderer.init();
  return renderer;
}
