import { DataTexture, Loader } from '@casimir-gpu/three';
export class HDRLoader extends Loader { parse(buffer: ArrayBuffer): { width: number; height: number; data: Uint16Array; header: string; gamma: boolean; exposure: number; type: number }; }
