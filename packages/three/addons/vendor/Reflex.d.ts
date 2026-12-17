/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
/**
 * Names the reflex mode values used by the Casimir SDK.
 */

export type ReflexMode = 'off' | 'on' | 'boost';
/**
 * Reflex latency-control pass for supported NVIDIA graphics adapters.
 */

export class Reflex {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'Reflex';
  /**
   * The id setting or value used by Reflex.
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
   * The mode setting or value used by Reflex.
   */

  mode: ReflexMode | 0 | 1 | 2;
  /**
   * Casimir renderer associated with the operation.
   */

  renderer: NativeRenderer | null;
  /**
   * Creates a Reflex using the supplied configuration.
   * @param {{ id?: string; name?: string; enabled?: boolean; mode?: ReflexMode | 0 | 1 | 2 }} options - Configuration consumed by this operation.
   */
  constructor(options?: { id?: string; name?: string; enabled?: boolean; mode?: ReflexMode | 0 | 1 | 2 });
  /**
   * Tests whether the condition represented by supported holds.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {boolean} Returns whether the tested condition holds.
   */
  static isSupported(device: NativeGpuDevice): boolean;
  /**
   * Performs mode value for this Reflex.
   * @param {ReflexMode | 0 | 1 | 2} mode - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  static modeValue(mode: ReflexMode | 0 | 1 | 2): number;
  /**
   * Performs attach for this Reflex.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this Reflex for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Sets the mode represented by this Reflex.
   * @param {ReflexMode | 0 | 1 | 2} mode - Input value consumed by this operation.
   * @returns {this} Returns this Reflex for method chaining.
   */
  setMode(mode: ReflexMode | 0 | 1 | 2): this;
  /**
   * Sets the enabled represented by this Reflex.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this Reflex for method chaining.
   */
  setEnabled(enabled: boolean): this;
  /**
   * Performs record for this Reflex.
   * @param {{ setReflexMode(mode: ReflexMode | number): JsonValue }} encoder - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: { setReflexMode(mode: ReflexMode | number): JsonValue }): void;
  /**
   * Releases native resources held by this Reflex.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default Reflex;
