import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
export class MotionBlurPass {
  readonly type: 'MotionBlurPass'; readonly id: string; readonly name: string; enabled: boolean;
  readonly needsGBuffer: true; velocityScale: number; sampleCount: number; maxVelocity: number;
  constructor(options?: { id?: string; name?: string; enabled?: boolean;
    velocityScale?: number; sampleCount?: number; maxVelocity?: number });
  attach(renderer: NativeRenderer): this; compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  record(encoder: unknown, context: Record<string, unknown>): void; setEnabled(enabled: boolean): this; dispose(): void;
}
export default MotionBlurPass;
