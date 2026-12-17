const object = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: true });
const string = { type: 'string' };
const number = { type: 'number' };
const bool = { type: 'boolean' };

/**
 * Normalized Director tool names.
 * @type {ReadonlyArray<string>}
 */
export const DIRECTOR_TOOL_NAMES = Object.freeze([
  'list_assets', 'query_anchors', 'spawn_entity', 'attach_jolt_body',
  'set_anim_pose', 'set_look_at', 'add_audio_lipsync', 'set_camera_shot',
  'capture_preview', 'render_offscreen', 'get_telemetry',
]);

const directorSchema = object({
  entityId: string, target: { type: 'array', items: number },
  options: { type: 'object' }, wav: { type: 'string' }, uri: string,
});
const directorSchemas = DIRECTOR_TOOL_NAMES.flatMap((name) => [
  { name, description: `Invoke DirectorStage.${name}().`, inputSchema: directorSchema },
  { name: `casimir_director_${name}`,
    description: `Alias for the Casimir SDK Director tool ${name}.`,
    inputSchema: directorSchema },
]);

/**
 * MCP tool schemas advertised by the server.
 * @type {ReadonlyArray<Record<string, number | string | boolean | null>>}
 */
export const TOOLS = Object.freeze([
  { name: 'casimir_open_scene', description: 'Open a Casimir application page in the owned CDP target.', inputSchema: object({ url: string }, ['url']) },
  { name: 'casimir_capture_frame', description: 'Capture and numerically analyze a frame.', inputSchema: object({ mode: { enum: ['frame', 'preview'] }, uri: string }) },
  { name: 'casimir_get_diagnostics', description: 'Read inspectRenderGraph() and runtime health.', inputSchema: object() },
  { name: 'casimir_set_graphics', description: 'Apply Casimir graphics settings.', inputSchema: object({ patch: { type: 'object' } }, ['patch']) },
  { name: 'casimir_list_mounted_assets', description: 'List host-authorized mounted assets.', inputSchema: object({ mountId: string }) },
  { name: 'casimir_render_video', description: 'Drive the Casimir SDK OfflineExporter.', inputSchema: object({ codec: string, width: number, height: number, fps: number, frames: number }) },
  ...directorSchemas,
  { name: 'casimir_get_runtime_health', description: 'Return the runtime health document.', inputSchema: object() },
]);
