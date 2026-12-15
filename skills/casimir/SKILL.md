---
name: casimir
description: Build, visually debug, and render cinema-grade 3D WebGPU/WebGL scenes and deterministic Code-to-Video outputs using Casimir's native DXR 1.1 path tracer, DLSS Ray Reconstruction, FSR 3.1, and the MCP visual-feedback loop.
---

# Casimir Agent Skill

Use this skill when authoring a 3D web scene, a shader scene, a Three.js app,
or a deterministic Code-to-Video render that should run inside `Casimir.exe`.

Casimir is a CEF-based browser with a native GPU engine attached. Existing WebGL and WebGPU pages get
hardware depth, ambient occlusion, ray tracing and upscaling without code changes. New pages can call
`window.casimir` to drive the GPU directly. Outside Casimir the same code must keep working in a
standard browser, so every entry point is guarded.

For Tier 1, read both capability layers from `gpu.getAdapterInfo()`:

- `features` is hardware and driver truth.
- `apiSupport` is what this Casimir build actually implements.

Use a Phase G path only when both the physical feature and its `apiSupport` entry are true. Do not
infer an exposed API from the GPU model.

## 1. Never code a 3D scene blind

Start `Casimir.exe`, then drive it through the MCP server. Inspect real frames before you change
lighting, materials or camera.

For a human and agent pair-editing loop on any page:

1. Keep the user's page visible. The agent reads and edits the page source.
2. Refresh the active page with `casimir_open_scene({ url: "http://localhost:5173" })`. Local
   Vite, Astro, static HTML, and Casimir showcase URLs all work.
3. Call `capture_preview({ maxWidth: 1280, maxHeight: 720, includeTelemetry: true })`. On an
   ordinary page this captures the current active tab and returns `mode: "active-tab"`, its URL,
   unified runtime health, Jolt diagnostics, and a host status summary. It does not navigate to
   `27_three_director_stage.html`.
4. Inspect the returned image when image inspection is permitted, revise the source, refresh, and
   capture again. If the project requires `pixelMathOnly`, do not open or visually inspect the PNG;
   use the returned liveness analysis and procedural checks described below.

The preview bridge only advances and steps frames on a page that already exposes
`window.__casimirDirector`. On other pages it waits for optional renderer warmup and the requested
stable delay, then captures the native window directly.

Then use the diagnostic loop:

1. Open the scene with `casimir_open_scene({ url: "http://localhost:5173" })`. Local URLs work, so
   does `casimir://pathtrace/` and `casimir://demo/`.
2. Set the pipeline with `casimir_set_graphics({...})`.
3. Capture with `casimir_capture_frame({ view: "final" })`. Read the returned PNG. For geometry that
   looks flat, capture `view: "normals"` or `view: "depth"`. For an A/B, capture `view: "split"`.
4. Read telemetry and page errors with `casimir_get_diagnostics({})`. Check `inputFps`, per-stage
   microseconds, and the `logs` array for shader or runtime errors.
5. Export a bundle before reporting a problem: `casimir_get_diagnostics({ exportBundle: true })`.

The MCP server talks to the app over `\\.\pipe\casimir_control_v1`. If a tool call fails, the app is
not running or the pipe is owned by another instance. Start it and retry.

### Procedural pixel gate (`pixelMathOnly`)

Some projects require automated image acceptance without reading images through a visual model.
Use this branch when the task specifies `pixelMathOnly`, forbids image inspection, or requires
binary pixel statistics:

1. Call `capture_preview({ includeTelemetry: true })` and treat the image content as bytes only.
2. Validate the PNG signature, IHDR dimensions, SHA-256, luminance mean and variance, non-black
   coverage, and quantized color count in code.
3. Compare phase or state hashes and mean absolute pixel differences to prove that a render change
   occurred.
4. Assert `getRuntimeHealth()` values and native GPU error sequences. A visually non-flat image does
   not excuse a nonzero renderer or physics health sequence.
5. Never call an image-viewing tool in this branch. Report the numeric pixel metrics and the
   explicit reason image inspection was skipped.

## 2. Pick a graphics level

| Goal | Level | Feature mask |
| :--- | :--- | :--- |
| Prove the page is untouched | 0 | `0` |
| Contact shadows and color bleed on an existing page | 1 | `GTAO \| SSGI \| TEMPORAL` |
| Ray-traced AO, GI and reflections on an existing page | 2 | `DXR_AO \| DXR_GI \| DXR_REFL \| FSR3_SR \| TEMPORAL` |
| Page-owned scene, full path tracing | 3 | `PATH_TRACE \| DLSS_RR` (or `FSR3_SR` on a non-RTX GPU) |

