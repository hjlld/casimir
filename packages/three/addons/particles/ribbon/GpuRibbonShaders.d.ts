/**
 * HLSL compute shader source that initializes and clears ribbon trail ring-buffer headers and node states.
 */
export declare const RIBBON_RESET_HLSL: string;

/**
 * HLSL compute shader source that advances ribbon trail ages, applies drift, and appends new anchor or particle nodes.
 */
export declare const RIBBON_STEP_HLSL: string;

/**
 * HLSL mesh shader (`ms_6_6`) source that extrudes camera-facing quad strips along each active ribbon trail ring buffer.
 */
export declare const RIBBON_STRIP_MS_HLSL: string;

/**
 * HLSL pixel shader source that evaluates ribbon trail color gradients, UV scrolling, soft depth fading, and optional lighting.
 */
export declare const RIBBON_STRIP_PS_HLSL: string;
