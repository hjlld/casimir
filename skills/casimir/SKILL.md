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

## `@casimir-gpu/gpu` Explicit D3D12 RHI Playbook

### Size the physical canvas first

Set `canvas.width` and `canvas.height` from the CSS client size and device-pixel ratio. Call `device.setTargetCanvasSize( width, height )`, then create color and depth textures at those same physical dimensions. Use the same width and height for a render pass viewport and scissor. A `300x150` default canvas presenting a larger target is a sizing bug.

### Record a minimal graphics frame

Compile vertex and pixel shaders as `vs_6_6` and `ps_6_6`, wait for both diagnostics, and create one pipeline. The typed defaults select RGBA8 UNORM, no culling, opaque blending, and no depth. Enable depth with `depthTest: true` and `depthWrite: true`; D32 is then selected without a magic format number.

```js
const pipeline = device.createGraphicsPipeline( {
  vertexShader,
  fragmentShader: pixelShader,
  inputStreams: [
    { semanticName: 'POSITION', format: VertexFormat.FLOAT2, alignedByteOffset: 0, stride: 20 },
    { semanticName: 'COLOR', format: VertexFormat.FLOAT3, alignedByteOffset: 8, stride: 20 },
  ],
} );
device.createCommandEncoder()
  .beginRenderPass( { colors: [ { texture: colorTarget, loadOp: 'clear', clear: [ 0.03, 0.04, 0.06, 1 ] } ] } )
  .setViewportScissor( { x: 0, y: 0, width: physicalWidth, height: physicalHeight } )
  .drawIndexed( { pipeline, vertexBuffers: [ { buffer: vertices, stride: 20 } ], indexBuffer: indices, indexFormat: 'uint32', indexCount: 3 } )
  .endRenderPass()
  .compositeToCanvas( { source: colorTarget, mode: 'replace' } )
  .submit( true );
```

`submit` pumps the accepted frame. Do not call `device.pumpFrame()` a second time for the same submission.

### Respect HLSL register packing

HLSL constant buffers pack declaration order into 16-byte registers. In `cbuffer Params : register(b0) { float scale; float3 tint; };`, `scale` is at byte 0 and `tint` starts at byte 4, not byte 16 as GLSL `std140` would place it. Do not hand-calculate offsets. After compilation, call `device.getShaderReflection( shader )`, construct `new CBufferPacker( reflection, { cbuffer: 'Params' } )`, call `packer.set( name, value )`, and upload with `packer.writeToBuffer( device, constantBuffer )`.

### Address bindless resources by descriptor slot

Create bindless textures or buffers, then resolve each slot with `device.getDescriptorIndex( resource, 'srv' )` or `'uav'`. Pass the integer slots through constants or a storage buffer. In SM 6.6 HLSL, address resources through `Texture2D<float4> texture = ResourceDescriptorHeap[ NonUniformResourceIndex( slot ) ];` or `RWTexture2D` for writes. Never pass a resource handle where the shader expects a descriptor slot.

### Submit compute and cross-queue timelines

Compile compute as `cs_6_6`, await compilation, and create `device.createComputePipeline( { shader, bindless: true } )`. Record direct work with `encoder.dispatchCompute`, and asynchronous work with `encoder.dispatchAsyncCompute`. For producer/consumer work on different queues, create a fence with `device.createFence( 0 )`, then record `.queueSignal( 'compute', fence, step ).queueWait( 'direct', fence, step )` with one monotonically increasing value.

### Choose advanced stages explicitly

- Mesh shaders: compile `as_6_6` and/or `ms_6_6`, create `device.createMeshPipeline`, and call `encoder.dispatchMesh` without vertex-buffer input assembler state.
- Ray tracing: create geometry buffers and a BLAS with `device.createBLAS`, create a TLAS with `device.createTLAS`, and update instance transforms with `encoder.updateTLAS`. Inline `RayQuery` work belongs only in shaders compiled for the matching DXR feature.
- VRS Tier 2: create an `r8uint` texture with `TextureUsage.SHADING_RATE`, write `ShadingRate` values, and bind `vrs: { shadingRateImage, baseShadingRate, shadingRateCombiner }` to `beginRenderPass`.
- DirectStorage and video: pass a relative URL or an HTTP(S) asset URL to `device.loadAssetToBuffer`, `device.loadAssetToTexture`, or `device.createVideoTexture`. Resolve paths relative to the tutorial page so the Browser can fetch and authorize them. Advance hardware decode with `encoder.stepVideoTexture`, and present only after decoded-frame telemetry advances.

Check `device.getAdapterInfo().features` before relying on an advanced stage. A missing feature is an explicit unsupported state, not permission to draw a different workload under the same example name.

## `@casimir-gpu/three` Scene and Native Pipeline Playbook

### Map a single-file tutorial