Feature bits are `1 << n`: GTAO 0, SSGI 1, SSR 2, DXR_AO 3, DXR_GI 4, DXR_REFL 5, FSR3_SR 6, FSR3_FG 7,
DLSS_RR 8, TONEMAP 9, TEMPORAL 10, PATH_TRACE 11, AI_AUTOTUNE 12, DLSS_FG 13, DLSS_SR 16.
DLSS_RR is Track 2 only; use DLSS_SR for Track 1 DLSS on an RTX GPU.

Prefer AMD FSR 3.1 as the upscaler. It behaves the same on AMD and NVIDIA. Use DLSS Ray
Reconstruction only when the GPU is RTX and the scene is not already GPU-bound.

## 3. Author a path-traced scene

```js
import { casimir, CASIMIR_LEVEL, CASIMIR_FEAT } from '@casimir-gpu/sdk';

if (casimir.isNative) {
  casimir.setEnhanceLevel(
    CASIMIR_LEVEL.TRACK2_PATHTRACE,
    CASIMIR_FEAT.PATH_TRACE | CASIMIR_FEAT.DLSS_RR
  );

  const mesh = casimir.scene.addMesh(positions, normals, uvs, indices);
  const glass = casimir.scene.addMaterial({
    baseColor: [0.92, 0.98, 1.0, 1.0],
    roughness: 0.03,
    ior: 1.52,
    transmission: 0.95,
  });
  casimir.scene.addLight({ type: 0, position: [4, 8, 4], direction: [-1, -2, -1], intensity: 6 });
  casimir.scene.setInstances([{ mesh, material: glass, transform: rowMajor3x4 }]);
  casimir.scene.setCamera({ viewMatrix, projMatrix, cameraPos, fovY: 0.85, spp: 2, maxBounces: 4 });
  casimir.scene.commit();
}
```

Call `commit()` after the scene changes, not every frame. Call `deactivate()` when leaving the page.

## 4. Author with `@casimir-gpu/three` or an engine adapter

The package surface is split into Wave 1 renderer/runtime parity, Wave 2
`materials` + `tsl`, Wave 3 `meshlet` + `raytracing`, and Wave 4 `compute` +
`video`. Each focused subpath is exported from `@casimir-gpu/three`; use the
root import when one page combines several waves.

### New Three.js pages (recommended): `CasimirD3D12Renderer` + WebGPU presentation shell

When building a new Three.js page for Casimir, **prefer `CasimirD3D12Renderer` with the WebGPU
presentation shell** by calling `await renderer.init()` before rendering:

```js
import { CasimirD3D12Renderer } from '@casimir-gpu/three';

const renderer = new CasimirD3D12Renderer({
  canvas,
  width: canvas.clientWidth,
  height: canvas.clientHeight,
});
await renderer.init(); // Prefers WebGPU shell (native D3D12, no D3D11 bridge); falls back to WebGL2

function animate() {
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
```

- Always `await renderer.init()` before the first `render()` or `primeFrame()`, and never call
  `canvas.getContext('webgl2')` on the same canvas beforehand (canvas context type is locked on first
  acquisition).
- Verify `renderer.presentationBackend === 'webgpu'` (or `stats.presentationBackend`) on Casimir so
  the page stays on the native D3D12 top-down path without a D3D12-to-D3D11 bridge.
- Reference template: `casimir://examples/18_three_webgpu_native_renderer.html`.

### Native compute and hardware video (Wave 4)

Use the focused `@casimir-gpu/three/compute` and `@casimir-gpu/three/video`
entry points, or import from the package root:

```js
import * as THREE from 'three';
import { requestCasimirGpuDevice } from '@casimir-gpu/gpu';
import {
  CasimirComputePass,
  CasimirStorageBuffer,
  CasimirVideoTexture,
} from '@casimir-gpu/three';

const gpu = requestCasimirGpuDevice();
const hlsl = `
  RWStructuredBuffer<float4> State : register(u0);
  [numthreads(64, 1, 1)] void CSMain(uint3 id : SV_DispatchThreadID) { }
`;
const pbrMaterial = new THREE.MeshStandardMaterial();
if (renderer.isNative && gpu.isNative) {
  const state = new CasimirStorageBuffer(new Float32Array(1024 * 4), {
    gpu, itemSize: 4, vertex: true,
  });
  const pass = new CasimirComputePass({
    hlsl, bindless: false, workgroups: [16, 1, 1], uavs: [state],
  });
  renderer.compute(pass); // or renderer.computeAsync(pass)

  const video = new CasimirVideoTexture('casimir-asset://media/screen.mp4', {
    gpu, loop: true, autoplay: true, muted: true,
  });
  pbrMaterial.map = video;
}
```

