# `@casimir-gpu/three`

Dual-licensed under **MIT OR Apache-2.0**.

This package provides the native DirectX 12 path for Three.js scenes while keeping
the original adapter API available. The integration is structural: ordinary
`Scene`, `Mesh`, `BufferGeometry`, material, camera, and light objects do not
need to inherit from package-owned base classes.

## Imports

```js
import {
  CasimirD3D12Renderer,
  CasimirMeshletAsset,
  DirectStorageLoader,
  SceneSyncBridge,
} from '@casimir-gpu/three';
import { bindlessTexture, vec2, vec4 } from '@casimir-gpu/three/tsl';
```

The legacy classes remain available for source compatibility:

```js
import {
  CasimirThreeAdapter,
  CasimirThreePipeline,
  ChromeUnlimitedThreeAdapter,
} from '@casimir-gpu/three/compat';
```

## Best Practice: WebGPU Presentation Shell

For all new pages built with `@casimir-gpu/three`, **prefer the WebGPU presentation shell** by
calling `await renderer.init()` before starting the render loop:

```js
import { CasimirD3D12Renderer } from '@casimir-gpu/three';

const renderer = new CasimirD3D12Renderer({
  canvas,
  width: canvas.clientWidth,
  height: canvas.clientHeight,
  // Optional: pair with Three.js WebGPURenderer for standard-browser fallback
  // fallbackRendererFactory: (el) => new THREE.WebGPURenderer({ canvas: el, antialias: true }),
});

// Best practice: initialize the WebGPU presentation shell (D3D12-native, zero D3D11 bridge)
await renderer.init();

function animate() {
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
```

Why WebGPU is the recommended presentation shell for new `@casimir-gpu/three` pages:

- **Direct D3D12 alignment**: On Windows, WebGPU runs natively on D3D12, eliminating the
  D3D12-to-D3D11 shared-texture bridge required by WebGL2 presentation canvases.
- **Native top-down orientation**: WebGPU swapchains match D3D12 rasterizer coordinates directly
  (`presentFlipY = 0`), avoiding per-frame vertical flip overhead and keeping deferred and forward
  transparent passes aligned.
- **Consistent standard-browser fallback**: Pairing `await renderer.init()` with a WebGPU fallback
  renderer keeps the same async lifecycle across Casimir and standard browsers while still letting
  TSL materials target WGSL when running outside Casimir.
- **Future-ready presentation**: Leaves the canvas ready for high-bit-depth / HDR presentation and
  zero-copy WebGPU resource interop (`importWebGPUTexture` / `importWebGPUBuffer`).

### Compatibility and synchronous fallback

- `presentationContext` defaults to `'auto'`: `await renderer.init()` selects WebGPU first and
  falls back cleanly to WebGL2 if WebGPU is unavailable. Pass `presentationContext: 'webgl2'` only
  when explicitly targeting a legacy WebGL2 presentation shell.
- Existing callers that invoke `render()` or `primeFrame()` synchronously without calling `init()`
  continue to work via lazy WebGL2 context acquisition.
- Do **not** call `canvas.getContext('webgl2')` on the same `<canvas>` before `renderer.init()`,
  because the HTML Canvas specification locks a canvas to its first acquired context type.
- Inspect `renderer.presentationBackend` or `renderer.getStats().presentationBackend`
  (`'webgpu' | 'webgl2' | 'fallback' | 'none'`) to verify the active shell at runtime.

Reference example: `casimir://examples/18_three_webgpu_native_renderer.html`.

## G-Buffer material programs

The TSL entry point exposes engine-neutral programs for standard opaque PBR,
emissive, and forward-glass surfaces:

```js
import {
  buildStandardPbrGBufferShader,
  buildEmissiveGBufferShader,
  buildGlassForwardShader,
} from '@casimir-gpu/three/tsl';
```

Material channel layouts are declared by the application's scene JSON. The
loader maps both logical modes and supported legacy packing names to the same
generic `NORMAL_MAP_MODE` and `METALLIC_AO_MODE` table layout.

## 3A lighting pipeline

The renderer composes focused native passes under `passes/`:

- `pbr_common_hlsl.mjs`: physical light decoding, IES-style lobes, source
  radius, multi-scattering GGX, and horizon specular occlusion.
- `rt_hit_eval_hlsl.mjs`: bindless TLAS hit lookup for albedo, emissive, UV,
  and triangle normals.
- `restir_di_pass.mjs`: temporal light reservoirs and DXR soft-shadow rays.
- `restir_gi_pass.mjs`: two-bounce indirect lighting and short-range contact AO.
- `physics_bridge.mjs`: Tier 2 native Jolt world, batched transforms, rays,
  contact events, constraints, and CharacterVirtual. `maxBodies: 1024`
  preallocates the reusable TypedArray snapshot buffers used by Phys-3 stress
  scenes.
- `rt_reflection_pass.mjs`: roughness-adaptive DXR reflections and temporal
  filtering.
- `volumetric_fog_pass.mjs`: half-resolution height/distance haze, god rays,
  and local light scattering.
- `post_agx_pass.mjs`: multi-scale bloom, AgX, Lift/Gamma/Gain grading,
  vignette, and film grain.

Applications configure only physical inputs and look-development parameters:

```js
renderer.setAtmosphere({
  godRayStrength: 0.2,
  hazeDensity: 0.004,
  hazeHeightFalloff: 0.2,
});
renderer.setPostProcess({ bloomLevels: 4, vignette: 0.12 });
renderer.setColorGrading({ saturation: 0.83, contrast: 1.04 });
```

