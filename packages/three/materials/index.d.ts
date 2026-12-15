import type {
  CasimirNativeGpuDevice,
  CasimirTextureResource,
} from '../../gpu/index.js';
import type { TslNode } from '../tsl/index.js';

export type HLSLUniformType =
  | 'float'
  | 'int'
  | 'uint'
  | 'bool'
  | 'vec2'
  | 'vec3'
  | 'vec4'
  | 'mat3'
  | 'mat4';

export type HLSLUniformValue =
  | number
  | boolean
  | readonly number[]
  | Float32Array
  | { x: number; y: number; z?: number; w?: number }
  | { r: number; g: number; b: number; a?: number };

export interface HLSLUniformDeclaration {
  readonly type: HLSLUniformType;
  readonly value: HLSLUniformValue;
  readonly count?: number;
}

export interface HLSLUniformSlot {
  readonly name: string;
  readonly type: HLSLUniformType;
  readonly hlslType: string;
  readonly offset: number;
  readonly size: number;
  readonly count: number;
  readonly arrayStride: number;
}

export interface HLSLTextureSlot {
  readonly name: string;
  readonly offset: number;
  readonly size: 4;
}

export interface HLSLUniformLayout {
  readonly byteLength: number;
  readonly bytes: Uint8Array;
  readonly slots: readonly HLSLUniformSlot[];
  readonly uniforms: Readonly<Record<string, HLSLUniformSlot>>;
  readonly textures: Readonly<Record<string, HLSLTextureSlot>>;
  readonly textureSlots: readonly HLSLTextureSlot[];
}

export interface CasimirHLSLMaterialOptions {
  vertexHLSL?: string;
  fragmentHLSL?: string;
  vertexEntry?: string;
  fragmentEntry?: string;
  vertexTarget?: string;
  fragmentTarget?: string;
  uniforms?: Readonly<Record<string, HLSLUniformValue | HLSLUniformDeclaration>>;
  textures?: Readonly<Record<string, unknown>>;
  useTlas?: boolean;
  raw?: boolean;
  transparent?: boolean;
  opacity?: number;
  depthTest?: boolean;
  depthWrite?: boolean;
  side?: number;
  blending?: number;
  wireframe?: boolean;
  name?: string;
  renderOrder?: number;
  color?: readonly [number, number, number] | { r: number; g: number; b: number };
}

export class CasimirHLSLMaterial {
  constructor(options?: CasimirHLSLMaterialOptions);
  readonly isMaterial: true;
  readonly isCasimirHLSLMaterial: true;
  readonly type: 'CasimirHLSLMaterial';
  uuid: string;
  name: string;
  visible: boolean;
  transparent: boolean;
  opacity: number;
  depthTest: boolean;
  depthWrite: boolean;
  side: number;
  blending: number;
  wireframe: boolean;
  renderOrder: number;
  needsUpdate: boolean;
  userData: Record<string, unknown>;
  vertexHLSL: string;
  fragmentHLSL: string;
  vertexEntry: string;
  fragmentEntry: string;
  vertexTarget: string;
  fragmentTarget: string;
  useTlas: boolean;
  raw: boolean;
  color: { r: number; g: number; b: number };
  setUniform(name: string, value: HLSLUniformValue): this;
  getUniform(name: string): HLSLUniformValue | undefined;
  setTexture(name: string, texture: unknown): this;
  getTexture(name: string): unknown | null;
  buildUniformLayout(): HLSLUniformLayout;
  buildVertexHLSL(): string;
  buildFragmentHLSL(): string;
  getCacheKey(): string;
  clone(): CasimirHLSLMaterial;
  dispose(): void;
}

export type NodeColor = readonly [number, number, number] | { r: number; g: number; b: number };

export interface CasimirNodeMaterialOptions {
  color?: NodeColor;
  emissive?: NodeColor;
  emissiveIntensity?: number;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  alphaTest?: number;
  transparent?: boolean;
  depthTest?: boolean;
  depthWrite?: boolean;
  side?: number;
  blending?: number;
  wireframe?: boolean;
  name?: string;
  colorNode?: TslNode | null;
  roughnessNode?: TslNode | null;
  metalnessNode?: TslNode | null;
  emissiveNode?: TslNode | null;
  normalNode?: TslNode | null;
  positionNode?: TslNode | null;
  opacityNode?: TslNode | null;
  outputNode?: TslNode | null;
}

