import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource  } from '@casimir-gpu/gpu';
/**
 * Configuration values accepted by re stirgipass.
 */

export interface ReSTIRGIPassOptions {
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
   * Numeric temporal blend parameter retained by ReSTIRGIPassOptions.
   */

  temporalBlend?: number;
  /**
   * max distance bound used by ReSTIRGIPassOptions.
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
   * Output resource or value.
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
   * Structured needs gbuffer value retained by ReSTIRGIPass.
   */

  readonly needsGBuffer: true;
  /**
   * Native output resource GPU resource used by ReSTIRGIPass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates a ReSTIRGIPass; supplied values configure options.
   * @param {ReSTIRGIPassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: ReSTIRGIPassOptions);
  /**
   * Compiles the shader and pipeline resources required by ReSTIRGIPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Resolves with the this result.
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Records the record command through ReSTIRGIPass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Structured context value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: PassRecordContext): this;
  /**
   * Releases native resources held by this ReSTIRGIPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
