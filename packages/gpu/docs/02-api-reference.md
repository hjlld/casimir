# Tier 1 API reference

This reference describes the current GPU API contract. A method is usable only when its
corresponding `apiSupport` entry is true.

## Module exports

| Export | Purpose |
| :--- | :--- |
| `requestCasimirGpuDevice()` | Returns the native device or a no-throw fallback |
| `isNativeGpuAvailable()` | Checks whether the native device exists |
| `CASIMIR_GPU_USAGE` | Buffer usage bits |
| `CASIMIR_TEXTURE_USAGE` | Texture binding, attachment, VRS, and upload bits |
| `CASIMIR_RASTER_FLAGS` | Independent conservative, ROV, and wireframe flags |

## Adapter contract

`getAdapterInfo()` returns `valid`, `vendorId`, `api`, `dxrTier`, `shaderModel`, `deviceName`,
`features`, `apiSupport`, and `limits`.

`features` is hardware truth. `apiSupport` is implementation truth. `limits.maxConstantDwords` is
64. `limits.maxBindlessResources` is 16,383 when the stable Bindless pool is available.
`apiSupport.rtExtensions` reports driver-queried `ser` and `omm` support,
`apiSupport.directStorageBackend` is `directstorage-dma`, `win32-overlapped-fallback`, or
`unavailable`, and `apiSupport.gdeflateSupported` is false on the fallback path.

## Methods

| Method | Returns | Notes |
| :--- | :--- | :--- |
| `reset()` | `boolean` | Drops all page-owned GPU resources |
| `getAdapterInfo()` | adapter | Hardware, API support, and limits |
| `getLastShaderDiag()` | diagnostic | DXC status, warning count, source positions |
| `getLastError()` | error record | `seq`, `code`, `category`, `phase`, `context`, `message` |
| `clearLastError()` | `boolean` | Clears handled diagnostic state without repairing GPU work |
| `getDescriptorIndex(resource, viewType?)` | descriptor index | Stable SRV/UAV heap index; synchronous |
| `pushErrorScope(filter?)` | `void` | Pushes exact-category error routing |
| `popErrorScope(waitFrames?)` | `Promise<error| null>` | Resolves the first matching error |
| `createBuffer(desc)` | buffer resource | Size, usage, and optional initial bytes |
| `writeBuffer(buffer, offset, data)` | `boolean` | CPU upload to an existing buffer |
| `createTexture(desc?)` | texture resource | Canvas-sized textures use width/height 0 |
| `transcodeAndUploadCompressedTexture(data)` | texture resource | Native asynchronous KTX2/BasisU to BCn |
| `decodeAndUploadCompressedTexture(desc)` | texture resource | Native asynchronous ETC2/EAC and ASTC decode |
| `getCompressedTextureState(texture)` | state record | Poll native compressed texture readiness |
| `createTransientTexture(desc)` | texture resource | Explicit alias group and pass lifetime |
| `getMemoryStats()` | memory statistics | Transient, committed texture, and DXGI memory |
| `getPassTimings()` | pass timing snapshot or `null` | Latest completed hardware-timestamped native passes |
| `setTargetCanvasSize(width, height)` | `boolean` | Binds native frame execution to the active canvas physical size |
| `writeTexture(texture, desc, data)` | `boolean` | Uploads one mip/array layer rectangle |
| `loadAssetToBuffer(uri, buffer, options?)` | `boolean` | Authorized DirectStorage transfer |
| `loadAssetToTexture(uri, texture, options)` | `boolean` | Authorized DirectStorage texture transfer |
| `createHardwareRecorder(desc)` | recorder | Live NVENC session and muxed output |
| `recordTexture(recorder, texture, frame?)` | `boolean` | Submits a completed texture to NVENC |
| `finishHardwareRecorder(recorder)` | `boolean` | Flushes and remuxes the output |
| `getRecorderStats(recorder)` | recorder stats | Shared-bridge zero-copy telemetry |
| `createVideoTexture(uri, desc)` | video texture | Hardware-decoded authorized video frame |
| `importWebGPUTexture(texture)` | texture resource | Zero-copy Dawn import by label |
| `importWebGPUBuffer(buffer)` | buffer resource | Zero-copy Dawn import by label |
| `importWebGpuResource(label, isBuffer?)` | resource | Raw import protocol |
| `createShaderModule(desc)` | shader resource | HLSL/DXIL plus explicit DXC options |
| `createBLAS(desc)` | BLAS resource | Offset vertex/index ranges plus opaque/non-opaque geometry |
| `createTLAS(desc)` | TLAS resource | Row-major 3x4 instance transforms |
| `updateTLAS(tlas, instances)` | `boolean` | Rebuilds instances for later frames |
| `createComputePipeline(desc)` | pipeline resource | Legacy `t0..t7` / `u0..u3` layout |
| `createMeshPipeline(desc)` | pipeline resource | Mesh/amplification + pixel shader |
| `createRtPipeline(desc)` | RT pipeline resource | DXR state object plus automatic SBT |
| `createFence(initialValue?)` | fence resource | CPU-addressable timeline fence |
| `createCommandEncoder()` | encoder | Records one frame |
| `submitCommands(commands, active?)` | `boolean` | Raw command-stream entry |
| `submitBinaryCommands(bytes, active?)` | `boolean` | Validated binary frame fast path |
| `destroy(resource)` | `boolean` | Explicit native lifetime |

