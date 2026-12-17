import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
export interface FXAAPassOptions { id?: string; name?: string; enabled?: boolean;
  contrastThreshold?: number; relativeThreshold?: number; subpixelBlend?: number; edgeThreshold?: number; }
export class FXAAPass {
  readonly type: 'FXAAPass'; readonly id: string; readonly name: string; enabled: boolean;
  constructor(options?: FXAAPassOptions);
  attach(renderer: NativeRenderer): this; compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  record(encoder: unknown, context: Record<string, unknown>): void; setEnabled(enabled: boolean): this; dispose(): void;
}
export default FXAAPass;
