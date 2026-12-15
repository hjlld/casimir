# Casimir Open SDK

Dual-licensed under **MIT OR Apache-2.0**.

Casimir brings native DirectX 12 and DXR 1.1 to the web platform. A thin-patched CEF host
(`Casimir.exe`) exposes hardware depth, ray tracing, AMD FSR 3.1, NVIDIA DLSS, deterministic
code-to-video and DirectStorage asset streaming to ordinary web pages. This repository holds the
JavaScript side: the native GPU bindings, the engine adapters, the MCP server for AI agents, and the
pluggable asset-importer subprocess protocol.

This file is the SDK reference, including the public API contract, examples, fallback behavior, and
known limitations.

## Packages

| Package | Version | Entry | Purpose |
| :--- | :--- | :--- | :--- |
| `@casimir-gpu/gpu` | 0.1.0-alpha.2 | `packages/gpu/index.mjs` | Tier 1 atomic native GPU API in WebGPU style |
| `@casimir-gpu/sdk` | 0.1.0-alpha.2 | `packages/sdk/index.mjs` | Track 2 scene, mounts, health diagnostics and graphics level control |
| `@casimir-gpu/three` | 0.1.0-alpha.2 | `packages/three/index.mjs` | Native Three.js renderer, materials, meshlets/ray tracing, compute, video textures, and TSL |
| `@casimir-gpu/mcp` | 0.1.0-alpha.2 | `packages/mcp-server/src/server.mjs` | MCP server over the Casimir control pipe |
| `packages/asset-plugin-abi` | n/a | `protocol.md`, `asset_plugin_rpc.schema.json` | JSON-RPC v2 stdio subprocess protocol plus `.cmeshpack` / `.ctexpack` format headers for local archive importers |

The alpha packages are published under npm's `alpha` tag. Import from this repository:
`import { requestCasimirGpuDevice } from './open_sdk/packages/gpu/index.mjs'`.
Inside Casimir, pages can import over the app protocol:
`import { CasimirD3D12Renderer } from 'casimir://open-sdk/packages/three/index.mjs'`.

### Three.js SDK waves

| Wave | Entry | Scope |
| :--- | :--- | :--- |
| 1 | `@casimir-gpu/three`, `/renderer` | `CasimirD3D12Renderer`, renderer/GPU parity, WebGPU presentation, explicit fallback |
| 2 | `@casimir-gpu/three/materials`, `/tsl` | Native materials, TSL nodes, and HLSL material bridges |
| 3 | `@casimir-gpu/three/meshlet`, `/raytracing` | Native D3D12 AS + MS meshlets and ray tracing; `CasimirRaycaster` |
| 4 | `@casimir-gpu/three/compute`, `/video` | `CasimirStorageBuffer`, `CasimirComputePass`, and NVDEC `CasimirVideoTexture` |

The native-first rule is deliberate: storage buffers and compute passes are
for genuine GPU compute such as particles, boids, cloth, fluid, simulation,
and post-processing. Geometry culling and meshlets use native D3D12 AS + MS
through `CasimirMeshletMesh`; they are not compute-emulated. Wave 4 objects
remain safe to import and construct in Node or a standard browser. Gate native
work with `renderer.isNative` / `gpu.isNative`; fallback compute calls return
`false`.

See [`packages/three/README.md`](packages/three/README.md) for the Wave 4 API
and [`samples/10_compute_and_video_texture.html`](samples/10_compute_and_video_texture.html)
for a native GPU wave simulation and PBR hardware-video screen.

## Running environment

| Runtime | Native path | Result |
| :--- | :--- | :--- |
| Windows 11 + `Casimir.exe` + DX12 GPU | yes | full API, DXR when the GPU supports tier 1.1 |
| Any standard browser | no | `isNative === false`, every call is a safe no-op |

The SDK never throws because the host is missing. Guard once with `isNative`, or use an adapter and
keep your existing render loop untouched.

## 1. The native global

