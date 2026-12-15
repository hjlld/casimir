# HLSL SM 6.6 and bindless guide

G1.0 launched the contract and diagnostics needed for SM 6.6 work. G1.1 adds DEFAULT-heap buffer
UAVs and texture upload. Bindless execution is enabled in G1.2 only when both hardware and
`apiSupport.bindlessSm66` are true.

## Buffer UAV and SRV

A storage buffer is created with `CASIMIR_GPU_USAGE.STORAGE`. The compute shader can write it through
`RWByteAddressBuffer` on a UAV slot and consume it through `ByteAddressBuffer` on a later SRV slot.
The native executor performs the buffer-state transition and UAV barrier automatically.

## Current fixed layout

Current compute pipelines expose:

- `b0`: a 64 DWORD user-constant block
- `t0..t7`: SRV slots
- `u0..u3`: UAV slots
- `s0`: linear clamp
- `s1`: point clamp

The legacy fixed-slot layout binds that 64 DWORD block as a root CBV. This is
because two descriptor tables already consume root-signature units. The planned
bindless layout has no descriptor tables and can bind the same 64 DWORD block
directly as root constants.

```hlsl
cbuffer UserCB : register(b0) { uint4 params[16]; };
Texture2D<float> sceneDepth : register(t0);
RWTexture2D<float4> colorOut : register(u0);

[numthreads(8, 8, 1)]
void CSMain(uint3 id : SV_DispatchThreadID) {
  float d = sceneDepth.Load(int3(id.xy, 0));
  colorOut[id.xy] = float4(d, d, d, 1.0f);
}
```

## Bindless layout

The planned stable layout is:

| Range | Purpose |
| :--- | :--- |
| `0` | `CANVAS_COLOR` |
| `1` | `CANVAS_DEPTH` |
| `2..32767` | persistent pooled SRV/UAV descriptors |
| `32768..65535` | transient compatibility descriptors |

Use `getDescriptorIndex(handle, 'srv' | 'uav')`. It returns a stable integer index. The index is not
a raw descriptor-heap pointer. `CANVAS_COLOR` is `0` and `CANVAS_DEPTH` is `1`.

```hlsl
Texture2D<float4> albedo = ResourceDescriptorHeap[gParams[0].x];
RWTexture2D<float4> output = ResourceDescriptorHeap[gParams[0].y];
```

Create the pipeline with `{ bindless: true }`. Resources are assigned a token when created and keep
the same index through TLAS frame-slot changes. After destroy, both the Renderer mapping and the GPU
descriptor remain unavailable for a three-frame cooldown. The executor then poisons the pair with
dummy descriptors and the token can be reused.

## 64-bit atomics

Visibility-buffer packing requires typed 64-bit atomic support. The packing path combines depth and
triangle ID into `RG32_UINT` and uses `InterlockedMax` on the 64-bit value. The implementation must
report `E_UNSUPPORTED_FEATURE` when the hardware bit is false.

```hlsl
RWTexture2D<uint64_t> visibility = ResourceDescriptorHeap[visibilityUav];

uint64_t candidate = (uint64_t(depthKey) << 32) | uint64_t(triangleId);
uint64_t previous;
InterlockedMax(visibility[pixel], candidate, previous);
```

The material-resolve pass treats the buffer as `Texture2D<uint2>`, unpacks depth and triangle ID,
then samples a material texture from another descriptor. Example 13 implements this complete path.

## Wave intrinsics

Wave operations are capability-gated by `features.waveOps`. Use them for per-warp reduction and
histogram compaction, but do not assume a fixed wave width.

## Native `float16_t`

Native half operations require both `features.nativeFp16` and explicit compiler opt-in. Requesting
the compiler mode on unsupported hardware must fail with `E_UNSUPPORTED_FEATURE`.

```ts
const shader = gpu.createShaderModule({
  hlsl,
  entryPoint: 'CSMain',
  target: 'cs_6_6',
  options: {
    enable16BitTypes: true,
    hlslVersion: '2021',
    optimizationLevel: 3,
  },
});
```

Supported target profiles are `cs_6_5`, `cs_6_6`, `cs_6_7`, `ms_6_6`, `as_6_6`,
`ps_6_6`, and `lib_6_6`. Other profiles fail as `E_SHADER_COMPILE`.

## DXC diagnostics

`getLastShaderDiag()` returns the exact compiler text, including source line and column when DXC
provides it. `warningCount` is parsed from the diagnostic stream rather than hardcoded to zero.
