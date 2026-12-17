/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { NativeRenderer } from '@casimir-gpu/three';
import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource  } from '@casimir-gpu/gpu';
/**
 * Defines the fields required to configure or inspect re stirgipass options.
 */

export interface ReSTIRGIPassOptions {
  /**
   * The id setting or value used by ReSTIRGIPassOptions.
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
   * The temporal blend setting or value used by ReSTIRGIPassOptions.
   */

  temporalBlend?: number;
  /**
   * The max distance setting or value used by ReSTIRGIPassOptions.
   */

  maxDistance?: number;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width?: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height?: number;
  /**
   * The output setting or value used by ReSTIRGIPassOptions.
   */

  output?: TextureResource;
}
/**
 * ReSTIR indirect-illumination pass for diffuse bounce reservoirs and temporal reuse.
 */

export declare class ReSTIRGIPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'ReSTIRGIPass';
  /**
   * The id setting or value used by ReSTIRGIPass.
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
   * The needs gbuffer setting or value used by ReSTIRGIPass.
   */

  readonly needsGBuffer: true;
  /**
   * The output resource setting or value used by ReSTIRGIPass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates a ReSTIRGIPass using the supplied configuration.
   * @param {ReSTIRGIPassOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: ReSTIRGIPassOptions);
  /**
   * Performs compile for this ReSTIRGIPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {JsonValue} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Performs record for this ReSTIRGIPass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {this} Returns this ReSTIRGIPass for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: Record<string, JsonValue>): this;
  /**
   * Releases native resources held by this ReSTIRGIPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
