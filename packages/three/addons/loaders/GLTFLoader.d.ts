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
   * Value stored by the owning declaration.
   */

  ktx2Loader?: KTX2Loader;
  /**
   * Boolean option for the owning declaration.
   */

  useMeshlets?: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  meshletThreshold?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  scene?: number;
  /**
   * Text associated with the owning declaration.
   */

  baseUrl?: string;
}
/**
 * Result returned by this operation.
 */

export interface GLTFResult {
  /**
   * Value stored by the owning declaration.
   */

  scene: Scene;
  /**
   * Ordered values used by the owning declaration.
   */

  scenes: Scene[];
  /**
   * Ordered values used by the owning declaration.
   */

  animations: AnimationClip[];
  /**
   * Value stored by the owning declaration.
   */

  asset: Readonly<GltfAssetInfo>;
  /**
   * Ordered values used by the owning declaration.
   */

  nodes: Object3D[];
  /**
   * Ordered values used by the owning declaration.
   */

  meshlets?: MeshletMesh[];
  /**
   * Value stored by the owning declaration.
   */

  json: GltfDocument;
}
/**
 * Asynchronous loader for binary glTF, JSON glTF, external buffers, and optional meshlet conversion.
 */

export class GLTFLoader {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {GLTFLoaderOptions} [options] - Options controlling this operation.
   */
  constructor(options?: GLTFLoaderOptions);
  /**
   * Boolean option for the owning declaration.
   */

  readonly isGLTFLoader: true;
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device: NativeGpuDevice | null;
  /**
   * Selected value carried by the owning declaration.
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
   * @param {KTX2Loader} loader - Input accepted by this operation.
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
   * @param {string} url - Text input accepted by this operation.
   * @returns {Promise<GLTFResult>} Resolves with the GLTFResult result.
   */
  loadAsync(url: string): Promise<GLTFResult>;
  /**
   * Parses the supplied document and resolves the GLTFLoader result.
   * @param {ArrayBuffer | ArrayBufferView | GltfDocument} input - Selected input accepted by this operation.
   * @param {string} [path] - Text input accepted by this operation.
   * @returns {Promise<GLTFResult>} Resolves with the GLTFResult result.
   */
  parseAsync(input: ArrayBuffer | ArrayBufferView | GltfDocument, path?: string): Promise<GLTFResult>;
}
export default GLTFLoader;
