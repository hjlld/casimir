// @casimir-gpu/sdk — Native Web Graphics SDK with Zero-Error Standard Browser Fallback
// Dual-licensed under MIT OR Apache-2.0.

export const CASIMIR_LEVEL = Object.freeze({
  L0_PASSTHROUGH: 0,
  L1_TRUE_DEPTH: 1,
  L2_HYBRID_DXR: 2,
  TRACK2_PATHTRACE: 3,
});

export const CASIMIR_FEAT = Object.freeze({
  GTAO: 1 << 0,
  SSGI: 1 << 1,
  SSR: 1 << 2,
  DXR_AO: 1 << 3,
  DXR_GI: 1 << 4,
  DXR_REFL: 1 << 5,
  FSR3_SR: 1 << 6,
  FSR3_FG: 1 << 7,
  DLSS_RR: 1 << 8,
  TONEMAP: 1 << 9,
  TEMPORAL: 1 << 10,
  PATH_TRACE: 1 << 11,
  RESTIR_GI: 1 << 12,
  DLSS_FG: 1 << 13,
  REFLEX: 1 << 14,
  AI_AUTOTUNE: 1 << 15,
  DLSS_SR: 1 << 16,
});

export const CASIMIR_DEBUG_VIEW = Object.freeze({
  FINAL: 0,
  LINEAR_DEPTH: 1,
  RECON_NORMALS: 2,
  AO_ONLY: 3,
  GI_ONLY: 4,
  REFL_ONLY: 5,
});

function getNativeHost() {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis;
  const host = g.casimir || g.chromeUnlimited || null;
  return host && host.isNative ? host : null;
}