`CasimirStorageBuffer` and `CasimirComputePass` are for true GPU compute:
particles, boids, cloth, fluid, procedural simulation, and custom
post-processing. Fixed-slot bindings and SM 6.6 Bindless descriptor indices are
supported, as are indirect compute and async compute with explicit
`queueSignal` / `queueWait` fences. Use `{ prepass: true }` to place a dispatch
in the renderer's native prepass.

Geometry culling and meshlets are native-first D3D12 AS + MS work through
`CasimirMeshletMesh`; do not replace them with compute-emulated meshlets.
Wave 4 imports remain safe in Node and standard browsers. Guard native work
with `renderer.isNative` / `gpu.isNative`; fallback compute methods return
`false`. `CasimirVideoTexture` requires an authorized `casimir-asset://` URI in
native mode and binds its hardware-decoded NVDEC frame directly as a Bindless
SRV, without CPU pixels or a staging copy.

### Existing WebGL2 Three.js scenes (compatibility pipeline)

Keep an existing WebGL2 engine's own API and let the adapter mirror the scene into the native
pipeline.

```js
import { CasimirThreePipeline } from '@casimir-gpu/three/compat';

const pipeline = new CasimirThreePipeline(renderer, scene, camera);
pipeline.enableRayTracedShadows({ light: keyLight, softness: 0.35 });
// or: pipeline.enableHybridGI({ ao: true, bounceGI: true, reflections: true });
// or: pipeline.enableMegaLights({ lights: myLights });   // ReSTIR DI, up to 256 lights
// or: pipeline.enableRestirGI({ giStrength: 1.15 });     // ReSTIR GI radiance cache
// or: pipeline.enablePathTracing({ bounces: 4, spp: 2, denoiser: 'dlss_rr' });

function animate() {
  renderer.render(scene, camera);
  pipeline.update();
  requestAnimationFrame(animate);
}
```

`pipeline.update()` syncs the camera for hybrid GI, rebuilds the scene for path tracing, and submits
the BLAS/TLAS shadow pass for the ray-traced modes. Call `pipeline.dispose()` on teardown.

## 5. Write a custom native shader

Use Tier 1 when the effect needs a custom compute pass, a hand-written DXR shader, or the live canvas
depth. Full signatures are in `../../README.md` section 2.

```js
import { requestCasimirGpuDevice } from '@casimir-gpu/gpu';

const gpu = requestCasimirGpuDevice();
gpu.pushErrorScope('shader-compilation');
const shader = gpu.createShaderModule({ hlsl, entryPoint: 'CSMain', target: 'cs_6_5' });
const pipeline = gpu.createComputePipeline({ shader });
const out = gpu.createTexture({ width: 0, height: 0, format: 'rgba16float' });
gpu.createCommandEncoder()
  .dispatchCompute({ pipeline, srvs: [gpu.CANVAS_DEPTH], uavs: [out], workgroups: [w / 8, h / 8, 1] })
  .compositeToCanvas({ source: out, mode: 'replace' })
  .submit(true);
const err = await gpu.popErrorScope();
```

`Canvas` handles are `gpu.CANVAS_COLOR` and `gpu.CANVAS_DEPTH`. Destroy every resource you create.
Compute pipelines currently accept at most 64 root-constant DWORDs. Structured errors expose
`code`, `category`, `phase`, and `context`; use those fields instead of parsing the message text.
Storage buffers can be written as UAVs and read as SRVs. Use `writeTexture()` for mip/array-slice
uploads; BC6H/BC7 rectangles must be aligned to 4x4 blocks and `depth32float` is not a storage
texture.

SM 6.6 work is capability-gated: check `features.bindlessSm66`, `apiSupport.bindlessSm66`,
`features.int64TypedAtomics`, `features.waveOps`, and `features.nativeFp16`. Create a Bindless
pipeline with `{ bindless: true }` and pass `getDescriptorIndex(resource, 'srv' | 'uav')` indices
through root constants. Native `float16_t` also requires `options.enable16BitTypes`.

For GPU-driven rasterization, require `apiSupport.meshShader`, `apiSupport.executeIndirectCount`,
and `apiSupport.vrsTier2`. Use `beginRenderPass()` before `dispatchMesh()` or mesh
`executeIndirect()`, then call `endRenderPass()` before compositing. VRS image dimensions are in
shading-rate tiles, not pixels. ROV and conservative rasterization are independent feature checks.

