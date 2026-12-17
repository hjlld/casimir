import type { BinaryCommandEncoder, NativeGpuDevice  } from '@casimir-gpu/gpu';
import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
/**
 * Type used for dlssmode values in the Casimir SDK.
 */

export type DLSSMode = 'dlaa' | 'quality' | 'balanced' | 'performance';
/**
 * Configuration values accepted by dlss.
 */

export interface DLSSOptions {
/**
 * Stable identifier.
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
 * Mode selected for this operation.
 */

mode?: DLSSMode;
  /**
   * Boolean option for the owning declaration.
   */

  rayReconstruction?: boolean;
  /**
   * Sharpening strength in the reconstruction filter range.
   */

  sharpness?: number; }
/**
 * Related data structure.
 */

export interface DLSSVersions {
/**
 * Text associated with the owning declaration.
 */

slVersion: string;
/**
 * Text associated with the owning declaration.
 */

dlssVersion: string;
/**
 * Text associated with the owning declaration.
 */

dlssRrVersion: string;
  /**
   * Boolean option for the owning declaration.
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
   * Stable identifier.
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
   * Mode selected for this operation.
   */

  mode: DLSSMode;
  /**
   * Boolean option for the owning declaration.
   */

  rayReconstruction: boolean;
  /**
   * Sharpening strength in the reconstruction filter range.
   */

  sharpness: number;
  /**
   * Value stored by the owning declaration.
   */

  readonly needsGBuffer: true;
  /**
   * Casimir renderer associated with the operation.
   */

  renderer: NativeRenderer | null;
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {DLSSOptions} [options] - Options controlling this operation.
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
   * @returns {DLSSVersions} Returns the DLSSVersions value produced by the member.
   */
  static getSupportedVersions(device: NativeGpuDevice): DLSSVersions;
  /**
   * Performs the operation declared by this signature.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this instance for method chaining.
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
   * @param {DLSSMode} mode - Mode selected for this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setMode(mode: DLSSMode): this;
  /**
   * Sets the ray reconstruction represented by this DLSS.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this DLSS for method chaining.
   */
  setRayReconstruction(enabled: boolean): this;
  /**
   * Compiles the shader and pipeline resources required by DLSS.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} [renderer] - Casimir renderer associated with the operation.
   * @returns {void} Completes without returning a value.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): void;
  /**
   * Records the record command through DLSS.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} context - Input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: PassRecordContext): void;
  /**
   * Releases native resources held by this DLSS.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default DLSS;