Use one import map so ordinary Three.js imports resolve to the native package in Casimir Browser:

```html
<script type="importmap">
{
	"imports": {
		"three": "../packages/three/index.mjs",
		"@casimir-gpu/three": "../packages/three/index.mjs",
		"@casimir-gpu/three/addons/": "../packages/three/addons/",
		"@casimir-gpu/three/tsl": "../packages/three/tsl.mjs",
		"@casimir-gpu/gpu": "../packages/gpu/index.mjs",
		"@casimir-gpu/gpu/binary-command-encoder": "../packages/gpu/binary-command-encoder.mjs",
		"@casimir-gpu/gpu/cbuffer-packer": "../packages/gpu/cbuffer-packer.mjs"
	}
}
</script>
```

Use `renderer.setPixelRatio( devicePixelRatio )` and `renderer.setSize( width, height )` for physical targets. Call `await renderer.ready( scene )` before the first `renderer.render( scene, camera, dt )`. `renderer.inspectRenderGraph()` reports executed passes, dependencies, resources, timing when available, and the device error snapshot.

### Match HLSL materials to the native rasterizer

`NativeRenderer` converts Three's projection to D3D12 clip space. For a custom shader that multiplies its own view-projection matrix, negate column 1's Y component and remap Z with `0.5 * ( z + w )` in every column before upload:

```js
const projection = camera.projectionMatrix.clone();
const e = projection.elements;
for ( let column = 0; column < 4; column ++ ) {
	const y = column * 4 + 1, z = column * 4 + 2, w = column * 4 + 3;
	e[ y ] = - e[ y ];
	e[ z ] = 0.5 * ( e[ z ] + e[ w ] );
}
const mvp = projection.multiply( camera.matrixWorldInverse ).multiply( model.matrixWorld );
material.setUniform( 'mvp', mvp.elements );
```

Reflect registers through DXC and let `HLSLMaterial` pack named uniforms. Sample bindless textures with `Texture2D<float4> tex = ResourceDescriptorHeap[ NonUniformResourceIndex( texIndex ) ];`. Call `material.setUniform( name, value )` each frame: a compiled material queues a reflected buffer upload and does not recreate its shader modules or pipeline.

### Upstream r187 node materials

Use the unified `@casimir-gpu/three` root for scene objects and material classes. Import TSL builders and matching node materials from `@casimir-gpu/three/tsl`; addons stay under `@casimir-gpu/three/addons/*`.

```js
import { MeshStandardNodeMaterial, uniform, texture, uv, hlslFn } from '@casimir-gpu/three/tsl';

const gain = uniform( 0.5 );
const glow = hlslFn( 'float3 glow( float3 color, float amount ) { return color * amount; }' );
const material = new MeshStandardNodeMaterial();
material.colorNode = texture( colorMap, uv() );
material.emissiveNode = glow( { color: material.colorNode, amount: gain } );
material.roughnessNode = gain;
await renderer.ready( scene );
gain.value = 0.8;
```

Changing a `UniformNode.value` or swapping a `TextureNode.value` updates the next reflected draw without changing the HLSL structural key. Inspect the generated pair with `renderer.debug.getNodeMaterialShader( material )`. `hlslFn` accepts a complete HLSL function declaration and remains callable from ordinary TSL expressions.

### Render compute output without a CPU loop

Allocate a storage buffer with storage and vertex usage, then expose the same native resource as a geometry attribute:

```js
const positions = new StorageBuffer( particleCount * 16, {
	device: renderer.device, stride: 16, itemSize: 4,
	usage: BufferUsage.STORAGE | BufferUsage.VERTEX | BufferUsage.COPY_DST,
} );
geometry.setAttribute( 'position', positions.asBufferAttribute( 3, 0, 16 ) );
```

Compile a `cs_6_6` `ComputePass`, call `renderer.renderGraph.insertPassBefore( 'OpaqueForwardPass', computePass )`, and update named uniforms with `computePass.setUniform( name, value )`. Compute writes the same VRAM resource the vertex input assembler reads; do not upload a second JavaScript copy.

### Choose native asset and acceleration services

- Geometry clusters: `MeshletAsset.fromGeometry( geometry, options )`, `new MeshletMesh( asset, material, options )`, and `await meshlet.readStatisticsAsync()`.
- Compressed textures: `new KTX2Loader( device ).loadAsync( url )` decodes KTX2 to native GPU blocks without a WASM transcoder or worker pool.
- Direct transfers: `new DirectAssetLoader( device ).loadToStorageBuffer( uri, options )` accepts a relative or HTTP(S) URL such as `'./assets/scene.bin'`.
- Scene assets: `new GLTFLoader( { device, ktx2Loader } ).loadAsync( url )`, then drive `gltf.animations` with `AnimationMixer`.
- Hardware picking: `new GpuRaycaster().setFromCamera( ndc, camera )` and `await raycaster.intersectSceneAsync( renderer, scene )` use DXR 1.1 acceleration structures.
- Video: `new HardwareVideoTexture( device, uri, options )`, `await texture.ready()`, then advance playback through `renderer.render( scene, camera, dt )`; bindless material sampling reads the decoder's native texture.

