# @casimir-gpu/mcp

`@casimir-gpu/mcp` is a Model Context Protocol server for inspecting,
authoring, capturing, and rendering Casimir graphics scenes. It lets an AI
agent discover scene assets, place objects, animate characters, capture the
active page, and start deterministic video exports.

The server uses Node.js built-in modules for JSON-RPC, HTTP, Named Pipe, and
Chrome DevTools Protocol communication.

Dual-licensed under MIT OR Apache-2.0.

## Features

- MCP `2024-11-05` support over stdio or Streamable HTTP.
- Legacy GPU diagnostics, frame capture, scene navigation, and video tools.
- Semantic tools for entities, anchors, animation, physics, gaze, audio, and
  cameras.
- Native-window preview images from the current active tab.
- Optional same-capture runtime health, console, Jolt, and host diagnostics.
- PNG pixel-activity checks before preview images are returned.
- Deterministic director export and merged runtime telemetry.
- Structured errors that do not terminate the server.

## Install

```sh
npm install @casimir-gpu/mcp@alpha
```

Start the stdio server:

```sh
npx casimir-mcp
```

Start the HTTP server:

```sh
npx casimir-mcp --http --port=3190
```

The HTTP endpoint is `http://127.0.0.1:3190/mcp`.

## Quick Start

Start Casimir with remote debugging enabled:

```text
Casimir.exe --remote-debugging-port=19222
```

Use an MCP client to initialize the server, then open a page:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "casimir_open_scene",
    "arguments": {
      "url": "http://localhost:5173"
    }
  }
}
```

Capture the active page:

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "capture_preview",
    "arguments": {
      "maxWidth": 1280,
      "maxHeight": 720,
      "waitMs": 250,
      "includeTelemetry": true
    }
  }
}
```

The result contains an `image/png` content block and JSON metadata. For an
ordinary page, the metadata includes `mode: "active-tab"` and the captured
page URL. The server captures the current tab directly and does not navigate it
to the director stage. With `includeTelemetry: true`, the metadata also includes
`getRuntimeHealth()`, console and Jolt diagnostics, and a native host summary.

## Director Workflow

Use these tools to create a scene without hand-authoring every matrix:

1. `list_assets` to discover assets.
2. `query_anchors` to find grounded placement.
3. `spawn_entity` and `attach_jolt_body`.
4. `set_anim_pose`, `set_look_at`, and `set_camera_shot`.
5. `capture_preview` to inspect the frame.
6. `render_offscreen` to create the final video.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `CASIMIR_CDP_URL` | `http://127.0.0.1:19222` | Page inspection endpoint |
| `CASIMIR_PIPE_PATH` | `\\.\pipe\casimir_control_v1` | Casimir control channel |
| `CASIMIR_DIRECTOR_URL` | `casimir://examples/27_three_director_stage.html` | Director page used by director-only tools |

`capture_preview` always starts with the current visible page. If that page
exposes `window.__casimirDirector`, the tool follows the director workflow and
advances a deterministic frame. Otherwise it waits for optional renderer
warmup and captures the page without navigation.

## Browser and Runtime Compatibility

The MCP server requires a running Casimir desktop runtime for live scene
inspection and capture. Its imports and MCP protocol handling remain safe
without a renderer, and tool failures return structured error content.

In Casimir, native D3D12 and DXR features can be used when the host reports
support. Standard browser pages can still be opened and captured, but native
director tools require their corresponding APIs.

Website and Documentation: https://casimir.graphics
