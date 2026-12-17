globalThis.__casimirOpenSdkActive = true;

import { GRAPHICS_SETTINGS_KEYS } from './src/graphics-settings.mjs';
import {
  getRuntimeHealth as readRuntimeHealth,
  publishRuntimeHealth as writeRuntimeHealth,
} from './src/runtime-health.mjs';

function hostObject() {
  return globalThis.casimir && (
    globalThis.casimir.isNative === true ||
    globalThis.casimir.gpu?.isNative === true
  ) ? globalThis.casimir : null;
}

export function isCasimirRuntime() {
  return hostObject() !== null;
}

export { GRAPHICS_SETTINGS_KEYS };

export function publishRuntimeHealth(input = {}) {
  return writeRuntimeHealth(input, hostObject());
}

export function getRuntimeHealth() {
  return readRuntimeHealth(hostObject());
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
  const client = Object.freeze({
    isNative: native,
    version: native && host.version ? String(host.version) : null,
    capabilities: native && typeof host.getCapabilities === 'function'
      ? host.getCapabilities()
      : native ? host.capabilities ?? null : null,
    graphics,
    mounts,
    telemetry,
    getStats: telemetry.getStats,
    bindRenderer(renderer) {
      if (!renderer || typeof renderer.inspectRenderGraph !== 'function') {
        throw new TypeError('bindRenderer requires a renderer with inspectRenderGraph()');
      }
      publishRuntimeHealth({ renderer });
      return client;
    },
  });
  return client;
}

export default createClient;