For parallel work, require `features.asyncCompute` and `apiSupport.asyncCompute`. Signal an
explicit timeline fence on `async`, wait on `direct`, and consume the result on the following
frame. Transient textures require non-overlapping pass intervals inside the same `aliasGroup`.
Read `getMemoryStats()` instead of assuming reuse occurred.

## 6. Deterministic Code-to-Video

Drive animation from the `requestAnimationFrame` timestamp argument, not from wall clock deltas.
Casimir's virtual clock then produces identical frames on every run.

- MCP: `casimir_render_video({ mode: "offline", codec: "hevc10", res: "1920x1080", fps: 60, duration: 5, spp: 16, out: "captures/shot.mp4" })`
- CLI: `Casimir.exe --headless-render --url="http://localhost:5173" --res=1920x1080 --fps=60 --duration=5 --spp=16 --codec=hevc10 --out="captures/shot.mp4"`

Allowed codecs are `hevc`, `hevc10`, `h264`, `av1`, `prores`, `ffv1`, `png`. Hardware encoders plus LGPL
software encoders only. Never propose a GPL encoder.

For direct native recording, call `gpu.createHardwareRecorder()`, submit completed textures with
`recorder.recordTexture()`, and call `recorder.finish()` before navigation. Treat
`apiSupport.videoEncode` as live-session truth.

### Director pipeline with `CasimirDirectorStage`

Use the semantic stage when an agent should not assemble matrices, skeletons,
physics handles, camera state, audio tracks, and recorder state by hand.

```js
import {
  CasimirDirectorStage,
  buildVisemeEnvelopeFromWav,
} from '@casimir-gpu/three';

const stage = new CasimirDirectorStage({ renderer });
stage.spawnEntity({ assetId: 'environment_floor', anchorId: 'stage_floor' });
const actor = stage.spawnEntity({
  assetId: 'character_actor',
  anchorId: 'center_stage',
});
stage.setAnimPose(actor.entityId, { action: 'walk', walkTo: [0.6, 0, 0.2] });
stage.setAnimPose(actor.entityId, { action: 'talk', additive: true });
stage.setLookAt(actor.entityId, 'camera', { weight: 0.9 });
stage.setCameraShot({
  preset: 'dolly',
  targetEntityId: actor.entityId,
  dollyEnd: [5, 3, 5],
  durationSec: 3,
});
```

`CasimirOfflineExporter` runs a fixed `1 / fps` step and Media Foundation
AAC/MP4 muxing. Do not depend on FFmpeg in the application process. Keep
`zeroCopyInput === true`, `cpuPixelReadback === false`, and
`droppedFrames === 0` as delivery assertions.

The exporter shows a full-screen modal progress panel by default when a DOM is
available. Its `pausePageRaf` option defaults to true: page animation-frame
callbacks are queued while offline rendering runs and restored when rendering
finishes, fails, or the user cancels. The exporter's own warmup, frame loop,
and DOM updates do not use the page `requestAnimationFrame`.

`buildVisemeEnvelopeFromWav` is deterministic and supports mono/stereo integer
PCM plus 32-bit float WAV. Fetch only an authorized `casimir-asset://` WAV.
For Jolt, use one world, a fixed `1/60` step, one `syncTransforms()` per frame,
and reusable batched TypedArray buffers.

### Jolt JavaScript bridge

Use `@casimir-gpu/jolt-physics` directly for rigid bodies and characters, and
use `CasimirPhysicsWorld` from `@casimir-gpu/three/physics_bridge` when physics
must mirror Three.js objects. Check `isNative` to report acceleration status;
the browser fallback keeps the same API and lifecycle.

```js
import { requestCasimirPhysics } from '@casimir-gpu/jolt-physics';

const physics = requestCasimirPhysics();
const world = physics.createWorld({ maxBodies: 256 });
const origins = new Float32Array(12);
const directions = new Float32Array(12);
const distances = new Float32Array(4);
const bodyIds = new Uint32Array(4);
const hits = new Float32Array(32);

function fixedStep() {
  world.step(1 / 60);
  world.raycastBatch(origins, directions, distances, bodyIds, hits);
}
// Destroy bodies and the world when leaving the scene.
```

Reuse one buffer per role. Supplied raycast outputs must cover the full ray
count (`bodyIds`: rays, `hits`: eight floats per ray, `distances`: rays); a short
buffer throws `RangeError`. Character updates preserve the previous horizontal
facing when desired velocity is nearly zero. Keep simulation timesteps
independent of render timing so interactive and offline runs agree.

### PIX profiling MCP

