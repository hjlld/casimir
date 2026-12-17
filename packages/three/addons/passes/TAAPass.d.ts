import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
export interface TAAPassOptions { id?: string; name?: string; enabled?: boolean;
  historyBlend?: number; velocityWeight?: number; cameraJumpThreshold?: number; }
export class TAAPass {
  readonly type: 'TAAPass'; readonly id: string; readonly name: string; enabled: boolean;
  readonly needsGBuffer: true; constructor(options?: TAAPassOptions); reset(): this;
  attach(renderer: NativeRenderer): this; compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  record(encoder: unknown, context: Record<string, unknown>): void; setEnabled(enabled: boolean): this; dispose(): void;
}
export default TAAPass;
