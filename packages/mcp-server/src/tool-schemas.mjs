const object = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: true });
const string = { type: 'string' };
const number = { type: 'number' };
const bool = { type: 'boolean' };

export const TOOLS = Object.freeze([
  { name: 'casimir_open_scene', description: 'Open an OpenSDK v2 page in the owned Casimir CDP target.', inputSchema: object({ url: string }, ['url']) },
  { name: 'casimir_capture_frame', description: 'Capture and numerically analyze a frame.', inputSchema: object({ mode: { enum: ['frame', 'preview'] }, uri: string }) },
  { name: 'casimir_get_diagnostics', description: 'Read inspectRenderGraph() and runtime health.', inputSchema: object() },
  { name: 'casimir_set_graphics', description: 'Apply Casimir graphics settings.', inputSchema: object({ patch: { type: 'object' } }, ['patch']) },
  { name: 'casimir_list_mounted_assets', description: 'List host-authorized mounted assets.', inputSchema: object({ mountId: string }) },
  { name: 'casimir_render_video', description: 'Drive the v2 OfflineExporter.', inputSchema: object({ codec: string, width: number, height: number, fps: number, frames: number }) },
  ...['list_assets', 'query_anchors', 'spawn_entity', 'attach_jolt_body', 'set_anim_pose',
    'set_look_at', 'add_audio_lipsync', 'set_camera_shot', 'capture_preview',
    'render_offscreen', 'get_telemetry'].map((name) => ({
    name: `casimir_director_${name}`, description: `Invoke DirectorStage.${name}().`,
    inputSchema: object({ entityId: string, target: { type: 'array', items: number }, options: { type: 'object' }, wav: { type: 'string' }, uri: string }),
  })),
  { name: 'casimir_get_runtime_health', description: 'Return the runtime health document.', inputSchema: object() },
]);
