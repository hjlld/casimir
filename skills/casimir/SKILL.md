---
name: casimir-opensdk-v2
description: Build and debug browser applications with Casimir OpenSDK v2 native D3D12 rendering, physics, director, export, SDK, MCP, and PIX tools.
---

# Casimir OpenSDK v2

## Start with the runtime boundary

Use `@casimir-gpu/gpu` for native resources and recording, `@casimir-gpu/jolt-physics` for Layer-1 physics, `@casimir-gpu/three` for scene APIs and passes, and Layers 3 (`@casimir-gpu/sdk`, `@casimir-gpu/mcp`) for host integration. Never add host-global reads to `packages/three`.

Map `three` to `@casimir-gpu/three` in a bundler, or use a browser import map. Load addons by public files, such as `addons/director/DirectorStage`.

## Establish a healthy native frame

1. Create `NativeRenderer`, scene, camera, lights, and mesh.
2. Call `await renderer.ready(scene)` before `renderer.render(...)`.
3. Confirm `device.isNative`, `device.getLastError().seq === 0`, and an advancing `framesExecuted`.
4. Bind the renderer with `createClient().bindRenderer(renderer)`.
5. Read `renderer.inspectRenderGraph()` and require schema `2.0.0`, positive render and display sizes, active descriptors, and executed passes.

Never call a CPU canvas, software rasterizer, or mocked timing a fallback. Report unsupported hardware.

## Choose the right shader path

Write new shaders in HLSL SM 6.6 using `HLSLMaterial`, `ComputePass`, and ray-tracing passes. Reflection owns cbuffer offsets and resource bindings.

Use `GLSLCompat` only for existing GLSL/WGSL. Its defaults reject unsafe extensions, clamp bounds, limit source to 262144 bytes and loop depth to 32, and wait for native compile completion. `createMaterial` must produce a native HLSL material. Preserve structured rejection diagnostics.

## Compose RenderGraph

Insert atomic passes before `CompositePass`. Keep IDs stable. Declare dependencies, inputs, outputs, kind, async execution, and transient textures. Inspect `executed`, `gpuTimeMs`, `skippedReason`, `degradedReason`, fence values, and the ordered pass list.

Order hybrid lighting as G-buffer, shadow/reflection/AO or ReSTIR/path tracing, denoise/takeover, upscale/post, composite. Do not claim a pass ran because it is registered; check `executed` and timing/error evidence.

## Control scenes

`DirectorStage` uses real Three classes and physics. Spawn a character or prop, optionally attach a Jolt body, set animation/gaze/lipsync, choose a camera shot, and step deterministically. Use `getTelemetry()` and `computeStateHash()` for state evidence. Accept WAV bytes or an authorized URI for lipsync.

For scripts over CDP, call `casimir_director_*` tools. They invoke public stage methods. Do not reach into `renderer._frameTarget` or private cache fields from application code.

## Export deterministic media

Use `OfflineExporter(renderer, scene, camera, options)`. Select `h264`, `hevc`, or `hevc-10bit`; give an authorized `casimir-asset://captures/...` or mounted asset URI. Audio uses `audioTracks` or the native `addRecorderAudioTrack` path.

Warmup and capture at `dt = 1 / fps`. The exporter calls `renderer.getRecordTarget()` so NVENC consumes the post-processed native texture without CPU readback. It restores renderer dimensions, pixel ratio, render scale, camera aspect, and projection matrix on every exit path.

Use `AudioLipsync` for deterministic WAV envelopes and `OfflineExportUi` only when an overlay or page animation pause is wanted.

## Drive physics

Construct native `PhysicsWorld`. Extract collision shapes from real Three objects, add rigid bodies or constraints, issue raycasts, and create a `CharacterVirtual` with `createCharacter`. Advance both rendering and physics with a fixed step. Verify bodies, contacts, ray hits, and native capability flags.

## Automate with MCP

Start `@casimir-gpu/mcp` over stdio and point it at the owned browser CDP port. Use scene tools for pages, settings, mounts, diagnostics, numeric captures, and export. Use Director tools for scene operations and previews.

`casimir_capture_frame` and `casimir_director_capture_preview` return numeric luminance/RGB statistics, NaN count, and a digest. Diagnostics join `inspectRenderGraph()` with runtime health. A tool transport success is not a render success; inspect `isError`, error sequence, and frame advancement.

Use `casimir-pix-mcp` to detect PIX, capture `.wpix`, query timing SQLite, and classify modular pass names. Do not require one rigid legacy pass list.

## Verify without guessing

Use numeric assertions:

- luminance and RGB means, peaks, non-black coverage, NaN/Infinity counts;
- distinct SHA-256 frame digests;
- ISO BMFF `ftyp`, `moov`, `mdat`, and audio `trak` boxes;
- hardware decode/readback pixels and frame counts;
- NVENC zero-copy and CPU-readback flags, encoded/dropped counts;
- adapter frames executed and device error sequence;
- graph pass execution and timing metadata;
- binary SHA-256 parity before browser launch;
- zero owned browser processes after cleanup.

When a fix fails twice for the same root cause, stop extending the attempt. Record confirmed facts, unknowns, the current artifact, and the smallest discriminating diagnostic. Do not tune metrics or weaken assertions to get green.

## Release checks

Run `npm run check:types`, `npm test`, the PIX self-test, packed-tarball import audits, and the repository line-count scan. Every `.mjs` stays below 500 lines. Package files must not import outside their tarball, leak captures, or include tests. Build Casimir only through the ACL build client, verify deployed binary hashes, run hardware gates, then commit and push without creating a release tag before audit sign-off.
