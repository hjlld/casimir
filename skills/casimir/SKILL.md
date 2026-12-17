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
- DirectStorage and video: use `device.loadAssetToBuffer` only with an authorized `casimir-asset://` URI. Create hardware decode with `device.createVideoTexture`, advance it with `encoder.stepVideoTexture`, and present only after decoded-frame telemetry advances.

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
- Authorized direct transfers: `new DirectAssetLoader( device ).loadToStorageBuffer( uri, options )` requires a granted `casimir-asset://` mount for the page origin.
- Scene assets: `new GLTFLoader( { device, ktx2Loader } ).loadAsync( url )`, then drive `gltf.animations` with `AnimationMixer`.
- Hardware picking: `new GpuRaycaster().setFromCamera( ndc, camera )` and `await raycaster.intersectSceneAsync( renderer, scene )` use DXR 1.1 acceleration structures.
- Video: `new HardwareVideoTexture( device, uri, options )`, `await texture.ready()`, then advance playback through `renderer.render( scene, camera, dt )`; bindless material sampling reads the decoder's native texture.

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
