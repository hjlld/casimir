import { getCdpClient } from './cdp-client.mjs';
import { captureNumericFrame } from './numeric-capture.mjs';
import { DIRECTOR_TOOL_NAMES } from './tool-schemas.mjs';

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
  return [...DIRECTOR_TOOL_NAMES];
}

export function normalizeDirectorToolName(name) {
  const value = String(name || '');
  return value.startsWith('casimir_director_')
    ? value.slice('casimir_director_'.length) : value;
}

const DIRECTOR_METHODS = Object.freeze({
  list_assets: 'listAssets', query_anchors: 'queryAnchors',
  spawn_entity: 'spawnEntity', attach_jolt_body: 'attachJoltBody',
  set_anim_pose: 'setAnimPose', set_look_at: 'setLookAt',
  add_audio_lipsync: 'addAudioLipsync', set_camera_shot: 'setCameraShot',
  render_offscreen: 'renderOffscreen', get_telemetry: 'getTelemetry',
});

export async function invokeDirectorTool(name, args = {}, client = getCdpClient()) {
  const method = normalizeDirectorToolName(name);
  if (!DIRECTOR_TOOL_NAMES.includes(method)) throw new Error(`Unknown Director tool: ${name}`);
  if (method === 'capture_preview') {
    const available = await client.evaluate(
      '() => Boolean(globalThis.__casimirDirectorStage)',
    );
    if (!available) throw new Error('DirectorStage global is unavailable');
    const capture = await captureNumericFrame(client, args);
    return response(capture, capture.ok === false);
  }
  const callArgs = argumentsFor(method, args);
  const apiMethod = DIRECTOR_METHODS[method];
  const value = await client.evaluate(`async (method, values) => {
    const stage = globalThis.__casimirDirectorStage;
    if (!stage) throw new Error('DirectorStage global is unavailable');
    if (typeof stage[method] !== 'function') throw new Error('DirectorStage is missing ' + method);
    const output = await stage[method](...values);
    return { ok: true, result: JSON.parse(JSON.stringify(output ?? null)) };
  }`, [apiMethod, callArgs]);
  return response(value, value?.ok === false);
}

export function isDirectorTool(name) {
  const value = String(name || '');
  return DIRECTOR_TOOL_NAMES.includes(value) ||
    (value.startsWith('casimir_director_') &&
      DIRECTOR_TOOL_NAMES.includes(normalizeDirectorToolName(value)));
}
