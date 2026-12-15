# @casimir-gpu/three

`@casimir-gpu/three` brings Casimir's native D3D12 renderer, deterministic
physics bridge, semantic director stage, and offline movie exporter to Three.js.
It works with ordinary Three.js scenes and does not require custom scene or
material base classes.

Dual-licensed under MIT OR Apache-2.0.

## Features

- `CasimirD3D12Renderer` for native D3D12 rendering and WebGPU presentation.
- `CasimirStorageBuffer` and `CasimirComputePass` for native particle, boid,
  cloth, fluid, procedural simulation, and custom post-processing workloads.
- `CasimirVideoTexture` for hardware-decoded NVDEC video bound directly as a
  zero-copy PBR material texture.
- Transparent multi-primitive GLB scene synchronization with per-material
  draws, shared skeletons, static instances, and BLAS refits.
- `getRuntimeHealth()` with authoritative DXR pass and error-sequence data.
- Ray-traced shadows, hybrid global illumination, reflections, volumetrics,
  post-processing, and upscaling controls.
- `CasimirPhysicsWorld` for deterministic Jolt simulation.
- `CasimirDirectorStage` for entities, anchors, animation, gaze, camera shots,
  audio, and state hashing.
- `CasimirOfflineExporter` for fixed-step MP4 recording.
- Modal export progress with page animation-frame suppression and cancellation.
- WAV viseme generation and sampling.
- Safe fallback behavior in standard browsers and Node.js.

## Install

```sh
npm install @casimir-gpu/three@alpha
```

## Quick Start

```js
import * as THREE from 'three';
import {
  CasimirD3D12Renderer,
} from '@casimir-gpu/three';

const canvas = document.querySelector('canvas');
const renderer = new CasimirD3D12Renderer({
  canvas,
  width: canvas.clientWidth,
  height: canvas.clientHeight,
});

await renderer.init();

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  50,
  canvas.clientWidth / canvas.clientHeight,
  0.1,
  1000,
);
camera.position.z = 5;

function animate() {
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);
```

Run `renderer.getRuntimeHealth()` for a unified renderer and physics health
snapshot. The result uses active GPU passes as the authority for `dxrActive`.

Call `await renderer.init()` before the first render so the renderer can choose
the native WebGPU presentation shell when it is available.

## Modular Subpath Exports

| Area | Public surface | Native path |
| :--- | :--- | :--- |
| Renderer | `CasimirD3D12Renderer`, `createCasimirRenderer`, runtime parity | D3D12 renderer and WebGPU presentation, with safe fallback |
| Materials | `materials`, TSL, and HLSL material bridges | Native material and shader integration |
| Meshlets and ray tracing | `meshlet`, `raytracing` | Native D3D12 AS + MS culling and meshlets, DXR ray tracing |
| Compute and video | `compute`, `video` | True GPU compute and hardware NVDEC video textures |

Geometry culling and meshlets use the native D3D12 amplification/mesh-shader
path in `CasimirMeshletMesh`; they are not compute-emulated. Storage buffers
and compute passes are for actual GPU compute and async-compute workloads.
Import the focused entry points with `@casimir-gpu/three/compute` and
`@casimir-gpu/three/video`, or from `@casimir-gpu/three`.

## Native Compute and Hardware Video

```js
import {
  CasimirComputePass,
  CasimirStorageBuffer,
  CasimirVideoTexture,
} from '@casimir-gpu/three';
import { requestCasimirGpuDevice } from '@casimir-gpu/gpu';

const gpu = requestCasimirGpuDevice();
if (renderer.isNative && gpu.isNative) {
  const state = new CasimirStorageBuffer(new Float32Array(4096 * 4), {
    gpu,
    itemSize: 4,
    vertex: true,
  });
  const pass = new CasimirComputePass({
    hlsl,
    bindless: false,
    workgroups: [64, 1, 1],
    uavs: [state],
  });
  renderer.compute(pass);

  const screen = new CasimirVideoTexture(
    'casimir-asset://media/screen.mp4',
    { gpu, loop: true, autoplay: true, muted: true },
  );
  pbrMaterial.map = screen;
}
```

`CasimirComputePass` supports fixed SRV/UAV slots, SM 6.6 Bindless descriptor
indices through `constants`, indirect dispatch, and explicit async-queue
fences. `renderer.computeAsync()` selects the async queue; pass
`{ prepass: true }` to record it into the renderer's next native prepass.
`CasimirVideoTexture` validates mounted `casimir-asset://` URIs and resolves
its native Bindless SRV without CPU readback or a staging copy.

All optional compute and video modules are safe to import and construct in Node and standard
browsers. Check `renderer.isNative` or `gpu.isNative` before scheduling native
work; `compute()` and `computeAsync()` return `false` on the fallback path.

## Director and Physics

```js
import {
  CasimirD3D12Renderer,
  CasimirDirectorStage,
} from '@casimir-gpu/three';

const renderer = new CasimirD3D12Renderer({ canvas });
await renderer.init();

const stage = new CasimirDirectorStage({ renderer });
const actor = stage.spawnEntity({
  assetId: 'character_actor',
  anchorId: 'center_stage',
});

stage.setAnimPose(actor.entityId, {
  action: 'walk',
  walkTo: [0.8, 0, 0.2],
});
stage.setLookAt(actor.entityId, 'camera', { weight: 0.9 });
stage.setCameraShot({
  preset: 'dolly',
  targetEntityId: actor.entityId,
  durationSec: 3,
});
```

The director stage uses an explicit timeline. Advance it with `stage.step()`,
an exporter `onStep` callback, or another deterministic clock.

Physics simulations should use one `CasimirPhysicsWorld`, a fixed timestep,
one `syncTransforms()` call per frame, and reusable typed arrays for raycasts.

## Offline Export

```js
import {
  CasimirOfflineExporter,
} from '@casimir-gpu/three';

const exporter = new CasimirOfflineExporter(renderer, scene, camera, {
  width: 1920,
  height: 1080,
  fps: 60,
  codec: 'h264',
  outputPath: 'casimir-asset://exports/demo.mp4',
  showProgressOverlay: true,
  pausePageRaf: true,
  overlayTitle: 'Rendering Demo',
  onStep({ dt, timeSec }) {
    advanceScene(dt, timeSec);
  },
});

const result = await exporter.renderRange({ totalFrames: 60 });
console.log(result.recorderStats);
await exporter.dispose();
```

When `showProgressOverlay` is true and a document body exists, the exporter
adds a top-level modal overlay with progress, rate, elapsed time, ETA, and a
Cancel button. The overlay is removed when rendering finishes, fails, or is
cancelled.

When `pausePageRaf` is true, page `requestAnimationFrame` calls are queued for
the duration of the export. The exporter advances rendering from its explicit
frame loop and restores the original animation-frame functions and queued
callbacks when it exits. The result reports `rafCallbacksSuppressed`,
`overlayShown`, and `cancelled`.

Output files and audio inputs must use authorized `casimir-asset://` URIs.

## Browser and Runtime Compatibility

In Casimir, the renderer and exporter use the native D3D12 rendering path and
hardware recording support. In a standard browser or Node.js, imports remain
safe and supported fallback objects are returned.

Use capability checks before enabling native-only effects. Applications should
provide their usual Three.js renderer as a fallback when they also run outside
Casimir.

Website and Documentation: https://casimir.graphics
