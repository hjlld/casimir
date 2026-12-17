import type { AdapterInfo, NativeGpuDevice, VendorAdapterInfo } from '@casimir-gpu/gpu';

/** Supported temporal reconstruction mode names. */
export type UpscalerMode = 'dlaa' | 'quality' | 'balanced' | 'performance' | 'native-aa';

/** Scale and vendor-mode mapping for one reconstruction preset. */
export interface UpscalerModeSettings {
  /** Internal resolution divided by output resolution. */
  readonly scale: number;
  /** Vendor Streamline mode identifier. */
  readonly dlssMode: number;
}

/** Adapter identity, features, and vendor versions used by upscaler selection. */
export interface AdapterUpscalerFeatures {
  /** Complete adapter information. */
  readonly info: AdapterInfo;
  /** Boolean graphics feature flags. */
  readonly features: AdapterInfo['features'];
  /** Vendor middleware versions. */
  readonly vendor: VendorAdapterInfo;
}

/** Initial state for an upscaler pass. */
export interface UpscalerPassOptions {
  /** Stable graph identifier. */
  id?: string;
  /** Diagnostic display name. */
  name?: string;
  /** Reconstruction quality preset. */
  mode?: UpscalerMode;
  /** Sharpening strength in the vendor-defined range. */
  sharpness?: number;
  /** Whether the pass is enabled. */
  enabled?: boolean;
}
/**
 * Exported package constant.
 */

export declare const UPSCALER_MODES: Readonly<Record<UpscalerMode, UpscalerModeSettings>>;
/**
 * Returns a centered Halton sequence sample in the range -0.5 to 0.5.
 */

export declare function halton(index: number, base: number): number;
/**
 * Reads adapter identity, features, and vendor from a graphics device.
 */

export declare function adapterFeatures(device: NativeGpuDevice): AdapterUpscalerFeatures;
/**
 * Base render-graph pass for temporal or vendor image upscalers.
 */

export declare class UpscalerPass {
/**
 * Creates an instance configured by the supplied values.
 * @param {UpscalerPassOptions} [options] - Configuration values for this operation.
 */
constructor(options?: UpscalerPassOptions, type?: string);
}
