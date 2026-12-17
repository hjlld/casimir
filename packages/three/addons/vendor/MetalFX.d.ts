/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { BinaryCommandEncoder, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
/**
 * MetalFX upscaler for Apple graphics backends that expose the MetalFX capability.
 */

export class MetalFX {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'MetalFX';
  /**
   * The id setting or value used by MetalFX.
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
   * Casimir renderer associated with the operation.
   */

  renderer: NativeRenderer | null;
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device: NativeGpuDevice | null;
  /**
   * Creates a MetalFX using the supplied configuration.
   * @param {{ id?: string; name?: string; enabled?: boolean; device?: NativeGpuDevice }} options - Configuration consumed by this operation.
   */
  constructor(options?: { id?: string; name?: string; enabled?: boolean; device?: NativeGpuDevice });
  /**
   * Tests whether the condition represented by supported holds.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {boolean} Returns whether the tested condition holds.
   */
  static isSupported(device: NativeGpuDevice): boolean;
  /**
   * Performs attach for this MetalFX.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this MetalFX for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Performs compile for this MetalFX.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {void} Completes without returning a value.
   */
  compile(device?: NativeGpuDevice): void;
  /**
   * Performs record for this MetalFX.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: Record<string, JsonValue>): void;
  /**
   * Releases native resources held by this MetalFX.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default MetalFX;