`Casimir.exe` injects `window.casimir` into every frame through V8 bindings. `window.chromeUnlimited`
points at the same object and is kept only for compatibility; new code must use `window.casimir`.

| Member | Signature | Notes |
| :--- | :--- | :--- |
| `brand` | string | `"Casimir"` |
| `version` | string | host build version, currently `1.0.0-alpha.1` |
| `isNative` | boolean | always `true` inside Casimir, the object does not exist elsewhere |
| `capabilities` | object | `backend`, `dxr11`, `pathTracing`, `dlss`, `dlssRayReconstruction`, `fsr31`, `fsr31FrameGen`, `aiAutoTune`, `maxInstances`, `track2SceneStore`, `nativeGpuTier1` |
| `setEnhanceLevel(level, mask)` | boolean | apply level and feature mask to the shared engine config |
| `getStats()` | object | live frame timing, resolutions, fps, per-stage microseconds |
| `submitCamera(meta)` | void | Track 1 camera injection for pages without a recognized engine handle |
| `registerBatch(batchId, meshCount, instanceCount, isStatic)` | object | feed static or dynamic instanced geometry into the C++ SceneStore |
| `flushScene()` | object | merge dirty batches, returns instance counts and merged draw calls |
| `scene.*` | object | Track 2 path-traced scene API, see section 3 |
| `gpu.*` | object | Tier 1 native GPU API, see section 2 |

`submitCamera({ viewMatrix, projMatrix, prevViewMatrix, prevProjMatrix, cameraPos, near, far, fovY,
jitterX, jitterY })` takes column-major matrices. Missing fields fall back to defaults.

## 2. Tier 1: `@casimir-gpu/gpu`

Low-level, atomic, native. Use it when WebGL or WebGPU cannot express the effect: custom DXR passes,
volumetric work, a hand-written path tracer, or a compute pass that must read the live canvas depth.

```js
import { requestCasimirGpuDevice, CASIMIR_GPU_USAGE } from '@casimir-gpu/gpu';

const gpu = requestCasimirGpuDevice();
if (gpu.isNative) {
  gpu.pushErrorScope('shader-compilation');
  const vb = gpu.createBuffer({ data: new Float32Array(positions), usage: CASIMIR_GPU_USAGE.VERTEX });
  const ib = gpu.createBuffer({ data: new Uint32Array(indices), usage: CASIMIR_GPU_USAGE.INDEX });
  const blas = gpu.createBLAS({ vertexBuffer: vb, vertexCount, vertexStride: 12, indexBuffer: ib, indexCount });
  const tlas = gpu.createTLAS({ instances: [{ blas, transform: [1,0,0,0, 0,1,0,0, 0,0,1,0] }] });
  const shader = gpu.createShaderModule({ hlsl, entryPoint: 'CSMain', target: 'cs_6_5' });
  const pipeline = gpu.createComputePipeline({ shader });
  const out = gpu.createTexture({ width: 0, height: 0, format: 'rgba16float' });

  gpu.createCommandEncoder()
    .dispatchCompute({ pipeline, srvs: [tlas, gpu.CANVAS_COLOR, gpu.CANVAS_DEPTH], uavs: [out],
                       workgroups: [Math.ceil(w / 8), Math.ceil(h / 8), 1] })
    .compositeToCanvas({ source: out, mode: 'replace' })
    .submit(true);

  const err = await gpu.popErrorScope();
  gpu.destroy(out);
}
```

### Device members

