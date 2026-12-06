# Quickstart from WebGPU and WebGL

Casimir keeps WebGPU's explicit resource lifetime and command-recording model, while also exposing
hardware depth and DXR ray queries. Start with capability detection, then create only the resources
the current page needs.

## 1. Detect the host

```ts
import { requestCasimirGpuDevice } from '@casimir-gpu/gpu';

const gpu = requestCasimirGpuDevice();
if (!gpu.isNative) {
  // Keep the page's normal WebGPU or WebGL renderer running.
}
```

Do not throw when the native host is absent. The fallback device returns safe empty values.

## 2. Read both capability layers

```ts
const adapter = gpu.getAdapterInfo();

if (adapter.features.dxr && adapter.apiSupport.dxrRayQuery) {
  // Use inline RayQuery.
}

if (adapter.features.bindlessSm66 && adapter.apiSupport.bindlessSm66) {
  // Use ResourceDescriptorHeap.
}
```

`features` is hardware truth. `apiSupport` is the current build's API truth. Never infer API support
from the GPU model.

## 3. Map familiar concepts

| WebGPU / WebGL | Casimir Tier 1 |
| :--- | :--- |
| `GPUBuffer` | `createBuffer()` |
| `GPUTexture` | `createTexture()` |
| `GPUShaderModule` | `createShaderModule()` |
| `GPUComputePipeline` | `createComputePipeline()` |
| command encoder | `createCommandEncoder()` |
| bind group | fixed `srvs` / `uavs`, then Bindless in G1.2 |
| canvas texture | `CANVAS_COLOR` |
| depth attachment | `CANVAS_DEPTH` |

## 4. First compute frame

```ts
import { CASIMIR_GPU_USAGE, requestCasimirGpuDevice } from '@casimir-gpu/gpu';

const gpu = requestCasimirGpuDevice();
if (gpu.isNative) {
  const input = gpu.createBuffer({
    size: 1024,
    usage: CASIMIR_GPU_USAGE.STORAGE,
    data: new Float32Array(256),
  });
  const output = gpu.createTexture({ width: 0, height: 0, format: 'rgba16float' });
  const shader = gpu.createShaderModule({
    hlsl,
    entryPoint: 'CSMain',
    target: 'cs_6_5',
  });
  const pipeline = gpu.createComputePipeline({ shader });

  gpu.createCommandEncoder()
    .dispatchCompute({
      pipeline,
      srvs: [gpu.CANVAS_DEPTH, input],
      uavs: [output],
      workgroups: [120, 68, 1],
      constants: new Uint32Array(64),
    })
    .compositeToCanvas({ source: output, mode: 'replace' })
    .submit(true);
}
```

## 5. Use error scopes around creation

```ts
gpu.pushErrorScope('shader-compilation');
const shader = gpu.createShaderModule({ hlsl, target: 'cs_6_5' });
const error = await gpu.popErrorScope(3);
if (error) console.error(error.code, error.phase, error.message);
```

Errors have an exact category. A child scope that does not match an error returns `null`; the outer
scope can still observe the shared error record.

## 6. Integrate WebGPU zero copy

`importWebGPUTexture(texture)` and `importWebGPUBuffer(buffer)` reference live Dawn resources by
label. The fallback returns a zero handle.

Destroy every Casimir resource that you create. Place cleanup in the same owner as the WebGL context
or WebGPU device lifetime.
