/**
 * HLSL compute shader source that derives indirect radix-sort threadgroup dispatch arguments from a GPU element count buffer.
 */
export declare const RADIX_INIT_ARGS_HLSL: string;

/**
 * HLSL compute shader source that builds per-block 16-bucket digit histograms for the current 4-bit radix pass.
 */
export declare const RADIX_UPSWEEP_HLSL: string;

/**
 * HLSL compute shader source that computes the global exclusive prefix sum across all 16 radix digit totals.
 */
export declare const RADIX_GLOBAL_SCAN_HLSL: string;

/**
 * HLSL compute shader source that performs block-level exclusive prefix scans over per-block digit histograms.
 */
export declare const RADIX_PASS_SCAN_HLSL: string;

/**
 * HLSL compute shader source that scatters keys and optional payload values into their sorted ping-pong buffer offsets.
 */
export declare const RADIX_DOWNSWEEP_HLSL: string;
