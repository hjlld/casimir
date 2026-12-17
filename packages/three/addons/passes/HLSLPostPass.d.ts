import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
export interface HLSLPostPassOptions { id?: string; name?: string; enabled?: boolean;
  hlslSource?: string; fragment?: string; uniforms?: Record<string, number | boolean | number[] | Float32Array>; }
export class HLSLPostPass {
  readonly type: 'HLSLPostPass'; readonly id: string; readonly name: string; enabled: boolean;
  readonly uniforms: Record<string, number | boolean | number[] | Float32Array>;
  constructor(options?: HLSLPostPassOptions); setUniform(name: string, value: number | boolean | number[] | Float32Array): this;
  attach(renderer: NativeRenderer): this; compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  record(encoder: unknown, context: Record<string, unknown>): void; setEnabled(enabled: boolean): this; dispose(): void;
}
export default HLSLPostPass;
