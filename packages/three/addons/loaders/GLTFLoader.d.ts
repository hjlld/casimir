/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type {
  AnimationClip, BufferGeometry, Group, Material, Mesh, MeshletMesh, Object3D, Scene,
} from '@casimir-gpu/three';
import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { KTX2Loader } from './KTX2Loader.js';

/**
 * Defines the fields required to configure or inspect gltfloader options.
 */

export interface GLTFLoaderOptions {
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device?: NativeGpuDevice;
  /**
   * The ktx2 loader setting or value used by GLTFLoaderOptions.
   */

  ktx2Loader?: KTX2Loader;
  /**
   * Controls whether GLTFLoaderOptions uses meshlets.
   */

  useMeshlets?: boolean;
  /**
   * The meshlet threshold setting or value used by GLTFLoaderOptions.
   */

  meshletThreshold?: number;
  /**
   * The scene setting or value used by GLTFLoaderOptions.
   */

  scene?: number;
  /**
   * The base url setting or value used by GLTFLoaderOptions.
   */

  baseUrl?: string;
}
/**
 * Defines the fields required to configure or inspect gltfresult.
 */

export interface GLTFResult {
  /**
   * The scene setting or value used by GLTFResult.
   */

  scene: Scene;
  /**
   * The scenes setting or value used by GLTFResult.
   */

  scenes: Scene[];
  /**
   * The animations setting or value used by GLTFResult.
   */

  animations: AnimationClip[];
  /**
   * The asset setting or value used by GLTFResult.
   */

  asset: { version?: string; generator?: string; [key: string]: JsonValue };
  /**
   * The nodes setting or value used by GLTFResult.
   */

  nodes: Object3D[];
  /**
   * The meshlets setting or value used by GLTFResult.
   */

  meshlets?: MeshletMesh[];
  /**
   * The json setting or value used by GLTFResult.
   */

  json: Record<string, JsonValue>;
}
/**
 * Asynchronous loader for binary glTF, JSON glTF, external buffers, and optional meshlet conversion.
 */

export class GLTFLoader {
  /**
   * Creates a GLTFLoader using the supplied configuration.
   * @param {GLTFLoaderOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: GLTFLoaderOptions);
  /**
   * Controls whether GLTFLoader uses gltfloader.
   */

  readonly isGLTFLoader: true;
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device: NativeGpuDevice | null;
  /**
   * The ktx2 loader setting or value used by GLTFLoader.
   */

  ktx2Loader: KTX2Loader | null;
  /**
   * Sets the device represented by this GLTFLoader.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {this} Returns this GLTFLoader for method chaining.
   */
  setDevice(device: NativeGpuDevice): this;
  /**
   * Sets the ktx2 loader represented by this GLTFLoader.
   * @param {KTX2Loader} loader - Input value consumed by this operation.
   * @returns {this} Returns this GLTFLoader for method chaining.
   */
  setKTX2Loader(loader: KTX2Loader): this;
  /**
   * Sets the meshlet options represented by this GLTFLoader.
   * @param {{ useMeshlets?: boolean; meshletThreshold?: number }} options - Configuration consumed by this operation.
   * @returns {this} Returns this GLTFLoader for method chaining.
   */
  setMeshletOptions(options: { useMeshlets?: boolean; meshletThreshold?: number }): this;
  /**
   * Performs load async for this GLTFLoader.
   * @param {string} url - Input value consumed by this operation.
   * @returns {Promise<GLTFResult>} Returns the result produced by the operation.
   */
  loadAsync(url: string): Promise<GLTFResult>;
  /**
   * Performs parse async for this GLTFLoader.
   * @param {ArrayBuffer | ArrayBufferView | Record<string, JsonValue>} input - Input value consumed by this operation.
   * @param {string} path - Input value consumed by this operation.
   * @returns {Promise<GLTFResult>} Returns the result produced by the operation.
   */
  parseAsync(input: ArrayBuffer | ArrayBufferView | Record<string, JsonValue>, path?: string): Promise<GLTFResult>;
}
export default GLTFLoader;
