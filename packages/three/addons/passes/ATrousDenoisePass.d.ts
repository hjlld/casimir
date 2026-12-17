import type { NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
type RTPass = { outputResource: TextureResource | null };
export interface ATrousDenoisePassOptions {
  id?: string; name?: string; enabled?: boolean; iterations?: 1 | 2 | 3 | 4;
  depthWeight?: number; normalPower?: number; bias?: number;
  compose?: boolean;
  shadowPass?: RTPass; aoPass?: RTPass; reflectionPass?: RTPass;
  restirDiPass?: RTPass; restirGiPass?: RTPass; inputPass?: RTPass;
}
export declare class ATrousDenoisePass {
  readonly type: 'ATrousDenoisePass'; readonly id: string; readonly name: string;
  enabled: boolean; readonly needsGBuffer: true; iterations: number;
  shadowPass: RTPass | null; aoPass: RTPass | null; reflectionPass: RTPass | null;
  compose: boolean;
  restirDiPass: RTPass | null; restirGiPass: RTPass | null;
  outputResource: TextureResource | null;
  constructor(options?: ATrousDenoisePassOptions);
  compile(device: NativeGpuDevice, renderer: unknown): Promise<this>;
  record(encoder: unknown, context?: Record<string, unknown>): this; dispose(): void;
}
