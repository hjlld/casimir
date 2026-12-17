import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource  } from '@casimir-gpu/gpu';
type RTPass = { outputResource: TextureResource | null };
/**
 * Configuration values accepted by atrous denoise pass.
 */

export interface ATrousDenoisePassOptions {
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
   * Selection for iterations accepted by ATrousDenoisePassOptions.
   */

  iterations?: 1 | 2 | 3 | 4;
  /**
   * Numeric depth weight parameter retained by ATrousDenoisePassOptions.
   */

  depthWeight?: number;
  /**
   * Numeric normal power parameter retained by ATrousDenoisePassOptions.
   */

  normalPower?: number;
  /**
   * Bias applied in scene units or the owner-defined range.
   */

  bias?: number;
  /**
   * Whether compose is enabled for ATrousDenoisePassOptions.
   */

  compose?: boolean;
  /**
   * Structured shadow pass value retained by ATrousDenoisePassOptions.
   */

  shadowPass?: RTPass;
  /**
   * Structured ao pass value retained by ATrousDenoisePassOptions.
   */

  aoPass?: RTPass;
  /**
   * Structured reflection pass value retained by ATrousDenoisePassOptions.
   */

  reflectionPass?: RTPass;
  /**
   * Structured restir di pass value retained by ATrousDenoisePassOptions.
   */

  restirDiPass?: RTPass;
  /**
   * Structured restir gi pass value retained by ATrousDenoisePassOptions.
   */

  restirGiPass?: RTPass;
  /**
   * Structured input pass value retained by ATrousDenoisePassOptions.
   */

  inputPass?: RTPass;
}
/**
 * Edge-aware à-trous denoiser for ray-traced shadows, reflections, ReSTIR, and path-traced signals.
 */

export declare class ATrousDenoisePass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'ATrousDenoisePass';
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
   * Structured needs gbuffer value retained by ATrousDenoisePass.
   */

  readonly needsGBuffer: true;
  /**
   * Numeric iterations parameter retained by ATrousDenoisePass.
   */

  iterations: number;
  /**
   * Selection for shadow pass accepted by ATrousDenoisePass.
   */

  shadowPass: RTPass | null;
  /**
   * Selection for ao pass accepted by ATrousDenoisePass.
   */

  aoPass: RTPass | null;
  /**
   * Selection for reflection pass accepted by ATrousDenoisePass.
   */

  reflectionPass: RTPass | null;
  /**
   * Whether compose is enabled for ATrousDenoisePass.
   */

  compose: boolean;
  /**
   * Selection for restir di pass accepted by ATrousDenoisePass.
   */

  restirDiPass: RTPass | null;
  /**
   * Selection for restir gi pass accepted by ATrousDenoisePass.
   */

  restirGiPass: RTPass | null;
  /**
   * Native output resource GPU resource used by ATrousDenoisePass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates an ATrousDenoisePass; supplied values configure options.
   * @param {ATrousDenoisePassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: ATrousDenoisePassOptions);
  /**
   * Compiles the shader and pipeline resources required by ATrousDenoisePass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Resolves with the this result.
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Records the record command through ATrousDenoisePass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Structured context value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: PassRecordContext): this;
  /**
   * Releases native resources held by this ATrousDenoisePass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