export function createCasimirClient() {
  const native = getNativeHost();
  const isNative = !!native;

  // The native scene API commits with commit(); flush() is kept as an alias.
  function commitScene() {
    if (!isNative || !native.scene) return false;
    if (typeof native.scene.commit === 'function') return !!native.scene.commit();
    if (typeof native.scene.flush === 'function') return !!native.scene.flush();
    return false;
  }

  const scene = {
    clear() {
      if (!isNative || !native.scene || typeof native.scene.clear !== 'function') return false;
      return !!native.scene.clear();
    },
    addMesh(positions, normals, uvs, indices) {
      if (!isNative || !native.scene || typeof native.scene.addMesh !== 'function') return -1;
      return native.scene.addMesh(
        positions instanceof Float32Array ? positions : new Float32Array(positions),
        normals instanceof Float32Array ? normals : new Float32Array(normals),
        uvs instanceof Float32Array ? uvs : new Float32Array(uvs),
        indices instanceof Uint32Array ? indices : new Uint32Array(indices)
      );
    },
    addMaterial(desc = {}) {
      if (!isNative || !native.scene || typeof native.scene.addMaterial !== 'function') return -1;
      return native.scene.addMaterial(desc);
    },
    addLight(desc) {
      if (!isNative || !native.scene || typeof native.scene.addLight !== 'function') return -1;
      return native.scene.addLight(desc);
    },
    setInstances(instances) {
      if (!isNative || !native.scene || typeof native.scene.setInstances !== 'function') return false;
      return !!native.scene.setInstances(instances);
    },
    setCamera(camera) {
      if (!isNative || !native.scene || typeof native.scene.setCamera !== 'function') return false;
      return !!native.scene.setCamera(camera);
    },
    commit() {
      return commitScene();
    },
    flush() {
      return commitScene();
    },
  };

  const mounts = {
    async list() {
      if (!isNative || !native.mounts || typeof native.mounts.list !== 'function') return [];
      return await native.mounts.list();
    },
    async requestMount(mountId) {
      if (!isNative || !native.mounts || typeof native.mounts.requestMount !== 'function') {
        return { ok: false, authorized: false };
      }
      return await native.mounts.requestMount(String(mountId));
    },
    async fetchAsset(virtualUri) {
      if (typeof virtualUri !== 'string' || !virtualUri.startsWith('casimir-asset://')) {
        throw new Error('Casimir security policy: only casimir-asset://<mount-id>/<path> URIs are permitted');
      }
      if (typeof fetch !== 'function') {
        throw new Error('fetch() unavailable in this runtime');
      }
      const resp = await fetch(virtualUri);
      if (!resp.ok) {
        throw new Error(`Casimir virtual mount access denied or missing (${resp.status}): ${virtualUri}`);
      }
      return await resp.arrayBuffer();
    },
  };

  return {
    isNative,
    version: (isNative && native.version) ? String(native.version) : '1.0.0-alpha.1',
    getCapabilities() {
      if (!isNative) {
        return {
          isNative: false,
          backend: 'standard-web-fallback',
          probeState: 0,
          vendorId: 0,
          dxr11: false,
          pathTracing: false,
          dlssSr: false,
          dlssRR: false,
          fsr31: false,
          fsr31FrameGen: false,
          dlssFrameGeneration: false,
          reflex: false,
          aiAutoTune: false,
          nativeGpuTier1: false,
          nvenc: false,
          directStorage: false,
          virtualMounts: false,
        };
      }
      const probed =
        (typeof native.getCapabilities === 'function' && native.getCapabilities()) ||
        native.capabilities ||
        {};
      return Object.assign(
        {
          isNative: true,
          backend: 'd3d12',
          probeState: 0,
          vendorId: 0,
          dxr11: false,
          pathTracing: false,
          dlssSr: false,
          dlssRR: false,
          fsr31: false,
          fsr31FrameGen: false,
          dlssFrameGeneration: false,
          reflex: false,
          aiAutoTune: false,
          nativeGpuTier1: false,
          nvenc: false,
          directStorage: false,
          virtualMounts: true,
        },
        probed,
        // These capabilities remain unavailable until the presentation-layer
        // SwapChain is implemented and passes real-display validation.
        { fsr31FrameGen: false, dlssFrameGeneration: false }
      );
    },
    getConfig() {
      if (!isNative || typeof native.getConfig !== 'function') return null;
      return native.getConfig();
    },
    setGraphicsSettings(opts) {
      if (!isNative || typeof native.setGraphicsSettings !== 'function') return false;
      return !!native.setGraphicsSettings(opts);
    },
    getGraphicsSettings() {
      if (!isNative || typeof native.getGraphicsSettings !== 'function') return null;
      return native.getGraphicsSettings();
    },
    setEnhanceLevel(level, featureMask = 0) {
      if (!isNative || typeof native.setEnhanceLevel !== 'function') return false;
      native.setEnhanceLevel(level, featureMask);
      return true;
    },
    setDebugView(debugView) {
      if (!isNative || typeof native.setConfig !== 'function') return false;
      native.setConfig({ debugView });
      return true;
    },
    setSplitCompare(enabled, ratio = 0.5) {
      if (!isNative || typeof native.setConfig !== 'function') return false;
      native.setConfig({ splitCompare: enabled ? 1 : 0, splitRatio: ratio });
      return true;
    },
    setIntensities({ ao, gi, ssr, exposure } = {}) {
      if (!isNative || typeof native.setConfig !== 'function') return false;
      const patch = {};
      if (ao !== undefined) patch.aoIntensity = ao;
      if (gi !== undefined) patch.giIntensity = gi;
      if (ssr !== undefined) patch.ssrIntensity = ssr;
      if (exposure !== undefined) patch.exposure = exposure;
      native.setConfig(patch);
      return true;
    },
    setCameraMetadata(meta) {
      if (!isNative || typeof native.setCameraMetadata !== 'function') return false;
      return !!native.setCameraMetadata(meta);
    },
    getStats() {
      if (!isNative || typeof native.getStats !== 'function') return null;
      return native.getStats();
    },
    scene,
    mounts,
  };
}

export const casimir = createCasimirClient();
export default casimir;
