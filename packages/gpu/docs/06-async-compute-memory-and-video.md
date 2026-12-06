# Async compute, transient memory, DirectStorage, and video

This chapter records the Phase G3 and G4 contract. G3 queue, memory, and mounted-asset APIs are
enabled only when their corresponding `apiSupport` entry is true.

## Timeline fences and async compute

`apiSupport.asyncCompute` reports a live independent compute queue and frame-slot command pools.
The first supported contract consumes async output on the next direct frame.

The native host owns queue submission. JavaScript describes work; it never records a raw D3D12
barrier or command allocator operation.

```ts
const fence = gpu.createFence(0);

encoder
  .dispatchAsyncCompute({
    pipeline: asyncPipeline,
    workgroups: [Math.ceil(w / 8), Math.ceil(h / 8), 1],
    constants: descriptorIndices,
  })
  .queueSignal('async', fence, 1)
  .queueWait('direct', fence, 1)
  .submit(true);
```

Queue waits are installed after the current direct command list submission. The next direct frame
is therefore the first consumer of this async result. This avoids the premature-signal deadlock that
occurs when a direct queue wait is recorded before its inputs finish.

## Transient textures

Transient resources use explicit acquire/release or pass IDs. The executor can place multiple
textures in one heap when lifetimes do not overlap, then inserts an aliasing barrier at reuse.

`getMemoryStats()` reports placed-heap bytes, bytes saved by non-overlapping alias groups, ordinary
committed texture bytes, and the local DXGI budget/usage. Use explicit non-overlapping pass
intervals; the runtime never guesses a lifetime from command order.

```ts
const scratchA = gpu.createTransientTexture({
  width: 1920, height: 1080, format: 'rgba16float',
  usage: CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.STORAGE,
  aliasGroup: 4, lifetimeStartPass: 10, lifetimeEndPass: 19,
});
const scratchB = gpu.createTransientTexture({
  width: 1920, height: 1080, format: 'rgba16float',
  usage: CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.STORAGE,
  aliasGroup: 4, lifetimeStartPass: 20, lifetimeEndPass: 29,
});
```

The two resources must not be used simultaneously, even though both handles remain alive. The next
placed resource installs an aliasing barrier before its first use.

## DirectStorage

Two storage backends must remain distinguishable:

- `directstorage-dma`: a real DirectStorage queue was created and the requested compression path was
  validated.
- `win32-overlapped-fallback`: asynchronous Windows I/O followed by a GPU upload copy.

The fallback is useful, but it is not GDeflate DirectStorage. The UI and telemetry must say so.

The renderer submits only `casimir-asset://<mountId>/<relativePath>` and a request ID. Permission
checking and raw path resolution happen outside the renderer. The Browser mount broker validates
the page origin, mount, and relative path, then sends the canonical read-only location to the GPU
process over the private control channel.

```ts
gpu.loadAssetToBuffer('casimir-asset://project/scene.bin', storage, {
  bufferOffset: 0,
  fileOffset: 0,
  byteSize: 4 * 1024 * 1024,
});

gpu.loadAssetToTexture('casimir-asset://project/albedo.bin', albedo, {
  width: 1024,
  height: 1024,
  byteSize: 1024 * 1024,
  compression: 'gdeflate',
  uncompressedSize: 4 * 1024 * 1024,
});
```

Texture loads require `COPY_DST`. If `bytesPerRow` is omitted, the source file must already use the
D3D12 copyable footprint row pitch. BC6H/BC7 loads require 4x4 block-aligned rectangles. A request
marked `gdeflate` is rejected when the driver does not report GDeflate support; uncompressed data is
never mislabeled as a successful compressed transfer.

## Hardware recording

`createHardwareRecorder()` will accept a texture handle and record it through a hardware encoder.
The current video module is only a capability probe, so `apiSupport.videoEncode` remains false until
session creation, resource registration, frame submission, bitstream extraction, and muxing work.

## Hardware video textures

`createVideoTexture()` will combine demux, hardware decode, YUV conversion, and HDR metadata
preservation. It is a separate G4.3 milestone because decode and encode share neither their API
surface nor their implementation path.