## Buffer descriptor

`createBuffer({ size, usage, data, structureStride })`

- `size` is in bytes.
- `usage` is a bit mask from `CASIMIR_GPU_USAGE`.
- `data` may be an `ArrayBuffer`, typed-array view, or number array.
- `structureStride` creates StructuredBuffer SRV/UAV views; omit it or use `0` for raw views.

Usage bits are `STORAGE=1`, `INDEX=2`, `VERTEX=4`, `RT_BUILD=8`, `COPY_DST=16`,
`COPY_SRC=32`, and `INDIRECT_ARGUMENT=64`.

## Texture descriptor

`createTexture({ width, height, format, usage, mipLevels, arrayLayers })`

Formats are `rgba8unorm`, `rgba8unorm-srgb`, `rgba16float`, `r32float`, `rg16float`, `bgra8unorm`,
`r32uint`, `rg32uint`, `r8uint`, `depth32float`, `bc1-unorm`,
`bc1-unorm-srgb`, `bc3-unorm`, `bc3-unorm-srgb`, `bc4-unorm`,
`bc5-unorm`, `bc6h-uf16`, `bc7-unorm`, and `bc7-unorm-srgb`.

Texture usage bits are `SAMPLED=1`, `STORAGE=2`, `RENDER_ATTACHMENT=4`,
`DEPTH_STENCIL=8`, `SHADING_RATE=16`, and `COPY_DST=32`.

`writeTexture` accepts `mipLevel`, `arrayLayer`, `originX`, `originY`, `width`,
`height`, and an optional `bytesPerRow`. Compressed formats use 4x4-aligned
origins for partial writes; a complete mip level is valid at every tail size.
The texture must include `COPY_DST` usage.
`depth32float` cannot be a storage texture, and `r8uint` is required for
shading-rate images.

## Mounted asset transfers

`loadAssetToBuffer(uri, buffer, options)` and `loadAssetToTexture(uri, texture, options)` accept only
`casimir-asset://` URLs. The Browser mount broker performs authorization; the Renderer never
receives a filesystem path. Set `compression: 'gdeflate'` and `uncompressedSize` for GDeflate data.
The transfer is rejected if the live DirectStorage queue does not report compression support.

Texture loads require `COPY_DST`, a non-empty destination rectangle, and valid mip/layer indices.
When `bytesPerRow` is 0, compressed rows are interpreted as compact
`ceil(width / 4) * blockBytes` rows and can use DirectStorage texture-region
transfer. A non-zero value selects an explicitly pitched source. All BC formats
support complete mip levels whose final dimensions are smaller than one block.

## Native compressed textures

`transcodeAndUploadCompressedTexture(data)` accepts an `ArrayBuffer` or typed
array containing KTX2/BasisU bytes. The native worker queue transcodes all mips,
faces, and layers to DX12 BC1, BC3, BC4, BC5, or BC7 without an intermediate
RGBA texture.

`decodeAndUploadCompressedTexture({ sourceFormat, width, height, mipLevels,
arrayLayers, isCube, srgb, levels })` accepts Three.js ETC2/EAC or ASTC block
constants. `levels` contains `{ mipLevel, arrayLayer, width, height, data }`
entries. ASTC 4x4 through 12x12 and ETC2 RGB/RGBA, EAC R11/RG11, and signed
R11/RG11 are decoded by C++ worker threads and uploaded as RGBA8.

Both methods return a texture resource immediately.
`getCompressedTextureState(texture)` returns
`{ valid, ready, failed, width, height, mipLevels, arrayLayers, isCube, format,
error }` and is safe to poll from an animation loop.

## GPU pass timings

`getPassTimings()` returns the latest completed native snapshot as
`{ valid, frameSeq, totalGpuMs, cpuSubmitMs, nativeFps, passes }`. Each pass
contains `passId`, `opType`, `name`, and hardware-timestamped `gpuMs`.

Timestamps resolve through a three-frame readback ring. The snapshot is
published only after its associated queue fence completes, so querying it never
waits for the current render frame. A standard browser without the native host
returns `null`.

`setTargetCanvasSize(width, height)` identifies the primary native presentation
surface. Canvas surfaces with different dimensions are passed through without
entering the Native GPU executor, isolating DevTools and unrelated canvases.

## BLAS descriptor

`createBLAS({ vertexBuffer, vertexByteOffset, vertexCount, vertexStride,
indexBuffer, indexByteOffset, indexCount, flags, opaque, geometryFlags })`

