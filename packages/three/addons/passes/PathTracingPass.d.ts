import type { NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
export interface PathTracingPassOptions {
  id?: string; name?: string; enabled?: boolean; maxBounces?: number;
  samplesPerFrame?: number; fireflyClamp?: number; toneMap?: boolean;
  width?: number; height?: number; output?: TextureResource;
  takeover?: boolean; outputTarget?: TextureResource | null;
}
export declare class PathTracingPass {
  readonly type: 'PathTracingPass'; readonly id: string; readonly name: string;
  enabled: boolean; readonly needsGBuffer: true; sampleCount: number;
  maxBounces: number; samplesPerFrame: number; takeover: boolean;
  outputResource: TextureResource | null;
  constructor(options?: PathTracingPassOptions);
  compile(device: NativeGpuDevice, renderer: unknown): Promise<this>;
  record(encoder: unknown, context?: Record<string, unknown>): this; dispose(): void;
}
