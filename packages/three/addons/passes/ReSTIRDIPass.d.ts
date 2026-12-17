import type { NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
export interface ReSTIRDIPassOptions {
  id?: string; name?: string; enabled?: boolean; temporalBlend?: number;
  maxDistance?: number; width?: number; height?: number; output?: TextureResource;
}
export declare class ReSTIRDIPass {
  readonly type: 'ReSTIRDIPass'; readonly id: string; readonly name: string;
  enabled: boolean; readonly needsGBuffer: true; outputResource: TextureResource | null;
  constructor(options?: ReSTIRDIPassOptions);
  compile(device: NativeGpuDevice, renderer: unknown): Promise<this>;
  record(encoder: unknown, context?: Record<string, unknown>): this; dispose(): void;
}
