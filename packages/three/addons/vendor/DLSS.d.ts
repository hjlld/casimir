/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { BinaryCommandEncoder, NativeGpuDevice  } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
/**
 * Names the dlssmode values used by the Casimir SDK.
 */

export type DLSSMode = 'dlaa' | 'quality' | 'balanced' | 'performance';
/**
 * Defines the fields required to configure or inspect dlssoptions.
 */

export interface DLSSOptions {
/**
 * The id setting or value used by DLSSOptions.
 */

id?: string;
/**
 * Name used to identify this object in diagnostics.
 */

name?: string;
/**
 * Whether the feature is active.
 */

enabled?: boolean;
/**
 * The mode setting or value used by DLSSOptions.
 */

mode?: DLSSMode;
  /**
   * The ray reconstruction setting or value used by DLSSOptions.
   */

  rayReconstruction?: boolean;
  /**
   * The sharpness setting or value used by DLSSOptions.
   */

  sharpness?: number; }
/**
 * Defines the fields required to configure or inspect dlssversions.
 */

export interface DLSSVersions {
/**
 * The sl version setting or value used by DLSSVersions.
 */

slVersion: string;
/**
 * The dlss version setting or value used by DLSSVersions.
 */

dlssVersion: string;
/**
 * The dlss rr version setting or value used by DLSSVersions.
 */

dlssRrVersion: string;
  /**
   * The frame gen supported setting or value used by DLSSVersions.
   */

  frameGenSupported: boolean; }
/**
 * DLSS upscaler for supported NVIDIA graphics adapters, with optional Ray Reconstruction.
 */

export class DLSS {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'DLSS';
  /**
   * The id setting or value used by DLSS.
   */

  readonly id: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  readonly name: string;
  /**
   * Whether the feature is active.
   */

  enabled: boolean;
  /**
   * The mode setting or value used by DLSS.
   */

  mode: DLSSMode;
  /**
   * The ray reconstruction setting or value used by DLSS.
   */

  rayReconstruction: boolean;
  /**
   * The sharpness setting or value used by DLSS.
   */

  sharpness: number;
  /**
   * The needs gbuffer setting or value used by DLSS.
   */

  readonly needsGBuffer: true;
  /**
   * Casimir renderer associated with the operation.
   */

  renderer: NativeRenderer | null;
  /**
   * Creates a DLSS using the supplied configuration.
   * @param {DLSSOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: DLSSOptions);
  /**
   * Tests whether the condition represented by supported holds.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {boolean} Returns whether the tested condition holds.
   */
  static isSupported(device: NativeGpuDevice): boolean;
  /**
   * Tests whether the condition represented by ray reconstruction supported holds.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {boolean} Returns whether the tested condition holds.
   */
  static isRayReconstructionSupported(device: NativeGpuDevice): boolean;
  /**
   * Returns the supported versions represented by this DLSS.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {DLSSVersions} Returns the result produced by the operation.
   */
  static getSupportedVersions(device: NativeGpuDevice): DLSSVersions;
  /**
   * Performs attach for this DLSS.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this DLSS for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Sets the enabled represented by this DLSS.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this DLSS for method chaining.
   */
  setEnabled(enabled: boolean): this;
  /**
   * Sets the mode represented by this DLSS.
   * @param {DLSSMode} mode - Input value consumed by this operation.
   * @returns {this} Returns this DLSS for method chaining.
   */
  setMode(mode: DLSSMode): this;
  /**
   * Sets the ray reconstruction represented by this DLSS.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this DLSS for method chaining.
   */
  setRayReconstruction(enabled: boolean): this;
  /**
   * Performs compile for this DLSS.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {void} Completes without returning a value.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): void;
  /**
   * Performs record for this DLSS.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: Record<string, JsonValue>): void;
  /**
   * Releases native resources held by this DLSS.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default DLSS;