| Member | Returns | Notes |
| :--- | :--- | :--- |
| `isNative` | boolean | false in a standard browser |
| `CANVAS_COLOR`, `CANVAS_DEPTH` | handle | reserved handles for the live canvas color and hardware depth |
| `reset()` | boolean | drop every resource owned by this page |
| `getAdapterInfo()` | object | hardware `features`, build `apiSupport`, `limits`, API/device metadata |
| `getLastShaderDiag()` | object | last DXC result with line and column in `message` |
| `getLastError()` | object | `{ seq, code, category, phase, context, message }`, monotonically increasing |
| `getDescriptorIndex(resource, viewType?)` | integer | Stable `ResourceDescriptorHeap` SRV/UAV index |
| `pushErrorScope(filter)` / `popErrorScope(waitFrames)` | void / Promise | WebGPU style, resolves the first error or `null` |
| `createBuffer({ size, usage, data })` | resource | `usage` from `CASIMIR_GPU_USAGE` |
| `writeBuffer(buffer, offset, data)` | boolean | typed arrays or plain arrays |
| `createTexture({ width, height, format, usage })` | resource | `0` width or height follows the live canvas |
| `writeTexture(texture, desc, data)` | boolean | Uploads a mip/array rectangle, including BC6H/BC7 |
| `createShaderModule({ hlsl, dxil, entryPoint, target })` | resource | HLSL source or precompiled DXIL |
| `createBLAS({ vertexBuffer, vertexCount, vertexStride, indexBuffer, indexCount, flags })` | resource | position is read from vertex offset 0 |
| `createTLAS({ instances })` | resource | each instance has `blas`, `instanceId`, `mask`, `flags`, `transform` |
| `updateTLAS(tlas, instances)` | boolean | rebuild instances without recreating the TLAS |
| `createComputePipeline({ shader, bindless? })` | resource | fixed-slot or SM 6.6 Bindless pipeline |
| `createMeshPipeline(desc)` | resource | Mesh/amplification shader pipeline |
| `createCommandEncoder()` | encoder | records one frame, submit once |
| `destroy(resourceOrHandle)` | boolean | explicit lifetime, nothing is garbage collected for you |

Formats: `rgba8unorm`, `rgba16float`, `r32float`, `rg16float`, `bgra8unorm`,
`r32uint`, `rg32uint`, `r8uint`, `depth32float`, `bc6h-uf16`, `bc7-unorm`.
Buffer usage bits: `STORAGE 1`, `INDEX 2`, `VERTEX 4`, `RT_BUILD 8`, `COPY_DST 16`,
`COPY_SRC 32`, `INDIRECT_ARGUMENT 64`. Texture usage bits are documented in the
[GPU package guide](packages/gpu/README.md).

### Encoder commands

| Command | Arguments |
| :--- | :--- |
| `updateTLAS` | `(tlas, instances)` |
| `dispatchCompute` | `{ pipeline, srvs, uavs, workgroups, constants }`, up to 8 SRVs, 4 UAVs, 64 constants |
| `runDenoiserPass` | `{ backend, colorIn, depth, mvec, diffAlbedo, specAlbedo, normalRough, colorOut, resetHistory, jitterX, jitterY, frameTimeDeltaMs }` |
| `runRestirDiPass` | `{ tlas, lightsBuffer, colorOut, lightCount, invViewProj, cameraPos, useCanvasDepth, resetHistory, splitCompare, splitRatio, ambient, exposure, bias }` |
| `runRestirGiPass` | `{ tlas, colorOut, invViewProj, cameraPos, sunDir, skyIntensity, giStrength, useCanvasDepth, resetHistory, splitCompare, exposure, bias }` |
| `compositeToCanvas` | `{ source, mode, opacity }`, mode is `replace`, `alpha`, `additive` or `multiply` |
| `submit(active)` | `true` schedules the frame, `false` disables the stream |

Denoiser backends are `dlss_rr`, `fsr3` and `temporal`. `dlss_rr` needs an RTX GPU, otherwise it
falls back to FSR 3.1 or the temporal filter.

`features` describes hardware and driver capability. `apiSupport` describes methods that this
Casimir build actually implements. Check `apiSupport` before selecting a Phase G path. The complete
GPU package guide and WebGPU migration chapters are in
[`packages/gpu/README.md`](packages/gpu/README.md).

### Zero-copy WebGPU import

`importWebGPUTexture(gpuTexture)` and `importWebGPUBuffer(gpuBuffer)` bind a live Dawn resource by
label. Name the resource `casimir:import:<id>` if you label it yourself; the SDK labels it for you
otherwise. No pixels are copied.