The final compute stage writes a top-down `_recordTarget` for recording and a
single Y-flipped `_canvasTarget` for WebGL2 presentation. AO and RTAO affect
only indirect terms.

## Deterministic offline export

`CasimirOfflineExporter` drives simulation and rendering from an explicit fixed
timestep. It does not use real elapsed time or `requestAnimationFrame` to decide
animation and physics state.

```js
import {
  CasimirD3D12Renderer,
  CasimirOfflineExporter,
} from '@casimir-gpu/three';

const exporter = new CasimirOfflineExporter(renderer, scene, camera, {
  width: 3840,
  height: 2160,
  fps: 60,
  codec: 'hevc10',
  bitrateMbps: 60,
  warmupFrames: 12,
  physicsWorld,
  outputPath: 'casimir-asset://exports/demo_4k60.mp4',
  audioTracks: [
    { uri: 'casimir-asset://exports/voice.wav', startSec: 0.25 },
    { uri: 'casimir-asset://exports/bgm.mp3', volume: 0.35, loop: true },
  ],
  onStep({ timeSec, dt, isWarmup }) {
    updateAnimation(timeSec, dt, { isWarmup });
  },
});

await exporter.start();
const result = await exporter.renderRange({
  totalFrames: 180,
  onProgress({ completedFrames, totalFrames }) {
    console.log(completedFrames, totalFrames);
  },
});
console.log(result.recorderStats);
console.log(result.audioTrackCount);
await exporter.dispose();
```

Warmup frames advance temporal render history but never advance the physics
world or enter the encoder. Recording submits the renderer's top-down record
target directly to the native shared D3D11/NVENC bridge. The output must be a
write-authorized `casimir-asset://` URI ending in `.mp4` or `.mkv`.

Each audio track is read-authorized through the same mount broker as other
assets. Up to eight WAV or MP3 tracks are resampled to 48 kHz stereo, delayed,
mixed, and encoded with FFmpeg's built-in LGPL AAC encoder while the HEVC stream
is copied without recompression.

## Deterministic WAV visemes

`buildVisemeEnvelopeFromWav()` parses integer PCM and 32-bit IEEE-float WAV
files directly. It returns 60 Hz-aligned `jawOpen`, `visemeAa`, `visemeEe`,
`visemeOo`, and `energy` channels without depending on Web Audio decoding.

```js
import {
  buildVisemeEnvelopeFromWav,
  sampleVisemeWeights,
} from '@casimir-gpu/three';

const bytes = await (await fetch('casimir-asset://voice/dialogue.wav')).arrayBuffer();
const envelope = buildVisemeEnvelopeFromWav(bytes, { fps: 60 });

onFrame(({ timeSec }) => {
  const pose = sampleVisemeWeights(envelope, timeSec);
  face.morphTargetInfluences[0] = pose.jawOpen;
});
```

## Director stage

`CasimirDirectorStage` is the semantic layer used by Web 3D tools, code-first
video agents, and MCP director tools. It owns entities, named anchors, camera
shots, skinned actions, gaze, Jolt body bindings, audio tracks, WAV visemes,
telemetry, and deterministic state hashing. The class does not statically import
Three.js or require the native host, so importing and inspecting the asset and
anchor catalog is safe in Node and standard browsers.

```js
import {
  CasimirD3D12Renderer,
  CasimirDirectorStage,
} from '@casimir-gpu/three';

const renderer = new CasimirD3D12Renderer({ canvas });
await renderer.init();

const stage = new CasimirDirectorStage({
  renderer,
  scene,
  camera,
});
const assets = stage.listAssets();
const anchors = stage.queryAnchors({ tag: 'actor' });
const actor = stage.spawnEntity({
  assetId: 'character_actor',
  anchorId: 'center_stage',
});

stage.setAnimPose(actor.entityId, {
  action: 'walk',
  walkTo: [0.8, 0, 0.2],
  expression: 'focused',
});
stage.setAnimPose(actor.entityId, {
  action: 'talk',
  additive: true,
});
stage.setLookAt(actor.entityId, 'camera', { weight: 0.85 });

await stage.addAudioLipsync({
  uri: 'casimir-asset://showcase/dialogue.wav',
  targetEntityId: actor.entityId,
});
stage.setCameraShot({
  preset: 'dolly',
  targetEntityId: actor.entityId,
  distance: 7,
  elevation: 2.8,
  dollyEnd: [5.5, 3, 5.2],
  durationSec: 3,
});

const video = await stage.renderOffscreen({
  outputPath: 'casimir-asset://exports/director.mp4',
  width: 1920,
  height: 1080,
  fps: 60,
  totalFrames: 180,
});
console.log(video.stateHash, stage.getTelemetry());
await stage.dispose();
```

`step(dt, timeSec)` and the exporter's `onStep` callback are the only timeline
inputs. The stage never samples wall-clock time or random values. Its 16-digit
FNV-1a state hash covers entity transforms, bone matrices, morph weights, action
time, gaze, physics-bound entity transforms, and the camera.

Anchors expose both a placement point and bounds with an explicit `surfaceY`.
Spawning with `anchorId` places the asset's local minimum Y on that surface.
`drop_zone` is useful for stacked physics demonstrations; `table_top` adds a
known elevated surface without guessing coordinates.

External assets register a `casimir-asset://` identifier, dimensions,
capabilities, and an optional object factory. Built-in procedural assets cover
an actor, crates, spheres, capsules, pillars, a table, and the stage floor.

## Runtime behavior

Native rendering requires the Casimir host. Standard browsers and Node receive
the declared fallback behavior and do not require the native host to be present.
Virtual assets always use `casimir-asset://` URIs; package APIs reject filesystem
URIs before any fetch or GPU upload.
