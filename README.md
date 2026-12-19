# <img src="https://casimir.graphics/icons/casimir_128x128.png" width="72" height="72" alt="Casimir icon"> Casimir

**Explicit Direct3D 12 RHI, DXR 1.1 Ray Tracing, Jolt Physics, DirectStorage 1.2 & Hardware Code-to-Video for the Web & AI Agents**

[![Latest release](https://img.shields.io/github/v/release/hjlld/casimir?display_name=tag)](https://github.com/hjlld/casimir/releases/latest)
[![Open SDK license](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-2f855a)](https://github.com/hjlld/casimir#license)
[![npm](https://img.shields.io/npm/v/@casimir-gpu/three?label=%40casimir-gpu%2Fthree)](https://www.npmjs.com/package/@casimir-gpu/three)
[![Windows x64](https://img.shields.io/badge/platform-Windows%20x64-0078d4)](https://downloads.casimir.graphics/latest/Casimir-win-x64-portable.zip)

[Website](https://casimir.graphics/) · [Live 39 Demos](https://casimir.graphics/demos) · [Docs](https://casimir.graphics/docs/) · [Download Latest Portable ZIP](https://downloads.casimir.graphics/latest/Casimir-win-x64-portable.zip) · [Security Architecture](https://casimir.graphics/security)

## Download Casimir Browser

**Windows 10/11 x64, Direct3D 12 and Shader Model 6.6.** Download the portable ZIP directly from the Cloudflare edge, or choose GitHub Releases for the tagged build and optional NVIDIA RTX provider pack.

- [Download `Casimir-win-x64-portable.zip`](https://downloads.casimir.graphics/latest/Casimir-win-x64-portable.zip)
- [GitHub Releases](https://github.com/hjlld/casimir/releases/latest)

| Component | Requirement |
| --- | --- |
| Operating system | Windows 10 or Windows 11, x64 |
| Graphics | Direct3D 12-capable GPU plan and driver with Shader Model 6.6 |
| Ray tracing | DXR 1.1 for BLAS/TLAS, ray-query and RTPSO passes |
| Upscaling | Cross-vendor FSR 3.1 included; optional `nvidia-streamline` pack adds DLSS, Ray Reconstruction and Reflex on NVIDIA RTX systems |
| Installation | Portable ZIP; no installer required |

1. Unzip the release into a writable directory.
2. Run `Casimir.exe`; first launch presents the anonymous telemetry choice before any telemetry can be sent.
3. Open the built-in demos, or connect an agent with `npx -y @casimir-gpu/mcp@0.20261219.1`.

The base portable package intentionally omits NVIDIA Streamline and NGX binaries. Install the optional provider under `providers/nvidia-streamline/` to enable it; the browser detects provider availability at runtime and reports absent vendor capabilities truthfully.

## Why Casimir Exists

Web engines normally mediate GPU work through a browser graphics API. Casimir exposes the Windows graphics stack directly to JavaScript and native C++ while keeping Chromium's Renderer and GPU process sandbox boundary.

- **Native SM 6.6 HLSL and bindless resources** compile to Direct3D 12 rather than being translated into WebGPU or replayed through WebGL 2.
- **DXR 1.1 acceleration structures and RTPSOs** drive shadows, reflections, ambient occlusion, ReSTIR DI/GI and path tracing against the same scene graph.
- **DirectStorage 1.2 with GDeflate** moves compressed assets through DMA without an intermediate CPU copy.
- **Native Jolt Physics** advances deterministic C++ simulation and synchronizes it with rendered objects.
- **Deterministic offline export** uses NVENC and Media Foundation to produce MP4 frames and synchronized audio with an explicit timestep.
- **A real Chromium host** retains site isolation and browser/GPU sandboxing; native access is brokered rather than exposed as an unrestricted renderer primitive.

## Open SDK Packages

| Package | Responsibility |
| --- | --- |
| [`@casimir-gpu/gpu`](https://www.npmjs.com/package/@casimir-gpu/gpu) | Native device, resources, command encoding, synchronization, DXR, DirectStorage, video and diagnostics |
| [`@casimir-gpu/three`](https://www.npmjs.com/package/@casimir-gpu/three) | Unified Three.js r187 scene model, `NativeRenderer`, render graph, HLSL TSL, RT passes, physics and Code2Video addons |
| [`@casimir-gpu/jolt-physics`](https://www.npmjs.com/package/@casimir-gpu/jolt-physics) | Direct native Jolt worlds, bodies, constraints, characters, contacts and queries |
| [`@casimir-gpu/sdk`](https://www.npmjs.com/package/@casimir-gpu/sdk) | Browser-safe host detection, graphics settings, mounts, telemetry controls, renderer binding and health |
| [`@casimir-gpu/mcp`](https://www.npmjs.com/package/@casimir-gpu/mcp) | MCP tools for live sessions, numeric capture, timing, scenes, diagnostics and Director workflows |

Install packages from the same release. Applications may import `@casimir-gpu/three` directly or replace the `three` package name without changing source imports:

```sh
npm install @casimir-gpu/three@0.20261219.1 @casimir-gpu/sdk@0.20261219.1
```

```json
{
  "dependencies": {
    "three": "npm:@casimir-gpu/three@0.20261219.1"
  }
}
```

Do not load the same scene classes through both package names in one page: the two module instances create incompatible scene-object identities.

## Native Renderer and DXR Shadow Pass

Run this ES module in Casimir Browser with a `<canvas>` element. The renderer requests its native Direct3D 12 device, inserts `DXRShadowPass` before composition, compiles the scene and presents one frame per animation tick. Ray tracing requires DXR 1.1 hardware.

```js
import {
  BoxGeometry, DirectionalLight, Mesh, MeshStandardMaterial,
  NativeRenderer, PerspectiveCamera, Scene,
} from '@casimir-gpu/three';
import { DXRShadowPass } from '@casimir-gpu/three/addons/passes/DXRShadowPass';

const canvas = document.querySelector('canvas');
const renderer = new NativeRenderer({ canvas, clearColor: 0x0b1220 });
const scene = new Scene();
const camera = new PerspectiveCamera(50, canvas.width / canvas.height, 0.1, 100);
camera.position.set(2.5, 2, 3.5); camera.lookAt(0, 0, 0);
const sun = new DirectionalLight(0xffe6c7, 4); sun.position.set(-3, 4, 2);
const cube = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0x4f8cff }));
scene.add(sun, sun.target, cube);
const shadows = new DXRShadowPass({ id: 'DXRShadow', mode: 'rtpso', lightIndex: 0, samplesPerPixel: 4 });
renderer.renderGraph.insertPassBefore('CompositePass', shadows);
await renderer.ready(scene);
function frame() { renderer.render(scene, camera); requestAnimationFrame(frame); }
frame();
```

Use `renderer.inspectRenderGraph()` for ordered pass state, resource roles and timing diagnostics. See the [Render Graph guide](https://casimir.graphics/docs/guides/render-graph-and-introspection/) and [ray-tracing guide](https://casimir.graphics/docs/guides/ray-tracing-and-global-illumination/) for graph dependencies, acceleration-structure flags and denoising pipelines.

## AI Agents and MCP

Start the stdio server from an MCP-compatible agent client:

```json
{
  "mcpServers": {
    "casimir": {
      "command": "npx",
      "args": ["-y", "@casimir-gpu/mcp@0.20261219.1"]
    }
  }
}
```

```sh
npx -y @casimir-gpu/mcp@0.20261219.1
```

The server connects to a running Casimir Browser session and exposes session discovery, graphics settings, numeric frame capture, timing, render-graph diagnostics, scene operations and Director controls. A transport response is not proof that a frame rendered: inspect frame counters, executed passes and device error diagnostics.

## Development and Verification

```sh
npm ci
npm test
npm run check:types
npm run release:preflight
```

The unit suite covers package exports, declarations, public copy, render-graph behavior, ray-tracing passes, physics, layout and SDK/MCP behavior. `check:types` checks package declarations and a real consumer compilation. `release:preflight` verifies publishable manifests, packed contents and version consistency without publishing.

## License

Casimir Open SDK packages are available under your choice of [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE). The `@casimir-gpu/three` package includes Three.js-derived code under its bundled MIT notices. Casimir Browser binaries additionally include third-party components; their notices are published in the [Third-Party Notices and Legal page](https://casimir.graphics/legal).
