---
name: casimir-sdk
description: Build and diagnose Casimir Browser applications with Casimir SDK 0.2.0 native rendering, physics, recording, SDK, and MCP tools.
---

# Casimir SDK

## Inspect the host boundary

Use `createClient()` from `@casimir-gpu/sdk` to read host capabilities and create one renderer binding. The client is safe in a standard browser. Check `client.isNative` and version before constructing native resources.

Use `@casimir-gpu/gpu` for devices, resources, encoders, synchronization, ray tracing, and video. Use `@casimir-gpu/jolt-physics` for simulation. Scene authoring and graph passes live in `@casimir-gpu/three`. MCP automation is in `@casimir-gpu/mcp`.

Do not add host-global reads to rendering, GPU, or physics packages. Those packages consume public device APIs and package state.

## Establish a native frame

1. Create a scene, camera, geometry, material, and `NativeRenderer`.
2. Await `renderer.ready(scene)` and handle compilation or resource failures.
3. Render only after the application has chosen the native path.
4. Confirm device error sequence remains zero and submitted frames advance.
5. Bind the renderer with `client.bindRenderer(renderer)`.
6. Inspect the graph after execution and compare pass execution with the requested configuration.

Do not classify a CPU canvas, skipped native pass, empty capture, or fabricated timing as a complete native path. Report unsupported hardware and absent features.

## Author shaders

Write new Shader Model 6.6 code in HLSL through material, compute, and ray-tracing APIs. Compile through the native shader service and read DXC diagnostics and reflection. Pack constant values with the reflected layout.

Use `GLSLCompat` for supported existing shader chunks. It enforces source limits, loop limits, and extension policy before native translation. Preserve rejection diagnostics. Do not report a rejected translation as a usable material.

## Compose and inspect a graph

Passes declare inputs, outputs, dependencies, queue type, and callbacks. Keep identifiers stable for diagnostics. A graphics pass that consumes async compute output must wait for the relevant timeline value. Declare transient resources so lifetimes can be bounded.

Inspect these facts after a frame:

- the pass is present, enabled, and executed;
- inputs and outputs resolved to their producers;
- graphics, asynchronous compute, and transfer work use the intended queue;
- GPU time is numeric or explicitly unavailable;
- device error sequence did not increase;
- requested vendor features report their actual availability.

Read schema `2.0.0` inspection data through the public renderer method. Do not infer execution from a pass object's existence.

## Coordinate physics

Choose `JoltWorld` for direct native simulation or `PhysicsWorld` for scene-object synchronization. Keep every body under one controller. Use a fixed update order for gameplay intent, simulation, transform synchronization, and rendering.

Move a character through its native capsule controller. Use the collision-resolved result for rendering and animation. Do not integrate the same movement in JavaScript after requesting the native move.

Track contact queue capacity. Compare delivered and dropped records before concluding that a collision did not occur. Destroy constraints before the bodies they reference and never reuse a handle after its owner is destroyed.

## Record deterministic media

Construct `OfflineExporter` with renderer, scene, camera, and a typed options object. Select a supported codec and authorized output target. Advance animation and physics on the export timeline rather than the page clock.

Use `start`, `renderRange`, and `finish` or the complete range method exposed by the installed declaration. Always dispose the exporter. Check completed frames, encoder results, audio duration, and restored camera state.

Do not retry from a late frame after a partial failure without resetting animation, physics, and temporal history.

## Direct shots

`DirectorStage` owns shot cameras and staged object changes. Evaluate a shot at an exact timestamp. Do not let interactive controls modify its camera during recording.

A camera cut invalidates more than projection state. Reset path accumulation, reservoir history, temporal antialiasing, and reconstruction history according to the passes in the graph.

## Automate through MCP

Start the MCP package as a stdio server and give it a browser endpoint owned by the operation. Validate tool arguments at the server boundary. Capture tools return structured numeric data. Inspect the result and renderer state.

Every browser, server, and transport created for a task has an owner. Terminate those owned processes in both success and failure paths. Verify that the owned process count is zero before reporting completion.

## Verify with evidence

Use numeric and byte-level checks:

- luminance, color components, non-black coverage, and non-finite sample counts;
- distinct frame digests when pixels must change;
- decoded frame dimensions and counts;
- container atoms and audio track presence;
- encoder completed and dropped counts;
- device error sequence, frame counter, and graph execution state;
- deployed binary hash before launching hardware checks;
- zero remaining processes after cleanup.

When the same fix has failed twice for one cause, stop broadening it. Record confirmed facts, unknowns, and the smallest discriminating diagnostic. Fix the product behavior before changing acceptance thresholds.

## Release checks

Run `npm run check:types`, `npm test`, `npm run docs:export`, and package dry-run checks. Confirm declarations, modules, and export maps agree. Keep source files below 500 effective code lines, commit only repository work, and write reports under `C:\cu_x\captures`.
