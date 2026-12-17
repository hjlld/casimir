# Casimir SDK

Casimir SDK `0.2.0` exposes native graphics, physics, rendering, and diagnostic tools in Casimir Browser. The published `@casimir-gpu/*` packages use ECMAScript modules and ship TypeScript declarations for every supported entry point.

Windows hardware with Direct3D 12 and Shader Model 6.6 is the current native target. Ray tracing requires DXR 1.1. Vendor reconstruction, hardware encoding, and video decoding also depend on the selected adapter. Unsupported capabilities are reported explicitly.

## Packages

| Package | Public responsibility |
| --- | --- |
| `@casimir-gpu/gpu` | Native device, resources, command encoding, synchronization, ray tracing, DirectStorage, video, and diagnostics |
| `@casimir-gpu/jolt-physics` | Native Jolt worlds, shapes, bodies, constraints, characters, contacts, and queries |
| `@casimir-gpu/three` | Scene graph, cameras, geometry, materials, `NativeRenderer`, render graphs, and addon passes |
| `@casimir-gpu/sdk` | Host detection, graphics settings, mounts, telemetry, renderer binding, and health |
| `@casimir-gpu/mcp` | JSON-RPC tools for sessions, capture, timing, scenes, and Director workflows |

Only `@casimir-gpu/sdk` communicates with the Casimir Browser host bridge. GPU, physics, and rendering packages use their public package APIs.

## Install and map Three.js

Install packages from the same release:

```sh
npm install @casimir-gpu/three@0.2.0 @casimir-gpu/sdk@0.2.0
```

An application can import `@casimir-gpu/three` directly. To retain a `three` import name, use one package alias in the package manager or bundler:

```json
{
  "dependencies": {
    "three": "npm:@casimir-gpu/three@0.2.0"
  }
}
```

Do not map the same scene classes through both names in one page. Two package instances can create incompatible vector and node identities.

Browser import maps can point `three` at `index.mjs`, but dependencies such as `@casimir-gpu/gpu` and `@casimir-gpu/jolt-physics` must also have explicit map entries. Bundler resolution is simpler for deployed applications.

## Native rendering

Create a scene, camera, geometry, and material, then construct `NativeRenderer`. Await `renderer.ready(scene)` to compile shaders, create native resources, and prepare pipelines. Call `renderer.render(scene, camera, deltaSeconds)` from the frame loop after updating scene state.

`HLSLMaterial` uses Shader Model 6.6 sources. Native shader reflection supplies constant-buffer offsets and resource ranges. `CBufferPacker` writes values using that reflected layout. `GLSLCompat` is available for supported existing shader chunks; it translates through the native compiler and preserves structured diagnostics.

Passes declare inputs, outputs, dependencies, queue choice, and recording callbacks. A pass that consumes another pass's texture has an explicit graph edge. Transient resources have bounded lifetimes and may alias storage after their last consumer. A disabled pass remains visible with its state rather than disappearing from diagnostics.

Call `renderer.inspectRenderGraph()` after execution. The schema `2.0.0` snapshot reports order, execution state, queue assignment, resource roles, device errors, and GPU timing. An unavailable timer is `null`, not a zero duration.

## Physics

Use `@casimir-gpu/jolt-physics` directly for native simulation, queries, constraints, contacts, and character controllers. `PhysicsWorld` in the Three addons synchronizes native bodies with scene objects. `JoltWorld` exposes the direct interface when an application owns transform storage or needs lower-level control.

Advance simulation with a fixed timestep and copy results to rendered objects in a defined order. Native character movement resolves collision and slope constraints before returning a position and ground state. Do not integrate the same character a second time in JavaScript.

## SDK client

`createClient()` returns a frozen client with host capabilities, graphics settings, mounts, telemetry, and renderer binding. `client.graphics.set(patch)` sends validated settings through the Casimir Browser host bridge. The declarations use literal unions for presets, quality tiers, upscalers, denoisers, and graphics modes.

Binding a renderer publishes its inspection data in runtime health. The graph snapshot and settings remain accessible to browser diagnostics and MCP tools. Creating a client in a standard browser remains safe; `client.isNative` reports whether native host operations are available.

## Director, recording, and automation

`DirectorStage` owns camera shots and staged scene changes for deterministic timelines. `OfflineExporter` records native render targets at explicit frame times and can mux audio. Recording uses a fixed `dt = 1 / fps`, restores renderer and camera state on every exit path, and reports encoder or output authorization failures.

MCP tools expose sessions, graphics settings, numeric capture, graph diagnostics, and Director operations. A transport response is not proof of a rendered frame. Inspect the tool result, device error sequence, executed passes, and frame counters.

## Development checks

Run the repository checks from this directory:

```sh
npm run check:types
npm test
npm run docs:export
```

The type check verifies package declarations. Unit tests cover declaration documentation, package exports, public copy, layout, physics, rendering, and behavior. Use `npm pack --dry-run` in each publishable package to confirm that its runtime modules and declarations are included.

Hardware acceptance is numeric and byte-based. Check frame statistics, decoded pixels, image digests, container structure, device error sequences, process cleanup, and deployed binary hashes. Reports belong in `C:\cu_x\captures`, outside the SDK repository.
