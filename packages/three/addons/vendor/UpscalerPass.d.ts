/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { NativeGpuDevice } from '@casimir-gpu/gpu';
/**
 * Constants or factory values exported as UPSCALER_MODES.
 */

export declare const UPSCALER_MODES: Readonly<Record<string, JsonValue>>;
/**
 * Returns a centered Halton sequence sample in the range -0.5 to 0.5.
 */

export declare function halton(index: number, base: number): number;
/**
 * Reads adapter identity, features, and vendor from a graphics device.
 */

export declare function adapterFeatures(device: NativeGpuDevice): Record<string, JsonValue>;
/**
 * Base render-graph pass for temporal or vendor image upscalers.
 */

export declare class UpscalerPass {
/**
 * Creates a UpscalerPass using the supplied configuration.
 * @param {Record<string, JsonValue>} options - Configuration consumed by this operation.
 */
constructor(options?: Record<string, JsonValue>);
/**
 * The call setting or value used by UpscalerPass.
 */

[key: string]: JsonValue; }
