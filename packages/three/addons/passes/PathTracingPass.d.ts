/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { NativeRenderer } from '@casimir-gpu/three';
import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource  } from '@casimir-gpu/gpu';
/**
 * Defines the fields required to configure or inspect path tracing pass options.
 */

export interface PathTracingPassOptions {
  /**
   * The id setting or value used by PathTracingPassOptions.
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
   * The max bounces setting or value used by PathTracingPassOptions.
   */

  maxBounces?: number;
  /**
   * The samples per frame setting or value used by PathTracingPassOptions.
   */

  samplesPerFrame?: number;
  /**
   * The firefly clamp setting or value used by PathTracingPassOptions.
   */

  fireflyClamp?: number;
  /**
   * The tone map setting or value used by PathTracingPassOptions.
   */

  toneMap?: boolean;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width?: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height?: number;
  /**
   * The output setting or value used by PathTracingPassOptions.
   */

  output?: TextureResource;
  /**
   * The takeover setting or value used by PathTracingPassOptions.
   */

  takeover?: boolean;
  /**
   * The output target setting or value used by PathTracingPassOptions.
   */

  outputTarget?: TextureResource | null;
}
/**
 * Progressive path-tracing pass using DXR 1.1 ray generation and accumulated samples.
 */

export declare class PathTracingPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'PathTracingPass';
  /**
   * The id setting or value used by PathTracingPass.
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
   * The needs gbuffer setting or value used by PathTracingPass.
   */

  readonly needsGBuffer: true;
  /**
   * The sample count setting or value used by PathTracingPass.
   */

  sampleCount: number;
  /**
   * The max bounces setting or value used by PathTracingPass.
   */

  maxBounces: number;
  /**
   * The samples per frame setting or value used by PathTracingPass.
   */

  samplesPerFrame: number;
  /**
   * The takeover setting or value used by PathTracingPass.
   */

  takeover: boolean;
  /**
   * The output resource setting or value used by PathTracingPass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates a PathTracingPass using the supplied configuration.
   * @param {PathTracingPassOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: PathTracingPassOptions);
  /**
   * Performs compile for this PathTracingPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {JsonValue} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Performs record for this PathTracingPass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {this} Returns this PathTracingPass for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: Record<string, JsonValue>): this;
  /**
   * Releases native resources held by this PathTracingPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
