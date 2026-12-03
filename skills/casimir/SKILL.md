---
name: casimir
description: Build, visually debug, and render cinema-grade 3D WebGPU/WebGL scenes and deterministic Code-to-Video outputs using Casimir's native DXR 1.1 Path Tracer, DLSS Ray Reconstruction, FSR 3.1, and MCP visual-feedback loop.
---

# Casimir AI Agent Skill

Use this skill when authoring high-craft 3D web experiences, shader scenes, Three.js / Babylon.js / PlayCanvas apps, or deterministic **Code-to-Video** renders backed by **Casimir** (`Casimir.exe` + `@casimir-gpu/mcp` + `@casimir-gpu/sdk`).

## 1. Visual-Feedback Authoring Loop (Mandatory)

Never code 3D scenes blind. Connect to `@casimir-gpu/mcp` and iterate with real GPU frame captures:

1. **Open the scene** via `casimir_open_scene({ url: "http://localhost:5173" })` (or `casimir://pathtrace/`).
2. **Set the graphics pipeline** via `casimir_set_graphics`:
   - `enhanceLevel: 3, featureMask: (1<<11) | (1<<8)` for Track 2 Hardware DXR Path Tracing + NVIDIA DLSS Ray Reconstruction.
   - `enhanceLevel: 2, featureMask: (1<<3)|(1<<4)|(1<<5)|(1<<6)|(1<<10)` for Track 1 Hybrid DXR + FSR 3.1 on existing WebGL/WebGPU apps.
3. **Inspect intermediate buffers** via `casimir_capture_frame`:
   - Call `{ view: "final" }` to inspect lighting, composition, reflections, and exposure.
   - Call `{ view: "normals" }` and `{ view: "depth" }` if geometry looks flat or AO looks wrong.
   - Call `{ view: "split", splitRatio: 0.5 }` for instant A/B before-and-after verification.
4. **Check telemetry & console logs** via `casimir_get_diagnostics` to catch WebGL/WebGPU shader errors, FPS drops, or AI Auto-Tuner classifications.

## 2. Authoring Track 2 Native Path-Traced Web Apps

Import `@casimir-gpu/sdk` (gracefully falls back to standard WebGL/WebGPU in Chrome/Firefox/Safari with zero errors):

```js
import { casimir, CASIMIR_LEVEL, CASIMIR_FEAT } from '@casimir-gpu/sdk';

if (casimir.isNative) {
  casimir.setEnhanceLevel(
    CASIMIR_LEVEL.TRACK2_PATHTRACE,
    CASIMIR_FEAT.PATH_TRACE | CASIMIR_FEAT.DLSS_RR
  );
  // Register meshes, PBR materials (metallic, roughness, ior, transmission, emissive), lights, and instances:
  const meshId = casimir.scene.addMesh(positions, normals, uvs, indices);
  const glassMat = casimir.scene.addMaterial({
    baseColor: [0.92, 0.98, 1.0, 1.0],
    roughness: 0.03,
    ior: 1.52,
    transmission: 0.95,
  });
  casimir.scene.setInstances([{ mesh: meshId, material: glassMat, transform: rowMajor3x4 }]);
  casimir.scene.setCamera({ viewMatrix, projMatrix, cameraPos, fovY: 0.85, spp: 2, maxBounces: 4 });
}
```

Or drop in `@casimir-gpu/adapters/three`, `@casimir-gpu/adapters/babylon`, or `@casimir-gpu/adapters/playcanvas` (**Tier 2 Zero-Abstraction-Cliff Pipelines**) so engine code stays 100% idiomatic without ever touching raw GPU handles or HLSL:

```js
import { CasimirThreePipeline } from '@casimir-gpu/adapters/three';

const pipeline = new CasimirThreePipeline(renderer, scene, camera);
pipeline.enableRayTracedShadows({ light: keyLight, softness: 0.35 });
// or: pipeline.enableMegaLights({ lights: my128Lights }); // ReSTIR DI stochastic 1-ray/pixel shadows!
// or: pipeline.enableRestirGI({ giStrength: 1.2 });       // Spatiotemporal ReSTIR GI!
// or: pipeline.enableHybridGI({ ao: true, bounceGI: true, reflections: true });
// or: pipeline.enablePathTracing({ bounces: 4, spp: 2, denoiser: 'dlss_rr' });
// In your render loop:
renderer.render(scene, camera);
pipeline.update();
```

