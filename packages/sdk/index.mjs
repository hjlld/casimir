globalThis.__casimirOpenSdkActive = true;

function hostObject() {
  return globalThis.casimir && (
    globalThis.casimir.isNative === true ||
    globalThis.casimir.gpu?.isNative === true
  ) ? globalThis.casimir : null;
}

export function isCasimirRuntime() {
  return hostObject() !== null;
}

export function createClient() {
  const host = hostObject();
  const native = host !== null;
  const graphics = Object.freeze({
    get() {
      if (!native || typeof host.getGraphicsSettings !== 'function') return null;
      return host.getGraphicsSettings();
    },
    set(settings) {
      if (!native || typeof host.setGraphicsSettings !== 'function') return false;
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
        throw new TypeError('Graphics settings must be an object');
      }
      return !!host.setGraphicsSettings(settings);
    },
  });
  const mounts = Object.freeze({
    async list() {
      if (!native || typeof host.mounts?.list !== 'function') return [];
      return host.mounts.list();
    },
    async requestMount(mountId) {
      if (!native || typeof host.mounts?.requestMount !== 'function') {
        return { ok: false, authorized: false };
      }
      return host.mounts.requestMount(String(mountId));
    },
  });
  const telemetry = Object.freeze({
    getStats() {
      if (!native || typeof host.getStats !== 'function') return null;
      return host.getStats();
    },
  });
  return Object.freeze({
    isNative: native,
    version: native && host.version ? String(host.version) : null,
    capabilities: native && typeof host.getCapabilities === 'function'
      ? host.getCapabilities()
      : native ? host.capabilities ?? null : null,
    graphics,
    mounts,
    telemetry,
    getStats: telemetry.getStats,
  });
}

export default createClient;
