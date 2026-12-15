import type {
  CasimirBufferResource,
  CasimirCommandEncoder,
  CasimirComputePipelineResource,
  CasimirFenceHandle,
  CasimirFenceResource,
  CasimirNativeGpuDevice,
  CasimirQueueName,
  CasimirShaderResource,
  CasimirTextureResource,
} from '@casimir-gpu/gpu';
import type { CasimirVideoTexture } from '../video/index.js';

export type CasimirComputeConstants =
  | Float32Array
  | Uint32Array
  | Int32Array
  | ArrayBuffer
  | number[];

export type CasimirComputeBinding =
  | CasimirStorageBuffer
  | CasimirVideoTexture
  | CasimirTextureResource
  | CasimirBufferResource
  | number;

export type CasimirComputeData =
  | ArrayBuffer
  | ArrayBufferView
  | number[];

export type CasimirStorageBufferArray =
  | Float32Array
  | Uint32Array
  | Int32Array
  | Float64Array
  | Uint16Array
  | Int16Array
  | Uint8Array
  | Uint8ClampedArray
  | BigInt64Array
  | BigUint64Array;

export interface CasimirStorageBufferOptions {
  gpu?: CasimirNativeGpuDevice;
  itemSize?: number;
  count?: number;
  usage?: number;
  indirect?: boolean;
  vertex?: boolean;
  copySrc?: boolean;
  label?: string;
}

/**
 * A native storage buffer with Three.js BufferAttribute-compatible fields.
 * It is intended for GPU simulation and compute data, not meshlet culling.
 */
export class CasimirStorageBuffer {
  constructor(
    dataOrByteLength: CasimirComputeData | number,
    options?: CasimirStorageBufferOptions,
  );
  readonly isBufferAttribute: true;
  readonly isCasimirStorageBuffer: true;
  array: CasimirStorageBufferArray;
  readonly itemSize: number;
  readonly count: number;
  readonly byteLength: number;
  readonly usage: number;
  readonly label: string;
  version: number;
  needsUpdate: boolean;
  resource: CasimirBufferResource | null;
  gpu: CasimirNativeGpuDevice | null;
  ensureGpu(gpu?: CasimirNativeGpuDevice): CasimirBufferResource | null;
  write(data: CasimirComputeData, offsetBytes?: number): boolean;
  getDescriptorIndex(viewType?: 'srv' | 'uav'): number;
  dispose(): void;
}

export interface CasimirComputePassOptions {
  hlsl?: string;
  dxil?: Uint8Array | ArrayBuffer | null;
  entryPoint?: string;
  target?: string;
  bindless?: boolean;
  workgroups?: [number, number, number];
  constants?: CasimirComputeConstants | null;
  srvs?: CasimirComputeBinding[];
  uavs?: CasimirComputeBinding[];
  indirectArgs?: CasimirIndirectComputeArguments | CasimirComputeBinding | null;
  asyncQueue?: boolean;
  name?: string;
}

export interface CasimirIndirectComputeArguments {
  argsBuffer: CasimirComputeBinding;
  argsOffsetBytes?: number;
  maxCommandCount?: number;
  countBuffer?: CasimirComputeBinding;
  countOffsetBytes?: number;
  constants?: CasimirComputeConstants | null;
}

export interface CasimirComputeQueueOperation {
  queue?: CasimirQueueName;
  fence: CasimirFenceResource | CasimirFenceHandle;
  value?: number;
}

export interface CasimirComputeBindings {
  srvs?: CasimirComputeBinding[];
  uavs?: CasimirComputeBinding[];
}

export interface CasimirComputeOverrides extends CasimirComputeBindings {
  workgroups?: [number, number, number];
  constants?: CasimirComputeConstants | null;
  asyncQueue?: boolean;
  indirectArgs?:
    | CasimirIndirectComputeArguments
    | CasimirComputeBinding
    | null;
  queueSignal?:
    | CasimirComputeQueueOperation
    | CasimirComputeQueueOperation[];
  queueWait?:
    | CasimirComputeQueueOperation
    | CasimirComputeQueueOperation[];
  prepass?: boolean;
}

/** Reusable fixed-slot or SM 6.6 Bindless native compute pass. */
export class CasimirComputePass {
  constructor(options?: CasimirComputePassOptions);
  hlsl: string;
  dxil: Uint8Array | ArrayBuffer | null;
  entryPoint: string;
  target: string;
  bindless: boolean;
  workgroups: [number, number, number];
  constants: CasimirComputeConstants | null;
  srvs: CasimirComputeBinding[];
  uavs: CasimirComputeBinding[];
  indirectArgs: CasimirIndirectComputeArguments | CasimirComputeBinding | null;
  asyncQueue: boolean;
  name: string;
  shader: CasimirShaderResource | null;
  pipeline: CasimirComputePipelineResource | null;
  gpu: CasimirNativeGpuDevice | null;
  setWorkgroups(x: number, y?: number, z?: number): this;
  setConstants(constants: CasimirComputeConstants | null): this;
  setBindings(bindings: CasimirComputeBindings): this;
  ensurePipeline(
    gpu?: CasimirNativeGpuDevice,
  ): CasimirComputePipelineResource | null;
  record(
    encoder: CasimirCommandEncoder,
    gpu?: CasimirNativeGpuDevice,
    overrides?: CasimirComputeOverrides,
  ): CasimirCommandEncoder | null;
  dispatch(
    gpu?: CasimirNativeGpuDevice,
    overrides?: CasimirComputeOverrides,
  ): boolean;
  dispose(): void;
}
