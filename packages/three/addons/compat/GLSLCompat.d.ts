import type {
  NativeGpuDevice, ShaderDiagnostic, ShaderReflection, ShaderResource,
} from '@casimir-gpu/gpu';
import type { GpuResourceCache, HLSLMaterial, HLSLMaterialOptions } from '../../index.js';
import type { GLSLChunkOptions } from './ShaderChunkExpander.js';

export interface ShaderSecurityOptions {
  readonly validateSyntaxAndTypes: true;
  readonly enforceRobustBoundsClamping: true;
  readonly rejectUnsafeExtensions: true;
  readonly maxSourceBytes: number;
  readonly maxLoopDepth: number;
}

export interface NormalizedShaderSecurityOptions extends ShaderSecurityOptions {
  readonly errors: readonly string[];
}

export const SHADER_TRANSPILER_SECURITY: ShaderSecurityOptions;

export function normalizeShaderSecurityOptions(
  value?: Partial<ShaderSecurityOptions> | null,
): NormalizedShaderSecurityOptions;

export type GLSLSourceLanguage = 'glsl' | 'glsl-es-300' | 'wgsl';
export type GLSLShaderStage = 'vertex' | 'fragment' | 'compute';

export interface TranspileShaderRequest extends GLSLChunkOptions {
  source: string;
  sourceLang?: GLSLSourceLanguage;
  stage: GLSLShaderStage;
  entryPoint?: string;
  security?: Partial<ShaderSecurityOptions>;
  waitForCompile?: boolean;
}

export interface ShaderCompatDiagnostic extends Readonly<Record<string, unknown>> {
  readonly ok: boolean;
  readonly status: string;
  readonly message?: string;
  readonly backendUsed: string;
  readonly cacheHit: boolean;
  readonly sourceSha256?: string;
  readonly sourceBytes?: number;
  readonly loopDepth?: number;
  readonly diagnostic?: ShaderDiagnostic | null;
}

export interface TranspileShaderResult {
  readonly ok: boolean;
  readonly shader: ShaderResource | null;
  readonly reflection: ShaderReflection | null;
  readonly diagnostics: ShaderCompatDiagnostic;
}

export interface GLSLCompatOptions {
  defines?: Readonly<Record<string, string | number | boolean>>;
}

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

export class GLSLCompat {
  constructor(device: NativeGpuDevice, options?: GLSLCompatOptions);
  readonly device: NativeGpuDevice;
  readonly options: GLSLCompatOptions;
  readonly cacheSize: number;
  clearCache(): this;
  transpileShader(request: TranspileShaderRequest): Promise<TranspileShaderResult>;
  createMaterial(options: CreateGLSLMaterialOptions): Promise<HLSLMaterial>;
}

export { expandGLSLChunks, GLSL_BUILTIN_CHUNKS } from './ShaderChunkExpander.js';
export default GLSLCompat;