Vertex and index offsets must be 4-byte aligned. `opaque` defaults to `true`;
set it to `false` for `NON_OPAQUE`. An explicit `geometryFlags` value of `0`,
`1`, or `2` overrides the boolean (`2` means no duplicate any-hit).

## Video

`createHardwareRecorder` accepts an authorized `casimir-asset://` output URI and supports `h264`,
8-bit `hevc`, 10-bit `hevc` with `hdr10Bit: true`, and `av1` when the runtime encoder GUID query
reports support. Frames cross from D3D12 to D3D11 through a NT-handle shared-texture ring and
shared fences. RGB input is converted on the GPU to NV12 or P010 before NVENC. The returned
recorder has `recordTexture(texture)`, `getStats()`, and `finish()`.

`createVideoTexture` accepts an authorized `casimir-asset://` URI, creates D3D12 video decoder
objects in the GPU process, decodes one hardware frame, and returns a sampled Bindless texture. It
also retains optional HDR color metadata.

## Compute dispatch

`createShaderModule` accepts `{ hlsl, dxil, entryPoint, target, options }`. Compiler options are
`enable16BitTypes`, `hlslVersion` (`2018` or `2021`), and `optimizationLevel` (`0..3`).

```ts
gpu.createCommandEncoder().dispatchCompute({
  pipeline,
  srvs: [gpu.CANVAS_DEPTH, tlas],
  uavs: [output],
  workgroups: [120, 68, 1],
  constants: new Uint32Array(64),
}).submit();
```

The encoder accepts at most eight SRVs, four UAVs, and 64 32-bit root constants. Exceeding a limit
produces `E_LIMIT_EXCEEDED`; values are never silently truncated.

## Denoiser and ReSTIR methods

`runDenoiserPass(desc)` selects `temporal`, `fsr3`, or `dlss_rr`.

`runRestirDiPass(desc)` consumes a TLAS, packed lights, inverse view-projection matrix, camera
position, and HDR output.

`runRestirGiPass(desc)` consumes a TLAS, camera metadata, sun data, and HDR output.

`compositeToCanvas(desc)` writes a texture into the live canvas with `replace`, `alpha`, `additive`,
or `multiply`.

The encoder methods are `updateTLAS`, `dispatchCompute`, `runDenoiserPass`, `runRestirDiPass`,
`runRestirGiPass`, `compositeToCanvas`, `beginRenderPass`, `endRenderPass`, `dispatchMesh`,
`executeIndirect`, `dispatchRays`, `dispatchAsyncCompute`, `queueSignal`, `queueWait`,
`acquireTransientTexture`, `releaseTransientTexture`, `updateBLAS`, `readbackBuffer`, and `submit`.

`dispatchRays(desc)` records a full DXR dispatch through `createRtPipeline()`. The runtime creates
the state object, shader export associations, aligned shader records, and `DispatchRays` descriptor.
Supply library shaders compiled with `target: 'lib_6_6'`. The output texture must include `STORAGE`
usage.

Pass `{ shader, bindless: true }` to `createComputePipeline` when
`features.bindlessSm66 && apiSupport.bindlessSm66` is true. The shader can then access
`ResourceDescriptorHeap[gpu.getDescriptorIndex(resource)]`. Indices remain stable until destroy and
are recycled only after three further frames.

## Errors

| Code | Typical cause |
| :--- | :--- |
| `E_UNSUPPORTED_FEATURE` | Hardware or runtime cannot execute the request |
| `E_INVALID_ALIGNMENT` | Row pitch, offset, or compressed block alignment is invalid |
| `E_LIMIT_EXCEEDED` | Constant, descriptor, or workgroup limit exceeded |
| `E_SHADER_COMPILE` | DXC rejected the shader |
| `E_MISSING_BINDING` | Required pipeline or resource binding is absent |
| `E_OUT_OF_MEMORY` | Native allocation failed |
| `E_INVALID_FORMAT` | Texture format or usage is invalid |
| `E_INTERNAL` | Unclassified backend failure |

Error categories used by scopes are `validation`, `out-of-memory`, `shader-compilation`,
`unsupported-feature`, and `internal`.

## Lifecycle

Buffers, textures, shaders, acceleration structures, and pipelines are explicit resources. Call
`destroy()` when the owner leaves the page or recreates the effect. Do not retain a handle after a
page navigation reset.

## Diagnostics and additional host methods

`getResetGeneration()` reports the monotonic generation incremented after a page reset.
`getErrorHistory(sinceSeq)` returns structured errors newer than the requested sequence.
`getBufferReadback()` returns the latest completed asynchronous readback without waiting.
`addRecorderAudioTrack(recorder, desc)` registers an authorized audio track before finalization.
`getShaderReflection(shader)` exposes native reflection data when the shader is available.
`createGraphicsPipeline(desc)` creates a graphics pipeline from the supplied descriptor.
`importD3D11SharedTexture()` returns the imported ANGLE environment texture resource.
