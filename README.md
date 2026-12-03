# Casimir Open-Source Ecosystem (`open_sdk`)

Dual-licensed under **MIT OR Apache-2.0**.

Casimir brings native DirectX 12 / Vulkan / Metal graphics — hardware DXR 1.1 multi-bounce Path Tracing, NVIDIA DLSS Ray Reconstruction, AMD FSR 3.1 Super Resolution & Frame Generation, Deterministic Code-to-Video (NVENC / LGPL FFmpeg), and DirectStorage 1.2 streaming — to the Web platform.

## Packages

| Package | Description |
| :--- | :--- |
| `@casimir-gpu/sdk` | TypeScript/JS SDK wrapping `window.casimir` with zero-error graceful fallback in standard browsers. |
| `@casimir-gpu/adapters` | Zero-invasive adapters for **Three.js**, **Babylon.js**, and **PlayCanvas** syncing cameras, PBR materials, lights, and instanced geometry into Casimir Track 2. |
| `@casimir-gpu/mcp` | Model Context Protocol (MCP) server (Stdio + Streamable-HTTP) connecting AI Agents directly to Casimir via `\\.\pipe\casimir_control_v1`. |
| `packages/asset-plugin-abi` | Pure C ABI (`casimir_asset_plugin_abi.h`) for community local-only game/archive importers. |
| `skills/casimir/SKILL.md` | Agent Skill guiding visual-feedback 3D authoring and deterministic Code-to-Video rendering. |

## Quick Start (MCP Server)

```bash
# Stdio MCP transport (Claude Code, Cursor, Antigravity, Windsurf, etc.)
node packages/mcp-server/bin/casimir-mcp.mjs

# Streamable-HTTP transport
node packages/mcp-server/bin/casimir-mcp.mjs --http --port=3190
```