`casimir-pix-mcp` exposes `pix_check_environment`,
`pix_capture_timing`, `pix_capture_gpu_events`, and
`pix_query_timing_passes`. Prefer the offline query after a capture exists.
Live capture may trigger a Windows UAC prompt: use it only with explicit user
authorization, and never automate UAC approval in tests or agent loops.
Automated regression runs should use offline captures or pre-authorized
non-elevated tooling, and must leave no `pixtool` processes behind.

Outputs and capture inputs stay inside the configured `CAPTURE_DIR`. Launch
mode accepts only an existing `Casimir.exe` or `cu_browser.exe` from approved
repository/install locations. Query tools inspect timing metadata only and do
not require viewing screenshots or texture images.

### 11 director MCP tools

Start Casimir with `--remote-debugging-port=19222`, then use:

| Tool | Contract |
| :--- | :--- |
| `list_assets` | Discover built-in assets and authorized mounts. |
| `query_anchors` | Get exact placement, bounds, rotation, and `surfaceY`. |
| `spawn_entity` | Spawn by asset ID and optional anchor. |
| `attach_jolt_body` | Add dynamic/static/kinematic collision. |
| `set_anim_pose` | Set idle, walk, wave, talk, sit, expression, and path. |
| `set_look_at` | Aim at camera, entity, or world point. |
| `add_audio_lipsync` | Add authorized WAV/MP3 and WAV visemes. |
| `set_camera_shot` | Choose wide, medium, closeup, over-shoulder, orbit, or dolly. |
| `capture_preview` | Capture the current active tab, or step a director page, and return a native-window PNG. |
| `render_offscreen` | Run deterministic zero-FFmpeg Media Foundation export. |
| `get_telemetry` | Merge director and host diagnostics. |

Use this loop: discover assets, query anchors, build and animate the scene,
inspect `capture_preview`, adjust framing, then call `render_offscreen`.
On a director page the bridge waits for native warmup and six real frames. On
any other page it captures the current tab without navigation. Both paths use
the actual native window and reject flat PNGs whose luminance or color
statistics indicate a black/gray failure.

All MCP tool failures are structured `isError` text results and do not crash
the server. Close stdin to release the CDP WebSocket and allow graceful exit.

## 7. Local assets

Never hardcode a filesystem path. Ask the host what the user authorized with
`casimir_list_mounted_assets({})`, then load through `casimir-asset://<mount-id>/<relative-path>`.

```js
const mounts = await casimir.mounts.list();
const bytes = await casimir.mounts.fetchAsset('casimir-asset://my-assets/hero.glb');
```

`fetchAsset` throws for any other scheme. That is the security boundary, not a bug.

To send an authorized mounted asset into VRAM, use `gpu.loadAssetToBuffer(uri, buffer, options)` or
`gpu.loadAssetToTexture(uri, texture, options)`. Check `apiSupport.directStorage` first. Mark
GDeflate content explicitly with `compression: 'gdeflate'` and `uncompressedSize`.

For video, pass an authorized URI to `gpu.createVideoTexture(uri, descriptor)`. The GPU process
resolves the Browser-authorized path, performs hardware decode, and returns a Bindless texture.
Do not pass local filesystem paths to these APIs.

Use only procedural or user-authorized assets. Never add copyrighted models,
textures, music, voices, or fonts to a golden example.

## 8. Failure modes to check before reporting done

| Symptom | Check |
| :--- | :--- |
| Nothing changes on screen | Was `setEnhanceLevel` called with a non-zero level and mask? Is `depthValid` 1 in diagnostics? |
| AO looks wrong or hollow | Is the page writing depth for opaque geometry? Check `view: "depth"` and `view: "normals"`. |
| Shader error | Read the line and column from `getLastShaderDiag().message`, fix the HLSL, rebuild the module. |
| Pipeline did nothing in a standard browser | Expected. `isNative` is false and every call is a no-op. |
| A feature silently vanished | Not allowed. Any fallback must be visible in diagnostics; report it instead of multiplying the effect by zero. |
| Video is not deterministic | Animation read `performance.now()` deltas instead of the rAF timestamp. |
| Any-page preview is flat | Confirm the active tab is visible and the renderer reports warmup complete; do not assume the bridge should navigate elsewhere. |
| Standard browser reports a missing host | Guard optional diagnostics, but imports and fallback lifecycle methods must remain no-throw. |

## 9. References

- SDK reference: `../../README.md`
- Atomic examples: `casimir://examples/`
- Agent index: `../../llms.txt` (the SDK repository root, not this skill directory)
- Golden samples: `casimir://open-sdk/samples/`
