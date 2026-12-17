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
   * Selected state of `iterations`.
   */

  iterations?: 1 | 2 | 3 | 4;
  /**
   * Numeric setting or measurement for `depthWeight`.
   */

  depthWeight?: number;
  /**
   * Numeric setting or measurement for `normalPower`.
   */

  normalPower?: number;
  /**
   * Bias applied in scene units or the owner-defined range.
   */

  bias?: number;
  /**
   * Current boolean state of `compose`.
   */

  compose?: boolean;
  /**
   * Current value of `shadowPass`.
   */

  shadowPass?: RTPass;
  /**
   * Current value of `aoPass`.
   */

  aoPass?: RTPass;
  /**
   * Current value of `reflectionPass`.
   */

  reflectionPass?: RTPass;
  /**
   * Current value of `restirDiPass`.
   */

  restirDiPass?: RTPass;
  /**
   * Current value of `restirGiPass`.
   */

  restirGiPass?: RTPass;
  /**
   * Current value of `inputPass`.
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
   * Current value of `needsGBuffer`.
   */

  readonly needsGBuffer: true;
  /**
   * Numeric setting or measurement for `iterations`.
   */

  iterations: number;
  /**
   * Selected state of `shadowPass`.
   */

  shadowPass: RTPass | null;
  /**
   * Selected state of `aoPass`.
   */

  aoPass: RTPass | null;
  /**
   * Selected state of `reflectionPass`.
   */

  reflectionPass: RTPass | null;
  /**
   * Current boolean state of `compose`.
   */

  compose: boolean;
  /**
   * Selected state of `restirDiPass`.
   */

  restirDiPass: RTPass | null;
  /**
   * Selected state of `restirGiPass`.
   */

  restirGiPass: RTPass | null;
  /**
   * Native output resource GPU resource used by ATrousDenoisePass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates an instance configured by the supplied values.
   * @param {ATrousDenoisePassOptions} [options] - Configuration values for this operation.
   */
  constructor(options?: ATrousDenoisePassOptions);
  /**
   * Compiles the shader and pipeline resources required by ATrousDenoisePass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>}
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Encodes this pass into the command stream through ATrousDenoisePass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Value supplied for `context`.
   * @returns {this} Returns this instance for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: PassRecordContext): this;
  /**
   * Releases native resources held by this ATrousDenoisePass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
