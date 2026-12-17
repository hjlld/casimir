import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
import type { TransientTexturePoolStats } from '@casimir-gpu/three/addons/passes/TransientTexturePool';
export class BloomPass {
  readonly type: 'BloomPass'; readonly id: string; readonly name: string; enabled: boolean;
  threshold: number; strength: number; radius: number;
  constructor(options?: { id?: string; name?: string; enabled?: boolean;
    threshold?: number; strength?: number; radius?: number });
  attach(renderer: NativeRenderer): this; compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  record(encoder: unknown, context: Record<string, unknown>): void; setEnabled(enabled: boolean): this;
  getStats(): TransientTexturePoolStats; dispose(): void;
}
export default BloomPass;
