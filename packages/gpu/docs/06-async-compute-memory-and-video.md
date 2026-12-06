# Async compute, transient memory, DirectStorage, and video

This chapter records the Phase G3 and G4 contract. These APIs are not enabled in G1.0.

## Timeline fences and async compute

`apiSupport.asyncCompute` becomes true only after the independent compute queue, frame scheduling,
and timeline fence paths are complete. The first supported contract consumes async output on the
next frame.

The native host owns queue submission. JavaScript describes work; it never records a raw D3D12
barrier or command allocator operation.

## Transient textures

Transient resources use explicit acquire/release or pass IDs. The executor can place multiple
textures in one heap when lifetimes do not overlap, then inserts an aliasing barrier at reuse.

`getMemoryStats()` will report physical usage, pool savings, and current video-memory budget.

## DirectStorage

Two storage backends must remain distinguishable:

- `directstorage-dma`: a real DirectStorage queue was created and the requested compression path was
  validated.
- `win32-overlapped-fallback`: asynchronous Windows I/O followed by a GPU upload copy.

The fallback is useful, but it is not GDeflate DirectStorage. The UI and telemetry must say so.

The renderer submits only `casimir-asset://<mountId>/<relativePath>` and a request ID. Permission
checking and raw path resolution happen outside the renderer, and the authorized read handle goes
directly to the GPU process.

## Hardware recording

`createHardwareRecorder()` will accept a texture handle and record it through a hardware encoder.
The current video module is only a capability probe, so `apiSupport.videoEncode` remains false until
session creation, resource registration, frame submission, bitstream extraction, and muxing work.

## Hardware video textures

`createVideoTexture()` will combine demux, hardware decode, YUV conversion, and HDR metadata
preservation. It is a separate G4.3 milestone because decode and encode share neither their API
surface nor their implementation path.
