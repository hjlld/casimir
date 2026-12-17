/**
 * Defines the fields required to configure or inspect glslchunk options.
 */

export interface GLSLChunkOptions {
  /**
   * The chunks setting or value used by GLSLChunkOptions.
   */

  chunks?: Readonly<Record<string, string>>;
  /**
   * The defines setting or value used by GLSLChunkOptions.
   */

  defines?: Readonly<Record<string, string | number | boolean>>;
}

/**
 * Constants or factory values exported as GLSL_BUILTIN_CHUNKS.
 */

export const GLSL_BUILTIN_CHUNKS: Readonly<Record<
  | 'common'
  | 'packing'
  | 'uv_pars_vertex'
  | 'uv_pars_fragment'
  | 'color_pars_vertex'
  | 'color_pars_fragment'
  | 'tonemapping_pars_fragment'
  | 'colorspace_pars_fragment'
  | 'fog_pars_vertex'
  | 'fog_pars_fragment',
  string
>>;

/**
 * Expand local, built-in or caller-supplied GLSL chunks and literal defines.
 */

export function expandGLSLChunks(source: string, options?: GLSLChunkOptions): string;