export interface CasimirNodeMaterialCompiledHLSL {
  readonly vertexHLSL: string;
  readonly fragmentHLSL: string;
  readonly cacheKey: string;
  readonly uniformLayout: HLSLUniformLayout;
  readonly vertexEntry: 'VSMain';
  readonly fragmentEntry: 'PSMain';
  readonly vertexTarget: 'vs_6_6';
  readonly fragmentTarget: 'ps_6_6';
}

export interface CasimirNodeMaterialCompiledWGSL {
  readonly fragmentWGSL: string;
  readonly cacheKey: string;
}

export class CasimirNodeMaterial {
  constructor(options?: CasimirNodeMaterialOptions);
  readonly isMaterial: true;
  readonly isNodeMaterial: true;
  readonly isCasimirNodeMaterial: true;
  readonly type: 'CasimirNodeMaterial';
  uuid: string;
  name: string;
  visible: boolean;
  transparent: boolean;
  opacity: number;
  alphaTest: number;
  depthTest: boolean;
  depthWrite: boolean;
  side: number;
  blending: number;
  wireframe: boolean;
  renderOrder: number;
  needsUpdate: boolean;
  userData: Record<string, unknown>;
  color: { r: number; g: number; b: number };
  emissive: { r: number; g: number; b: number };
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
  colorNode: TslNode | null;
  roughnessNode: TslNode | null;
  metalnessNode: TslNode | null;
  emissiveNode: TslNode | null;
  normalNode: TslNode | null;
  positionNode: TslNode | null;
  opacityNode: TslNode | null;
  outputNode: TslNode | null;
  compileHLSL(): CasimirNodeMaterialCompiledHLSL;
  compileWGSL(): CasimirNodeMaterialCompiledWGSL;
  getCacheKey(): string;
  clone(): CasimirNodeMaterial;
  dispose(): void;
}

export interface NativeMaterialDrawDescriptor {
  readonly material: CasimirHLSLMaterial | CasimirNodeMaterial;
  readonly pipeline: unknown;
  readonly vertexBuffers: readonly number[];
  readonly vertexBufferOffsets: readonly number[];
  readonly vertexBufferStrides: readonly number[];
  readonly indexBuffer: number;
  readonly indexFormat: number;
  readonly indexOffsetBytes: number;
  readonly indexOrVertexCount: number;
  readonly instanceCount: number;
  readonly firstIndexOrVertex: number;
  readonly baseVertex: number;
  readonly cbvHandles: readonly number[];
  readonly cbvOffsets: readonly number[];
  readonly srvTextures: readonly number[];
  readonly samplerModes: readonly number[];
  readonly renderOrder: number;
  readonly transparent: boolean;
}

export interface NativeMaterialDrawContext {
  time?: number;
  tlasSrv?: number;
  projectionMatrix?: { elements?: ArrayLike<number> } | ArrayLike<number>;
}

export interface NativeMaterialBridgeOptions {
  textureCache?: {
    resolveColorTexture?(texture: unknown):
      | { srv?: number; gpuTexture?: CasimirTextureResource }
      | null;
    resolveTexture?(texture: unknown):
      | { srv?: number; gpuTexture?: CasimirTextureResource }
      | null;
    get?(texture: unknown):
      | { srv?: number; gpuTexture?: CasimirTextureResource }
      | null;
  } | null;
}

export class NativeMaterialBridge {
  constructor(gpu: CasimirNativeGpuDevice, options?: NativeMaterialBridgeOptions);
  readonly gpu: CasimirNativeGpuDevice;
  beginDraw(
    material: CasimirHLSLMaterial | CasimirNodeMaterial,
    object: {
      geometry: {
        attributes: Record<string, unknown>;
        index?: unknown;
        getIndex?(): unknown;
      };
      matrixWorld?: { elements?: ArrayLike<number> };
      isInstancedMesh?: boolean;
      count?: number;
      renderOrder?: number;
    },
    camera: {
      matrixWorldInverse?: { elements?: ArrayLike<number> };
      viewMatrix?: { elements?: ArrayLike<number> };
      projectionMatrix?: { elements?: ArrayLike<number> };
      matrixWorld?: { elements?: ArrayLike<number> };
      position?: { x?: number; y?: number; z?: number };
    },
    context?: NativeMaterialDrawContext,
  ): NativeMaterialDrawDescriptor | null;
  dispose(): void;
}
