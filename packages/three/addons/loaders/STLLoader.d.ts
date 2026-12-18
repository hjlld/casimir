import { BufferGeometry, Loader } from '@casimir-gpu/three';
export class STLLoader extends Loader { parse(data: ArrayBuffer | string): BufferGeometry; }
