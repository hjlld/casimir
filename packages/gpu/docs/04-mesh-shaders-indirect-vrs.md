# Mesh shaders, indirect dispatch, VRS, and ROV

G2 exposes a GPU-driven raster path. Check all three API gates before using it:

```ts
const info = gpu.getAdapterInfo();
const ready =
  info.features.meshShader && info.apiSupport.meshShader &&
  info.features.executeIndirectCount && info.apiSupport.executeIndirectCount &&
  info.features.vrsTier2 && info.apiSupport.vrsTier2;
```

## Mesh pipeline

Compile mesh and pixel shaders for `ms_6_6` and `ps_6_6`. An amplification shader for `as_6_6` is
optional.

```ts
const pipeline = gpu.createMeshPipeline({
  meshShader,
  pixelShader,
  colorFormats: ['rgba8unorm'],
  depthFormat: 'depth32float',
  cullMode: 'none',
  depthWrite: true,
  depthCompare: 'less-equal',
  rasterFlags: CASIMIR_RASTER_FLAGS.ROV |
    CASIMIR_RASTER_FLAGS.CONSERVATIVE,
});
```

The executor builds a `D3D12_PIPELINE_STATE_STREAM_DESC` with the Bindless root signature. It
validates ROV and conservative rasterization independently.

## Render pass

```ts
encoder.beginRenderPass({
  colors: [{
    texture: colorTarget,
    loadOp: 'clear',
    clear: [0, 0, 0, 1],
  }],
  depth: {
    texture: depthTarget,
    loadOp: 'clear',
    clear: 0,
  },
  vrs: {
    texture: vrsImage,
    baseRate: '2x2',
  },
});
```

The native executor owns RTV/DSV creation, attachment state transitions, viewport/scissor setup, and
state restoration in `endRenderPass()`. JavaScript never submits a D3D12 barrier.

## DispatchMesh

`dispatchMesh()` records a direct mesh dispatch inside the active pass:

```ts
encoder.dispatchMesh({
  pipeline,
  workgroups: [1, 1, 1],
  constants: new Uint32Array(64),
});
```

## ExecuteIndirect with a GPU count

Compute writes a `D3D12_DISPATCH_ARGUMENTS` stream and an optional count value. Both buffers must
include `CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT`.

```ts
encoder.executeIndirect({
  kind: 'mesh',
  pipeline,
  argsBuffer,
  maxCommandCount: 1,
  countBuffer,
});
```

The executor transitions argument and count buffers to the indirect state and restores their prior
states after execution.

## VRS Tier 2

The shading-rate image is an `r8uint` texture. Its format values use the D3D12 shading-rate encoding
(`0 = 1x1`, `5 = 2x2`, and so on). Its dimensions must be:

```text
width  = ceil(renderTargetWidth  / limits.shadingRateImageTileSize)
height = ceil(renderTargetHeight / limits.shadingRateImageTileSize)
```

The executor binds it in `D3D12_RESOURCE_STATE_SHADING_RATE_SOURCE` and restores it on pass end.

## ROV and conservative rasterization

ROV support is checked through `features.rov`; conservative rasterization through
`features.conservativeRaster`. Turning one on does not require the other. Example 14 validates both
flags independently and renders overlapping translucent mesh output. A shader that declares
`RasterizerOrderedTexture2D` can use ROV for order-independent translucent accumulation.

## Performance expectations

Mesh and indirect rendering reduce CPU draw submission but can still be pixel-bound. Compare the
mesh path at the same resolution, post effects, and VRS policy before claiming a speedup.