## 2b. Authoring Custom Native Shaders & DXR Passes (Tier 1 `@casimir-gpu/gpu`)

For custom ray-traced effects, volumetric passes, or custom path tracers beyond WebGL/WebGPU, use the W3C-WebGPU-idiomatic Tier 1 API (`@casimir-gpu/gpu` / `window.casimir.gpu`):

```js
import { requestCasimirGpuDevice } from '@casimir-gpu/gpu';

const gpu = requestCasimirGpuDevice();
if (gpu.isNative) {
  gpu.pushErrorScope('validation');
  const vb = gpu.createBuffer({ data: new Float32Array(positions), usage: 0xF });
  const ib = gpu.createBuffer({ data: new Uint32Array(indices), usage: 0xF });
  const blas = gpu.createBLAS({ vertexBuffer: vb, vertexCount, vertexStride: 12, indexBuffer: ib, indexCount });
  const tlas = gpu.createTLAS({ instances: [{ blas, transform: [1,0,0,0, 0,1,0,0, 0,0,1,0] }] });
  const shader = gpu.createShaderModule({ hlsl: myRayQueryHlsl, entryPoint: 'CSMain', target: 'cs_6_5' });
  const pipeline = gpu.createComputePipeline({ shader });
  const outTex = gpu.createTexture({ width: 0, height: 0, format: 'rgba16float' });

  const enc = gpu.createCommandEncoder();
  enc
    .dispatchCompute({ pipeline, srvs: [tlas, gpu.CANVAS_COLOR, gpu.CANVAS_DEPTH], uavs: [outTex], workgroups: [w/8, h/8, 1], constants })
    .runDenoiserPass({ backend: 'dlss_rr', colorIn: outTex, colorOut: denoisedTex })
    .compositeToCanvas({ source: denoisedTex, mode: 'replace', opacity: 1.0 })
    .submit(true);
  const err = await gpu.popErrorScope();

  // Stage 2 Zero-Copy WebGPU Import (reads live Dawn VRAM GPUTexture/GPUBuffer directly):
  const importedTex = gpu.importWebGPUTexture(myWebGpuTexture);
  const importedBuf = gpu.importWebGPUBuffer(myWebGpuBuffer);

  // SOTA Built-in Atomic Passes (1-ray/px ReSTIR DI MegaLights & ReSTIR GI):
  enc.runRestirDiPass({ tlas, lightsBuffer, colorOut, lightCount: 128, invViewProj, cameraPos }).submit(true);
  enc.runRestirGiPass({ tlas, colorOut, invViewProj, cameraPos, giStrength: 1.2 }).submit(true);
}
```

## 3. Deterministic Code-to-Video Production

Always drive animation from the `requestAnimationFrame(timestampMs)` parameter (or `performance.now()`) rather than wall-clock deltas so Casimir's Virtual Clock produces 100% deterministic frames:

- **Via MCP**: `casimir_render_video({ mode: "offline", codec: "hevc10", res: "1920x1080", fps: 60, duration: 5, spp: 16, out: "C:\\cu_x\\captures\\shot.mp4" })`
- **Via Headless CLI**:
  ```powershell
  Casimir.exe --headless-render --url="http://localhost:5173" --res=1920x1080 --fps=60 --duration=5 --spp=16 --codec=hevc10 --out="C:\cu_x\captures\shot.mp4"
  ```
- **Supported Codecs (Hardware NVENC + LGPL-only)**: `hevc10` (10-bit HDR NVENC), `h264` (NVENC), `av1` (NVENC), `prores` (LGPL ProRes 422 HQ `.mov`), `ffv1` (LGPL lossless `.mkv`), `png` (lossless PNG sequence).

## 4. Authorized Local DirectStorage Assets

Never hardcode local filesystem paths in web code. Discover user-authorized mounts via `casimir_list_mounted_assets` and load assets strictly through `casimir-asset://<mount-id>/<relative-path>` via `casimir.mounts.fetchAsset(...)`.
