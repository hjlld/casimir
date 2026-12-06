# @casimir-gpu/gpu

Tier 1 exposes Casimir's low-level native GPU resources without requiring C++ in the web
application. It is intended for custom compute shaders, ray queries, and render pipelines that
need more than WebGL or WebGPU exposes.

Dual-licensed under **MIT OR Apache-2.0**.

## Install from this repository

```ts
import { requestCasimirGpuDevice } from '@casimir-gpu/gpu';

const gpu = requestCasimirGpuDevice();
if (gpu.isNative) {
  const info = gpu.getAdapterInfo();
  console.log(info.features, info.apiSupport, info.limits);
}
```

The package is not published to npm yet. Inside Casimir import it through the open SDK route.
Outside Casimir the same call returns a no-throw fallback device.

## Capability contract

`getAdapterInfo().features` reports physical GPU and driver capabilities.
`getAdapterInfo().apiSupport` reports APIs that the current Casimir build actually implements.

Always check `apiSupport` before selecting an execution path. A hardware feature can be true while
its JavaScript API is still unavailable in an earlier Phase G slice.

## Documentation

| Guide | Purpose |
| :--- | :--- |
| [Quickstart](docs/01-quickstart-from-webgpu.md) | Move a WebGPU/WebGL mental model to Casimir |
| [API reference](docs/02-api-reference.md) | Every current method, descriptor, error, and limit |
| [HLSL and bindless](docs/03-hlsl-sm66-and-bindless-guide.md) | Compute shaders, root constants, SM 6.6 roadmap |
| [Mesh and GPU-driven rendering](docs/04-mesh-shaders-indirect-vrs.md) | Mesh shaders, indirect dispatch, VRS, ROV |
| [DXR](docs/05-dxr-rayquery-and-rtpso.md) | Current inline RayQuery and future RTPSO |
| [Async, memory, and video](docs/06-async-compute-memory-and-video.md) | Queue, transient memory, assets, recording |
| [Debugging](docs/07-debugging-and-fallback.md) | Error scopes, DXC diagnostics, compatibility |

The SDK-level overview is in [the Open SDK README](../../README.md).
