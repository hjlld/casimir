export interface GLSLChunkOptions {
  chunks?: Readonly<Record<string, string>>;
  defines?: Readonly<Record<string, string | number | boolean>>;
}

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

export function expandGLSLChunks(source: string, options?: GLSLChunkOptions): string;
