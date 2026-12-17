import type {
  AnimationClip, BufferGeometry, Group, Material, Mesh, MeshletMesh, Object3D, Scene,
} from '@casimir-gpu/three';
import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { KTX2Loader } from './KTX2Loader.js';
import type { GltfAssetInfo, GltfDocument } from './gltf-types.js';

/**
 * Configuration values accepted by gltfloader.
 */

export interface GLTFLoaderOptions {
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device?: NativeGpuDevice;
  /**
   * Structured ktx2 loader value retained by GLTFLoaderOptions.
   */

  ktx2Loader?: KTX2Loader;
  /**
   * Controls whether GLTFLoaderOptions uses meshlets.
   */

  useMeshlets?: boolean;
  /**
   * Numeric meshlet threshold parameter retained by GLTFLoaderOptions.
   */

  meshletThreshold?: number;
  /**
   * Numeric scene parameter retained by GLTFLoaderOptions.
   */

  scene?: number;
  /**
   * Text identifying base url for GLTFLoaderOptions.
   */

  baseUrl?: string;
}
/**
 * Reports gltfresult values returned by the operation.
 */

export interface GLTFResult {
  /**
   * Structured scene value retained by GLTFResult.
   */

  scene: Scene;
  /**
   * Ordered scenes values consumed by GLTFResult.
   */

  scenes: Scene[];
  /**
   * Ordered animations values consumed by GLTFResult.
   */

  animations: AnimationClip[];
  /**
   * Structured asset value retained by GLTFResult.
   */

  asset: Readonly<GltfAssetInfo>;
  /**
   * Ordered nodes values consumed by GLTFResult.
   */

  nodes: Object3D[];
  /**
   * Ordered meshlets values consumed by GLTFResult.
   */

  meshlets?: MeshletMesh[];
  /**
   * Structured json value retained by GLTFResult.
   */

  json: GltfDocument;
}
/**
 * Asynchronous loader for binary glTF, JSON glTF, external buffers, and optional meshlet conversion.
 */

export class GLTFLoader {
  /**
   * Creates a GLTFLoader; supplied values configure options.
   * @param {GLTFLoaderOptions} [options] - Options controlling this operation.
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
   * Selection for ktx2 loader accepted by GLTFLoader.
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
   * @param {KTX2Loader} loader - Structured loader value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setKTX2Loader(loader: KTX2Loader): this;
  /**
   * Sets the meshlet options represented by this GLTFLoader.
   * @param {{ useMeshlets?: boolean; meshletThreshold?: number }} options - Options controlling this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setMeshletOptions(options: { useMeshlets?: boolean; meshletThreshold?: number }): this;
  /**
   * Loads and resolves the requested resource for GLTFLoader.
   * @param {string} url - Text identifying url for this operation.
   * @returns {Promise<GLTFResult>} Resolves with the GLTFResult result.
   */
  loadAsync(url: string): Promise<GLTFResult>;
  /**
   * Parses the supplied document and resolves the GLTFLoader result.
   * @param {ArrayBuffer | ArrayBufferView | GltfDocument} input - Selection for input accepted by this operation.
   * @param {string} [path] - Text identifying path for this operation.
   * @returns {Promise<GLTFResult>} Resolves with the GLTFResult result.
   */
  parseAsync(input: ArrayBuffer | ArrayBufferView | GltfDocument, path?: string): Promise<GLTFResult>;
}
export default GLTFLoader;
