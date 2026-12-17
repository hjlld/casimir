/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type {
  NativeGpuDevice, ShaderDiagnostic, ShaderReflection, ShaderResource,
} from '@casimir-gpu/gpu';
import type { GpuResourceCache, HLSLMaterial, HLSLMaterialOptions } from '../../index.js';
import type { GLSLChunkOptions } from './ShaderChunkExpander.js';

/**
 * Defines the fields required to configure or inspect shader security options.
 */

export interface ShaderSecurityOptions {
  /**
   * The validate syntax and types setting or value used by ShaderSecurityOptions.
   */

  readonly validateSyntaxAndTypes: true;
  /**
   * The enforce robust bounds clamping setting or value used by ShaderSecurityOptions.
   */

  readonly enforceRobustBoundsClamping: true;
  /**
   * The reject unsafe extensions setting or value used by ShaderSecurityOptions.
   */

  readonly rejectUnsafeExtensions: true;
  /**
   * The max Source Bytes value in bytes for ShaderSecurityOptions.
   */

  readonly maxSourceBytes: number;
  /**
   * The max loop depth setting or value used by ShaderSecurityOptions.
   */

  readonly maxLoopDepth: number;
}

/**
 * Defines the fields required to configure or inspect normalized shader security options.
 */

export interface NormalizedShaderSecurityOptions extends ShaderSecurityOptions {
  /**
   * The errors setting or value used by NormalizedShaderSecurityOptions.
   */

  readonly errors: readonly string[];
}

/**
 * Constants or factory values exported as SHADER_TRANSPILER_SECURITY.
 */

export const SHADER_TRANSPILER_SECURITY: ShaderSecurityOptions;

/**
 * Normalizes and validates shader-translation security limits.
 */

export function normalizeShaderSecurityOptions(
  value?: Partial<ShaderSecurityOptions> | null,
): NormalizedShaderSecurityOptions;

/**
 * Names the glslsource language values used by the Casimir SDK.
 */

export type GLSLSourceLanguage = 'glsl' | 'glsl-es-300' | 'wgsl';
/**
 * Names the glslshader stage values used by the Casimir SDK.
 */

export type GLSLShaderStage = 'vertex' | 'fragment' | 'compute';

/**
 * Defines the fields required to configure or inspect transpile shader request.
 */

export interface TranspileShaderRequest extends GLSLChunkOptions {
  /**
   * The source setting or value used by TranspileShaderRequest.
   */

  source: string;
  /**
   * The source lang setting or value used by TranspileShaderRequest.
   */

  sourceLang?: GLSLSourceLanguage;
  /**
   * The stage setting or value used by TranspileShaderRequest.
   */

  stage: GLSLShaderStage;
  /**
   * The entry point setting or value used by TranspileShaderRequest.
   */

  entryPoint?: string;
  /**
   * The security setting or value used by TranspileShaderRequest.
   */

  security?: Partial<ShaderSecurityOptions>;
  /**
   * The wait for compile setting or value used by TranspileShaderRequest.
   */

  waitForCompile?: boolean;
}

/**
 * Defines the fields required to configure or inspect shader compat diagnostic.
 */

export interface ShaderCompatDiagnostic extends Readonly<Record<string, JsonValue>> {
  /**
   * The ok setting or value used by ShaderCompatDiagnostic.
   */

  readonly ok: boolean;
  /**
   * The status setting or value used by ShaderCompatDiagnostic.
   */

  readonly status: string;
  /**
   * The message setting or value used by ShaderCompatDiagnostic.
   */

  readonly message?: string;
  /**
   * The backend used setting or value used by ShaderCompatDiagnostic.
   */

  readonly backendUsed: string;
  /**
   * The cache hit setting or value used by ShaderCompatDiagnostic.
   */

  readonly cacheHit: boolean;
  /**
   * The source sha256 setting or value used by ShaderCompatDiagnostic.
   */

  readonly sourceSha256?: string;
  /**
   * The source Bytes value in bytes for ShaderCompatDiagnostic.
   */

  readonly sourceBytes?: number;
  /**
   * The loop depth setting or value used by ShaderCompatDiagnostic.
   */

  readonly loopDepth?: number;
  /**
   * The diagnostic setting or value used by ShaderCompatDiagnostic.
   */

  readonly diagnostic?: ShaderDiagnostic | null;
}

/**
 * Defines the fields required to configure or inspect transpile shader result.
 */

export interface TranspileShaderResult {
  /**
   * The ok setting or value used by TranspileShaderResult.
   */

  readonly ok: boolean;
  /**
   * The shader setting or value used by TranspileShaderResult.
   */

  readonly shader: ShaderResource | null;
  /**
   * The reflection setting or value used by TranspileShaderResult.
   */

  readonly reflection: ShaderReflection | null;
  /**
   * The diagnostics setting or value used by TranspileShaderResult.
   */

  readonly diagnostics: ShaderCompatDiagnostic;
}

/**
 * Defines the fields required to configure or inspect glslcompat options.
 */

export interface GLSLCompatOptions {
  /**
   * The defines setting or value used by GLSLCompatOptions.
   */

  defines?: Readonly<Record<string, string | number | boolean>>;
}

/**
 * Names the create glslmaterial options values used by the Casimir SDK.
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
   * Creates a GLSLCompat using the supplied configuration.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {GLSLCompatOptions} options - Configuration consumed by this operation.
   */
  constructor(device: NativeGpuDevice, options?: GLSLCompatOptions);
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  readonly device: NativeGpuDevice;
  /**
   * The options setting or value used by GLSLCompat.
   */

  readonly options: GLSLCompatOptions;
  /**
   * The cache size setting or value used by GLSLCompat.
   */

  readonly cacheSize: number;
  /**
   * Performs clear cache for this GLSLCompat.
   * @returns {this} Returns this GLSLCompat for method chaining.
   */
  clearCache(): this;
  /**
   * Performs transpile shader for this GLSLCompat.
   * @param {TranspileShaderRequest} request - Input value consumed by this operation.
   * @returns {Promise<TranspileShaderResult>} Returns the result produced by the operation.
   */
  transpileShader(request: TranspileShaderRequest): Promise<TranspileShaderResult>;
  /**
   * Performs create material for this GLSLCompat.
   * @param {CreateGLSLMaterialOptions} options - Configuration consumed by this operation.
   * @returns {Promise<HLSLMaterial>} Returns the result produced by the operation.
   */
  createMaterial(options: CreateGLSLMaterialOptions): Promise<HLSLMaterial>;
}

export { expandGLSLChunks, GLSL_BUILTIN_CHUNKS } from './ShaderChunkExpander.js';
export default GLSLCompat;
