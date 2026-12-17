import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
export type FSR3Mode = 'native-aa' | 'quality' | 'balanced' | 'performance';
export interface FSR3Options { id?: string; name?: string; enabled?: boolean; mode?: FSR3Mode; sharpness?: number; }
export interface FSR3Versions { upscaleVersion: string; frameGenVersion: string; frameGenSupported: boolean; }
export class FSR3 {
  readonly type: 'FSR3'; readonly id: string; readonly name: string; enabled: boolean; mode: FSR3Mode;
  sharpness: number; readonly needsGBuffer: true; renderer: NativeRenderer | null;
  constructor(options?: FSR3Options);
  static isSupported(device: NativeGpuDevice): boolean;
  static getSupportedVersions(device: NativeGpuDevice): FSR3Versions;
  attach(renderer: NativeRenderer): this; setEnabled(enabled: boolean): this; setMode(mode: FSR3Mode): this;
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): void;
  record(encoder: unknown, context: Record<string, unknown>): void; dispose(): void;
}
export default FSR3;
