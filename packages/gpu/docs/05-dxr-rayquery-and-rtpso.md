# DXR: inline RayQuery and RTPSO

## Inline RayQuery today

Inline RayQuery reuses the page's rasterized G-buffer. Build a BLAS from triangle buffers, create a
TLAS from instances, and bind the TLAS as an SRV.

```hlsl
RaytracingAccelerationStructure tlas : register(t0);

RayDesc ray;
ray.Origin = worldPos + normal * 0.01f;
ray.Direction = sunDirection;
ray.TMin = 0.0f;
ray.TMax = 1000.0f;

RayQuery<RAY_FLAG_FORCE_OPAQUE> query;
query.TraceRayInline(tlas, RAY_FLAG_NONE, 0xff, ray);
query.Proceed();

bool shadowed = query.CommittedStatus() == COMMITTED_TRIANGLE_HIT;
```

Use inline RayQuery when the renderer already owns a raster G-buffer and needs shadows, reflections,
or contact AO.

### Multiple TLAS objects through Bindless

Create each TLAS with its own stable descriptor and pass both indices to one shader:

```ts
const tlasAIndex = gpu.getDescriptorIndex(tlasA, 'srv');
const tlasBIndex = gpu.getDescriptorIndex(tlasB, 'srv');
```

```hlsl
RaytracingAccelerationStructure sceneA = ResourceDescriptorHeap[tlasAIndex];
RaytracingAccelerationStructure sceneB = ResourceDescriptorHeap[tlasBIndex];
```

Each descriptor is refreshed in place when the TLAS switches internal frame slots. The shader sees
the same index every frame. Example 13 combines this with a 64-bit soft-raster visibility buffer.

## Acceleration-structure updates

- Keep static geometry in a BLAS and transform it through TLAS instances.
- Rebuild the TLAS when instance transforms or membership changes.
- Rebuild a BLAS only when geometry itself changes.
- Prefer fast trace for scene geometry and fast build for frequently changing geometry.

## Full RTPSO

`createRtPipeline()` and `dispatchRays()` provide automatic state-object and shader-binding-table
management. Use them only when `apiSupport.rtpso` is true.

```ts
const rayGen = gpu.createShaderModule({
  hlsl: rayGenSource, entryPoint: 'RayGen', target: 'lib_6_6',
});
const miss = gpu.createShaderModule({
  hlsl: missSource, entryPoint: 'Miss', target: 'lib_6_6',
});
const closestHit = gpu.createShaderModule({
  hlsl: closestHitSource, entryPoint: 'ClosestHit', target: 'lib_6_6',
});
const rt = gpu.createRtPipeline({
  rayGenShader: rayGen,
  missShader: miss,
  closestHitShader: closestHit,
});

gpu.createCommandEncoder()
  .dispatchRays({ pipeline: rt, output, constants: descriptorIndices })
  .compositeToCanvas({ source: output })
  .submit(true);
```

The state object uses the global Bindless root signature, one triangle hit group, and explicit
payload, attribute, and recursion limits. The runtime uploads 64-byte-aligned ray-generation, miss,
and hit-group records. Destroying the RT pipeline releases the state object and SBT.

RTPSO should be selected when the effect needs programmable hit groups, recursive rays, or hardware
ray generation. Simple shadows and reflections generally cost less as inline RayQuery passes.

SER and OMM are conditional capabilities. They must never be inferred from vendor ID.
