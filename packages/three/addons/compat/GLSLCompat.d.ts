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
   * Structured validate syntax and types value retained by ShaderSecurityOptions.
   */

  readonly validateSyntaxAndTypes: true;
  /**
   * Structured enforce robust bounds clamping value retained by ShaderSecurityOptions.
   */

  readonly enforceRobustBoundsClamping: true;
  /**
   * Structured reject unsafe extensions value retained by ShaderSecurityOptions.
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
   * Text identifying errors for NormalizedShaderSecurityOptions.
   */

  readonly errors: readonly string[];
}

/**
 * Constant value exported as SHADER_TRANSPILER_SECURITY.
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
 * Describes transpile shader request data exchanged with the Casimir SDK.
 */

export interface TranspileShaderRequest extends GLSLChunkOptions {
  /**
   * Source value consumed by this operation.
   */

  source: string;
  /**
   * Structured source lang value retained by TranspileShaderRequest.
   */

  sourceLang?: GLSLSourceLanguage;
  /**
   * Structured stage value retained by TranspileShaderRequest.
   */

  stage: GLSLShaderStage;
  /**
   * Text identifying entry point for TranspileShaderRequest.
   */

  entryPoint?: string;
  /**
   * Structured security value retained by TranspileShaderRequest.
   */

  security?: Partial<ShaderSecurityOptions>;
  /**
   * Whether wait for compile is enabled for TranspileShaderRequest.
   */

  waitForCompile?: boolean;
}

/**
 * Describes shader compat diagnostic data exchanged with the Casimir SDK.
 */

export interface ShaderCompatDiagnostic {
  /**
   * Whether ok is true for ShaderCompatDiagnostic.
   */

  readonly ok: boolean;
  /**
   * Selection for status accepted by ShaderCompatDiagnostic.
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
   * Text identifying message for ShaderCompatDiagnostic.
   */

  readonly message?: string;
  /**
   * Text identifying backend used for ShaderCompatDiagnostic.
   */

  readonly backendUsed: string;
  /**
   * Whether cache hit is enabled for ShaderCompatDiagnostic.
   */

  readonly cacheHit: boolean;
  /**
   * Text identifying source sha256 for ShaderCompatDiagnostic.
   */

  readonly sourceSha256?: string;
  /**
   * The source Bytes value in bytes for ShaderCompatDiagnostic.
   */

  readonly sourceBytes?: number;
  /**
   * Numeric loop depth parameter retained by ShaderCompatDiagnostic.
   */

  readonly loopDepth?: number;
  /**
   * Selection for diagnostic accepted by ShaderCompatDiagnostic.
   */

  readonly diagnostic?: ShaderDiagnostic | null;
  /** Security policy errors that rejected the source. */
  readonly securityErrors?: readonly string[];
}

/**
 * Reports transpile shader result values returned by the operation.
 */

export interface TranspileShaderResult {
  /**
   * Whether ok is true for TranspileShaderResult.
   */

  readonly ok: boolean;
  /**
   * Native shader GPU resource used by TranspileShaderResult.
   */

  readonly shader: ShaderResource | null;
  /**
   * Selection for reflection accepted by TranspileShaderResult.
   */

  readonly reflection: ShaderReflection | null;
  /**
   * Structured diagnostics value retained by TranspileShaderResult.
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
   * Creates a GLSLCompat; supplied values configure device, options.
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
   * Numeric cache size parameter retained by GLSLCompat.
   */

  readonly cacheSize: number;
  /**
   * Releases or resets resources controlled by GLSLCompat.
   * @returns {this} Returns this instance for method chaining.
   */
  clearCache(): this;
  /**
   * Invokes the transpile shader operation on GLSLCompat.
   * @param {TranspileShaderRequest} request - Structured request value retained by this operation.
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
