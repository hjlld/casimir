# Casimir OpenSDK v2

Casimir OpenSDK is a four-layer, native D3D12 graphics stack for browser applications. Version 0.2.0 targets D3D12 Ultimate hardware for rendering, compute, ray tracing, vendor upscalers, video, and native Jolt physics. Unsupported hardware is reported explicitly; packages do not substitute CPU renders or fake device data.

## Architecture

1. **Layer 0 — `@casimir-gpu/gpu`**: native device, resources, command encoders, callbacks, descriptors, shaders, timelines, video, and hardware recording.
2. **Layer 1 — `@casimir-gpu/jolt-physics`**: deterministic native physics worlds, rigid bodies, constraints, queries, and character controllers.
3. **Layer 2 — `@casimir-gpu/three`**: the browser-safe Three-compatible scene API, `NativeRenderer`, `RenderGraph`, HLSL materials, payload and ray-tracing passes, vendor modules, and addons.
4. **Layer 3 — `@casimir-gpu/sdk` and `@casimir-gpu/mcp`**: host settings, runtime-health publication, renderer binding, CDP automation, and PIX analysis.

Only Layer 3 may access host-integration objects. Layer 0–2 packages, including every module under `packages/three`, use public package APIs.

## Browser setup

Use an import map in a local HTML page:

```html
<script type="importmap">
{
  "imports": {
    "@casimir-gpu/gpu": "/open_sdk/packages/gpu/index.mjs",
    "@casimir-gpu/gpu/": "/open_sdk/packages/gpu/",
    "@casimir-gpu/jolt-physics": "/open_sdk/packages/jolt-physics/index.mjs",
    "@casimir-gpu/three": "/open_sdk/packages/three/index.mjs",
    "@casimir-gpu/three/": "/open_sdk/packages/three/",
    "@casimir-gpu/sdk": "/open_sdk/packages/sdk/index.mjs",
    "@casimir-gpu/mcp": "/open_sdk/packages/mcp-server/index.mjs"
  }
}
</script>
```

A bundler uses the equivalent alias `three -> @casimir-gpu/three`. Imports of addons use the public subpaths, for example `@casimir-gpu/three/addons/director/DirectorStage` and `@casimir-gpu/three/addons/exporters/OfflineExporter`.

## Native rendering

`NativeRenderer` owns the D3D12 frame targets, descriptor cache, built-in pipelines, G-buffer, acceleration structures, and `RenderGraph`. Create a renderer, await `renderer.ready(scene)`, then call `renderer.render(scene, camera, deltaSeconds)`.

Native HLSL SM 6.6 is the single source for hardware shaders. `HLSLMaterial` accepts vertex and fragment HLSL, reflected uniforms and resources, and uses DXC reflection for packing. `GLSLCompat` is an optional compatibility path: it expands local GLSL chunks, enforces security limits, asks the native transpiler to produce HLSL SM 6.6, waits for DXC completion, and returns an `HLSLMaterial`.

The atomic graph nodes include `GBuffer`, `Opaque`, `Transparent`, `DXRShadow`, `DXRReflection`, `RTAO`, `ReSTIRDI`, `ReSTIRGI`, `ATrousDenoise`, `PathTracing`, `DLSS`, `FSR3`, `MetalFX`, `TAA`, `FXAA`, `AutoExposure`, `Bloom`, `DepthOfField`, `MotionBlur`, `ToneMapping`, `HLSLPost`, `ComputePass`, and `RayTracingPass`. Passes declare inputs, outputs, dependencies, async-compute state, and transient lifetimes. Disabled or skipped passes retain an explicit reason.

`renderer.inspectRenderGraph()` returns a frozen, JSON-serializable schema `2.0.0` snapshot. It contains render/display sizes, render scale, G-buffer and VRS state, descriptor and cache counts, device memory statistics, vendor evaluation flags, ordered passes and GPU timings, transient textures, and the last device error.

## Director and export

`DirectorStage` is a real scene and physics controller. It registers procedural assets and anchors, spawns real Three objects, binds Jolt bodies, poses characters, applies gaze and WAV viseme envelopes, evaluates camera shots, records deterministic state hashes, and renders through the native renderer.

`OfflineExporter` uses hardware recording and zero-copy render targets returned by `renderer.getRecordTarget()`. H.264 accepts NV12 input; HEVC and HEVC-10bit use the native HDR path. Audio tracks are muxed by the native recorder. Export runs at a deterministic `dt = 1 / fps`, warms up, records a declared frame range, and restores renderer size, pixel ratio, render scale, camera aspect, and projection matrix on completion, cancellation, disposal, or error.

`AudioLipsync` converts deterministic PCM or float WAV buffers into viseme envelopes. `OfflineExportUi` is optional and owns its progress overlay and page animation-frame guard.

## SDK and automation

`createClient()` returns native runtime capabilities, graphics settings, mounts, telemetry, and `bindRenderer(renderer)`. Binding publishes live graph diagnostics through `publishRuntimeHealth` and `getRuntimeHealth`.

`@casimir-gpu/mcp` is a stdio MCP server over CDP. Scene tools open pages, set validated graphics values, list mounted assets, capture numeric frame statistics and SHA-256 digests, inspect graph diagnostics, and render video. Director tools drive the live `DirectorStage` without private renderer fields. `casimir-pix-mcp` discovers PIX, captures timing or GPU events, queries SQLite timing data, and classifies modular OpenSDK pass names.

## Samples and verification

The twelve files in `samples/` cover explicit RHI, PBR/HLSL, compute, meshlets, asset loading, hybrid lighting, ReSTIR, path tracing, upscaling and post, video textures, Jolt characters, and director export. Each page publishes `window.__sampleState` with the renderer and live graph diagnostics.

Run package checks from this directory:

```powershell
npm run check:types
npm test
node tools/casimir-pix-mcp/index.mjs --self-test
```

Hardware acceptance lives under `C:\cu_x\scripts\verify_clean_rhi_browser.mjs` and the S6 end-to-end suite. Verification is numeric and byte-based: pixel buffers, luminance and NaN counts, digests, container atoms, decoder readback, device error sequences, and binary SHA-256 parity. No visual inspection is required or permitted.
