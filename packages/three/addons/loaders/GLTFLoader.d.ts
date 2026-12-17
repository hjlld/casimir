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
   * Current value of `ktx2Loader`.
   */

  ktx2Loader?: KTX2Loader;
  /**
   * Current boolean state of `useMeshlets`.
   */

  useMeshlets?: boolean;
  /**
   * Numeric setting or measurement for `meshletThreshold`.
   */

  meshletThreshold?: number;
  /**
   * Numeric setting or measurement for `scene`.
   */

  scene?: number;
  /**
   * Text identifier or label for `baseUrl`.
   */

  baseUrl?: string;
}
/**
 * Value returned by this operation.
 */

export interface GLTFResult {
  /**
   * Current value of `scene`.
   */

  scene: Scene;
  /**
   * Ordered entries exposed through `scenes`.
   */

  scenes: Scene[];
  /**
   * Ordered entries exposed through `animations`.
   */

  animations: AnimationClip[];
  /**
   * Current value of `asset`.
   */

  asset: Readonly<GltfAssetInfo>;
  /**
   * Ordered entries exposed through `nodes`.
   */

  nodes: Object3D[];
  /**
   * Ordered entries exposed through `meshlets`.
   */

  meshlets?: MeshletMesh[];
  /**
   * Current value of `json`.
   */

  json: GltfDocument;
}
/**
 * Asynchronous loader for binary glTF, JSON glTF, external buffers, and optional meshlet conversion.
 */

export class GLTFLoader {
  /**
   * Creates an instance configured by the supplied values.
   * @param {GLTFLoaderOptions} [options] - Configuration values for this operation.
   */
  constructor(options?: GLTFLoaderOptions);
  /**
   * Read-only type-guard flag for the `isGLTFLoader` capability check.
   */

  readonly isGLTFLoader: true;
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device: NativeGpuDevice | null;
  /**
   * Selected state of `ktx2Loader`.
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
   * @param {KTX2Loader} loader - Value supplied for `loader`.
   * @returns {this} Returns this instance for method chaining.
   */
  setKTX2Loader(loader: KTX2Loader): this;
  /**
   * Sets the meshlet options represented by this GLTFLoader.
   * @param {{ useMeshlets?: boolean; meshletThreshold?: number }} options - Configuration values for this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setMeshletOptions(options: { useMeshlets?: boolean; meshletThreshold?: number }): this;
  /**
   * Loads and resolves the requested resource for GLTFLoader.
   * @param {string} url - Value supplied for `url`.
   * @returns {Promise<GLTFResult>}
   */
  loadAsync(url: string): Promise<GLTFResult>;
  /**
   * Parses the supplied document and resolves the GLTFLoader result.
   * @param {ArrayBuffer | ArrayBufferView | GltfDocument} input - Value supplied for `input`.
   * @param {string} [path] - Value supplied for `path`.
   * @returns {Promise<GLTFResult>}
   */
  parseAsync(input: ArrayBuffer | ArrayBufferView | GltfDocument, path?: string): Promise<GLTFResult>;
}
export default GLTFLoader;
