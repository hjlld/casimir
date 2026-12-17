import type { NativeGpuDevice, BufferResource } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
export type ToneMappingMode = 'aces' | 'agx' | 'neutral' | 'reinhard' | 'linear';
export interface ToneMappingPassOptions { id?: string; name?: string; enabled?: boolean; mode?: ToneMappingMode;
  exposure?: number | { readonly isAutoExposurePass: true }; saturation?: number; gamma?: number; }
export class ToneMappingPass {
  readonly type: 'ToneMappingPass'; readonly id: string; readonly name: string; enabled: boolean;
  mode: ToneMappingMode; exposure: number | BufferResource | { readonly isAutoExposurePass: true };
  constructor(options?: ToneMappingPassOptions); setMode(mode: ToneMappingMode): this;
  setExposure(value: number | BufferResource | { readonly isAutoExposurePass: true }): this;
  attach(renderer: NativeRenderer): this; compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  record(encoder: unknown, context: Record<string, unknown>): void; dispose(): void;
}
export default ToneMappingPass;
