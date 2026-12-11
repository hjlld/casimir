# @casimir-gpu/gpu

`@casimir-gpu/gpu` is the low-level graphics API for Casimir. It gives
JavaScript applications direct access to high-performance D3D12 resources,
compute shaders, ray tracing, canvas interop, and hardware recording through an
API shaped around modern WebGPU concepts.

Use this package when WebGL or WebGPU does not expose enough control for your
renderer, GPU-driven simulation, ray-traced effects, or video pipeline.

Dual-licensed under MIT OR Apache-2.0.

## Features

- WebGPU-style buffers, textures, shader modules, pipelines, and command
  encoders.
- Compute, mesh, indirect, and asynchronous compute workflows.
- DXR ray queries, acceleration structures, and ray-traced effects.
- Zero-copy access to the Casimir canvas color and depth targets.
- WebGPU resource interop, video textures, and hardware recording.
- Capability discovery and structured error scopes.
- Safe fallback objects when the application runs outside Casimir.

## Install

```sh
npm install @casimir-gpu/gpu@alpha
```

## Quick Start

```js
import { requestCasimirGpuDevice } from '@casimir-gpu/gpu';

const gpu = requestCasimirGpuDevice();
const info = gpu.getAdapterInfo();

if (gpu.isNative) {
  console.log('GPU:', info.description);
  console.log('Physical features:', info.features);
  console.log('Available APIs:', info.apiSupport);

  const output = gpu.createTexture({
    width: 1920,
    height: 1080,
    format: 'rgba16float',
  });

  // Build and submit command encoders against your resources.
  // Call output.destroy() when the resource is no longer needed.
}
```

## Capability Checks

Use both capability sources before selecting an enhanced rendering path:

- `features` describes the physical GPU and driver.
- `apiSupport` describes the APIs implemented by the current Casimir runtime.

A feature is available only when both sources report support. Applications
should also inspect `limits` before choosing texture sizes, workgroup counts, or
shader resource counts.

## Browser and Runtime Compatibility

In the Casimir desktop runtime, the package can use native D3D12 and DXR
hardware acceleration. In a standard browser without the Casimir runtime, the
same imports remain valid and device calls return safe fallback values.

Native-only applications should inspect `gpu.isNative` and design a compatible
WebGPU or WebGL path for other environments. Diagnostics are available through
error scopes and the device error API.

## Documentation

- Quick start: [docs/01-quickstart-from-webgpu.md](docs/01-quickstart-from-webgpu.md)
- API reference: [docs/02-api-reference.md](docs/02-api-reference.md)
- Shader and bindless guide:
  [docs/03-hlsl-sm66-and-bindless-guide.md](docs/03-hlsl-sm66-and-bindless-guide.md)
- Mesh and indirect rendering:
  [docs/04-mesh-shaders-indirect-vrs.md](docs/04-mesh-shaders-indirect-vrs.md)
- Ray tracing: [docs/05-dxr-rayquery-and-rtpso.md](docs/05-dxr-rayquery-and-rtpso.md)
- Async work, memory, and video:
  [docs/06-async-compute-memory-and-video.md](docs/06-async-compute-memory-and-video.md)
- Debugging: [docs/07-debugging-and-fallback.md](docs/07-debugging-and-fallback.md)

Website and Documentation: https://casimir.graphics
