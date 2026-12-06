# Mesh shaders, indirect dispatch, VRS, and ROV

This chapter is the Phase G2 contract. `apiSupport.meshShader`,
`apiSupport.executeIndirectCount`, and `apiSupport.vrsTier2` remain false until their execution
slices ship.

## Mesh pipeline

The planned descriptor contains an optional amplification shader, a required mesh shader, a pixel
shader, up to four color formats, a depth format, blend/cull/depth state, and raster flags.

## ExecuteIndirect with a GPU count

Compute writes both an argument buffer and a count buffer. `executeIndirect` reads
`maxCommandCount` from the argument buffer and clamps it with the optional count buffer.

Both resources must be moved to the indirect-argument state by the native executor. Applications do
not submit barriers.

## VRS tier 2

The shading-rate image is an `R8_UINT` texture. The executor must validate:

- `features.vrsTier2` is true.
- Image width and height align to `limits.shadingRateImageTileSize`.
- The image is in the shading-rate source state while bound.

The example will show a heat-map overlay so rate changes are visible rather than silent.

## ROV and conservative rasterization

ROV and conservative rasterization are independent capabilities. Enabling one must not require the
other. Unsupported combinations return structured errors and a visible fallback reason.

## Performance expectations

Mesh and indirect rendering reduce CPU draw submission, but can still become pixel-bound. Compare
the mesh path against the existing WebGL path with identical resolution and post effects before
claiming a speedup.
