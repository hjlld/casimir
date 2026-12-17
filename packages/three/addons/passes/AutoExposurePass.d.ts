import type { NativeGpuDevice, BufferResource } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
export interface AutoExposurePassOptions { id?: string; name?: string; enabled?: boolean;
  minExposure?: number; maxExposure?: number; adaptationSpeed?: number; keyValue?: number;
  minLogLuminance?: number; maxLogLuminance?: number; }
export class AutoExposurePass {
  readonly type: 'AutoExposurePass'; readonly id: string; readonly name: string; enabled: boolean;
  readonly isAutoExposurePass: true; exposure: number; exposureBuffer: BufferResource | null;
  minExposure: number; maxExposure: number; adaptationSpeed: number; keyValue: number;
  constructor(options?: AutoExposurePassOptions); reset(): this; getExposureBuffer(): BufferResource | null;
  attach(renderer: NativeRenderer): this; compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  record(encoder: unknown, context: Record<string, unknown>): void; setEnabled(enabled: boolean): this; dispose(): void;
}
export default AutoExposurePass;