## 3. Tier 2: `@casimir-gpu/sdk`

The ergonomic layer. It wraps the global, normalizes argument types, and returns safe defaults when
the host is absent.

```js
import { casimir, CASIMIR_LEVEL, CASIMIR_FEAT } from '@casimir-gpu/sdk';

casimir.setEnhanceLevel(CASIMIR_LEVEL.L2_HYBRID_DXR,
  CASIMIR_FEAT.DXR_AO | CASIMIR_FEAT.DXR_GI | CASIMIR_FEAT.DXR_REFL |
  CASIMIR_FEAT.FSR3_SR | CASIMIR_FEAT.TEMPORAL);
```

### Levels and feature bits

| Level | Value | Meaning |
| :--- | :--- | :--- |
| `L0_PASSTHROUGH` | 0 | no GPU work, default |
| `L1_TRUE_DEPTH` | 1 | depth AO, screen-space GI, reflections, temporal, upscaling |
| `L2_HYBRID_DXR` | 2 | L1 plus depth proxy geometry and hardware ray queries |
| `TRACK2_PATHTRACE` | 3 | page-owned scene, full-screen path tracing |

`GTAO 0`, `SSGI 1`, `SSR 2`, `DXR_AO 3`, `DXR_GI 4`, `DXR_REFL 5`, `FSR3_SR 6`, `FSR3_FG 7`,
`DLSS_RR 8`, `TONEMAP 9`, `TEMPORAL 10`, `PATH_TRACE 11`, `RESTIR_GI 12`, `DLSS_FG 13`,
`REFLEX 14`, `AI_AUTOTUNE 15`, `DLSS_SR 16`.
Values in the table are bit indices; the constants are `1 << index`.

`CASIMIR_DEBUG_VIEW` maps `FINAL 0`, `LINEAR_DEPTH 1`, `RECON_NORMALS 2`, `AO_ONLY 3`,
`GI_ONLY 4`, `REFL_ONLY 5`.

`getConfig()` also exposes the Phase C tuning fields: `aoQuality`, `giQuality`,
`reflQuality` (`1=Low, 2=Medium, 3=High`), `upscalerSharpness`, `reflexBoost`, and
`dlssRrMode` (`1=DLAA, 2=Quality, 3=Balanced` for Track 2).

Use the semantic API for new code. It accepts a partial patch, preserves every omitted field,
and marks the resulting configuration as `custom`:

```js
casimir.setGraphicsSettings({
  upscaler: 'dlss',
  renderScale: 0.67,
  sharpness: 0.35,
  ao: 'dxr',
  aoQuality: 'high',
  gi: 'ssgi',
  reflections: 'ssr',
  temporal: 'auto',
});

casimir.setGraphicsSettings({ gi: 'off' }); // DLSS, scale, AO, and SSR remain unchanged
const desired = casimir.getGraphicsSettings();
```

### Client members

| Member | Works today | Notes |
| :--- | :--- | :--- |
| `isNative` | yes | |
| `getCapabilities()` | yes | live engine capability truth; unknown/unimplemented features are `false` |
| `getConfig()` | yes | returns the current requested graphics configuration |
| `setGraphicsSettings(opts)` | yes | semantic partial patch; omitted fields are preserved |
| `getGraphicsSettings()` | yes | returns the normalized requested settings, or `null` without a native host |
| `setEnhanceLevel(level, mask)` | yes | |
| `getStats()` | yes | `null` in a standard browser |
| `getRuntimeHealth()` | yes | unified native, DXR pass, renderer, physics, and console health |
| `scene.*` | yes | see below |
| `setDebugView(view)` | yes | calls the native partial-config API |
| `setSplitCompare(enabled, ratio)` | yes | calls the native partial-config API |
| `setIntensities({ ao, gi, ssr, exposure })` | yes | calls the native partial-config API |
| `setCameraMetadata(meta)` | yes | same payload used by the Three.js adapter |
| `mounts.list/requestMount/fetchAsset` | yes | strict virtual-mount bridge; `fetchAsset` accepts only `casimir-asset://` URIs |

