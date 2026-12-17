import type { NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
export interface ReSTIRGIPassOptions {
  id?: string; name?: string; enabled?: boolean; temporalBlend?: number;
  maxDistance?: number; width?: number; height?: number; output?: TextureResource;
}
export declare class ReSTIRGIPass {
  readonly type: 'ReSTIRGIPass'; readonly id: string; readonly name: string;
  enabled: boolean; readonly needsGBuffer: true; outputResource: TextureResource | null;
  constructor(options?: ReSTIRGIPassOptions);
  compile(device: NativeGpuDevice, renderer: unknown): Promise<this>;
  record(encoder: unknown, context?: Record<string, unknown>): this; dispose(): void;
}
