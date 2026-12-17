import type { NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
export interface DXRShadowPassOptions {
  id?: string; name?: string; enabled?: boolean; mode?: 'rayquery' | 'rtpso';
  lightRadius?: number; samplesPerPixel?: number; bias?: number;
  lightIndex?: number;
  width?: number; height?: number; output?: TextureResource;
}
export declare class DXRShadowPass {
  readonly type: 'DXRShadowPass'; readonly id: string; readonly name: string;
  enabled: boolean; readonly needsGBuffer: true; mode: 'rayquery' | 'rtpso';
  samplesPerPixel: number; lightRadius: number; outputResource: TextureResource | null;
  constructor(options?: DXRShadowPassOptions);
  compile(device: NativeGpuDevice, renderer: unknown): Promise<this>;
  record(encoder: unknown, context?: Record<string, unknown>): this;
  dispose(): void;
}
