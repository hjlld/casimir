import type { NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
export interface DXRReflectionPassOptions {
  id?: string; name?: string; enabled?: boolean; maxRoughness?: number;
  bias?: number; width?: number; height?: number; output?: TextureResource;
}
export declare class DXRReflectionPass {
  readonly type: 'DXRReflectionPass'; readonly id: string; readonly name: string;
  enabled: boolean; readonly needsGBuffer: true; maxRoughness: number;
  outputResource: TextureResource | null;
  constructor(options?: DXRReflectionPassOptions);
  compile(device: NativeGpuDevice, renderer: unknown): Promise<this>;
  record(encoder: unknown, context?: Record<string, unknown>): this; dispose(): void;
}
