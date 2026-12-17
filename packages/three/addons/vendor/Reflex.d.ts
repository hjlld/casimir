import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
export type ReflexMode = 'off' | 'on' | 'boost';
export class Reflex {
  readonly type: 'Reflex'; readonly id: string; readonly name: string; enabled: boolean;
  mode: ReflexMode | 0 | 1 | 2; renderer: NativeRenderer | null;
  constructor(options?: { id?: string; name?: string; enabled?: boolean; mode?: ReflexMode | 0 | 1 | 2 });
  static isSupported(device: NativeGpuDevice): boolean; static modeValue(mode: ReflexMode | 0 | 1 | 2): number;
  attach(renderer: NativeRenderer): this; setMode(mode: ReflexMode | 0 | 1 | 2): this;
  setEnabled(enabled: boolean): this; record(encoder: { setReflexMode(mode: ReflexMode | number): unknown }): void;
  dispose(): void;
}
export default Reflex;
