# `@casimir-gpu/mcp`

Zero-dependency MCP `2024-11-05` server for Casimir. It uses Node.js built-in
modules for Stdio JSON-RPC, Streamable HTTP, Named Pipe RPC, and CDP WebSocket
communication.

## Start

Stdio is the default transport:

```powershell
node packages/mcp-server/bin/casimir-mcp.mjs
```

Streamable HTTP:

```powershell
node packages/mcp-server/bin/casimir-mcp.mjs --http --port=3190
```

The HTTP endpoint is `http://127.0.0.1:3190/mcp`; `GET /health` reports that
the server is alive.

For director tools, start Casimir with remote debugging enabled, then open or
allow the MCP server to open the director stage:

```text
Casimir.exe --remote-debugging-port=19222
```

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `CASIMIR_CDP_URL` | `http://127.0.0.1:19222` | Chrome DevTools Protocol endpoint used by the director bridge |
| `CASIMIR_PIPE_PATH` | `\\.\pipe\casimir_control_v1` | Casimir Named Pipe control endpoint |
| `CASIMIR_DIRECTOR_URL` | `casimir://examples/27_three_director_stage.html` | Director page to discover or open |

The bridge first probes open pages for
`window.__casimirDirectorReady === true`. If none is ready, it navigates to the
configured director URL with a blank agent-owned preview scene. The MCP server
closes its WebSocket when stdin reaches EOF.

## Legacy tools

- `casimir_open_scene`
- `casimir_capture_frame`
- `casimir_get_diagnostics`
- `casimir_set_graphics`
- `casimir_list_mounted_assets`
- `casimir_render_video`

These retain the original GPU, diagnostics, mount, and Code-to-Video behavior.

## Director tools

| Tool | Contract |
| --- | --- |
| `list_assets` | Lists semantic assets, bounds, and capabilities; optionally includes authorized mounts. |
| `query_anchors` | Filters named anchors by tag, kind, proximity, and limit. Results include exact world placement and `surfaceY`. |
| `spawn_entity` | Spawns an asset by `assetId`, optionally grounded through `anchorId`. |
| `attach_jolt_body` | Adds a dynamic, static, or kinematic Jolt body with box, sphere, or capsule collision. |
| `set_anim_pose` | Sets idle, walk, wave, talk, or sit actions, expression, speed, and an optional walk target. |
| `set_look_at` | Aims character gaze at the camera, an entity, or a world point. |
| `add_audio_lipsync` | Adds an authorized WAV or MP3 track and preloads WAV visemes for a target character. |
| `set_camera_shot` | Selects wide, medium, closeup, over-shoulder, orbit, or dolly camera language. |
| `capture_preview` | Advances one deterministic frame and returns a PNG `image` content block plus JSON metadata. |
| `render_offscreen` | Runs the fixed-step, zero-copy Media Foundation director export. |
| `get_telemetry` | Merges director telemetry with Casimir host status. |

`capture_preview` requests a viewport no larger than 1280×720, hides the
inspection HUD, renders the current camera, and captures the GPU window through
the Casimir Named Pipe. Oversized images are downsampled by the built-in PNG
or BMP path without image-library dependencies. The bridge never changes the
native viewport with device emulation; it waits for pipeline warmup and six real
renderer frames first. Flat images are rejected using luminance variance,
non-black coverage, and quantized color-diversity checks before `image/png`
base64 data is returned to the client.

All tool failures return:

```json
{
  "isError": true,
  "content": [
    {
      "type": "text",
      "text": "{\"error\":\"...\",\"tool\":\"...\",\"hint\":\"...\"}"
    }
  ]
}
```

Tool errors do not terminate the MCP server.