## `@casimir-gpu/three` Ray Tracing, ReSTIR, Upscaling, and Post-Processing Playbook

### Compose DXR passes with denoising

`DXRShadowPass`, `DXRReflectionPass`, `RTAOPass`, `ReSTIRDIPass`, and `ReSTIRGIPass` declare `needsGBuffer`. Inserting one into the render graph makes `NativeRenderer.ready()` compile the on-demand G-Buffer. Each pass reads depth, normals, roughness, motion vectors, and material data through the G-Buffer and obtains its TLAS from `AccelerationStructureManager`; the pass writes its stochastic signal to `outputResource`.

Those signals are inputs, not final presentation. Insert the producer before `ATrousDenoisePass`, set that pass's matching `shadowPass`, `reflectionPass`, `aoPass`, `restirDiPass`, or `restirGiPass`, and use `compose: true`. The denoiser snapshots the lit frame, runs the requested edge-aware iterations, then composites the filtered and sibling channels back onto the current `frameTarget` before `CompositePass`:

```js
const shadowPass = new DXRShadowPass( { id: 'AreaShadows', mode: 'rayquery', samplesPerPixel: 4 } );
renderer.renderGraph.insertPassBefore( 'CompositePass', shadowPass );
renderer.renderGraph.insertPassBefore( 'CompositePass', new ATrousDenoisePass( {
	id: 'ShadowDenoise', iterations: 3, compose: true, shadowPass,
} ) );
```

Toggling a producer disables that channel, but keep the composing denoiser enabled so the snapshot restores the unprocessed color instead of replacing the frame. Confirm the G-Buffer, `outputResource.handle`, and both executed passes through `renderer.inspectRenderGraph()`.

### Accumulate path tracing and reconstruct rays

`PathTracingPass( { samplesPerFrame, maxBounces, fireflyClamp, takeover: true } )` writes the accumulated image directly into `frameTarget`. Stationary frames raise `sampleCount`; a camera, scene, or light-table signature change resets accumulation to one. Use `DLSS( { mode: 'quality', rayReconstruction: true } ).attach( renderer )` only after `DLSS.isRayReconstructionSupported( device )` succeeds. Ray Reconstruction consumes the available G-Buffer guides, so retain the native progressive image as the fallback on adapters without the capability.

### Attach upscalers and post passes

`DLSS`, `FSR3`, `Reflex`, exposure, bloom, tone mapping, depth of field, motion blur, TAA, FXAA, and `HLSLPostPass` register themselves with `attach( renderer )`. Vendor features are published during native device warmup: call `await renderer.ready( scene )`, query capabilities, attach vendor passes, then call `renderer.ready( scene )` again so their guide requirements compile before the first `renderer.render()`. Do not insert a vendor upscaler after already submitting scene frames; Streamline expects its pass to be present before graph execution begins. Set the quality mode before the first upscaled frame, and dispose the previous upscaler before attaching a replacement because it owns the renderer's resolution scale and jitter. Reflex mode changes remain command-timeline state.

Post passes chain through the renderer's current color target. A typical HDR chain attaches `AutoExposurePass`, `BloomPass`, and `ToneMappingPass( { mode: 'agx', exposure: autoExposure } )` in order. Lens and temporal passes such as `DepthOfFieldPass`, `MotionBlurPass`, and `TAAPass` request G-Buffer guides, while `FXAAPass` and `HLSLPostPass` need only the current color target. Use `HLSLPostPass` typed uniforms for live grading and `setEnabled` for A/B comparison; disabling TAA clears projection jitter.

After rendering, inspect `renderer.inspectRenderGraph()` for pass execution and `renderSize` versus `displaySize`. Read `device.getAdapterInfo().vendor` for the evaluated DLSS, FSR, and Reflex state. A declared pass is not evidence of execution; report `dlssSrEvaluated`, `dlssRrEvaluated`, `fsr3Evaluated`, or `reflexMode` only from adapter telemetry.

## `@casimir-gpu/jolt-physics` Simulation, Export, Director, and SDK Playbook

### Add physics and SDK client imports to a single file

Extend the native Three import map with the workspace packages when the tutorial uses native Jolt physics or the host-safe SDK facade:

```html
<script type="importmap">
{
	"imports": {
		"three": "../packages/three/index.mjs",
		"@casimir-gpu/three": "../packages/three/index.mjs",
		"@casimir-gpu/three/addons/": "../packages/three/addons/",
		"@casimir-gpu/gpu": "../packages/gpu/index.mjs",
		"@casimir-gpu/jolt-physics": "../packages/jolt-physics/index.mjs",
		"@casimir-gpu/sdk": "../packages/sdk/index.mjs"
	}
}
</script>
```

### Drive native bodies and characters on a fixed step

Call `requestPhysics()` and `getPhysicsCapabilities()` before relying on Jolt. Construct `PhysicsWorld` with explicit capacity and gravity, add native bodies or call `createCharacter()`, and advance with a fixed `1 / 60` step before rendering. Character movement comes only from `updateCharacter()`; do not duplicate collision resolution in JavaScript. Read `lastStepStats`, contact drain counters, and raycast hits as evidence.

Keep ownership explicit. Remove constraints before removing the bodies they reference, remove characters before their render objects, and dispose the world after its scene. `PhysicsWorld.dispose()` performs this order for owned records, but interactive rebuild code must follow the same order when it removes individual links.

### Record deterministic frames and audio

`OfflineExporter( renderer, scene, camera, options )` captures the renderer's current dimensions, camera projection and render state (or accepts `renderFrame` and `recordTarget` callbacks to decouple recording from `NativeRenderer.render`). Drive every visible value from `onStep( { frameIndex, timeSec, ... } )` using the supplied exact time rather than page clocks or `requestAnimationFrame`. Request a hardware codec through `codec` (`'h264'`, `'hevc'`, `'hevc-10bit'`, `'av1'`, `'av1-10'`), optional `hdrTransfer: 'sdr' | 'pq'`, `fps`, `frameCount`, and a sanitized single-segment `fileName` such as `'capture.mp4'`; Casimir Browser chooses the managed export directory. Add synchronized audio with relative/HTTP(S) `.wav` / `.mp3` entries or in-memory `pcm` (`Float32Array` / `AudioBuffer`) in `audioTracks`.

Always await `renderRange()` inside `try` and `await exporter.dispose()` in `finally`. Verify the writer's completed frame count, GPU error sequence, and that live renderer dimensions and projection matrix match their pre-export snapshots. Resume the preview only after disposal.

### Native depth, jitter, shadow, and command-budget contracts

- **Depth convention**: `NativeRenderer` defaults to Reversed-Z (`near = 1`, `far = 0`). Both OpenGL-convention (`coordinateSystem = 2000`) and WebGPU-convention (`coordinateSystem = 2001`, optional `_reversedDepth`) cameras map cleanly to D3D12 `[0, 1]` without double-remapping.
- **Jitter & motion vectors**: `setJitter( x, y )` shifts clip space by `(+x, +y)` pixels (`+x` right, `+y` down — opposite sign to `camera.setViewOffset`). NodeMaterials receive jitter via `casimirJitter` (opt out with `material.receiveJitter = false`) while keeping `cameraProjectionMatrix` unjittered. Built-in G-Buffer motion vectors are `RG16F` `prevUv - currUv`.
- **Shadow defaults**: `Object3D.castShadow` and `Object3D.receiveShadow` default to `true`. Set them `false` on skyboxes or non-shadowed helpers.
- **Per-frame command budget**: Native command streams cap at `2 MiB` per submitted frame; inspect `renderer.getCommandStreamStats()`. Unexecuted RenderGraph passes always report `timing: null`.

### Choreograph Director shots and WAV visemes

`DirectorStage( { renderer, scene, camera, exposeGlobal, physicsWorld } )` owns named anchors, entities, camera shots, physics synchronization, and audio tracks. Use `spawnEntity`, `setLookAt`, `setCameraShot`, then `step()` before `renderer.render()`. `computeStateHash()` hashes public transforms, shots, audio, and viseme state; reset to the same timeline point before each comparison instead of assuming asynchronous side effects are deterministic.

Decode deterministic mouth motion with `buildVisemeEnvelopeFromWav( wavBytes, { fps } )` and `sampleVisemeWeights()`, or attach it through `await stage.addAudioLipsync( { entityId, wav, loop } )`. Envelope weights include `jawOpen`, `visemeAa`, `visemeEe`, `visemeOo`, and `energy`. Pass the same authorized WAV URI to `OfflineExporter` when rendering a video with speech.

### Publish renderer health through the SDK client

`createClient()` is host-safe and reports `isNative`, `version`, and `capabilities`. After constructing `NativeRenderer`, call `client.bindRenderer( renderer )`; each render publishes a runtime health snapshot. `getRuntimeHealth()` returns schema `2.0.0` with revision, active pass identifiers, render graph state, resource counts, and errors. Toggling a pass changes the next snapshot after it has actually been recorded. Display `renderer.inspectRenderGraph()` for details and `getRuntimeHealth()` for the host-facing health contract rather than maintaining a second pass list.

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
