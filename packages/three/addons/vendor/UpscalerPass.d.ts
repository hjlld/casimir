import type { NativeGpuDevice } from '@casimir-gpu/gpu';
export declare const UPSCALER_MODES: Readonly<Record<string, unknown>>;
export declare function halton(index: number, base: number): number;
export declare function adapterFeatures(device: NativeGpuDevice): Record<string, unknown>;
export declare class UpscalerPass { constructor(options?: Record<string, unknown>); [key: string]: unknown; }
