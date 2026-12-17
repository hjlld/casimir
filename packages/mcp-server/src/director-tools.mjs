import { getCdpClient } from './cdp-client.mjs';
import { analyzeFrame } from './frame-metrics.mjs';

function response(value, isError = false) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], isError };
}

function argumentsFor(method, args) {
  switch (method) {
    case 'spawn_entity': return [args.entity ?? args.options ?? args];
    case 'attach_jolt_body': return [args.entityId, args.options ?? args.body ?? args];
    case 'set_anim_pose': return [args.entityId, args.options ?? args.pose ?? args];
    case 'set_look_at': return [args.entityId, args.target ?? null, args.options ?? {}];
    case 'add_audio_lipsync': {
      const spec = { ...(args.options ?? args) };
      if (args.wav) spec.wav = typeof args.wav === 'string'
        ? Array.from(Buffer.from(args.wav, 'base64')) : Array.from(args.wav);
      return [spec];
    }
    case 'set_camera_shot': return [args.options ?? args.spec ?? args];
    case 'render_offscreen': return [args.options ?? args];
    case 'get_telemetry': return [];
    case 'list_assets': return [];
    case 'query_anchors': return [args.options ?? args.filter ?? {}];
    default: return [];
  }
}

export function directorToolNames() {
  return ['list_assets', 'query_anchors', 'spawn_entity', 'attach_jolt_body',
    'set_anim_pose', 'set_look_at', 'add_audio_lipsync', 'set_camera_shot',
    'capture_preview', 'render_offscreen', 'get_telemetry'];
}

export async function invokeDirectorTool(name, args = {}, client = getCdpClient()) {
  if (!directorToolNames().includes(name)) throw new Error(`Unknown Director tool: ${name}`);
  if (name === 'capture_preview') {
    const raw = await client.evaluate(`async () => {
      const stage = globalThis.__casimirDirectorStage;
      if (!stage) throw new Error('DirectorStage global is unavailable');
      if (typeof stage.capturePreview === 'function') return stage.capturePreview();
      if (stage.renderer?.device?.dumpFrame) {
        const frame = stage.renderer.device.dumpFrame();
        return { width: frame.width, height: frame.height, channels: frame.channels || 4,
          pixels: Array.from(frame.pixels) };
      }
      throw new Error('DirectorStage has no numeric preview capture');
    }`, []);
    const metrics = analyzeFrame(raw);
    return response({ ok: metrics.nanCount === 0 && metrics.digest, ...metrics });
  }
  const callArgs = argumentsFor(name, args);
  const value = await client.evaluate(`async (method, values) => {
    const stage = globalThis.__casimirDirectorStage;
    if (!stage) throw new Error('DirectorStage global is unavailable');
    if (typeof stage[method] !== 'function') throw new Error('DirectorStage is missing ' + method);
    const output = await stage[method](...values);
    return { ok: true, result: JSON.parse(JSON.stringify(output ?? null)) };
  }`, [name, callArgs]);
  return response(value, value?.ok === false);
}

export function isDirectorTool(name) { return name.startsWith('casimir_director_'); }
