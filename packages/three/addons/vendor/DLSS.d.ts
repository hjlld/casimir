import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
export type DLSSMode = 'dlaa' | 'quality' | 'balanced' | 'performance';
export interface DLSSOptions { id?: string; name?: string; enabled?: boolean; mode?: DLSSMode;
  rayReconstruction?: boolean; sharpness?: number; }
export interface DLSSVersions { slVersion: string; dlssVersion: string; dlssRrVersion: string;
  frameGenSupported: boolean; }
export class DLSS {
  readonly type: 'DLSS'; readonly id: string; readonly name: string; enabled: boolean; mode: DLSSMode;
  rayReconstruction: boolean; sharpness: number; readonly needsGBuffer: true; renderer: NativeRenderer | null;
  constructor(options?: DLSSOptions);
  static isSupported(device: NativeGpuDevice): boolean;
  static isRayReconstructionSupported(device: NativeGpuDevice): boolean;
  static getSupportedVersions(device: NativeGpuDevice): DLSSVersions;
  attach(renderer: NativeRenderer): this; setEnabled(enabled: boolean): this; setMode(mode: DLSSMode): this;
  setRayReconstruction(enabled: boolean): this; compile(device: NativeGpuDevice, renderer?: NativeRenderer): void;
  record(encoder: unknown, context: Record<string, unknown>): void; dispose(): void;
}
export default DLSS;
