import type {
  NativeGpuDevice, ShaderDiagnostic, ShaderReflection, ShaderResource,
} from '@casimir-gpu/gpu';
import type { GpuResourceCache, HLSLMaterial, HLSLMaterialOptions } from '../../index.js';
import type { GLSLChunkOptions } from './ShaderChunkExpander.js';

/**
 * Configuration values accepted by shader security.
 */

export interface ShaderSecurityOptions {
  /**
   * Value stored by the owning declaration.
   */

  readonly validateSyntaxAndTypes: true;
  /**
   * Value stored by the owning declaration.
   */

  readonly enforceRobustBoundsClamping: true;
  /**
   * Value stored by the owning declaration.
   */

  readonly rejectUnsafeExtensions: true;
  /**
   * The max Source Bytes value in bytes for ShaderSecurityOptions.
   */

  readonly maxSourceBytes: number;
  /**
   * max loop depth bound used by ShaderSecurityOptions.
   */

  readonly maxLoopDepth: number;
}

/**
 * Configuration values accepted by normalized shader security.
 */

export interface NormalizedShaderSecurityOptions extends ShaderSecurityOptions {
  /**
   * Text associated with the owning declaration.
   */

  readonly errors: readonly string[];
}

/**
 * Exported package constant.
 */

export const SHADER_TRANSPILER_SECURITY: ShaderSecurityOptions;

/**
 * Normalizes and validates shader-translation security limits.
 */

export function normalizeShaderSecurityOptions(
  value?: Partial<ShaderSecurityOptions> | null,
): NormalizedShaderSecurityOptions;

/**
 * Type used for glslsource language values in the Casimir SDK.
 */

export type GLSLSourceLanguage = 'glsl' | 'glsl-es-300' | 'wgsl';
/**
 * Type used for glslshader stage values in the Casimir SDK.
 */

export type GLSLShaderStage = 'vertex' | 'fragment' | 'compute';

/**
 * Related data structure.
 */

export interface TranspileShaderRequest extends GLSLChunkOptions {
  /**
   * Source value consumed by this operation.
   */

  source: string;
  /**
   * Value stored by the owning declaration.
   */

  sourceLang?: GLSLSourceLanguage;
  /**
   * Value stored by the owning declaration.
   */

  stage: GLSLShaderStage;
  /**
   * Text associated with the owning declaration.
   */

  entryPoint?: string;
  /**
   * Value stored by the owning declaration.
   */

  security?: Partial<ShaderSecurityOptions>;
  /**
   * Boolean option for the owning declaration.
   */

  waitForCompile?: boolean;
}

/**
 * Related data structure.
 */

export interface ShaderCompatDiagnostic {
  /**
   * Boolean state for the owning declaration.
   */

  readonly ok: boolean;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly status:
    | 'queued'
    | 'compiled'
    | 'invalid-argument'
    | 'security-rejected'
    | 'source-too-large'
    | 'unsafe-extension-rejected'
    | 'loop-depth-exceeded'
    | 'native-submit-error'
    | 'native-submit-rejected'
    | 'compile-failed';
  /**
   * Text associated with the owning declaration.
   */

  readonly message?: string;
  /**
   * Text associated with the owning declaration.
   */

  readonly backendUsed: string;
  /**
   * Boolean option for the owning declaration.
   */

  readonly cacheHit: boolean;
  /**
   * Text associated with the owning declaration.
   */

  readonly sourceSha256?: string;
  /**
   * The source Bytes value in bytes for ShaderCompatDiagnostic.
   */

  readonly sourceBytes?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly loopDepth?: number;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly diagnostic?: ShaderDiagnostic | null;
  /** Security policy errors that rejected the source. */
  readonly securityErrors?: readonly string[];
}

/**
 * Result returned by this operation.
 */

export interface TranspileShaderResult {
  /**
   * Boolean state for the owning declaration.
   */

  readonly ok: boolean;
  /**
   * Native shader GPU resource used by TranspileShaderResult.
   */

  readonly shader: ShaderResource | null;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly reflection: ShaderReflection | null;
  /**
   * Value stored by the owning declaration.
   */

  readonly diagnostics: ShaderCompatDiagnostic;
}

/**
 * Configuration values accepted by glslcompat.
 */

export interface GLSLCompatOptions {
  /**
   * Preprocessor definitions applied when compiling shaders.
   */

  defines?: Readonly<Record<string, string | number | boolean>>;
}

/**
 * Type used for create glslmaterial options values in the Casimir SDK.
 */

export type CreateGLSLMaterialOptions = Omit<HLSLMaterialOptions, 'defines'> &
  GLSLChunkOptions & {
  vertexShader: string;
  fragmentShader: string;
  sourceLang?: GLSLSourceLanguage;
  vertexEntry?: string;
  fragmentEntry?: string;
  security?: Partial<ShaderSecurityOptions>;
  cache?: GpuResourceCache | null;
};

/**
 * Translates supported GLSL or WGSL shaders into native HLSL materials.
 */

export class GLSLCompat {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {GLSLCompatOptions} [options] - Options controlling this operation.
   */
  constructor(device: NativeGpuDevice, options?: GLSLCompatOptions);
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  readonly device: NativeGpuDevice;
  /**
   * Options controlling this operation.
   */

  readonly options: GLSLCompatOptions;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly cacheSize: number;
  /**
   * Releases or resets resources owned by this type.
   * @returns {this} Returns this instance for method chaining.
   */
  clearCache(): this;
  /**
   * Performs the operation declared by this signature.
   * @param {TranspileShaderRequest} request - Input accepted by this operation.
   * @returns {Promise<TranspileShaderResult>} Resolves with the TranspileShaderResult result.
   */
  transpileShader(request: TranspileShaderRequest): Promise<TranspileShaderResult>;
  /**
   * Creates a material for GLSLCompat.
   * @param {CreateGLSLMaterialOptions} options - Options controlling this operation.
   * @returns {Promise<HLSLMaterial>} Resolves with the HLSLMaterial result.
   */
  createMaterial(options: CreateGLSLMaterialOptions): Promise<HLSLMaterial>;
}

export { expandGLSLChunks, GLSL_BUILTIN_CHUNKS } from './ShaderChunkExpander.js';
export default GLSLCompat;
