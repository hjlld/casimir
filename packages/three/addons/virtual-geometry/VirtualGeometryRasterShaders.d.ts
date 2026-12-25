/** Software Compute Rasterizer (cs_6_6) for micro-triangle clusters. */
export const VG_SW_RASTER_HLSL: string;
/** Hardware Mesh Shader (ms_6_6) for larger and near-plane-clipped clusters. */
export const VG_HW_MESH_HLSL: string;
/** Hardware 0-RTV Pixel Shader (ps_6_6) writing to the unified 64-bit Atomic VisBuffer. */
export const VG_HW_PS_INT64_HLSL: string;
/** Hardware Fallback Pixel Shader (ps_6_6) writing R32_UINT VisID alongside D32_FLOAT Reversed-Z. */
export const VG_HW_PS_FALLBACK_HLSL: string;
/** Diagnostic Visualization Compute Shader (cs_6_6) rendering ClusterID, TriangleID, SW/HW split, or LOD. */
export const VG_DEBUG_VISUALIZE_HLSL: string;
