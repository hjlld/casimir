import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
export class DepthOfFieldPass {
  readonly type: 'DepthOfFieldPass'; readonly id: string; readonly name: string; enabled: boolean;
  readonly needsGBuffer: true; focusDistance: number; focalLength: number; fStop: number; maxBlur: number;
  constructor(options?: { id?: string; name?: string; enabled?: boolean; focusDistance?: number;
    focalLength?: number; fStop?: number; maxBlur?: number });
  attach(renderer: NativeRenderer): this; compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  record(encoder: unknown, context: Record<string, unknown>): void; setEnabled(enabled: boolean): this; dispose(): void;
}
export default DepthOfFieldPass;
