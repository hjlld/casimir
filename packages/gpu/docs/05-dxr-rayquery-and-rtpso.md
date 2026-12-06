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

G4.1 will add `createRtPipeline()` and `dispatchRays()` with automatic state-object and SBT
management. Until `apiSupport.rtpso` is true, use inline RayQuery.

RTPSO should be selected when the effect needs programmable hit groups, recursive rays, or hardware
ray generation. Simple shadows and reflections generally cost less as inline RayQuery passes.

SER and OMM are conditional capabilities. They must never be inferred from vendor ID.