`getCapabilities()` is authoritative for hardware/plugin availability. Unknown capabilities and
features that require the future presentation-layer SwapChain remain `false`; treat a `false`
boolean return from a mutating call as "the request did not reach the native host".

### Scene API

```js
const mesh = casimir.scene.addMesh(positions, normals, uvs, indices); // Float32Array, Float32Array, Float32Array, Uint32Array
const glass = casimir.scene.addMaterial({ baseColor: [0.92, 0.98, 1, 1], roughness: 0.03, ior: 1.52, transmission: 0.95 });
casimir.scene.addLight({ type: 0, position: [4, 8, 4], direction: [-1, -2, -1], color: [1, 0.96, 0.9], intensity: 6 });
casimir.scene.setInstances([{ mesh, material: glass, transform: rowMajor3x4 }]);
casimir.scene.setCamera({ viewMatrix, projMatrix, cameraPos, fovY: 0.85, spp: 2, maxBounces: 4 });
casimir.scene.commit();
```

`addMaterial` accepts `baseColor`, `emissive`, `metallic`, `roughness`, `ior`, `transmission`,
`clearcoat`, `flags`. Light `type` is `0` directional, `1` point, `2` area. `setInstances` takes a
12 float row-major affine transform per instance. `commit()` pushes the pending scene to the GPU
process; `deactivate()` releases it. `clear()` drops meshes and materials.

## 4. Native Three.js (`@casimir-gpu/three`)

### Best practice for new Three.js pages: `CasimirD3D12Renderer` + WebGPU presentation shell

For new Three.js pages targeting Casimir, use `CasimirD3D12Renderer` from `@casimir-gpu/three` and
**prefer the WebGPU presentation shell** via `await renderer.init()`:

```js
import { CasimirD3D12Renderer } from '@casimir-gpu/three';

const renderer = new CasimirD3D12Renderer({
  canvas,
  width: canvas.clientWidth,
  height: canvas.clientHeight,
});
await renderer.init(); // Prefers WebGPU (D3D12-native, zero D3D11 bridge); falls back to WebGL2 if needed

function animate() {
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
```

- **Why WebGPU shell first**: WebGPU shares D3D12 natively with Casimir's native renderer, avoiding
  the D3D12-to-D3D11 shared-texture bridge and bottom-up Y-flip required by WebGL2 canvases, while
  aligning cleanly with `THREE.WebGPURenderer` / WGSL fallback in standard browsers.
- **When to keep WebGL2**: Only when incrementally enhancing an existing WebGL2 Three.js app with
  `CasimirThreePipeline` (`@casimir-gpu/three/compat`), or when a synchronous legacy caller skips
  `await renderer.init()`.
- See `packages/three/README.md` and `casimir://examples/18_three_webgpu_native_renderer.html`.

### Existing Three.js compatibility pipeline

Each adapter syncs an existing engine scene into the native pipeline without changing how you write
that engine.

| Import | Classes |
| :--- | :--- |
| `@casimir-gpu/three/compat` | `CasimirThreeAdapter`, `CasimirThreePipeline`, `ChromeUnlimitedThreeAdapter` |
`ChromeUnlimitedThreeAdapter` is still exported as an alias of `CasimirThreeAdapter`. It is not a
second implementation.

### CasimirThreeAdapter

| Member | Notes |
| :--- | :--- |
| `new CasimirThreeAdapter({ preset })` | optional preset applied on construction |
| `isNative` | |
| `getCapabilities()` | |
| `enablePreset(name)` | `native`, `l0`, `l1_balanced`, `dxr_ultra`, `l2_dxr`, `pathtrace`, `pathtrace_rr` |
| `syncCamera(camera, { spp, maxBounces, enableSky, exposure })` | pushes matrices and path-tracing options |
| `syncScene(scene, camera, { rebuild })` | meshes, materials, lights, instances, then commit |

### CasimirThreePipeline

