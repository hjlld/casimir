import type {
  CasimirNativeGpuDevice,
  CasimirVideoTextureResource,
} from '@casimir-gpu/gpu';

export interface CasimirVideoTextureOptions {
  gpu?: CasimirNativeGpuDevice;
  loop?: boolean;
  autoplay?: boolean;
  muted?: boolean;
  colorSpace?: string;
  name?: string;
  width?: number;
  height?: number;
}

/** Three.js Texture-compatible facade for a zero-copy NVDEC GPU frame. */
export class CasimirVideoTexture {
  constructor(assetUri: string, options?: CasimirVideoTextureOptions);
  readonly isTexture: true;
  readonly isVideoTexture: true;
  readonly isCasimirVideoTexture: true;
  readonly type: 'CasimirVideoTexture';
  readonly uuid: string;
  name: string;
  readonly assetUri: string;
  width: number;
  height: number;
  colorSpace: string;
  wrapS: number;
  wrapT: number;
  minFilter: number;
  magFilter: number;
  flipY: false;
  userData: Record<string, unknown>;
  version: number;
  needsUpdate: boolean;
  loop: boolean;
  autoplay: boolean;
  muted: boolean;
  gpu: CasimirNativeGpuDevice | null;
  resource: CasimirVideoTextureResource | null;
  ensureGpu(gpu?: CasimirNativeGpuDevice): CasimirVideoTextureResource | null;
  getDescriptorIndex(): number;
  dispose(): void;
}
