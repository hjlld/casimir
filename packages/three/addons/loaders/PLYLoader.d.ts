import { BufferGeometry, Loader } from '@casimir-gpu/three';
export class PLYLoader extends Loader { parse(data: ArrayBuffer | string): BufferGeometry; }