```js
const pipeline = new CasimirThreePipeline(renderer, scene, camera);
pipeline.enableRayTracedShadows({ light: keyLight, softness: 0.35 });
// render loop
renderer.render(scene, camera);
pipeline.update();
```

| Method | What it drives |
| :--- | :--- |
| `enableHybridGI({ ao, bounceGI, reflections, temporal })` | L2 depth proxy plus DXR AO, GI and reflections |
| `enableRayTracedShadows({ light, softness, bias, strength })` | Tier 1 BLAS/TLAS from mesh geometry, one shadow ray per pixel |
| `enableMegaLights({ lights, ambient, exposure, bias, splitCompare, splitRatio })` | ReSTIR DI over up to 256 dynamic lights |
| `enableRestirGI({ giStrength, exposure, bias, splitCompare, splitRatio })` | ReSTIR GI with a world-space radiance cache |
| `enablePathTracing({ bounces, spp, denoiser, exposure, enableSky })` | Track 2 full path tracing, `denoiser` is `dlss_rr` or `fsr3` |
| `update()` | per-mode sync: camera only for hybrid GI, scene rebuild for path tracing, BLAS/TLAS submit for the ray-traced modes |
| `disable()` | stop the native passes and return to L0 |
| `dispose()` | release every resource the pipeline created |
| `mode` | current mode string |

Preset names accepted by `enablePreset`: `native`, `l0`, `l1_balanced`, `dxr_ultra`, `l2_dxr`,
`pathtrace`, `pathtrace_rr`.

## 5. MCP server: `@casimir-gpu/mcp`

Model Context Protocol `2024-11-05`, stdio by default, Streamable HTTP with `--http --port=3190`.
The server talks to a running `Casimir.exe` over `\\.\pipe\casimir_control_v1`. Director tools also
use CDP at `http://127.0.0.1:19222`; start Casimir with `--remote-debugging-port=19222` for those tools.

| Tool | Arguments |
| :--- | :--- |
| `casimir_open_scene` | `url` (required), `newTab`, `mode` (`play`, `studio`, `render`) |
| `casimir_set_graphics` | `enhanceLevel` 0-3, `featureMask`, `debugView` 0-5, `splitCompare` 0-1, `splitRatio`, `aoIntensity`, `giIntensity`, `ssrIntensity`, `exposure` |
| `casimir_capture_frame` | `view` (`final`, `depth`, `normals`, `ao`, `gi`, `refl`, `split`), `splitRatio`, `waitMs`; returns a base64 PNG |
| `casimir_get_diagnostics` | `exportBundle`; returns telemetry, tabs, console logs and auto-tune classification |
| `casimir_list_mounted_assets` | none; returns mount ids and `casimir-asset://` URIs, never disk paths |
| `casimir_render_video` | `mode` (`offline`, `realtime`), `codec` (`hevc10`, `h264`, `av1`, `prores`, `ffv1`, `png`), `res`, `fps`, `duration`, `spp`, `out`, `waitForCompletion` |
| `list_assets` | optional `includeMounts`; returns semantic assets and capabilities |
| `query_anchors` | `tag`, `kind`, `near`, `limit`; returns exact placement and surface bounds |
| `spawn_entity` | `assetId` plus optional anchor, transform, scale, and color |
| `attach_jolt_body` | `entityId`, motion type, shape, dimensions, mass, and material response |
| `set_anim_pose` | `entityId`, `pose`, speed, expression, walk target |
| `set_look_at` | `entityId`, camera/entity/world target, weight |
| `add_audio_lipsync` | authorized WAV/MP3 URI, timing, volume, loop, target character |
| `set_camera_shot` | preset, target, framing, orbit, dolly, and duration |
| `capture_preview` | 720p-or-smaller PNG MCP image plus frame metadata; optional `includeTelemetry` |
| `render_offscreen` | deterministic fixed-step MP4 render and state hash |
| `get_telemetry` | merged director and host telemetry |

