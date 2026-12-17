/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { BinaryCommandEncoder, NativeGpuDevice  } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
/**
 * Names the fsr3 mode values used by the Casimir SDK.
 */

export type FSR3Mode = 'native-aa' | 'quality' | 'balanced' | 'performance';
/**
 * Defines the fields required to configure or inspect fsr3 options.
 */

export interface FSR3Options {
/**
 * The id setting or value used by FSR3Options.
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
 * The mode setting or value used by FSR3Options.
 */

mode?: FSR3Mode;
/**
 * The sharpness setting or value used by FSR3Options.
 */

sharpness?: number; }
/**
 * Defines the fields required to configure or inspect fsr3 versions.
 */

export interface FSR3Versions {
/**
 * The upscale version setting or value used by FSR3Versions.
 */

upscaleVersion: string;
/**
 * The frame gen version setting or value used by FSR3Versions.
 */

frameGenVersion: string;
/**
 * The frame gen supported setting or value used by FSR3Versions.
 */

frameGenSupported: boolean; }
/**
 * FSR 3 temporal upscaler for supported AMD and compatible graphics adapters.
 */

export class FSR3 {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'FSR3';
  /**
   * The id setting or value used by FSR3.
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
   * The mode setting or value used by FSR3.
   */

  mode: FSR3Mode;
  /**
   * The sharpness setting or value used by FSR3.
   */

  sharpness: number;
  /**
   * The needs gbuffer setting or value used by FSR3.
   */

  readonly needsGBuffer: true;
  /**
   * Casimir renderer associated with the operation.
   */

  renderer: NativeRenderer | null;
  /**
   * Creates a FSR3 using the supplied configuration.
   * @param {FSR3Options} options - Configuration consumed by this operation.
   */
  constructor(options?: FSR3Options);
  /**
   * Tests whether the condition represented by supported holds.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {boolean} Returns whether the tested condition holds.
   */
  static isSupported(device: NativeGpuDevice): boolean;
  /**
   * Returns the supported versions represented by this FSR3.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {FSR3Versions} Returns the result produced by the operation.
   */
  static getSupportedVersions(device: NativeGpuDevice): FSR3Versions;
  /**
   * Performs attach for this FSR3.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this FSR3 for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Sets the enabled represented by this FSR3.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this FSR3 for method chaining.
   */
  setEnabled(enabled: boolean): this;
  /**
   * Sets the mode represented by this FSR3.
   * @param {FSR3Mode} mode - Input value consumed by this operation.
   * @returns {this} Returns this FSR3 for method chaining.
   */
  setMode(mode: FSR3Mode): this;
  /**
   * Performs compile for this FSR3.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {void} Completes without returning a value.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): void;
  /**
   * Performs record for this FSR3.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: Record<string, JsonValue>): void;
  /**
   * Releases native resources held by this FSR3.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default FSR3;
