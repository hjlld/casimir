import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
export class MetalFX {
  readonly type: 'MetalFX'; readonly id: string; readonly name: string; enabled: boolean;
  renderer: NativeRenderer | null; device: NativeGpuDevice | null;
  constructor(options?: { id?: string; name?: string; enabled?: boolean; device?: NativeGpuDevice });
  static isSupported(device: NativeGpuDevice): boolean;
  attach(renderer: NativeRenderer): this; compile(device?: NativeGpuDevice): void;
  record(encoder: unknown, context: Record<string, unknown>): void; dispose(): void;
}
export default MetalFX;
