import type {
  AnimationClip, BufferGeometry, Group, Material, Mesh, MeshletMesh, Object3D, Scene,
} from '@casimir-gpu/three';
import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { KTX2Loader } from './KTX2Loader.js';

export interface GLTFLoaderOptions {
  device?: NativeGpuDevice; ktx2Loader?: KTX2Loader;
  useMeshlets?: boolean; meshletThreshold?: number;
  scene?: number; baseUrl?: string;
}
export interface GLTFResult {
  scene: Scene;
  scenes: Scene[];
  animations: AnimationClip[];
  asset: { version?: string; generator?: string; [key: string]: unknown };
  nodes: Object3D[];
  meshlets?: MeshletMesh[];
  json: Record<string, unknown>;
}
export class GLTFLoader {
  constructor(options?: GLTFLoaderOptions);
  readonly isGLTFLoader: true;
  device: NativeGpuDevice | null;
  ktx2Loader: KTX2Loader | null;
  setDevice(device: NativeGpuDevice): this;
  setKTX2Loader(loader: KTX2Loader): this;
  setMeshletOptions(options: { useMeshlets?: boolean; meshletThreshold?: number }): this;
  loadAsync(url: string): Promise<GLTFResult>;
  parseAsync(input: ArrayBuffer | ArrayBufferView | Record<string, unknown>, path?: string): Promise<GLTFResult>;
}
export default GLTFLoader;
