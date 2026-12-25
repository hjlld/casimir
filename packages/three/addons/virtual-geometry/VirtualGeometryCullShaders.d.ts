/** Shared HLSL structs and bit-exact cluster vertex decode/projection helpers. */
export const VG_COMMON_HLSL: string;
/** Compute shader resetting per-frame indirect dispatch arguments and counters. */
export const VG_RESET_COUNTERS_HLSL: string;
/** Compute shader clearing the 8x8-tiled 64-bit VisBuffer to 0ull. */
export const VG_CLEAR_VISBUF_HLSL: string;
/** Compute shader evaluating clusterlod.h DAG Cut, frustum/cone culling, and SW/HW routing. */
export const VG_CULL_CLUSTERS_HLSL: string;
