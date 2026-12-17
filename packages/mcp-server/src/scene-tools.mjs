import { getCdpClient } from './cdp-client.mjs';
import { analyzeFrame, captureInPageExpression } from './frame-metrics.mjs';

function result(value, isError = false) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], isError };
}

export async function openScene(args, client = getCdpClient()) {
  await client.navigate(args.url);
  const state = await client.evaluate(`() => ({
    url: location.href,
    ready: globalThis.__sampleState?.ready !== false,
    hasRenderer: !!(globalThis.__sampleState?.renderer || globalThis.__casimirRenderer)
  })`);
  return result(state, state.ready === false);
}

export async function captureFrame(args = {}, client = getCdpClient()) {
  const expression = captureInPageExpression();
  const raw = await client.evaluate(expression, [args]);
  const metrics = analyzeFrame(raw);
  return result({ ...metrics, file: raw.file ?? null, metadata: raw.metadata ?? null });
}

export async function getDiagnostics(args = {}, client = getCdpClient()) {
  const diagnostics = await client.evaluate(`async (options) => {
    const state = globalThis.__sampleState || {};
    const renderer = state.renderer || globalThis.__casimirRenderer;
    const inspect = state.inspectRenderGraph || (renderer?.inspectRenderGraph ? () => renderer.inspectRenderGraph() : null);
    const health = globalThis.casimir?.getRuntimeHealth?.() || globalThis.__casimirRuntimeHealth || null;
    return {
      inspectRenderGraph: inspect ? inspect() : null,
      runtimeHealth: await health,
      adapter: renderer?.device?.getAdapterInfo?.() || globalThis.__casimirDevice?.getAdapterInfo?.() || null,
      lastError: renderer?.device?.getLastError?.() || globalThis.__casimirDevice?.getLastError?.() || null,
    };
  }`, [args]);
  return result(diagnostics);
}

export async function setGraphics(args, client = getCdpClient()) {
  const response = await client.evaluate(`async (patch) => {
    if (typeof globalThis.casimir?.setGraphicsSettings !== 'function') {
      throw new Error('Casimir host graphics bridge is unavailable');
    }
    return { ok: !!(await globalThis.casimir.setGraphicsSettings(patch)), patch };
  }`, [args.patch ?? {}]);
  return result(response, response.ok === false);
}

export async function listMountedAssets(args = {}, client = getCdpClient()) {
  const assets = await client.evaluate(`async (mountId) => {
    const mounts = globalThis.casimir?.mounts;
    if (!mounts) throw new Error('Casimir host mount bridge is unavailable');
    if (mountId && typeof mounts.list === 'function') return mounts.list(String(mountId));
    if (typeof mounts.listAssets === 'function') return mounts.listAssets(mountId || undefined);
    return typeof mounts.list === 'function' ? mounts.list() : [];
  }`, [args.mountId ?? '']);
  return result({ assets });
}

export async function renderVideo(args = {}, client = getCdpClient()) {
  const exported = await client.evaluate(`async (options) => {
    const state = globalThis.__sampleState || {};
    if (typeof state.renderVideo === 'function') return state.renderVideo(options);
    if (state.exporter?.renderRange) return state.exporter.renderRange(options);
    if (globalThis.__casimirDirectorStage?.renderOffscreen) {
      return globalThis.__casimirDirectorStage.renderOffscreen(options);
    }
    throw new Error('No v2 OfflineExporter is exposed by the page');
  }`, [args]);
  return result(exported, exported?.ok === false);
}

export const SCENE_TOOL_HANDLERS = Object.freeze({
  casimir_open_scene: openScene,
  casimir_capture_frame: captureFrame,
  casimir_get_diagnostics: getDiagnostics,
  casimir_set_graphics: setGraphics,
  casimir_list_mounted_assets: listMountedAssets,
  casimir_render_video: renderVideo,
});