Start it with `node packages/mcp-server/bin/casimir-mcp.mjs`, or `--http --port=3190` for a
long-lived server.

Machine-oriented package and workflow index: `llms.txt`.

## 6. Golden SDK samples

These standalone pages use procedural zero-royalty content and are each under
100 physical lines. Load them from `casimir://open-sdk/samples/`.

| Sample | Covers |
| :--- | :--- |
| `01_hello_dxr_scene.html` | DXR scene and upscaler selection |
| `02_skinned_viseme_actor.html` | Skinned actor, morph targets, visemes |
| `03_jolt_rigidbodies.html` | Jolt drop and batched frame sync |
| `04_character_raycast.html` | `CharacterVirtual`, rays, contact events |
| `05_offline_4k60_av_export.html` | Media Foundation export and WAV visemes |
| `06_director_one_shot.html` | Semantic `CasimirDirectorStage` workflow |

## 7. Agent skill

`skills/casimir/SKILL.md` is the agent-facing playbook: the mandatory capture-and-inspect loop,
level and feature recipes, headless video flags, and the failure modes worth checking before a
scene is declared done. Load it when an agent is asked to author or debug a 3D scene on Casimir.

## 8. Examples

All examples ship as `casimir://examples/<file>` inside Casimir.

| File | Covers |
| :--- | :--- |
| `01_cornell_box_plain_webgl.html` | Track 1 L1 and L2 on bare WebGL2 |
| `02_multipass_depth_safety.html` | main-scene depth selection across passes |
| `03_gpu_adapter_and_error_scope.html` | `getAdapterInfo`, DXC diagnostics, error scopes |
| `04_gpu_buffer_texture_compute.html` | buffers, textures, compute, all four composite modes |
| `05_gpu_canvas_depth_interop.html` | `CANVAS_COLOR`, `CANVAS_DEPTH` in custom HLSL |
| `06_gpu_dxr_blas_tlas_rayquery.html` | BLAS, TLAS, animated instances, RayQuery |
| `07_gpu_custom_pathtracer_denoiser.html` | custom tracer piped into `runDenoiserPass` |
| `08_threejs_adapter_hybrid_dxr.html` | `CasimirThreePipeline` legacy WebGL2 hybrid DXR interop |
| `09_webgpu_zero_copy_import.html` | `importWebGPUTexture`, `importWebGPUBuffer` |
| `10_sota_restir_megalights.html` | `runRestirDiPass` with 128 lights |
| `11_sota_restir_gi_radiance_cache.html` | `runRestirGiPass` on a Cornell Box |
| `12_webgpu_render_scale.html` | continuous dual-canvas WebGPU presentation |
| `13_gpu_sm66_bindless_64bit_atomics.html` | SM 6.6 Bindless 64-bit visibility buffer and Wave statistics |
| `14_gpu_mesh_shader_indirect_vrs.html` | Mesh shader, GPU count-buffer indirect dispatch, and VRS Tier 2 |
| `15_gpu_async_compute_transient_pool.html` | async timeline, transient aliasing, and DirectStorage status |
| `16_gpu_video_zerocopy_and_rtpso.html` | RTPSO, hardware video, and NVENC recording |
| `18_three_webgpu_native_renderer.html` | `@casimir-gpu/three` `CasimirD3D12Renderer` with WebGPU presentation shell (recommended template) |

## 9. Fallback contract

- `isNativeGpuAvailable()` and `client.isNative` are the only supported guards.
- With no host, every method returns `false`, `0`, `null`, an empty array or a resource with
  `handle === 0`. No exception is thrown.
- `mounts.fetchAsset` throws for a URI that is not `casimir-asset://`, in both native and fallback
  mode. That is a security rule, not a missing feature.
- Pipelines keep running: `pipeline.update()` returns `false` and your own `renderer.render` still
  draws the scene.

## 10. Known gaps

| Gap | Effect |
| :--- | :--- |
| Vulkan and Metal backends | interfaces only, no rendering |
| npm alpha publishing | configured; use the alpha tag and release verification script |
