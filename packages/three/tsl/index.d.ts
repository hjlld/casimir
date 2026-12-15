export type TslValueType =
  | 'float'
  | 'int'
  | 'uint'
  | 'vec2'
  | 'vec3'
  | 'vec4'
  | 'bool'
  | 'void';

export interface TslNode {
  readonly type: TslValueType | string;
  readonly op: string;
  readonly args: readonly TslNode[];
  readonly xyz: TslNode;
  readonly rgb: TslNode;
  readonly xy: TslNode;
  readonly rg: TslNode;
  readonly x: TslNode;
  readonly y: TslNode;
  readonly z: TslNode;
  readonly w: TslNode;
  readonly r: TslNode;
  readonly g: TslNode;
  readonly b: TslNode;
  readonly a: TslNode;
  add(value: TslNode | number): TslNode;
  sub(value: TslNode | number): TslNode;
  mul(value: TslNode | number): TslNode;
  div(value: TslNode | number): TslNode;
  dot(value: TslNode): TslNode;
  cross(value: TslNode): TslNode;
  normalize(): TslNode;
  clamp(lower: TslNode | number, upper: TslNode | number): TslNode;
  saturate(): TslNode;
  mix(value: TslNode, factor: TslNode | number): TslNode;
  pow(value: TslNode | number): TslNode;
  sqrt(): TslNode;
  max(value: TslNode | number): TslNode;
  min(value: TslNode | number): TslNode;
  abs(): TslNode;
  length(): TslNode;
  reflect(normal: TslNode): TslNode;
}

export interface TslStageConfig {
  entryPoint?: string;
  inputs?: readonly TslStructField[];
  outputs?: readonly TslStructField[];
  declarations?: readonly string[];
}

export interface TslStructField {
  name: string;
  type: string;
  semantic?: string;
}

export interface TslMaterialProgram {
  buildHLSL(builder?: CasimirHLSLNodeBuilder): string;
  buildWGSL(builder?: CasimirHLSLNodeBuilder): string;
}

export interface TslSamplerOptions {
  sampler?: 'linearClamp' | 'pointClamp' | 'linearWrap' | 'aniso16';
  fallback?: TslNode;
}

export interface TslRayQueryOptions {
  fallback?: TslNode;
}

export class CasimirHLSLNodeBuilder {
  buildHLSL(rootNode: TslNode | TslMaterialProgram, stageConfig?: TslStageConfig): string;
  buildWGSL(rootNode: TslNode | TslMaterialProgram, stageConfig?: TslStageConfig): string;
}

export function float(value: number): TslNode;
export function int(value: number): TslNode;
export function uint(value: number): TslNode;
export function vec2(...values: readonly (TslNode | number)[]): TslNode;
export function vec3(...values: readonly (TslNode | number)[]): TslNode;
export function vec4(...values: readonly (TslNode | number)[]): TslNode;
export function uniform(name: string, type: TslValueType, slot: number): TslNode;
export function varying(name: string, type: TslValueType, semantic: string): TslNode;
export function attribute(name: string, type: TslValueType): TslNode;
export function uv(index?: number): TslNode;
export function positionWorld(): TslNode;
export function positionLocal(): TslNode;
export function normalWorld(): TslNode;
export function normalLocal(): TslNode;
export function cameraPosition(): TslNode;
export function time(): TslNode;
export function fresnel(
  power?: number,
  normalNode?: TslNode,
  viewDirNode?: TslNode | null,
): TslNode;
export function dot(a: TslNode, b: TslNode): TslNode;
export function normalize(value: TslNode): TslNode;
export function clamp(value: TslNode, lower: TslNode | number, upper: TslNode | number): TslNode;
export function mix(a: TslNode, b: TslNode, factor: TslNode | number): TslNode;
export function saturate(value: TslNode): TslNode;
export function smoothstep(edge0: TslNode | number, edge1: TslNode | number, value: TslNode): TslNode;
export function select(condition: TslNode, whenTrue: TslNode, whenFalse: TslNode): TslNode;
export function discardIf(condition: TslNode): TslNode;
export function Fn(definition: (builder: CasimirHLSLNodeBuilder) => TslNode): TslNode;
export function stage(
  statements: readonly TslNode[],
  configuration?: TslStageConfig,
): TslMaterialProgram;
export function bindlessTexture(
  descriptorIndex: TslNode,
  uv: TslNode,
  options?: TslSamplerOptions,
): TslNode;
export function texture2D(
  descriptorOrIndex: TslNode | number,
  uvNode?: TslNode,
  options?: TslSamplerOptions,
): TslNode;
export function rayQueryShadow(
  tlasIndex: TslNode,
  origin: TslNode,
  direction: TslNode,
  tMin: TslNode,
  tMax: TslNode,
  options?: TslRayQueryOptions,
): TslNode;
export function rayQueryReflect(
  tlasIndex: TslNode,
  origin: TslNode,
  direction: TslNode,
  tMax: TslNode,
  options?: TslRayQueryOptions,
): TslNode;
export function waveActiveSum(value: TslNode, options?: { fallback?: TslNode }): TslNode;
export function hlslFn(
  code: string,
  inputs: readonly TslNode[],
  returnType: string,
  options?: { wgslFallback: TslNode },
): TslNode;

export const CASIMIR_GBUFFER_INPUTS: readonly TslStructField[];
export function buildStandardPbrGBufferShader(): TslMaterialProgram;
export function buildEmissiveGBufferShader(): TslMaterialProgram;
export function buildGlassForwardShader(): TslMaterialProgram;
export function buildSurfaceDecalShader(): TslMaterialProgram;
