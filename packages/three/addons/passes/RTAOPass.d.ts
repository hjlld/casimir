import type { NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
export interface RTAOPassOptions {
  id?: string; name?: string; enabled?: boolean; radius?: number; bias?: number;
  samplesPerPixel?: number; intensity?: number; temporalBlend?: number;
  width?: number; height?: number; output?: TextureResource;
}
export declare class RTAOPass {
  readonly type: 'RTAOPass'; readonly id: string; readonly name: string;
  enabled: boolean; readonly needsGBuffer: true; radius: number; bias: number;
  samplesPerPixel: number; intensity: number; outputResource: TextureResource | null;
  constructor(options?: RTAOPassOptions);
  compile(device: NativeGpuDevice, renderer: unknown): Promise<this>;
  record(encoder: unknown, context?: Record<string, unknown>): this; dispose(): void;
}
