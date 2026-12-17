import type {
  BinaryCommandEncoder, BufferResource, DeviceErrorRecord, DispatchDescriptor, Handle, InputElementDescriptor, NativeGpuDevice,
  PipelineResource, ShaderCBufferReflection, ShaderReflection, ShaderResource, StepVideoTextureOptions, TextureResource, TlasResource,
} from '@casimir-gpu/gpu';

/** JSON object used by extensible metadata, loader data, and automation payloads. */
export type JsonObject = { [key: string]: JsonValue };

/** JSON-compatible value. Arrays and objects contain recursively typed members. */
export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;

/** CPU image, binary, or canvas data accepted by a texture source. */
export type TextureDataSource =
  | ImageData
  | ImageBitmap
  | HTMLImageElement
  | HTMLCanvasElement
  | OffscreenCanvas
  | ArrayBuffer
  | ArrayBufferView
  | null;

/** Compressed pixel data for one mip level. */
export interface CompressedMipmap {
  /** Encoded block bytes. */
  data: ArrayBuffer | ArrayBufferView;
  /** Mip width in texels. */
  width: number;
  /** Mip height in texels. */
  height: number;
}

/** Value accepted by a reflected HLSL uniform. */
export type UniformValue =
  | number
  | boolean
  | Color
  | Vector2
  | Vector3
  | Vector4
  | Matrix3
  | Matrix4
  | Texture
  | TextureResource
  | StorageBuffer
  | ArrayBufferView;

/** Named reflected uniforms or compute constants. */
export type UniformMap = Record<string, UniformValue>;

/** Values accepted when initializing or updating a material. */
export type MaterialParameterValue =
  | number
  | boolean
  | string
  | Color
  | Vector2
  | Vector3
  | Vector4
  | Matrix3
  | Matrix4
  | Texture
  | null
  | undefined;

/** Linear distance fog compatible with a Three scene. */
export interface Fog {
  /** Fog color. */
  color: Color | number | string;
  /** Distance where fog begins. */
  near: number;
  /** Distance where fog becomes fully opaque. */
  far: number;
}

/** Exponential distance fog compatible with a Three scene. */
export interface FogExp2 {
  /** Fog color. */
  color: Color | number | string;
  /** Exponential density in inverse distance units. */
  density: number;
}

/** Common material fields accepted by `Material.setValues`. */
export interface MaterialParameters {
  /** Diagnostic material name. */
  name?: string;
  /** Whether the material participates in rendering. */
  visible?: boolean;
  /** Whether alpha blending is enabled. */
  transparent?: boolean;
  /** Fragment coverage multiplier in the range 0 through 1. */
  opacity?: number;
  /** Base color or tint. */
  color?: Color | number | string;
  /** Whether vertex colors multiply the material response. */
  vertexColors?: boolean;
  /** Depth test enable state. */
  depthTest?: boolean;
  /** Depth write enable state. */
  depthWrite?: boolean;
  /** Face-side selection constant. */
  side?: number;
  /** Blend mode constant. */
  blending?: number;
  /** Base-color texture. */
  map?: Texture | null;
  /** Environment or reflection texture. */
  envMap?: Texture | null;
  /** Normal map texture. */
  normalMap?: Texture | null;
  /** Surface roughness in the range 0 through 1. */
  roughness?: number;
  /** Surface metalness in the range 0 through 1. */
  metalness?: number;
  /** Additional application-defined material values. */
  [key: string]: MaterialParameterValue;
}

/** Textures produced by the native G-buffer pipeline. */
export interface GBufferTargets {
  /** Internal width in pixels. */
  readonly width: number;
  /** Internal height in pixels. */
  readonly height: number;
  /** Linear scene depth. */
  readonly depth: TextureResource;
  /** Encoded view-space normal and roughness. */
  readonly normalRoughness: TextureResource;
  /** Albedo and metallic response. */
  readonly albedoMetallic: TextureResource;
  /** Screen-space motion in pixels. */
  readonly motionVectors: TextureResource;
}

/** Camera matrices retained from the preceding rendered frame. */
export interface PreviousCameraState {
  /** World-to-view matrix. */
  readonly view: Matrix4;
  /** View-to-clip matrix. */
  readonly projection: Matrix4;
  /** World-space camera position. */
  readonly position: Vector3;
  /** Capture time in milliseconds. */
  readonly time: number;
}

/** GPU light table indices exposed to the scene shader. */
export interface SceneLightTable {
  /** Number of active lights. */
  readonly count: number;
  /** Bindless descriptor index of the light storage buffer. */
  readonly srvIndex: number;
}

/** Frame bookkeeping shared by the renderer and graph passes. */
export interface RendererRenderState {
  /** Renderer recording the current frame. */
  readonly renderer: NativeRenderer;
  /** Active scene camera. */
  readonly camera: Camera;
  /** Scene being rendered. */
  readonly scene: Scene;
  /** Monotonic renderer frame number. */
  readonly frame: number;
  /** Current scene-color target. */
  readonly colorTarget: TextureResource;
  /** Current presentation target. */
  readonly displayTarget: TextureResource;
  /** G-buffer targets, or null when the scene did not request one. */
  readonly gBuffer: GBufferTargets | null;
  /** Matrices and camera position from the previous frame. */
  readonly previousCamera: PreviousCameraState | null;
  /** Subpixel projection jitter in pixels. */
  readonly jitter: readonly [number, number];
}

/** Viewport size in framebuffer pixels. */
export interface RendererViewport {
  /** Viewport width in pixels. */
  readonly width: number;
  /** Viewport height in pixels. */
  readonly height: number;
}

/** Texture output used as a denoiser input or guide. */
export interface DenoiserResourceBinding {
  /** GPU texture consumed by the denoiser. */
  readonly outputResource?: TextureResource;
  /** Width in pixels when a texture is present. */
  readonly width?: number;
  /** Height in pixels when a texture is present. */
  readonly height?: number;
}

/** Values available while a graph pass records commands for one frame. */
export interface PassRecordContext {
  /** Native device selected for the pass. */
  device?: NativeGpuDevice;
  /** Renderer that owns the frame. */
  renderer?: NativeRenderer;
  /** Camera used for the frame. */
  camera?: Camera;
  /** Scene submitted to the renderer. */
  scene?: Scene;
  /** Objects selected for this frame. */
  objects?: readonly Object3D[];
  /** Native light tables exposed by the scene. */
  lights?: SceneLightTable | null;
  /** Scene color target before post-processing. */
  frameTarget?: TextureResource;
  /** Final output target. */
  displayTarget?: TextureResource;
  /** G-buffer targets when available. */
  gBuffer?: GBufferTargets | null;
  /** Renderer state associated with this frame. */
  renderState?: RendererRenderState;
  /** Camera state from the previous frame. */
  previousCamera?: PreviousCameraState | null;
  /** Previous view-projection matrix in column-major order. */
  previousViewProj?: ArrayLike<number>;
  /** Current viewport in pixels. */
  viewport?: RendererViewport;
  /** Elapsed simulation time in seconds. */
  deltaSeconds?: number;
  /** Explicit denoiser color input. */
  denoiseInput?: DenoiserResourceBinding | null;
  /** Explicit normal and depth guides for denoising. */
  denoiseGuide?: DenoiserResourceBinding | null;
  /** Callback that invokes MetalFX with the active encoder. */
  runMetalFX?: (encoder: BinaryCommandEncoder | CommandEncoderLike) => boolean | void;
  /** Graph currently recording the pass. */
  graph?: RenderGraph;
  /** Stable pass identifier. */
  passId?: string;
}

/** Resource or resource name referenced by a graph pass declaration. */
export type RenderGraphResourceReference =
  | string
  | Texture
  | StorageBuffer
  | TextureResource
  | BufferResource
  | { name?: string; key?: string; resource?: TextureResource | BufferResource };

/** Pass identifier, name, or object accepted in dependency lists. */
export type RenderGraphPassReference = string | RenderGraphPass;

/** One timing record returned for a graph pass. */
export interface RenderGraphTimingEntry {
  /** Numeric command marker identifier. */
  passId?: number;
  /** Native operation kind. */
  opType?: number;
  /** Pass name. */
  name?: string;
  /** Alternative pass name. */
  pass?: string;
  /** Identifier used by a custom timing provider. */
  id?: string;
  /** Inclusive GPU duration in milliseconds. */
  gpuMs?: number;
  /** Alternative inclusive GPU duration in milliseconds. */
  gpuTimeMs?: number;
  /** Alternative duration field in milliseconds. */
  durationMs?: number;
}

/** Native timing collection supplied to render-graph inspection. */
export type RenderGraphTiming =
  | readonly RenderGraphTimingEntry[]
  | Readonly<{ passes: readonly RenderGraphTimingEntry[] }>
  | null;

/** GPU buffer and source attribute represented by one geometry view. */
export interface GeometryAttributeView {
  /** Source attribute. */
  readonly attribute: BufferAttribute | InterleavedBufferAttribute;
  /** Attribute name in the geometry. */
  readonly name: string;
  /** GPU vertex or storage buffer. */
  readonly resource: BufferResource;
  /** Byte offset of the first element. */
  readonly offset: number;
  /** Byte stride between adjacent elements. */
  readonly stride: number;
  /** Number of scalar components per element. */
  readonly itemSize: number;
  /** Number of represented elements. */
  readonly count: number;
  /** Whether the attribute advances once per instance. */
  readonly instance: boolean;
}

/** GPU index buffer and draw index metadata. */
export interface GeometryIndexView {
  /** Source index attribute. */
  readonly attribute: BufferAttribute;
  /** GPU index buffer. */
  readonly resource: BufferResource;
  /** Index width used by draw recording. */
  readonly format: 'uint16' | 'uint32';
  /** Byte offset into the source index buffer. */
  readonly offset: number;
  /** Number of represented indices. */
  readonly count: number;
}

/** Native resources cached for one geometry or instanced render object. */
export interface GeometryCacheRecord {
  /** Geometry whose attributes were uploaded. */
  readonly geometry: BufferGeometry;
  /** Views indexed by attribute name. */
  readonly attributes: Map<string, GeometryAttributeView>;
  /** Views in attribute declaration order. */
  readonly views: GeometryAttributeView[];
  /** Index view, or null for non-indexed geometry. */
  readonly index: GeometryIndexView | null;
  /** Per-instance model matrices, when supplied. */
  readonly instanceMatrix: BufferResource | null;
  /** Per-instance colors, when supplied. */
  readonly instanceColor: BufferResource | null;
  /** Every buffer owned by this geometry record. */
  readonly resources: BufferResource[];
}

/** Shader and reflection pair created for one built-in pipeline stage. */
export interface BuiltinShaderState {
  /** Compiled shader module. */
  readonly shader: ShaderResource;
  /** Reflection, or null when compilation produced no layout. */
  readonly reflection: ShaderReflection | null;
}

/** Pipelines for the opaque, transparent, and basic material paths. */
export interface BuiltinPipelineSet {
  /** Opaque standard pipeline. */
  readonly basic: PipelineResource;
  /** Standard physically based pixel pipeline. */
  readonly standard: PipelineResource;
  /** Alpha-blended standard pipeline. */
  readonly transparent: PipelineResource;
}

/** Compiled variant of the built-in material pipelines. */
export interface BuiltinVariantState {
  /** Bit mask describing available vertex attributes. */
  readonly flags: number;
  /** Vertex streams used to create the variant. */
  readonly streams: readonly InputElementDescriptor[];
  /** Variant cache key. */
  readonly key: string;
  /** Compiled vertex shader. */
  readonly vs: BuiltinShaderState;
  /** Pipeline objects selected by material kind. */
  readonly pipelines: BuiltinPipelineSet;
}

/** Shared built-in shaders and cached geometry variants. */
export interface CompiledBuiltinPipelines {
  /** Basic pixel shader state. */
  readonly basic: BuiltinShaderState;
  /** Standard PBR pixel shader state. */
  readonly standard: BuiltinShaderState;
  /** Compiled variants keyed by geometry layout. */
  readonly variants: Map<string, BuiltinVariantState>;
  /** Pipeline lookup keyed by variant and material kind. */
  readonly pipelines: Map<string, PipelineResource>;
}

/** Native compute pipeline compiled by the G-buffer pass. */
export interface CompiledGBufferPipeline {
  /** G-buffer compute shader. */
  readonly shader: ShaderResource;
  /** G-buffer compute pipeline. */
  readonly pipeline: PipelineResource;
}

/** Public controller for the G-buffer compute stage. */
export interface NativeGBufferPipeline {
  /** Native objects after compilation, or null before compilation. */
  readonly compiled: CompiledGBufferPipeline | null;
  /** Allocated G-buffer textures, or null when disabled. */
  gBuffer: GBufferTargets | null;
  /** Compiles the compute shader and pipeline. */
  compile(): Promise<void>;
  /** Sets projection jitter in pixels. */
  setJitter(x: number, y: number): void;
  /** Allocates or resizes internal G-buffer textures. */
  ensureTargets(): GBufferTargets;
  /** Disables the pass without destroying its compiled pipeline. */
  disable(): void;
  /** Releases compiled native resources. */
  dispose(): void;
}

/** Compiled ray-query or ray-tracing pipeline state. */
export interface CompiledRayTracingPass {
  /** Device that owns the compiled objects. */
  readonly device: NativeGpuDevice;
  /** Compiled pipeline. */
  readonly pipeline: PipelineResource;
  /** Ray-query shader, when using `rayquery` mode. */
  readonly shader?: ShaderResource;
  /** Shader modules used by an RTPSO. */
  readonly shaders?: Readonly<{
    /** Ray-generation shader module. */
    rayGenShader: ShaderResource;
    /** Miss shader module. */
    missShader: ShaderResource;
    /** Closest-hit shader module. */
    closestHitShader: ShaderResource;
  }>;
}

/** Compiled resources used by the fullscreen ray-tracing blit. */
export interface CompiledRayTracingBlit {
  /** Device that owns the blit resources. */
  readonly device: NativeGpuDevice;
  /** Fullscreen vertex shader. */
  readonly vertexShader: ShaderResource;
  /** Fullscreen pixel shader. */
  readonly fragmentShader: ShaderResource;
  /** Graphics pipeline. */
  readonly pipeline: PipelineResource;
  /** Constant and viewport storage buffer. */
  readonly uniformBuffer: BufferResource;
  /** Fullscreen triangle index buffer. */
  readonly indexBuffer: BufferResource;
}

/**
 * Type used for number array values in the Casimir SDK.
 */

export type NumberArray = number[] | Float32Array | Uint16Array | Uint32Array | Int32Array;
/**
 * Type used for vector like values in the Casimir SDK.
 */

export type VectorLike = Vector2 | Vector3 | Vector4 | Color;
/**
 * Exported package constant.
 */

export const REVISION: string;
/**
 * Exported package constant.
 */

export const FrontSide: 0, BackSide: 1, DoubleSide: 2;
/**
 * Exported package constant.
 */

export const NoBlending: 0, NormalBlending: 1, AdditiveBlending: 2, SubtractBlending: 3, MultiplyBlending: 4;
/**
 * Exported package constant.
 */

export const CullFaceNone: 0, CullFaceBack: 1, CullFaceFront: 2, CullFaceFrontBack: 3;
/**
 * Exported package constant.
 */

export const NeverDepth: 0, AlwaysDepth: 1, LessDepth: 2, LessEqualDepth: 3, EqualDepth: 4,
  GreaterEqualDepth: 5, GreaterDepth: 6, NotEqualDepth: 7;
/**
 * Exported package constant.
 */

export const RepeatWrapping: 1000, ClampToEdgeWrapping: 1001, MirroredRepeatWrapping: 1002;
/**
 * Exported package constant.
 */

export const NearestFilter: 1003, NearestMipmapNearestFilter: 1004, NearestMipmapLinearFilter: 1005,
  LinearFilter: 1006, LinearMipmapNearestFilter: 1007, LinearMipmapLinearFilter: 1008;
/**
 * Exported package constant.
 */

export const UnsignedByteType: 1009, ByteType: 1010, ShortType: 1011, UnsignedShortType: 1012,
  IntType: 1013, UnsignedIntType: 1014, FloatType: 1015, HalfFloatType: 1016;
/**
 * Exported package constant.
 */

export const RGBAFormat: 1023, RGBFormat: 1022, AlphaFormat: 1021, RedFormat: 1028,
  RGFormat: 1030, DepthFormat: 1026, DepthStencilFormat: 1027;
/**
 * Exported package constant.
 */

export const NoColorSpace: '', SRGBColorSpace: 'srgb', LinearSRGBColorSpace: 'srgb-linear';
/**
 * Exported package constant.
 */

export const NoToneMapping: 0, LinearToneMapping: 1, ReinhardToneMapping: 2, CineonToneMapping: 3,
  ACESFilmicToneMapping: 4, AgXToneMapping: 6, NeutralToneMapping: 7;
/**
 * Exported package constant.
 */

export const LoopOnce: 2200, LoopRepeat: 2201, LoopPingPong: 2202;
/**
 * Exported package constant.
 */

export const StaticDrawUsage: 35044, DynamicDrawUsage: 35048, StreamDrawUsage: 35040;

/**
 * Named numeric values exposed as MathUtils.
 */

export const MathUtils: Readonly<{
  DEG2RAD: number; RAD2DEG: number; generateUUID(): string; clamp(v: number, min: number, max: number): number;
  lerp(a: number, b: number, t: number): number; degToRad(v: number): number; radToDeg(v: number): number;
  smoothstep(x: number, min: number, max: number): number;
}>;
/**
 * A two-dimensional vector of numbers.
 */

export class Vector2 {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {number} [x] - X component of the value represented by this operation. supplied to this operation.
   * @param {number} [y] - Y component of the value represented by this operation. supplied to this operation.
   */
  constructor(x?: number, y?: number);
  /**
   * The x component of Vector2.
   */

  x: number;
  /**
   * The y component of Vector2.
   */

  y: number;
  /**
   * Boolean option for the owning declaration.
   */

  readonly isVector2: true;
  /**
   * Sets the value represented by Vector2.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(x: number, y: number): this;
  /**
   * Copies the supplied values into Vector2.
   * @param {Vector2} v - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(v: Vector2): this;
  /**
   * Copies the supplied values into Vector2.
   * @returns {Vector2} Returns the Vector2 value produced by the member.
   */
  clone(): Vector2;
  /**
   * Adds the supplied input to this Vector2.
   * @param {Vector2} v - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  add(v: Vector2): this;
  /**
   * Subtracts the supplied value from Vector2.
   * @param {Vector2} v - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  sub(v: Vector2): this;
  /**
   * Multiplies each component of Vector2 by the supplied scalar.
   * @param {number} s - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  multiplyScalar(s: number): this;
  /**
   * Returns the magnitude represented by Vector2.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  length(): number;
  /**
   * Normalizes Vector2 and returns it for chaining.
   * @returns {this} Returns this instance for method chaining.
   */
  normalize(): this;
  /**
   * Returns the dot product of Vector2 and the supplied operand.
   * @param {Vector2} v - Input accepted by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  dot(v: Vector2): number;
  /**
   * Returns the distance from Vector2 to the supplied point.
   * @param {Vector2} v - Input accepted by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  distanceTo(v: Vector2): number;
  /**
   * Copies the components of Vector2 into an array.
   * @param {number[]} [a] - Numeric input accepted by this operation.
   * @param {number} [o] - Numeric input accepted by this operation.
   * @returns {number[]} Returns the number[] value produced by the member.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * A three-dimensional vector with Euclidean geometry operations.
 */

export class Vector3 {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {number} [x] - X component of the value represented by this operation. supplied to this operation.
   * @param {number} [y] - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} [z] - Z component of the value represented by this operation. supplied to this operation.
   */
  constructor(x?: number, y?: number, z?: number);
  /**
   * The x component of Vector3.
   */

  x: number;
  /**
   * The y component of Vector3.
   */

  y: number;
  /**
   * The z component of Vector3.
   */

  z: number;
  /**
   * Boolean option for the owning declaration.
   */

  readonly isVector3: true;
  /**
   * Sets the value represented by Vector3.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} z - Z component of the value represented by this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(x: number, y: number, z: number): this;
  /**
   * Sets the scalar represented by this Vector3.
   * @param {number} s - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setScalar(s: number): this;
  /**
   * Copies the supplied values into Vector3.
   * @param {Vector3} v - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(v: Vector3): this;
  /**
   * Copies the supplied values into Vector3.
   * @returns {Vector3} Returns the Vector3 value produced by the member.
   */
  clone(): Vector3;
  /**
   * Adds the supplied input to this Vector3.
   * @param {Vector3} v - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  add(v: Vector3): this;
  /**
   * Subtracts the supplied value from Vector3.
   * @param {Vector3} v - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  sub(v: Vector3): this;
  /**
   * Multiplies each component of Vector3 by the supplied scalar.
   * @param {number} s - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  multiplyScalar(s: number): this;
  /**
   * Returns the dot product of Vector3 and the supplied operand.
   * @param {Vector3} v - Input accepted by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  dot(v: Vector3): number;
  /**
   * Replaces Vector3 with the cross product of its components and the supplied vector.
   * @param {Vector3} v - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  cross(v: Vector3): this;
  /**
   * Returns the magnitude represented by Vector3.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  length(): number;
  /**
   * Normalizes Vector3 and returns it for chaining.
   * @returns {this} Returns this instance for method chaining.
   */
  normalize(): this;
  /**
   * Returns the distance from Vector3 to the supplied point.
   * @param {Vector3} v - Input accepted by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  distanceTo(v: Vector3): number;
  /**
   * Applies matrix4 to the values held by Vector3.
   * @param {Matrix4} m - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  applyMatrix4(m: Matrix4): this;
  /**
   * Applies quaternion to the values held by Vector3.
   * @param {Quaternion} q - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  applyQuaternion(q: Quaternion): this;
  /**
   * Reads components from the supplied array into Vector3.
   * @param {ArrayLike<number>} a - Numeric input accepted by this operation.
   * @param {number} [o] - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  fromArray(a: ArrayLike<number>, o?: number): this;
  /**
   * Copies the components of Vector3 into an array.
   * @param {number[]} [a] - Numeric input accepted by this operation.
   * @param {number} [o] - Numeric input accepted by this operation.
   * @returns {number[]} Returns the number[] value produced by the member.
   */
  toArray(a?: number[], o?: number): number[];
  /**
   * Tests component-wise equality between Vector3 and the supplied value.
   * @param {Vector3} v - Input accepted by this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  equals(v: Vector3): boolean;
}
/**
 * A four-dimensional vector of numbers.
 */

export class Vector4 {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {number} [x] - X component of the value represented by this operation. supplied to this operation.
   * @param {number} [y] - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} [z] - Z component of the value represented by this operation. supplied to this operation.
   * @param {number} [w] - W component of the value represented by this operation. supplied to this operation.
   */
  constructor(x?: number, y?: number, z?: number, w?: number);
  /**
   * The x component of Vector4.
   */

  x: number;
  /**
   * The y component of Vector4.
   */

  y: number;
  /**
   * The z component of Vector4.
   */

  z: number;
  /**
   * The w component of Vector4.
   */

  w: number;
  /**
   * Sets the value represented by Vector4.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} z - Z component of the value represented by this operation. supplied to this operation.
   * @param {number} w - W component of the value represented by this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(x: number, y: number, z: number, w: number): this;
  /**
   * Copies the supplied values into Vector4.
   * @param {Vector4} v - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(v: Vector4): this;
  /**
   * Copies the supplied values into Vector4.
   * @returns {Vector4} Returns the Vector4 value produced by the member.
   */
  clone(): Vector4;
  /**
   * Multiplies each component of Vector4 by the supplied scalar.
   * @param {number} s - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  multiplyScalar(s: number): this;
  /**
   * Normalizes Vector4 and returns it for chaining.
   * @returns {this} Returns this instance for method chaining.
   */
  normalize(): this;
  /**
   * Copies the components of Vector4 into an array.
   * @param {number[]} [a] - Numeric input accepted by this operation.
   * @param {number} [o] - Numeric input accepted by this operation.
   * @returns {number[]} Returns the number[] value produced by the member.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * A unit-quaternion value used to represent three-dimensional rotation.
 */

export class Quaternion {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {number} [x] - X component of the value represented by this operation. supplied to this operation.
   * @param {number} [y] - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} [z] - Z component of the value represented by this operation. supplied to this operation.
   * @param {number} [w] - W component of the value represented by this operation. supplied to this operation.
   */
  constructor(x?: number, y?: number, z?: number, w?: number);
  /**
   * The x component of Quaternion.
   */

  x: number;
  /**
   * The y component of Quaternion.
   */

  y: number;
  /**
   * The z component of Quaternion.
   */

  z: number;
  /**
   * The w component of Quaternion.
   */

  w: number;
  /**
   * Sets the value represented by Quaternion.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} z - Z component of the value represented by this operation. supplied to this operation.
   * @param {number} w - W component of the value represented by this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(x: number, y: number, z: number, w: number): this;
  /**
   * Copies the supplied values into Quaternion.
   * @param {Quaternion} q - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(q: Quaternion): this;
  /**
   * Copies the supplied values into Quaternion.
   * @returns {Quaternion} Returns the Quaternion value produced by the member.
   */
  clone(): Quaternion;
  /**
   * Performs the operation declared by this signature.
   * @returns {this} Returns this instance for method chaining.
   */
  identity(): this;
  /**
   * Normalizes Quaternion and returns it for chaining.
   * @returns {this} Returns this instance for method chaining.
   */
  normalize(): this;
  /**
   * Applies  to the values held by Quaternion.
   * @param {Quaternion} q - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  multiply(q: Quaternion): this;
  /**
   * Applies  to the values held by Quaternion.
   * @param {Quaternion} q - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  premultiply(q: Quaternion): this;
  /**
   * Sets the from axis angle represented by this Quaternion.
   * @param {Vector3} axis - Input accepted by this operation.
   * @param {number} angle - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromAxisAngle(axis: Vector3, angle: number): this;
  /**
   * Sets the from euler represented by this Quaternion.
   * @param {Euler} e - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromEuler(e: Euler): this;
  /**
   * Sets the from rotation matrix represented by this Quaternion.
   * @param {Matrix4} m - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromRotationMatrix(m: Matrix4): this;
  /**
   * Performs the operation declared by this signature.
   * @param {Quaternion} q - Input accepted by this operation.
   * @param {number} t - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  slerp(q: Quaternion, t: number): this;
  /**
   * Performs the operation declared by this signature.
   * @param {Quaternion} q - Input accepted by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  angleTo(q: Quaternion): number;
  /**
   * Copies the components of Quaternion into an array.
   * @param {number[]} [a] - Numeric input accepted by this operation.
   * @param {number} [o] - Numeric input accepted by this operation.
   * @returns {number[]} Returns the number[] value produced by the member.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * Euler rotation angles in radians with an axis order.
 */

export class Euler {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {number} [x] - X component of the value represented by this operation. supplied to this operation.
   * @param {number} [y] - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} [z] - Z component of the value represented by this operation. supplied to this operation.
   * @param {string} [order] - Text input accepted by this operation.
   */
  constructor(x?: number, y?: number, z?: number, order?: string);
  /**
   * The x component of Euler.
   */

  x: number;
  /**
   * The y component of Euler.
   */

  y: number;
  /**
   * The z component of Euler.
   */

  z: number;
  /**
   * Text associated with the owning declaration.
   */

  order: string;
  /**
   * Sets the value represented by Euler.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} z - Z component of the value represented by this operation. supplied to this operation.
   * @param {string} [order] - Text input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(x: number, y: number, z: number, order?: string): this;
  /**
   * Copies the supplied values into Euler.
   * @param {Euler} e - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(e: Euler): this;
  /**
   * Sets the from quaternion represented by this Euler.
   * @param {Quaternion} q - Input accepted by this operation.
   * @param {string} [order] - Text input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromQuaternion(q: Quaternion, order?: string): this;
  /**
   * Sets the from rotation matrix represented by this Euler.
   * @param {Matrix4} m - Input accepted by this operation.
   * @param {string} [order] - Text input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromRotationMatrix(m: Matrix4, order?: string): this;
  /**
   * Copies the components of Euler into an array.
   * @returns {(number | string)[]} Returns the (number | string)[] value produced by the member.
   */
  toArray(): (number | string)[];
}
/**
 * A column-major three-by-three matrix.
 */

export class Matrix3 {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {number[]} values - Numeric input accepted by this operation.
   */
  constructor(...values: number[]);
  /**
   * Numeric value stored by the owning declaration.
   */

  elements: number[];
  /**
   * Boolean option for the owning declaration.
   */

  readonly isMatrix3: true;
  /**
   * Performs the operation declared by this signature.
   * @returns {this} Returns this instance for method chaining.
   */
  identity(): this;
  /**
   * Copies the supplied values into Matrix3.
   * @param {Matrix3} m - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(m: Matrix3): this;
  /**
   * Copies the supplied values into Matrix3.
   * @returns {Matrix3} Returns the Matrix3 value produced by the member.
   */
  clone(): Matrix3;
  /**
   * Performs the operation declared by this signature.
   * @returns {this} Returns this instance for method chaining.
   */
  transpose(): this;
}
/**
 * A column-major four-by-four matrix for affine and projective transforms.
 */

export class Matrix4 {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {number[]} values - Numeric input accepted by this operation.
   */
  constructor(...values: number[]);
  /**
   * Numeric value stored by the owning declaration.
   */

  elements: number[];
  /**
   * Boolean option for the owning declaration.
   */

  readonly isMatrix4: true;
  /**
   * Performs the operation declared by this signature.
   * @returns {this} Returns this instance for method chaining.
   */
  identity(): this;
  /**
   * Copies the supplied values into Matrix4.
   * @param {Matrix4} m - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(m: Matrix4): this;
  /**
   * Copies the supplied values into Matrix4.
   * @returns {Matrix4} Returns the Matrix4 value produced by the member.
   */
  clone(): Matrix4;
  /**
   * Applies  to the values held by Matrix4.
   * @param {Matrix4} m - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  multiply(m: Matrix4): this;
  /**
   * Applies  to the values held by Matrix4.
   * @param {Matrix4} m - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  premultiply(m: Matrix4): this;
  /**
   * Applies  to the values held by Matrix4.
   * @param {Vector3} p - Input accepted by this operation.
   * @param {Quaternion} q - Input accepted by this operation.
   * @param {Vector3} s - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  compose(p: Vector3, q: Quaternion, s: Vector3): this;
  /**
   * Applies  to the values held by Matrix4.
   * @param {Vector3} p - Input accepted by this operation.
   * @param {Quaternion} q - Input accepted by this operation.
   * @param {Vector3} s - Input accepted by this operation.
   * @returns {Quaternion} Returns the Quaternion value produced by the member.
   */
  decompose(p: Vector3, q: Quaternion, s: Vector3): Quaternion;
  /**
   * Creates a perspective for Matrix4.
   * @param {number} fov - Numeric input accepted by this operation.
   * @param {number} aspect - Numeric input accepted by this operation.
   * @param {number} near - Numeric input accepted by this operation.
   * @param {number} far - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  makePerspective(fov: number, aspect: number, near: number, far: number): this;
  /**
   * Creates a orthographic for Matrix4.
   * @param {number} l - Numeric input accepted by this operation.
   * @param {number} r - Numeric input accepted by this operation.
   * @param {number} t - Numeric input accepted by this operation.
   * @param {number} b - Numeric input accepted by this operation.
   * @param {number} n - Numeric input accepted by this operation.
   * @param {number} f - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  makeOrthographic(l: number, r: number, t: number, b: number, n: number, f: number): this;
  /**
   * Performs the operation declared by this signature.
   * @param {Vector3} eye - Input accepted by this operation.
   * @param {Vector3} target - Operand consumed by this operation.
   * @param {Vector3} up - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  lookAt(eye: Vector3, target: Vector3, up: Vector3): this;
  /**
   * Performs the operation declared by this signature.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  determinant(): number;
  /**
   * Performs the operation declared by this signature.
   * @returns {this} Returns this instance for method chaining.
   */
  invert(): this;
  /**
   * Performs the operation declared by this signature.
   * @returns {this} Returns this instance for method chaining.
   */
  transpose(): this;
  /**
   * Sets the position represented by this Matrix4.
   * @param {Vector3} p - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setPosition(p: Vector3): this;
  /**
   * Reads components from the supplied array into Matrix4.
   * @param {ArrayLike<number>} a - Numeric input accepted by this operation.
   * @param {number} [o] - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  fromArray(a: ArrayLike<number>, o?: number): this;
  /**
   * Copies the components of Matrix4 into an array.
   * @param {number[]} [a] - Numeric input accepted by this operation.
   * @param {number} [o] - Numeric input accepted by this operation.
   * @returns {number[]} Returns the number[] value produced by the member.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * Linear RGB color with normalized channels.
 */

export class Color {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {number | string} [r] - Numeric input accepted by this operation.
   * @param {number} [g] - Numeric input accepted by this operation.
   * @param {number} [b] - Numeric input accepted by this operation.
   */
  constructor(r?: number | string, g?: number, b?: number);
  /**
   * Numeric value stored by the owning declaration.
   */

  r: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  g: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  b: number;
  /**
   * Sets the value represented by Color.
   * @param {number | string} r - Numeric input accepted by this operation.
   * @param {number} [g] - Numeric input accepted by this operation.
   * @param {number} [b] - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(r: number | string, g?: number, b?: number): this;
  /**
   * Sets the hex represented by this Color.
   * @param {number} hex - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setHex(hex: number): this;
  /**
   * Sets the rgb represented by this Color.
   * @param {number} r - Numeric input accepted by this operation.
   * @param {number} g - Numeric input accepted by this operation.
   * @param {number} b - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setRGB(r: number, g: number, b: number): this;
  /**
   * Copies the supplied values into Color.
   * @param {Color} c - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(c: Color): this;
  /**
   * Copies the supplied values into Color.
   * @returns {Color} Returns the Color value produced by the member.
   */
  clone(): Color;
  /**
   * Performs the operation declared by this signature.
   * @param {Color} c - Input accepted by this operation.
   * @param {number} t - Numeric input accepted by this operation.
   * @returns {Color} Returns the Color value produced by the member.
   */
  lerp(c: Color, t: number): Color;
  /**
   * Copies the components of Color into an array.
   * @param {number[]} [a] - Numeric input accepted by this operation.
   * @param {number} [o] - Numeric input accepted by this operation.
   * @returns {number[]} Returns the number[] value produced by the member.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * Axis-aligned rectangle in two dimensions.
 */

export class Box2 {
/**
 * min bound used by Box2.
 */

min: Vector2;
/**
 * max bound used by Box2.
 */

max: Vector2;
/**
 * Creates a empty for Box2.
 * @returns {this} Returns this instance for method chaining.
 */
makeEmpty(): this;
/**
 * Performs the operation declared by this signature.
 * @param {Vector2} p - Input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
expandByPoint(p: Vector2): this;
/**
 * Returns the boolean result of this operation.
 * @param {Vector2} p - Input accepted by this operation.
 * @returns {boolean} Reports whether the condition or operation succeeded.
 */
containsPoint(p: Vector2): boolean; }
/**
 * Axis-aligned box in three dimensions.
 */

export class Box3 {
  /**
   * min bound used by Box3.
   */

  min: Vector3;
  /**
   * max bound used by Box3.
   */

  max: Vector3;
  /**
   * Creates a empty for Box3.
   * @returns {this} Returns this instance for method chaining.
   */
  makeEmpty(): this;
  /**
   * Sets the from points represented by this Box3.
   * @param {Vector3[]} points - Ordered points values consumed by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromPoints(points: Vector3[]): this;
  /**
   * Performs the operation declared by this signature.
   * @param {Vector3} p - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  expandByPoint(p: Vector3): this;
  /**
   * Performs the operation declared by this signature.
   * @param {Box3} b - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  union(b: Box3): this;
  /**
   * Applies matrix4 to the values held by Box3.
   * @param {Matrix4} m - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  applyMatrix4(m: Matrix4): this;
  /**
   * Returns the center represented by this Box3.
   * @param {Vector3} [v] - Input accepted by this operation.
   * @returns {Vector3} Returns the Vector3 value produced by the member.
   */
  getCenter(v?: Vector3): Vector3;
  /**
   * Returns the size represented by this Box3.
   * @param {Vector3} [v] - Input accepted by this operation.
   * @returns {Vector3} Returns the Vector3 value produced by the member.
   */
  getSize(v?: Vector3): Vector3;
  /**
   * Returns the boolean result of this operation.
   * @param {Vector3} p - Input accepted by this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  containsPoint(p: Vector3): boolean;
}
/**
 * Sphere defined by a center and radius.
 */

export class Sphere {
/**
 * Value stored by the owning declaration.
 */

center: Vector3;
/**
 * Radius in scene units.
 */

radius: number;
/**
 * Sets the value represented by Sphere.
 * @param {Vector3} c - Input accepted by this operation.
 * @param {number} r - Numeric input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
set(c: Vector3, r: number): this;
/**
 * Returns the boolean result of this operation.
 * @param {Vector3} p - Input accepted by this operation.
 * @returns {boolean} Reports whether the condition or operation succeeded.
 */
containsPoint(p: Vector3): boolean;
/**
 * Applies matrix4 to the values held by Sphere.
 * @param {Matrix4} m - Input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
applyMatrix4(m: Matrix4): this;
/**
 * Copies the supplied values into Sphere.
 * @returns {Sphere} Returns the Sphere value produced by the member.
 */
clone(): Sphere; }
/**
 * Plane defined by a unit normal and signed distance constant.
 */

export class Plane {
/**
 * Value stored by the owning declaration.
 */

normal: Vector3;
/**
 * Numeric value stored by the owning declaration.
 */

constant: number;
/**
 * Sets the components represented by this Plane.
 * @param {number} x - X component of the value represented by this operation. supplied to this operation.
 * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
 * @param {number} z - Z component of the value represented by this operation. supplied to this operation.
 * @param {number} c - Numeric input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
setComponents(x: number, y: number, z: number, c: number): this;
/**
 * Performs the operation declared by this signature.
 * @param {Vector3} p - Input accepted by this operation.
 * @returns {number} Returns the numeric result in the unit documented by the member.
 */
distanceToPoint(p: Vector3): number;
/**
 * Copies the supplied values into Plane.
 * @returns {Plane} Returns the Plane value produced by the member.
 */
clone(): Plane; }
/**
 * Half-line defined by an origin and direction.
 */

export class Ray {
/**
 * Value stored by the owning declaration.
 */

origin: Vector3;
/**
 * Value stored by the owning declaration.
 */

direction: Vector3;
/**
 * Performs the operation declared by this signature.
 * @param {number} t - Numeric input accepted by this operation.
 * @param {Vector3} [v] - Input accepted by this operation.
 * @returns {Vector3} Returns the Vector3 value produced by the member.
 */
at(t: number, v?: Vector3): Vector3;
/**
 * Copies the supplied values into Ray.
 * @param {Ray} r - Input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
copy(r: Ray): this; }
/**
 * Six normalized planes used for conservative frustum tests.
 */

export class Frustum {
/**
 * Ordered values used by the owning declaration.
 */

planes: Plane[];
/**
 * Sets the from projection matrix represented by this Frustum.
 * @param {Matrix4} m - Input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
setFromProjectionMatrix(m: Matrix4): this;
/**
 * Computes intersects sphere results for Frustum.
 * @param {Sphere} s - Input accepted by this operation.
 * @returns {boolean} Reports whether the condition or operation succeeded.
 */
intersectsSphere(s: Sphere): boolean;
/**
 * Computes intersects box results for Frustum.
 * @param {Box3} b - Input accepted by this operation.
 * @returns {boolean} Reports whether the condition or operation succeeded.
 */
intersectsBox(b: Box3): boolean; }
/**
 * Spherical coordinates around the origin.
 */

export class Spherical {
/**
 * Radius in scene units.
 */

radius: number;
/**
 * Numeric value stored by the owning declaration.
 */

phi: number;
/**
 * Numeric value stored by the owning declaration.
 */

theta: number;
/**
 * Sets the value represented by Spherical.
 * @param {number} r - Numeric input accepted by this operation.
 * @param {number} p - Numeric input accepted by this operation.
 * @param {number} t - Numeric input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
set(r: number, p: number, t: number): this;
/**
 * Sets the from vector3 represented by this Spherical.
 * @param {Vector3} v - Input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
setFromVector3(v: Vector3): this; }
/**
 * Cylindrical coordinates around the Y axis.
 */

export class Cylindrical {
/**
 * Radius in scene units.
 */

radius: number;
/**
 * Numeric value stored by the owning declaration.
 */

theta: number;
/**
 * The y component of Cylindrical.
 */

y: number;
/**
 * Sets the value represented by Cylindrical.
 * @param {number} r - Numeric input accepted by this operation.
 * @param {number} t - Numeric input accepted by this operation.
 * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
 * @returns {this} Returns this instance for method chaining.
 */
set(r: number, t: number, y: number): this;
/**
 * Sets the from vector3 represented by this Cylindrical.
 * @param {Vector3} v - Input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
setFromVector3(v: Vector3): this; }

/**
 * Related data structure.
 */

export interface EventLike {
/**
 * Kind or type selected for this value.
 */

type: string;
/**
 * Destination or target selected for this operation.
 */

target?: EventDispatcher | Object3D | null }
/**
 * Base class for objects that notify typed event listeners.
 */

export class EventDispatcher {
  /**
   * Adds the supplied input to this EventDispatcher.
   * @param {string} type - Kind or type selected for this value.
   * @param {(event: EventLike) => void} listener - Callback that handles listener for this operation.
   * @returns {void} Completes without returning a value.
   */
  addEventListener(type: string, listener: (event: EventLike) => void): void;
  /**
   * Returns the boolean result of this operation.
   * @param {string} type - Kind or type selected for this value.
   * @param {(event: EventLike) => void} listener - Callback that handles listener for this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  hasEventListener(type: string, listener: (event: EventLike) => void): boolean;
  /**
   * Removes the identified item from this EventDispatcher.
   * @param {string} type - Kind or type selected for this value.
   * @param {(event: EventLike) => void} listener - Callback that handles listener for this operation.
   * @returns {void} Completes without returning a value.
   */
  removeEventListener(type: string, listener: (event: EventLike) => void): void;
  /**
   * Records the dispatch event command through EventDispatcher.
   * @param {EventLike} event - Input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  dispatchEvent(event: EventLike): void;
}
/**
 * Bit mask of rendering layers.
 */

export class Layers {
/**
 * Bit mask controlling which instances participate.
 */

mask: number;
/**
 * Sets the value represented by Layers.
 * @param {number} channel - Numeric input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
set(channel: number): this;
/**
 * Performs the operation declared by this signature.
 * @param {number} channel - Numeric input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
enable(channel: number): this;
/**
 * Performs the operation declared by this signature.
 * @param {number} channel - Numeric input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
toggle(channel: number): this;
/**
 * Performs the operation declared by this signature.
 * @param {number} channel - Numeric input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
disable(channel: number): this;
/**
 * Performs the operation declared by this signature.
 * @param {Layers} layers - Input accepted by this operation.
 * @returns {boolean} Reports whether the condition or operation succeeded.
 */
test(layers: Layers): boolean; }
/**
 * Node in a transform hierarchy with rendering and traversal state.
 */

export class Object3D extends EventDispatcher {
  /**
   * Boolean option for the owning declaration.
   */

  isObject3D: true;
  /**
   * Kind or type selected for this value.
   */

  type: string;
  /**
   * Stable identifier.
   */

  id: number;
  /**
   * Text associated with the owning declaration.
   */

  uuid: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * Selected value carried by the owning declaration.
   */

  parent: Object3D | null;
  /**
   * Ordered values used by the owning declaration.
   */

  children: Object3D[];
  /**
   * Position vector in the coordinate space documented by the owner.
   */

  position: Vector3;
  /**
   * Rotation represented in the convention documented by the owner.
   */

  rotation: Euler;
  /**
   * Value stored by the owning declaration.
   */

  quaternion: Quaternion;
  /**
   * Scale factors applied on each axis.
   */

  scale: Vector3;
  /**
   * Value stored by the owning declaration.
   */

  up: Vector3;
  /**
   * Matrix in column-major order.
   */

  matrix: Matrix4;
  /**
   * Value stored by the owning declaration.
   */

  matrixWorld: Matrix4;
  /**
   * Boolean option for the owning declaration.
   */

  matrixAutoUpdate: boolean;
  /**
   * Whether this object participates in rendering.
   */

  visible: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  renderOrder: number;
  /**
   * Boolean option for the owning declaration.
   */

  castShadow: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  receiveShadow: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  frustumCulled: boolean;
  /**
   * Value stored by the owning declaration.
   */

  layers: Layers;
  /**
   * Boolean option for the owning declaration.
   */

  userData: JsonObject;
  /**
   * Adds the supplied input to this Object3D.
   * @param {Object3D[]} objects - Ordered objects values consumed by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  add(...objects: Object3D[]): this;
  /**
   * Removes the identified item from this Object3D.
   * @param {Object3D[]} objects - Ordered objects values consumed by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  remove(...objects: Object3D[]): this;
  /**
   * Releases or resets resources owned by this type.
   * @returns {this} Returns this instance for method chaining.
   */
  clear(): this;
  /**
   * Removes the identified item from this Object3D.
   * @returns {this} Returns this Object3D for method chaining.
   */
  removeFromParent(): this;
  /**
   * Performs the operation declared by this signature.
   * @param {(object: Object3D) => void} callback - Callback that handles callback for this operation.
   * @returns {void} Completes without returning a value.
   */
  traverse(callback: (object: Object3D) => void): void;
  /**
   * Performs the operation declared by this signature.
   * @param {(object: Object3D) => void} callback - Callback that handles callback for this operation.
   * @returns {void} Completes without returning a value.
   */
  traverseVisible(callback: (object: Object3D) => void): void;
  /**
   * Updates the matrix state of this Object3D.
   * @returns {void} Completes without returning a value.
   */
  updateMatrix(): void;
  /**
   * Updates the matrix world state of this Object3D.
   * @param {boolean} [force] - Whether force is enabled for this operation.
   * @returns {void} Completes without returning a value.
   */
  updateMatrixWorld(force?: boolean): void;
  /**
   * Updates the world matrix state of this Object3D.
   * @param {boolean} parents - Whether parents is enabled for this operation.
   * @param {boolean} children - Whether children is enabled for this operation.
   * @returns {void} Completes without returning a value.
   */
  updateWorldMatrix(parents: boolean, children: boolean): void;
  /**
   * Returns the world position represented by this Object3D.
   * @param {Vector3} [target] - Operand consumed by this operation.
   * @returns {Vector3} Returns the Vector3 value produced by the member.
   */
  getWorldPosition(target?: Vector3): Vector3;
  /**
   * Returns the world quaternion represented by this Object3D.
   * @param {Quaternion} [target] - Operand consumed by this operation.
   * @returns {Quaternion} Returns the Quaternion value produced by the member.
   */
  getWorldQuaternion(target?: Quaternion): Quaternion;
  /**
   * Returns the world scale represented by this Object3D.
   * @param {Vector3} [target] - Operand consumed by this operation.
   * @returns {Vector3} Returns the Vector3 value produced by the member.
   */
  getWorldScale(target?: Vector3): Vector3;
  /**
   * Returns the world direction represented by this Object3D.
   * @param {Vector3} [target] - Operand consumed by this operation.
   * @returns {Vector3} Returns the Vector3 value produced by the member.
   */
  getWorldDirection(target?: Vector3): Vector3;
  /**
   * Performs the operation declared by this signature.
   * @param {Vector3} target - Operand consumed by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  lookAt(target: Vector3): this;
  /**
   * Performs the operation declared by this signature.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} z - Z component of the value represented by this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  lookAt(x: number, y: number, z: number): this;
  /**
   * Performs the operation declared by this signature.
   * @param {Vector3} v - Input accepted by this operation.
   * @returns {Vector3} Returns the Vector3 value produced by the member.
   */
  localToWorld(v: Vector3): Vector3;
  /**
   * Performs the operation declared by this signature.
   * @param {Vector3} v - Input accepted by this operation.
   * @returns {Vector3} Returns the Vector3 value produced by the member.
   */
  worldToLocal(v: Vector3): Vector3;
  /**
   * Returns the object by name represented by this Object3D.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @returns {Object3D | undefined} Returns the Object3D | undefined value produced by the member.
   */
  getObjectByName(name: string): Object3D | undefined;
}
/**
 * Root node containing a background, environment, fog, and scene objects.
 */

export class Scene extends Object3D {
/**
 * Boolean option for the owning declaration.
 */

readonly isScene: true;
/**
 * Selected value carried by the owning declaration.
 */

background: Color | Texture | null;
/**
 * Selected value carried by the owning declaration.
 */

environment: Texture | null;
/**
 * Selected value carried by the owning declaration.
 */

fog: Fog | FogExp2 | null; }
/**
 * Transform node used to organize related objects.
 */

export class Group extends Object3D {
/**
 * Boolean option for the owning declaration.
 */

readonly isGroup: true; }
/**
 * Array-backed vertex attribute with a fixed component count per item.
 */

export class BufferAttribute {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {NumberArray} array - Numeric input accepted by this operation.
   * @param {number} itemSize - Numeric input accepted by this operation.
   * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
   */
  constructor(array: NumberArray, itemSize: number, normalized?: boolean);
  /**
   * Numeric value stored by the owning declaration.
   */

  array: NumberArray;
  /**
   * Numeric value stored by the owning declaration.
   */

  itemSize: number;
  /**
   * Number of represented items.
   */

  count: number;
  /**
   * Boolean option for the owning declaration.
   */

  normalized: boolean;
  /**
   * Bit mask of usage flags accepted by this resource.
   */

  usage: number;
  /**
   * Version reported by the implementation or data format.
   */

  version: number;
  /**
   * Boolean option for the owning declaration.
   */

  needsUpdate: boolean;
  /**
   * Value stored by the owning declaration.
   */

  gpuBuffer?: StorageBuffer;
  /**
   * The byte Offset value in bytes for BufferAttribute.
   */

  byteOffset?: number;
  /**
   * The byte Stride value in bytes for BufferAttribute.
   */

  byteStride?: number;
  /**
   * Returns the x represented by this BufferAttribute.
   * @param {number} i - Numeric input accepted by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  getX(i: number): number;
  /**
   * Returns the y represented by this BufferAttribute.
   * @param {number} i - Numeric input accepted by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  getY(i: number): number;
  /**
   * Returns the z represented by this BufferAttribute.
   * @param {number} i - Numeric input accepted by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  getZ(i: number): number;
  /**
   * Returns the w represented by this BufferAttribute.
   * @param {number} i - Numeric input accepted by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  getW(i: number): number;
  /**
   * Sets the x represented by this BufferAttribute.
   * @param {number} i - Numeric input accepted by this operation.
   * @param {number} v - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setX(i: number, v: number): this;
  /**
   * Sets the y represented by this BufferAttribute.
   * @param {number} i - Numeric input accepted by this operation.
   * @param {number} v - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setY(i: number, v: number): this;
  /**
   * Sets the z represented by this BufferAttribute.
   * @param {number} i - Numeric input accepted by this operation.
   * @param {number} v - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setZ(i: number, v: number): this;
  /**
   * Sets the xyz represented by this BufferAttribute.
   * @param {number} i - Numeric input accepted by this operation.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} z - Z component of the value represented by this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setXYZ(i: number, x: number, y: number, z: number): this;
  /**
   * Copies the supplied values into BufferAttribute.
   * @returns {BufferAttribute} Returns the BufferAttribute value produced by the member.
   */
  clone(): BufferAttribute;
  /**
   * Sets the usage represented by this BufferAttribute.
   * @param {number} usage - Bit mask of usage flags accepted by this resource.
   * @returns {this} Returns this BufferAttribute for method chaining.
   */
  setUsage(usage: number): this;
}
/**
 * Vertex attribute stored in a Float32Array.
 */

export class Float32BufferAttribute extends BufferAttribute {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {NumberArray} array - Numeric input accepted by this operation.
 * @param {number} itemSize - Numeric input accepted by this operation.
 * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
/**
 * Vertex attribute stored in a Uint16Array.
 */

export class Uint16BufferAttribute extends BufferAttribute {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {NumberArray} array - Numeric input accepted by this operation.
 * @param {number} itemSize - Numeric input accepted by this operation.
 * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
/**
 * Vertex attribute stored in a Uint32Array.
 */

export class Uint32BufferAttribute extends BufferAttribute {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {NumberArray} array - Numeric input accepted by this operation.
 * @param {number} itemSize - Numeric input accepted by this operation.
 * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
/**
 * Shared storage for attributes with a common item stride.
 */

export class InterleavedBuffer {
/**
 * Numeric value stored by the owning declaration.
 */

array: NumberArray;
/**
 * Distance between adjacent elements in the units defined by the owning declaration.
 */

stride: number;
/**
 * Number of represented items.
 */

count: number;
/**
 * Boolean option for the owning declaration.
 */

needsUpdate: boolean;
/**
 * Sets the usage represented by this InterleavedBuffer.
 * @param {number} usage - Bit mask of usage flags accepted by this resource.
 * @returns {this} Returns this InterleavedBuffer for method chaining.
 */
setUsage(usage: number): this; }
/**
 * View of one attribute inside an interleaved buffer.
 */

export class InterleavedBufferAttribute {
/**
 * Initial contents stored in the resource or object.
 */

data: InterleavedBuffer;
/**
 * Numeric value stored by the owning declaration.
 */

itemSize: number;
/**
 * Offset within the owning range in the units defined by its type.
 */

offset: number;
/**
 * Number of represented items.
 */

count: number;
/**
 * Returns the x represented by this InterleavedBufferAttribute.
 * @param {number} i - Numeric input accepted by this operation.
 * @returns {number} Returns the numeric result in the unit documented by the member.
 */
getX(i: number): number; }
/**
 * Per-instance attribute advanced once for each instance.
 */

export class InstancedBufferAttribute extends BufferAttribute {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {NumberArray} array - Numeric input accepted by this operation.
 * @param {number} itemSize - Numeric input accepted by this operation.
 * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
 * @param {number} [meshPerAttribute] - Numeric input accepted by this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean, meshPerAttribute?: number);
/**
 * Numeric value stored by the owning declaration.
 */

meshPerAttribute: number; }
/**
 * Interleaved storage with per-instance advancement.
 */

export class InstancedInterleavedBuffer extends InterleavedBuffer {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {NumberArray} array - Numeric input accepted by this operation.
 * @param {number} stride - Distance between adjacent elements in the units defined by the owning declaration.
 * @param {number} [meshPerAttribute] - Numeric input accepted by this operation.
 */
constructor(array: NumberArray, stride: number, meshPerAttribute?: number); }
/**
 * Geometry defined by named attributes, indices, groups, and bounds.
 */

export class BufferGeometry extends EventDispatcher {
  /**
   * Boolean option for the owning declaration.
   */

  readonly isBufferGeometry: true;
  /**
   * Text associated with the owning declaration.
   */

  attributes: Record<string, BufferAttribute>;
  /**
   * Zero-based position in the owning collection.
   */

  index: BufferAttribute | null;
  /**
   * Numeric value stored by the owning declaration.
   */

  groups: { start: number; count: number; materialIndex: number }[];
  /**
   * Selected value carried by the owning declaration.
   */

  boundingBox: Box3 | null;
  /**
   * Selected value carried by the owning declaration.
   */

  boundingSphere: Sphere | null;
  /**
   * Numeric value stored by the owning declaration.
   */

  drawRange: { start: number; count: number };
  /**
   * Sets the attribute represented by this BufferGeometry.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @param {BufferAttribute} attribute - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setAttribute(name: string, attribute: BufferAttribute): this;
  /**
   * Returns the attribute represented by this BufferGeometry.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @returns {BufferAttribute | undefined} Returns the BufferAttribute | undefined value produced by the member.
   */
  getAttribute(name: string): BufferAttribute | undefined;
  /**
   * Sets the index represented by this BufferGeometry.
   * @param {BufferAttribute | number[] | number | null} index - Zero-based position in the owning collection. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setIndex(index: BufferAttribute | number[] | number | null): this;
  /**
   * Sets the draw range represented by this BufferGeometry.
   * @param {number} start - Numeric input accepted by this operation.
   * @param {number} count - Number of represented items. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setDrawRange(start: number, count: number): this;
  /**
   * Performs the operation declared by this signature.
   * @returns {void} Completes without returning a value.
   */
  computeBoundingBox(): void;
  /**
   * Performs the operation declared by this signature.
   * @returns {void} Completes without returning a value.
   */
  computeBoundingSphere(): void;
  /**
   * Performs the operation declared by this signature.
   * @returns {this} Returns this instance for method chaining.
   */
  computeVertexNormals(): this;
  /**
   * Performs the operation declared by this signature.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} z - Z component of the value represented by this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  translate(x: number, y: number, z: number): this;
  /**
   * Performs the operation declared by this signature.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} z - Z component of the value represented by this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  scale(x: number, y: number, z: number): this;
  /**
   * Copies the supplied values into BufferGeometry.
   * @returns {BufferGeometry} Returns the BufferGeometry value produced by the member.
   */
  clone(): BufferGeometry;
  /**
   * Releases native resources held by this BufferGeometry.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Geometry with a configurable instance count.
 */

export class InstancedBufferGeometry extends BufferGeometry {
/**
 * Number of instance values represented by InstancedBufferGeometry.
 */

instanceCount: number;
/**
 * Sets the instance count represented by this InstancedBufferGeometry.
 * @param {number} count - Number of represented items. supplied to this operation.
 * @returns {this} Returns this instance for method chaining.
 */
setInstanceCount(count: number): this; }
/**
 * Subdivided rectangular plane in the XY plane.
 */

export class PlaneGeometry extends BufferGeometry {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {number} [width] - Width in the coordinate space used by the owning declaration.
 * @param {number} [height] - Height in the coordinate space used by the owning declaration.
 * @param {number} [widthSegments] - Numeric input accepted by this operation.
 * @param {number} [heightSegments] - Numeric input accepted by this operation.
 */
constructor(width?: number, height?: number, widthSegments?: number, heightSegments?: number); }
/**
 * Subdivided rectangular box.
 */

export class BoxGeometry extends BufferGeometry {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {number} [width] - Width in the coordinate space used by the owning declaration.
 * @param {number} [height] - Height in the coordinate space used by the owning declaration.
 * @param {number} [depth] - Depth in pixels or scene units, as defined by the operation.
 * @param {number} [widthSegments] - Numeric input accepted by this operation.
 * @param {number} [heightSegments] - Numeric input accepted by this operation.
 * @param {number} [depthSegments] - Numeric input accepted by this operation.
 */
constructor(width?: number, height?: number, depth?: number, widthSegments?: number, heightSegments?: number, depthSegments?: number); }
/**
 * UV sphere with configurable angular ranges.
 */

export class SphereGeometry extends BufferGeometry {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {number} [radius] - Radius in scene units. supplied to this operation.
 * @param {number} [widthSegments] - Numeric input accepted by this operation.
 * @param {number} [heightSegments] - Numeric input accepted by this operation.
 * @param {number} [phiStart] - Numeric input accepted by this operation.
 * @param {number} [phiLength] - Numeric input accepted by this operation.
 * @param {number} [thetaStart] - Numeric input accepted by this operation.
 * @param {number} [thetaLength] - Numeric input accepted by this operation.
 */
constructor(radius?: number, widthSegments?: number, heightSegments?: number, phiStart?: number, phiLength?: number, thetaStart?: number, thetaLength?: number); }
/**
 * Cylinder or tapered frustum with optional end caps.
 */

export class CylinderGeometry extends BufferGeometry {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {number} [radiusTop] - Numeric input accepted by this operation.
 * @param {number} [radiusBottom] - Numeric input accepted by this operation.
 * @param {number} [height] - Height in the coordinate space used by the owning declaration.
 * @param {number} [radialSegments] - Numeric input accepted by this operation.
 * @param {number} [heightSegments] - Numeric input accepted by this operation.
 * @param {boolean} [openEnded] - Whether open ended is enabled for this operation.
 */
constructor(radiusTop?: number, radiusBottom?: number, height?: number, radialSegments?: number, heightSegments?: number, openEnded?: boolean); }
/**
 * Cylinder with a point at one end.
 */

export class ConeGeometry extends CylinderGeometry {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {number} [radius] - Radius in scene units. supplied to this operation.
 * @param {number} [height] - Height in the coordinate space used by the owning declaration.
 * @param {number} [radialSegments] - Numeric input accepted by this operation.
 * @param {number} [heightSegments] - Numeric input accepted by this operation.
 * @param {boolean} [openEnded] - Whether open ended is enabled for this operation.
 */
constructor(radius?: number, height?: number, radialSegments?: number, heightSegments?: number, openEnded?: boolean); }
/**
 * Closed torus with configurable major and minor segments.
 */

export class TorusGeometry extends BufferGeometry {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {number} [radius] - Radius in scene units. supplied to this operation.
 * @param {number} [tube] - Numeric input accepted by this operation.
 * @param {number} [radialSegments] - Numeric input accepted by this operation.
 * @param {number} [tubularSegments] - Numeric input accepted by this operation.
 */
constructor(radius?: number, tube?: number, radialSegments?: number, tubularSegments?: number); }

/**
 * Shared source data and version for one or more textures.
 */

export class Source {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {TextureDataSource} [data] - Initial contents stored in the resource or object.
 */
constructor(data?: TextureDataSource);
/**
 * Initial contents stored in the resource or object.
 */

data: TextureDataSource;
/**
 * Boolean option for the owning declaration.
 */

needsUpdate: boolean }
/**
 * Texture image storage, sampling settings, and UV transform.
 */

export class Texture extends EventDispatcher {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {TextureDataSource} [image] - Input accepted by this operation.
   */
  constructor(image?: TextureDataSource);
  /**
   * Boolean option for the owning declaration.
   */

  isTexture: true;
  /**
   * Value stored by the owning declaration.
   */

  image: TextureDataSource;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width?: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height?: number;
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  wrapS: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  wrapT: number;
  /**
   * min filter bound used by Texture.
   */

  minFilter: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  magFilter: number;
  /**
   * Storage or pixel format of the resource.
   */

  format: number;
  /**
   * Kind or type selected for this value.
   */

  type: number;
  /**
   * Text associated with the owning declaration.
   */

  colorSpace: string;
  /**
   * Boolean option for the owning declaration.
   */

  flipY: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  generateMipmaps: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  needsUpdate: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  userData: JsonObject;
  /**
   * Native GPU resource GPU resource used by Texture.
   */

  gpuResource?: TextureResource;
  /**
   * Releases native resources held by this Texture.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
  /**
   * Copies the supplied values into Texture.
   * @returns {Texture} Returns the Texture value produced by the member.
   */
  clone(): Texture;
  /**
   * Copies the supplied values into Texture.
   * @param {Texture} source - Operand consumed by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(source: Texture): this;
}

/** Options for decoding and playing a hardware-backed video texture. */
export interface HardwareVideoTextureOptions {
  /** Device used by the single-argument asset URI overload. */
  device?: NativeGpuDevice;
  /** Authorized asset URI when it is supplied in the options object. */
  assetUri?: string;
  /** Decode width in pixels. */
  width?: number;
  /** Decode height in pixels. */
  height?: number;
  /** Nominal source frame rate. */
  fps?: number;
  /** Whether playback wraps after the final frame. */
  loop?: boolean;
  /** Whether playback begins active. */
  playing?: boolean;
  /** Known source frame count, or zero when unknown. */
  frameCount?: number;
}

/** Command encoder capability used to step one hardware video frame. */
export interface HardwareVideoEncoderLike {
  /** Records the selected video frame and playback state. */
  stepVideoTexture(texture: HardwareVideoTexture, options?: StepVideoTextureOptions): this;
}

/**
 * Video texture backed by hardware decoding and native frame playback.
 */

export class HardwareVideoTexture extends Texture {
  /**
   * Boolean option for the owning declaration.
   */

  readonly isHardwareVideoTexture: true;
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  readonly device: NativeGpuDevice;
  /**
   * Text associated with the owning declaration.
   */

  readonly assetUri: string;
  /**
   * Frame rate in frames per second.
   */

  fps: number;
  /**
   * Boolean state for the owning declaration.
   */

  loop: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  playing: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  currentFrame: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  currentTime: number;
  /**
   * Number of frame values represented by HardwareVideoTexture.
   */

  frameCount: number;
  /**
   * Native GPU resource GPU resource used by HardwareVideoTexture.
   */

  gpuResource: TextureResource | undefined;
  /**
   * Value stored by the owning declaration.
   */

  readonly handle: Handle;
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {string} assetUri - Text input accepted by this operation.
   * @param {HardwareVideoTextureOptions} [options] - Options controlling this operation.
   */
  constructor(device: NativeGpuDevice, assetUri: string, options?: HardwareVideoTextureOptions);
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {string} assetUri - Text input accepted by this operation.
   * @param {HardwareVideoTextureOptions & { device: NativeGpuDevice }} options - Options controlling this operation.
   */
  constructor(assetUri: string, options: HardwareVideoTextureOptions & { device: NativeGpuDevice });
  /**
   * Performs the operation declared by this signature.
   * @returns {this} Returns this instance for method chaining.
   */
  play(): this;
  /**
   * Performs the operation declared by this signature.
   * @returns {this} Returns this instance for method chaining.
   */
  pause(): this;
  /**
   * Performs the operation declared by this signature.
   * @param {number | string} frameOrTimeSec - Numeric input accepted by this operation.
   * @param {{ unit?: 'frames' | 'seconds'; frame?: number; timeSec?: number }} [options] - Options controlling this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  seek(frameOrTimeSec: number | string,
    options?: { unit?: 'frames' | 'seconds'; frame?: number; timeSec?: number }): this;
  /**
   * Updates frame on HardwareVideoTexture.
   * @param {number} frameIndex - Zero-based frame index used by this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  stepFrame(frameIndex: number): this;
  /**
   * Updates the  state of this HardwareVideoTexture.
   * @param {number} [deltaSeconds] - Elapsed time in seconds.
   * @param {HardwareVideoEncoderLike | null} [encoder] - Command encoder receiving the recorded commands.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  update(deltaSeconds?: number, encoder?: HardwareVideoEncoderLike | null): boolean;
  /**
   * Releases native resources held by this HardwareVideoTexture.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Texture backed by explicitly supplied pixel data.
 */

export class DataTexture extends Texture {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {ArrayBufferView} data - Initial contents stored in the resource or object.
 * @param {number} width - Width in the coordinate space used by the owning declaration.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} [format] - Storage or pixel format of the resource.
 * @param {number} [type] - Kind or type selected for this value.
 */
constructor(data: ArrayBufferView, width: number, height: number, format?: number, type?: number);
/**
 * Width in the coordinate space used by the owning declaration.
 */

width: number;
/**
 * Height in the coordinate space used by the owning declaration.
 */

height: number; }
/**
 * Texture backed by compressed mip levels.
 */

export class CompressedTexture extends Texture {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {CompressedMipmap[]} mipmaps - Ordered mipmaps values consumed by this operation.
 * @param {number} width - Width in the coordinate space used by the owning declaration.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} format - Storage or pixel format of the resource.
 * @param {number} [type] - Kind or type selected for this value.
 */
constructor(mipmaps: CompressedMipmap[], width: number, height: number, format: number, type?: number);
/**
 * Ordered values used by the owning declaration.
 */

mipmaps: CompressedMipmap[]; }
/**
 * Texture containing six cube-map faces.
 */

export class CubeTexture extends Texture {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {Array<TextureDataSource | ImageBitmap>} [images] - Selected input accepted by this operation.
 */
constructor(images?: Array<TextureDataSource | ImageBitmap>);
/**
 * Boolean option for the owning declaration.
 */

isCubeTexture: true;
/**
 * Selected value carried by the owning declaration.
 */

images: Array<TextureDataSource | ImageBitmap>; }
/**
 * Depth texture used as a render target attachment.
 */

export class DepthTexture extends Texture {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {number} width - Width in the coordinate space used by the owning declaration.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} [type] - Kind or type selected for this value.
 */
constructor(width: number, height: number, type?: number);
/**
 * Boolean option for the owning declaration.
 */

isDepthTexture: true; }
/**
 * Offscreen color texture and depth attachments with viewport state.
 */

export class RenderTarget extends EventDispatcher {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {number} [width] - Width in the coordinate space used by the owning declaration.
 * @param {number} [height] - Height in the coordinate space used by the owning declaration.
 */
constructor(width?: number, height?: number);
/**
 * Width in the coordinate space used by the owning declaration.
 */

width: number;
/**
 * Height in the coordinate space used by the owning declaration.
 */

height: number;
/**
 * Value stored by the owning declaration.
 */

texture: Texture;
/**
 * Boolean option for the owning declaration.
 */

depthBuffer: boolean;
/**
 * Boolean option for the owning declaration.
 */

stencilBuffer: boolean;
/**
 * Sets the size represented by this RenderTarget.
 * @param {number} w - W component of the value represented by this operation. supplied to this operation.
 * @param {number} h - Numeric input accepted by this operation.
 * @returns {void} Completes without returning a value.
 */
setSize(w: number, h: number): void;
/**
 * Releases native resources held by this RenderTarget.
 * @returns {void} Completes without returning a value.
 */
dispose(): void; }
/**
 * Base rendering material with blend, depth, stencil, and visibility state.
 */

export class Material extends EventDispatcher {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {MaterialParameters} [parameters] - Input accepted by this operation.
   */
  constructor(parameters?: MaterialParameters);
  /**
   * Boolean option for the owning declaration.
   */

  readonly isMaterial: true;
  /**
   * Kind or type selected for this value.
   */

  type: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * Whether this object participates in rendering.
   */

  visible: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  transparent: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  opacity: number;
  /**
   * Boolean option for the owning declaration.
   */

  depthTest: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  depthWrite: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  side: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  blending: number;
  /**
   * Boolean option for the owning declaration.
   */

  vertexColors: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  needsUpdate: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  userData: JsonObject;
  /**
   * Sets the values represented by this Material.
   * @param {MaterialParameters} values - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setValues(values: MaterialParameters): this;
  /**
   * Releases native resources held by this Material.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Unlit material for meshes.
 */

export class MeshBasicMaterial extends Material {
/**
 * Boolean option for the owning declaration.
 */

readonly isMeshBasicMaterial: true;
/**
 * Color value used for rendering.
 */

color: Color;
/**
 * Selected value carried by the owning declaration.
 */

map: Texture | null;
/**
 * Boolean option for the owning declaration.
 */

wireframe: boolean; }
/**
 * Metallic-roughness PBR material.
 */

export class MeshStandardMaterial extends Material {
  /**
   * Boolean option for the owning declaration.
   */

  readonly isMeshStandardMaterial: true;
  /**
   * Color value used for rendering.
   */

  color: Color;
  /**
   * Numeric value stored by the owning declaration.
   */

  roughness: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  metalness: number;
  /**
   * Selected value carried by the owning declaration.
   */

  map: Texture | null;
  /**
   * Selected value carried by the owning declaration.
   */

  normalMap: Texture | null;
  /**
   * Selected value carried by the owning declaration.
   */

  roughnessMap: Texture | null;
  /**
   * Selected value carried by the owning declaration.
   */

  metalnessMap: Texture | null;
  /**
   * Selected value carried by the owning declaration.
   */

  emissiveMap: Texture | null;
  /**
   * Value stored by the owning declaration.
   */

  emissive: Color;
}
/**
 * Standard PBR material with clearcoat, transmission, sheen, and iridescence.
 */

export class MeshPhysicalMaterial extends MeshStandardMaterial {
/**
 * Boolean option for the owning declaration.
 */

readonly isMeshPhysicalMaterial: true;
/**
 * Numeric value stored by the owning declaration.
 */

clearcoat: number;
/**
 * Numeric value stored by the owning declaration.
 */

clearcoatRoughness: number;
/**
 * Numeric value stored by the owning declaration.
 */

transmission: number;
/**
 * Numeric value stored by the owning declaration.
 */

ior: number; }
/**
 * Unlit material for line primitives.
 */

export class LineBasicMaterial extends Material {
/**
 * Color value used for rendering.
 */

color: Color;
/**
 * Numeric value stored by the owning declaration.
 */

linewidth: number; }
/**
 * Material for point primitives with optional size attenuation.
 */

export class PointsMaterial extends Material {
/**
 * Color value used for rendering.
 */

color: Color;
/**
 * Size in the unit specified by the owning declaration.
 */

size: number;
/**
 * Boolean option for the owning declaration.
 */

sizeAttenuation: boolean; }

/**
 * Base class for cameras with projection and world-transform state.
 */

export class Camera extends Object3D {
  /**
   * Boolean option for the owning declaration.
   */

  readonly isCamera: true;
  /**
   * Value stored by the owning declaration.
   */

  projectionMatrix: Matrix4;
  /**
   * Value stored by the owning declaration.
   */

  projectionMatrixInverse: Matrix4;
  /**
   * Value stored by the owning declaration.
   */

  matrixWorldInverse: Matrix4;
}
/**
 * Perspective camera defined by a field of view and depth range.
 */

export class PerspectiveCamera extends Camera {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {number} [fov] - Numeric input accepted by this operation.
 * @param {number} [aspect] - Numeric input accepted by this operation.
 * @param {number} [near] - Numeric input accepted by this operation.
 * @param {number} [far] - Numeric input accepted by this operation.
 */
constructor(fov?: number, aspect?: number, near?: number, far?: number);
/**
 * Numeric value stored by the owning declaration.
 */

fov: number;
/**
 * Numeric value stored by the owning declaration.
 */

aspect: number;
/**
 * Numeric value stored by the owning declaration.
 */

near: number;
/**
 * Numeric value stored by the owning declaration.
 */

far: number;
/**
 * Numeric value stored by the owning declaration.
 */

zoom: number;
/**
 * Updates the projection matrix state of this PerspectiveCamera.
 * @returns {this} Returns this PerspectiveCamera for method chaining.
 */
updateProjectionMatrix(): this; }
/**
 * Orthographic camera defined by view bounds and depth range.
 */

export class OrthographicCamera extends Camera {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {number} [left] - Numeric input accepted by this operation.
 * @param {number} [right] - Numeric input accepted by this operation.
 * @param {number} [top] - Numeric input accepted by this operation.
 * @param {number} [bottom] - Numeric input accepted by this operation.
 * @param {number} [near] - Numeric input accepted by this operation.
 * @param {number} [far] - Numeric input accepted by this operation.
 */
constructor(left?: number, right?: number, top?: number, bottom?: number, near?: number, far?: number);
/**
 * Numeric value stored by the owning declaration.
 */

zoom: number;
/**
 * Updates the projection matrix state of this OrthographicCamera.
 * @returns {this} Returns this OrthographicCamera for method chaining.
 */
updateProjectionMatrix(): this; }
/**
 * Set of cameras rendered as subviews of one viewport.
 */

export class ArrayCamera extends PerspectiveCamera {
/**
 * Boolean option for the owning declaration.
 */

readonly isArrayCamera: true;
/**
 * Ordered values used by the owning declaration.
 */

cameras: Camera[]; }
/**
 * Base class for lights with a color and intensity.
 */

export class Light extends Object3D {
/**
 * Boolean option for the owning declaration.
 */

readonly isLight: true;
/**
 * Color value used for rendering.
 */

color: Color;
/**
 * Intensity multiplier.
 */

intensity: number; }
/**
 * Light that illuminates all surfaces uniformly.
 */

export class AmbientLight extends Light {
/**
 * Boolean option for the owning declaration.
 */

readonly isAmbientLight: true; }
/**
 * Light blended between sky and ground colors.
 */

export class HemisphereLight extends Light {
/**
 * Boolean option for the owning declaration.
 */

readonly isHemisphereLight: true;
/**
 * Value stored by the owning declaration.
 */

groundColor: Color; }
/**
 * Parallel light with an orientable target and shadow state.
 */

export class DirectionalLight extends Light {
/**
 * Boolean option for the owning declaration.
 */

readonly isDirectionalLight: true;
/**
 * Destination or target selected for this operation.
 */

target: Object3D; }
/**
 * Light emitted in all directions from a position.
 */

export class PointLight extends Light {
/**
 * Boolean option for the owning declaration.
 */

readonly isPointLight: true;
/**
 * Numeric value stored by the owning declaration.
 */

distance: number;
/**
 * Numeric value stored by the owning declaration.
 */

decay: number; }
/**
 * Cone-shaped light with distance, angle, penumbra, and decay.
 */

export class SpotLight extends Light {
/**
 * Boolean option for the owning declaration.
 */

readonly isSpotLight: true;
/**
 * Destination or target selected for this operation.
 */

target: Object3D;
/**
 * Numeric value stored by the owning declaration.
 */

distance: number;
/**
 * Numeric value stored by the owning declaration.
 */

angle: number;
/**
 * Numeric value stored by the owning declaration.
 */

penumbra: number;
/**
 * Numeric value stored by the owning declaration.
 */

decay: number; }
/**
 * Renderable object pairing geometry with a material.
 */

export class Mesh extends Object3D {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {BufferGeometry} [geometry] - Input accepted by this operation.
   * @param {Material} [material] - Material assigned to the renderable object. supplied to this operation.
   */
  constructor(geometry?: BufferGeometry, material?: Material);
  /**
   * Boolean option for the owning declaration.
   */

  readonly isMesh: true;
  /**
   * Value stored by the owning declaration.
   */

  geometry: BufferGeometry;
  /**
   * Material assigned to the renderable object.
   */

  material: Material | Material[];
}
/**
 * Mesh that renders multiple transformed instances of one geometry.
 */

export class InstancedMesh extends Mesh {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {BufferGeometry} geometry - Input accepted by this operation.
   * @param {Material} material - Material assigned to the renderable object. supplied to this operation.
   * @param {number} count - Number of represented items. supplied to this operation.
   */
  constructor(geometry: BufferGeometry, material: Material, count: number);
  /**
   * Boolean option for the owning declaration.
   */

  readonly isInstancedMesh: true;
  /**
   * Number of represented items.
   */

  count: number;
  /**
   * Boolean option for the owning declaration.
   */

  instanceMatrix: { array: Float32Array; count: number; needsUpdate: boolean };
  /**
   * Boolean option for the owning declaration.
   */

  instanceColor: { array: Float32Array; needsUpdate: boolean } | null;
  /**
   * Sets the matrix at represented by this InstancedMesh.
   * @param {number} index - Zero-based position in the owning collection. supplied to this operation.
   * @param {Matrix4} matrix - Matrix in column-major order.
   * @returns {this} Returns this instance for method chaining.
   */
  setMatrixAt(index: number, matrix: Matrix4): this;
  /**
   * Returns the matrix at represented by this InstancedMesh.
   * @param {number} index - Zero-based position in the owning collection. supplied to this operation.
   * @param {Matrix4} matrix - Matrix in column-major order.
   * @returns {Matrix4} Returns the Matrix4 value produced by the member.
   */
  getMatrixAt(index: number, matrix: Matrix4): Matrix4;
  /**
   * Sets the color at represented by this InstancedMesh.
   * @param {number} index - Zero-based position in the owning collection. supplied to this operation.
   * @param {Color} color - Color value used for rendering. supplied to this operation.
   * @returns {void} Completes without returning a value.
   */
  setColorAt(index: number, color: Color): void;
}
/**
 * Transform node in a skeletal hierarchy.
 */

export class Bone extends Object3D {
/**
 * Boolean option for the owning declaration.
 */

readonly isBone: true; }
/**
 * Set of bones and inverse bind matrices used for skinning.
 */

export class Skeleton {
/**
 * Ordered values used by the owning declaration.
 */

bones: Bone[];
/**
 * Ordered values used by the owning declaration.
 */

boneInverses: Matrix4[];
/**
 * Value stored by the owning declaration.
 */

boneMatrices: Float32Array;
/**
 * Updates the  state of this Skeleton.
 * @returns {void} Completes without returning a value.
 */
update(): void;
/**
 * Copies the supplied values into Skeleton.
 * @returns {Skeleton} Returns the Skeleton value produced by the member.
 */
clone(): Skeleton;
/**
 * Releases native resources held by this Skeleton.
 * @returns {void} Completes without returning a value.
 */
dispose(): void; }
/**
 * Mesh deformed by a skeleton and skinning weights.
 */

export class SkinnedMesh extends Mesh {
/**
 * Boolean option for the owning declaration.
 */

readonly isSkinnedMesh: true;
/**
 * Value stored by the owning declaration.
 */

skeleton: Skeleton;
/**
 * Text associated with the owning declaration.
 */

bindMode: string;
/**
 * Performs the operation declared by this signature.
 * @param {Skeleton} skeleton - Input accepted by this operation.
 * @param {Matrix4} [matrix] - Matrix in column-major order.
 * @returns {void} Completes without returning a value.
 */
bind(skeleton: Skeleton, matrix?: Matrix4): void; }
/**
 * Object that selects detail levels by distance.
 */

export class LOD extends Object3D {
/**
 * Adds the supplied input to this LOD.
 * @param {Object3D} object - Input accepted by this operation.
 * @param {number} [distance] - Numeric input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
addLevel(object: Object3D, distance?: number): this;
/**
 * Returns the object for distance represented by this LOD.
 * @param {number} distance - Numeric input accepted by this operation.
 * @returns {Object3D | undefined} Returns the Object3D | undefined value produced by the member.
 */
getObjectForDistance(distance: number): Object3D | undefined;
/**
 * Updates the  state of this LOD.
 * @param {Camera} camera - Input accepted by this operation.
 * @returns {void} Completes without returning a value.
 */
update(camera: Camera): void; }
/**
 * Mesh rendered as a connected line strip.
 */

export class Line extends Mesh {
/**
 * Boolean option for the owning declaration.
 */

readonly isLine: true; }
/**
 * Mesh rendered as independent line segments.
 */

export class LineSegments extends Line {
/**
 * Boolean option for the owning declaration.
 */

readonly isLineSegments: true; }
/**
 * Mesh rendered as individual points.
 */

export class Points extends Mesh {
/**
 * Boolean option for the owning declaration.
 */

readonly isPoints: true; }
/**
 * Screen-facing renderable using a texture material.
 */

export class Sprite extends Mesh {
/**
 * Boolean option for the owning declaration.
 */

readonly isSprite: true;
/**
 * Value stored by the owning declaration.
 */

center: Vector2; }
/**
 * Monotonic timer for animation and simulation deltas.
 */

export class Clock {
/**
 * Numeric value stored by the owning declaration.
 */

elapsedTime: number;
/**
 * Boolean option for the owning declaration.
 */

running: boolean;
/**
 * Performs the operation declared by this signature.
 * @returns {void} Completes without returning a value.
 */
start(): void;
/**
 * Performs the operation declared by this signature.
 * @returns {void} Completes without returning a value.
 */
stop(): void;
/**
 * Returns the delta represented by this Clock.
 * @returns {number} Returns the numeric result in the unit documented by the member.
 */
getDelta(): number;
/**
 * Returns the elapsed time represented by this Clock.
 * @returns {number} Returns the numeric result in the unit documented by the member.
 */
getElapsedTime(): number; }

/**
 * Timed keyframes with interpolation data for one property.
 */

export class KeyframeTrack {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {string} name - Name used to identify this object in diagnostics.
 * @param {ArrayLike<number>} times - Numeric input accepted by this operation.
 * @param {ArrayLike<number>} values - Numeric input accepted by this operation.
 * @param {number} [interpolation] - Numeric input accepted by this operation.
 */
constructor(name: string, times: ArrayLike<number>, values: ArrayLike<number>, interpolation?: number);
/**
 * Name used to identify this object in diagnostics.
 */

name: string;
/**
 * Value stored by the owning declaration.
 */

times: Float32Array;
/**
 * Numeric value stored by the owning declaration.
 */

values: ArrayLike<number>;
/**
 * Returns the value at represented by this KeyframeTrack.
 * @param {number} time - Time value in the units specified by the owning declaration.
 * @returns {number[]} Returns the number[] value produced by the member.
 */
getValueAt(time: number): number[];
/**
 * Copies the supplied values into KeyframeTrack.
 * @returns {this} Returns this instance for method chaining.
 */
clone(): this; }
/**
 * Keyframe track containing scalar number values.
 */

export class NumberKeyframeTrack extends KeyframeTrack {}
/**
 * Provides vector keyframe track operations and state for the Casimir SDK.
 */

export class VectorKeyframeTrack extends KeyframeTrack {}
/**
 * Provides vector2 keyframe track operations and state for the Casimir SDK.
 */

export class Vector2KeyframeTrack extends KeyframeTrack {}
/**
 * Provides vector3 keyframe track operations and state for the Casimir SDK.
 */

export class Vector3KeyframeTrack extends KeyframeTrack {}
/**
 * Provides vector4 keyframe track operations and state for the Casimir SDK.
 */

export class Vector4KeyframeTrack extends KeyframeTrack {}
/**
 * Keyframe track containing normalized quaternion values.
 */

export class QuaternionKeyframeTrack extends KeyframeTrack {}
/**
 * Keyframe track containing boolean values.
 */

export class BooleanKeyframeTrack extends KeyframeTrack {}
/**
 * Keyframe track containing string values.
 */

export class StringKeyframeTrack extends KeyframeTrack {}
/**
 * Named collection of tracks with a shared duration.
 */

export class AnimationClip {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {string} [name] - Name used to identify this object in diagnostics.
 * @param {number} [duration] - Numeric input accepted by this operation.
 * @param {KeyframeTrack[]} [tracks] - Ordered tracks values consumed by this operation.
 */
constructor(name?: string, duration?: number, tracks?: KeyframeTrack[]);
/**
 * Name used to identify this object in diagnostics.
 */

name: string;
/**
 * Numeric value stored by the owning declaration.
 */

duration: number;
/**
 * Ordered values used by the owning declaration.
 */

tracks: KeyframeTrack[];
/**
 * Releases or resets resources owned by this type.
 * @returns {this} Returns this instance for method chaining.
 */
resetDuration(): this;
/**
 * Copies the supplied values into AnimationClip.
 * @returns {AnimationClip} Returns the AnimationClip value produced by the member.
 */
clone(): AnimationClip; }
/**
 * Playback state for one animation clip on a mixer.
 */

export class AnimationAction {
/**
 * Whether the feature is active.
 */

enabled: boolean;
/**
 * Boolean option for the owning declaration.
 */

paused: boolean;
/**
 * Time value in the units specified by the owning declaration.
 */

time: number;
/**
 * Boolean state for the owning declaration.
 */

loop: number;
/**
 * Numeric value stored by the owning declaration.
 */

weight: number;
/**
 * Numeric value stored by the owning declaration.
 */

timeScale: number;
/**
 * Performs the operation declared by this signature.
 * @returns {this} Returns this instance for method chaining.
 */
play(): this;
/**
 * Performs the operation declared by this signature.
 * @returns {this} Returns this instance for method chaining.
 */
stop(): this;
/**
 * Releases or resets resources owned by this type.
 * @returns {this} Returns this instance for method chaining.
 */
reset(): this;
/**
 * Performs the operation declared by this signature.
 * @returns {this} Returns this instance for method chaining.
 */
pause(): this;
/**
 * Sets the effective weight represented by this AnimationAction.
 * @param {number} weight - Numeric input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
setEffectiveWeight(weight: number): this;
/**
 * Sets the effective time scale represented by this AnimationAction.
 * @param {number} scale - Scale factors applied on each axis.
 * @returns {this} Returns this AnimationAction for method chaining.
 */
setEffectiveTimeScale(scale: number): this; }
/**
 * Schedules actions and advances animation time for a scene root.
 */

export class AnimationMixer extends EventDispatcher {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {Object3D} root - Input accepted by this operation.
 */
constructor(root: Object3D);
/**
 * Time value in the units specified by the owning declaration.
 */

time: number;
/**
 * Performs the operation declared by this signature.
 * @param {AnimationClip} clip - Input accepted by this operation.
 * @param {Object3D} [root] - Input accepted by this operation.
 * @param {number} [blendMode] - Numeric input accepted by this operation.
 * @returns {AnimationAction} Returns the AnimationAction value produced by the member.
 */
clipAction(clip: AnimationClip, root?: Object3D, blendMode?: number): AnimationAction;
/**
 * Updates the  state of this AnimationMixer.
 * @param {number} deltaSeconds - Elapsed time in seconds.
 * @returns {this} Returns this AnimationMixer for method chaining.
 */
update(deltaSeconds: number): this;
/**
 * Performs the operation declared by this signature.
 * @returns {this} Returns this instance for method chaining.
 */
stopAllAction(): this; }
/**
 * Coordinates completion callbacks and URL resolution for related loads.
 */

export class LoadingManager {
/**
 * Callback that handles on load for LoadingManager.
 */

onLoad?: () => void;
/**
 * Text associated with the owning declaration.
 */

onError?: (url: string) => void;
/**
 * Returns the url for LoadingManager.
 * @param {string} url - Text input accepted by this operation.
 * @returns {string} Returns the textual result produced by the operation.
 */
resolveURL(url: string): string; }
/**
 * Exported package constant.
 */

export const DefaultLoadingManager: LoadingManager;

/** Values retained by the shared loader cache. */
export type LoaderCacheEntry = ArrayBuffer | Texture | BufferGeometry | Material | Object3D | JsonObject;

/** Shared cache used by loader implementations. */
export interface LoaderCache {
  /** Whether cache writes are enabled. */
  enabled: boolean;
  /** Cached entries keyed by resolved URL. */
  files: Map<string, LoaderCacheEntry>;
  /** Stores a value when caching is enabled. */
  add(key: string, file: LoaderCacheEntry): void;
  /** Returns the cached value, or undefined when the key is absent. */
  get(key: string): LoaderCacheEntry | undefined;
  /** Removes one cached key. */
  remove(key: string): void;
  /** Removes every cached entry. */
  clear(): void;
}

/**
 * Exported package constant.
 */

export const Cache: LoaderCache;
/**
 * Base class for resource loaders.
 */

export class Loader {
/**
 * Value stored by the owning declaration.
 */

manager: LoadingManager;
/**
 * Text associated with the owning declaration.
 */

path: string;
/**
 * Loads and resolves the requested resource for Loader.
 * @param {string} url - Text input accepted by this operation.
 * @param {(event: ProgressEvent) => void} [onProgress] - Callback that handles on progress for this operation.
 * @returns {Promise<T>} Resolves with the T result.
 */
loadAsync<T = ArrayBuffer>(url: string, onProgress?: (event: ProgressEvent) => void): Promise<T>;
/**
 * Sets the path represented by this Loader.
 * @param {string} path - Text input accepted by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
setPath(path: string): this;
/**
 * Sets the cross origin represented by this Loader.
 * @param {string} value - Operand consumed by this operation.
 * @returns {this} Returns this Loader for method chaining.
 */
setCrossOrigin(value: string): this; }
/**
 * Loader for raw binary files.
 */

export class FileLoader extends Loader {
/**
 * Loads data into FileLoader.
 * @param {string} url - Text input accepted by this operation.
 * @param {(data: ArrayBuffer) => void} [onLoad] - Callback that handles on load for this operation.
 * @param {(event: ProgressEvent) => void} [onProgress] - Callback that handles on progress for this operation.
 * @param {(error: Error) => void} [onError] - Callback that handles on error for this operation.
 * @returns {void} Completes without returning a value.
 */
load(url: string, onLoad?: (data: ArrayBuffer) => void, onProgress?: (event: ProgressEvent) => void, onError?: (error: Error) => void): void; }
/**
 * Loader that decodes image files into ImageBitmap objects.
 */

export class ImageBitmapLoader extends Loader {
/**
 * Sets the options represented by this ImageBitmapLoader.
 * @param {ImageBitmapOptions} options - Options controlling this operation.
 * @returns {this} Returns this instance for method chaining.
 */
setOptions(options: ImageBitmapOptions): this; }
/**
 * Loader that assigns decoded images to a texture.
 */

export class TextureLoader extends Loader {
/**
 * Loads data into TextureLoader.
 * @param {string} url - Text input accepted by this operation.
 * @param {(texture: Texture) => void} [onLoad] - Callback that handles on load for this operation.
 * @param {(event: ProgressEvent) => void} [onProgress] - Callback that handles on progress for this operation.
 * @param {(error: Error) => void} [onError] - Callback that handles on error for this operation.
 * @returns {Texture} Returns the Texture value produced by the member.
 */
load(url: string, onLoad?: (texture: Texture) => void, onProgress?: (event: ProgressEvent) => void, onError?: (error: Error) => void): Texture; }
/**
 * Readonly constants exposed as LoaderUtils.
 */

export const LoaderUtils: Readonly<{ decodeText(array: ArrayBuffer | ArrayBufferView): string; extractUrlBase(url: string): string; resolveURL(url: string, path: string): string }>;

/**
 * Configuration values accepted by storage buffer.
 */

export interface StorageBufferOptions {
/**
 * Native Casimir GPU device that owns and executes the resource.
 */

device?: NativeGpuDevice;
/**
 * Distance between adjacent elements in the units defined by the owning declaration.
 */

stride?: number;
/**
 * Numeric value stored by the owning declaration.
 */

itemSize?: number;
/**
 * Number of represented items.
 */

count?: number;
/**
 * Bit mask of usage flags accepted by this resource.
 */

usage?: number;
/**
 * Boolean state for the owning declaration.
 */

bindless?: boolean;
/**
 * Human-readable label retained for diagnostics.
 */

label?: string }
/**
 * Typed storage buffer that can also be exposed as a rendered buffer attribute.
 */

export class StorageBuffer {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {number | ArrayBuffer | ArrayBufferView | number[]} dataOrByteLength - Numeric input accepted by this operation.
   * @param {StorageBufferOptions} [options] - Options controlling this operation.
   */
  constructor(dataOrByteLength: number | ArrayBuffer | ArrayBufferView | number[], options?: StorageBufferOptions);
  /**
   * Boolean option for the owning declaration.
   */

  readonly isStorageBuffer: true;
  /**
   * Native buffer GPU resource used by StorageBuffer.
   */

  readonly buffer: BufferResource | null;
  /**
   * The byte Length value in bytes for StorageBuffer.
   */

  readonly byteLength: number;
  /**
   * Distance between adjacent elements in the units defined by the owning declaration.
   */

  stride: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  itemSize: number;
  /**
   * Number of represented items.
   */

  count: number;
  /**
   * Zero-based srv index used by StorageBuffer.
   */

  readonly srvIndex: number;
  /**
   * Zero-based uav index used by StorageBuffer.
   */

  readonly uavIndex: number;
  /**
   * Performs the operation declared by this signature.
   * @param {NativeGpuDevice} [device] - Native Casimir GPU device that owns and executes the resource.
   * @returns {BufferResource} Returns the BufferResource value produced by the member.
   */
  ensure(device?: NativeGpuDevice): BufferResource;
  /**
   * Writes the supplied data and reports whether the update succeeded.
   * @param {ArrayBuffer | ArrayBufferView | number[]} data - Initial contents stored in the resource or object.
   * @param {number} [offsetBytes] - Byte offset from the start of the allocation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  write(data: ArrayBuffer | ArrayBufferView | number[], offsetBytes?: number): boolean;
  /**
   * Returns the back async for StorageBuffer.
   * @param {number} [offsetBytes] - Byte offset from the start of the allocation.
   * @param {number} [sizeBytes] - Allocation size in bytes.
   * @returns {Promise<Uint8Array>} Resolves with the Uint8Array result.
   */
  readbackAsync(offsetBytes?: number, sizeBytes?: number): Promise<Uint8Array>;
  /**
   * Performs the operation declared by this signature.
   * @param {number} [itemSize] - Numeric input accepted by this operation.
   * @param {number} [byteOffset] - Numeric input accepted by this operation.
   * @param {number} [byteStride] - Size or offset in bytes.
   * @returns {BufferAttribute} Returns the BufferAttribute value produced by the member.
   */
  asBufferAttribute(itemSize?: number, byteOffset?: number, byteStride?: number): BufferAttribute;
  /**
   * Releases native resources held by this StorageBuffer.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  dispose(): boolean;
}
/**
 * Configuration values accepted by hlslmaterial.
 */

export interface HLSLMaterialOptions {
  /**
   * Text associated with the owning declaration.
   */

  vertexSource?: string;
  /**
   * Text associated with the owning declaration.
   */

  fragmentSource?: string;
  /**
   * Text associated with the owning declaration.
   */

  pixelSource?: string;
  /**
   * Text associated with the owning declaration.
   */

  hlslSource?: string;
  /**
   * Text associated with the owning declaration.
   */

  vertexEntry?: string;
  /**
   * Text associated with the owning declaration.
   */

  fragmentEntry?: string;
  /**
   * Text associated with the owning declaration.
   */

  pixelEntry?: string;
  /**
   * Named uniform values keyed by reflected shader name.
   */

  uniforms?: UniformMap;
  /**
   * Preprocessor definitions applied when compiling shaders.
   */

  defines?: Record<string, string | number | boolean>;
  /**
   * Text associated with the owning declaration.
   */

  cbufferName?: string;
}
/**
 * Material compiled from HLSL vertex and pixel entry points with reflected uniform packing.
 */

export class HLSLMaterial extends Material {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {HLSLMaterialOptions} [options] - Options controlling this operation.
   */
  constructor(options?: HLSLMaterialOptions);
  /**
   * Boolean option for the owning declaration.
   */

  readonly isHLSLMaterial: true;
  /**
   * Text associated with the owning declaration.
   */

  vertexSource: string;
  /**
   * Text associated with the owning declaration.
   */

  fragmentSource: string;
  /**
   * Text associated with the owning declaration.
   */

  pixelSource: string;
  /**
   * Named uniform values keyed by reflected shader name.
   */

  uniforms: UniformMap;
  /**
   * Preprocessor definitions applied when compiling shaders.
   */

  defines: Record<string, string | number | boolean>;
  /**
   * Text associated with the owning declaration.
   */

  vertexEntry: string;
  /**
   * Text associated with the owning declaration.
   */

  fragmentEntry: string;
  /**
   * Text associated with the owning declaration.
   */

  pixelEntry: string;
  /**
   * Compiles the shader and pipeline resources required by HLSLMaterial.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {GpuResourceCache | null} [cache] - Native cache GPU resource used by this operation.
   * @returns {Promise<{ pipeline: PipelineResource; uniformBuffer: BufferResource | null; uniformBytes: Uint8Array; vertexReflection: ShaderReflection | null; fragmentReflection: ShaderReflection | null }>} Resolves with the { pipeline: PipelineResource; uniformBuffer: BufferResource | null; uniformBytes: Uint8Array; vertexReflection: ShaderReflection | null; fragmentReflection: ShaderReflection | null } result.
   */
  compile(device: NativeGpuDevice, cache?: GpuResourceCache | null): Promise<{ pipeline: PipelineResource; uniformBuffer: BufferResource | null; uniformBytes: Uint8Array; vertexReflection: ShaderReflection | null; fragmentReflection: ShaderReflection | null }>;
  /**
   * Sets the uniform represented by this HLSLMaterial.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @param {UniformValue} value - Operand consumed by this operation.
   * @returns {this} Returns this HLSLMaterial for method chaining.
   */
  setUniform(name: string, value: UniformValue): this;
  /**
   * Returns the uniform represented by this HLSLMaterial.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @returns {UniformValue | undefined} Returns the UniformValue | undefined value produced by the member.
   */
  getUniform(name: string): UniformValue | undefined;
}

/** Overrides used while recording one compute dispatch. */
export interface ComputePassOverrides {
  /** Thread-group counts in x, y, and z order. */
  workgroups?: ArrayLike<number>;
  /** Raw push constants for this dispatch. */
  pushConstants?: ArrayLike<number>;
  /** Constant values keyed by reflected shader name. */
  constants?: UniformMap;
  /** Select the asynchronous compute queue. */
  asyncCompute?: boolean;
}

/** Uniform data packed into a constant buffer for a compiled compute pass. */
export interface PackedComputeUniforms {
  /** Reflected constant buffer selected for the pass. */
  cbuffer: ShaderCBufferReflection | null;
  /** Packer retaining reflected offsets and alignment. */
  packer: import('@casimir-gpu/gpu').CBufferPacker | null;
  /** Packed constant bytes. */
  bytes: Uint8Array;
  /** Resolved values keyed by reflected variable name. */
  uniforms: Record<string, UniformValue>;
}

/** Native objects produced when a compute pass compiles. */
export interface CompiledComputePass {
  /** Device that owns the compiled resources. */
  device: NativeGpuDevice;
  /** Compiled shader module. */
  shader: ShaderResource;
  /** Native compute pipeline. */
  pipeline: PipelineResource;
  /** Reflected resources and constant buffers, when available. */
  reflection: ShaderReflection | null;
  /** Packed default constants, or null when the shader has no cbuffer. */
  packed: PackedComputeUniforms | null;
}

/**
 * Configuration values accepted by compute pass.
 */

export interface ComputePassOptions {
/**
 * Name used to identify this object in diagnostics.
 */

name?: string;
/**
 * Text associated with the owning declaration.
 */

hlslSource: string;
/**
 * Text associated with the owning declaration.
 */

entryPoint?: string;
/**
 * Named uniform values keyed by reflected shader name.
 */

uniforms?: UniformMap;
/**
 * Numeric value stored by the owning declaration.
 */

pushConstants?: ArrayLike<number>;
/**
 * Numeric value stored by the owning declaration.
 */

workgroups?: ArrayLike<number> | number;
/**
 * Boolean option for the owning declaration.
 */

asyncCompute?: boolean;
/**
 * Boolean state for the owning declaration.
 */

bindless?: boolean;
/**
 * Preprocessor definitions applied when compiling shaders.
 */

defines?: Record<string, string | number | boolean> }
/**
 * Reusable HLSL compute pass with uniforms, push constants, and direct or asynchronous dispatch.
 */

export class ComputePass {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {ComputePassOptions} options - Options controlling this operation.
   */
  constructor(options: ComputePassOptions);
  /**
   * Boolean option for the owning declaration.
   */

  readonly isComputePass: true;
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  workgroups: number[];
  /**
   * Boolean option for the owning declaration.
   */

  asyncCompute: boolean;
  /**
   * Compiles the shader and pipeline resources required by ComputePass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {GpuResourceCache | null} [cache] - Native cache GPU resource used by this operation.
   * @returns {Promise<CompiledComputePass>} Resolves with the CompiledComputePass result.
   */
  compile(device: NativeGpuDevice, cache?: GpuResourceCache | null): Promise<CompiledComputePass>;
  /**
   * Records the record command through ComputePass.
   * @param {T} encoder - Command encoder receiving the recorded commands.
   * @param {ComputePassOverrides} [overrides] - Input accepted by this operation.
   * @returns {T} Returns the T value produced by the member.
   */
  record<T extends BinaryCommandEncoder | CommandEncoderLike>(encoder: T, overrides?: ComputePassOverrides): T;
  /**
   * Records the dispatch command through ComputePass.
   * @param {NativeRenderer | BinaryCommandEncoder | CommandEncoderLike} rendererOrEncoder - Selected input accepted by this operation.
   * @param {ArrayLike<number>} [workgroups] - Numeric input accepted by this operation.
   * @param {ComputePassOverrides} [overrides] - Input accepted by this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  dispatch(rendererOrEncoder: NativeRenderer | BinaryCommandEncoder | CommandEncoderLike, workgroups?: ArrayLike<number>, overrides?: ComputePassOverrides): boolean;
  /**
   * Releases native resources held by this ComputePass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Related data structure.
 */

export interface CommandEncoderLike {
/**
 * Records the dispatch compute command through CommandEncoderLike.
 * @param {DispatchDescriptor} desc - Descriptor for the object or operation.
 * @returns {this} Returns this instance for method chaining.
 */
dispatchCompute(desc: DispatchDescriptor): this;
/**
 * Records the dispatch async compute command through CommandEncoderLike.
 * @param {DispatchDescriptor} desc - Descriptor for the object or operation.
 * @returns {this} Returns this instance for method chaining.
 */
dispatchAsyncCompute(desc: DispatchDescriptor): this }
/**
 * Type used for render pass callback values in the Casimir SDK.
 */

export type RenderPassCallback = (encoder: BinaryCommandEncoder | CommandEncoderLike, context: RenderGraphContext) => void;
/**
 * Related data structure.
 */

export interface RenderGraphPass {
  /**
   * Stable identifier.
   */

  id?: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  name?: string;
  /**
   * Boolean option for the owning declaration.
   */

  pass?: { record?: RenderPassCallback; execute?: RenderPassCallback; isComputePass?: boolean; asyncCompute?: boolean };
  /**
   * Value stored by the owning declaration.
   */

  callback?: RenderPassCallback;
  /**
   * Resources consumed by this operation.
   */

  inputs?: RenderGraphResourceReference[];
  /**
   * Resources produced by this operation.
   */

  outputs?: RenderGraphResourceReference[];
  /**
   * Operations that must complete before this one.
   */

  dependencies?: RenderGraphPassReference[];
  /**
   * Whether the feature is active.
   */

  enabled?: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  asyncCompute?: boolean;
  /**
   * Category selected for this item.
   */

  kind?: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  vrs?: { image?: TextureResource; baseRate?: string; combiner?: string | number };
}
/**
 * Related data structure.
 */

export interface RenderGraphContext extends PassRecordContext {
/**
 * Native Casimir GPU device that owns and executes the resource.
 */

device: NativeGpuDevice;
/**
 * Value stored by the owning declaration.
 */

graph: RenderGraph;
/**
 * Text associated with the owning declaration.
 */

passId: string;
/**
 * Text associated with the owning declaration.
 */

resources: Map<string, { resource: TextureResource }>;
}
/**
 * Related data structure.
 */

export interface RenderGraphPassInspection {
  /**
   * Stable identifier.
   */

  readonly id: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  readonly name: string;
  /**
   * Whether the feature is active.
   */

  readonly enabled: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  readonly executed: boolean;
  /**
   * Text associated with the owning declaration.
   */

  readonly skippedReason: string | null;
  /**
   * Text associated with the owning declaration.
   */

  readonly degradedReason: string | null;
  /**
   * Category selected for this item.
   */

  readonly kind: string;
  /**
   * Boolean option for the owning declaration.
   */

  readonly asyncCompute: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly fenceValue: number | null;
  /**
   * Resources consumed by this operation.
   */

  readonly inputs: readonly RenderGraphResourceReference[];
  /**
   * Resources produced by this operation.
   */

  readonly outputs: readonly RenderGraphResourceReference[];
  /**
   * Operations that must complete before this one.
   */

  readonly dependencies: readonly string[];
  /**
   * GPU time time in milliseconds.
   */

  readonly gpuTimeMs: number | null;
  /**
   * timing bound used by RenderGraphPassInspection.
   */

  readonly timing: RenderGraphTimingEntry | null;
}
/**
 * Related data structure.
 */

export interface RenderGraphTransientInspection {
  /**
   * Text associated with the owning declaration.
   */

  readonly key: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly handle: number;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  readonly width: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  readonly height: number;
  /**
   * Storage or pixel format of the resource.
   */

  readonly format: string;
  /**
   * Text associated with the owning declaration.
   */

  readonly firstPass: string | null;
  /**
   * Text associated with the owning declaration.
   */

  readonly lastPass: string | null;
}
/**
 * Related data structure.
 */

export interface RenderGraphInspection {
  /**
   * Name used to identify this object in diagnostics.
   */

  readonly name: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly frame: number;
  /**
   * timings bound used by RenderGraphInspection.
   */

  readonly timings: RenderGraphTiming;
  /**
   * Ordered values used by the owning declaration.
   */

  readonly passes: readonly RenderGraphPassInspection[];
  /**
   * Boolean option for the owning declaration.
   */

  readonly lastRecorded: readonly { id: string; name: string; kind: string; asyncCompute: boolean }[];
  /**
   * Ordered values used by the owning declaration.
   */

  readonly transients: readonly RenderGraphTransientInspection[];
}
/**
 * Result returned by this operation.
 */

export interface RenderGraphDiagnosticSnapshot {
  /**
   * Value stored by the owning declaration.
   */

  readonly schemaVersion: '2.0.0';
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly frame: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly renderSize: readonly [number, number];
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly displaySize: readonly [number, number];
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly renderScale: number;
  /**
   * Boolean option for the owning declaration.
   */

  readonly gBufferActive: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  readonly vrs: {
    readonly enabled: boolean;
    readonly baseRate: string | null;
    readonly combiner: string | null;
    readonly tileSize: number;
  };
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly descriptors: {
    readonly activeResourceCount: number;
    readonly maxSrvDescriptors: number;
    readonly maxUavDescriptors: number;
    readonly cachedTextures: number;
    readonly cachedGeometries: number;
  };
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly memory: Readonly<Record<string, number | null>>;
  /**
   * Boolean option for the owning declaration.
   */

  readonly vendor: {
    readonly dlssSrEvaluated: boolean;
    readonly dlssRrEvaluated: boolean;
    readonly fsr3Evaluated: boolean;
    readonly reflexMode: number;
  };
  /**
   * Ordered values used by the owning declaration.
   */

  readonly passes: readonly RenderGraphPassInspection[];
  /**
   * Ordered values used by the owning declaration.
   */

  readonly transients: readonly RenderGraphTransientInspection[];
  /**
   * Selected value carried by the owning declaration.
   */

  readonly lastError: Readonly<DeviceErrorRecord> | null;
}
/**
 * Ordered graph of render and compute passes with dependency and transient-resource management.
 */

export class RenderGraph {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {{ name?: string }} [options] - Options controlling this operation.
   */
  constructor(device: NativeGpuDevice, options?: { name?: string });
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device: NativeGpuDevice;
  /**
   * Numeric value stored by the owning declaration.
   */

  frame: number;
  /**
   * Adds the supplied input to this RenderGraph.
   * @param {RenderGraphPass | RenderPassCallback} pass - Selected input accepted by this operation.
   * @returns {string} Returns the textual result produced by the operation.
   */
  addPass(pass: RenderGraphPass | RenderPassCallback): string;
  /**
   * Adds the supplied input to this RenderGraph.
   * @param {string | RenderGraphPass} reference - Text input accepted by this operation.
   * @param {RenderGraphPass | RenderPassCallback} pass - Selected input accepted by this operation.
   * @returns {string} Returns the textual result produced by the operation.
   */
  insertPassBefore(reference: string | RenderGraphPass, pass: RenderGraphPass | RenderPassCallback): string;
  /**
   * Removes the identified item from this RenderGraph.
   * @param {string | RenderGraphPass} reference - Text input accepted by this operation.
   * @returns {RenderGraphPass} Returns the RenderGraphPass value produced by the member.
   */
  removePass(reference: string | RenderGraphPass): RenderGraphPass;
  /**
   * Sets the pass enabled represented by this RenderGraph.
   * @param {string | RenderGraphPass} reference - Text input accepted by this operation.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this instance for method chaining.
   */
  setPassEnabled(reference: string | RenderGraphPass, enabled: boolean): this;
  /**
   * Sets the shading rate represented by this RenderGraph.
   * @param {string | RenderGraphPass} reference - Text input accepted by this operation.
   * @param {{ image: TextureResource; baseRate?: string; combiner?: string | number }} options - Options controlling this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setShadingRate(reference: string | RenderGraphPass, options: { image: TextureResource; baseRate?: string; combiner?: string | number }): this;
  /**
   * Releases or resets resources owned by this type.
   * @param {string | RenderGraphPass} reference - Text input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  clearShadingRate(reference: string | RenderGraphPass): this;
  /**
   * Sets the pass dependencies represented by this RenderGraph.
   * @param {RenderGraphPassReference} reference - Input accepted by this operation.
   * @param {readonly RenderGraphPassReference[]} dependencies - Operations that must complete before this one. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setPassDependencies(reference: RenderGraphPassReference, dependencies: readonly RenderGraphPassReference[]): this;
  /**
   * Releases or resets resources owned by this type.
   * @returns {this} Returns this instance for method chaining.
   */
  clearPasses(): this;
  /**
   * Records the record command through RenderGraph.
   * @param {T} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Input accepted by this operation.
   * @returns {T} Returns the T value produced by the member.
   */
  record<T extends BinaryCommandEncoder | CommandEncoderLike>(encoder: T, context?: PassRecordContext): T;
  /**
   * Performs the operation declared by this signature.
   * @returns {RenderGraphInspection} Returns the RenderGraphInspection value produced by the member.
   */
  inspect(): RenderGraphInspection;
  /**
   * Releases native resources held by this RenderGraph.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Cache of uploaded geometry, textures, pipelines, and descriptor indices for one device.
 */

export class GpuResourceCache {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   */
  constructor(device: NativeGpuDevice);
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device: NativeGpuDevice;
  /**
   * Numeric value stored by the owning declaration.
   */

  info: { geometries: number; textures: number; buffers: number; pipelines: number };
  /**
   * Returns the geometry represented by this GpuResourceCache.
   * @param {BufferGeometry | Mesh} owner - Selected input accepted by this operation.
   * @returns {GeometryCacheRecord} Returns the GeometryCacheRecord value produced by the member.
   */
  getGeometry(owner: BufferGeometry | Mesh): GeometryCacheRecord;
  /**
   * Performs the operation declared by this signature.
   * @param {Texture} texture - Input accepted by this operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  ensureTexture(texture: Texture): TextureResource;
  /**
   * Returns the descriptor index represented by this GpuResourceCache.
   * @param {BufferResource | TextureResource} resource - Native GPU resource.
   * @param {'srv' | 'uav'} [view] - Selected input accepted by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  getDescriptorIndex(resource: BufferResource | TextureResource, view?: 'srv' | 'uav'): number;
  /**
   * Returns the pipeline represented by this GpuResourceCache.
   * @param {string} key - Text input accepted by this operation.
   * @returns {PipelineResource | null} Returns the PipelineResource value, or null when unavailable.
   */
  getPipeline(key: string): PipelineResource | null;
  /**
   * Sets the pipeline represented by this GpuResourceCache.
   * @param {string} key - Text input accepted by this operation.
   * @param {PipelineResource} pipeline - Native pipeline GPU resource used by this operation.
   * @returns {PipelineResource} Returns the PipelineResource value produced by the member.
   */
  setPipeline(key: string, pipeline: PipelineResource): PipelineResource;
  /**
   * Releases native resources held by this GpuResourceCache.
   * @param {BufferGeometry | Mesh} owner - Selected input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  releaseGeometry(owner: BufferGeometry | Mesh): void;
  /**
   * Releases native resources held by this GpuResourceCache.
   * @param {Texture} texture - Input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  releaseTexture(texture: Texture): void;
  /**
   * Releases native resources held by this GpuResourceCache.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Compiler and cache for built-in basic, PBR, and transparent pipelines.
 */

export class BuiltinPipelines {
/**
 * Initializes a new instance with the supplied configuration.
 * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
 * @param {GpuResourceCache} cache - Native cache GPU resource used by this operation.
 */
constructor(device: NativeGpuDevice, cache: GpuResourceCache);
/**
 * Compiles the shader and pipeline resources required by BuiltinPipelines.
 * @returns {Promise<CompiledBuiltinPipelines>} Resolves with the CompiledBuiltinPipelines result.
 */
  compile(): Promise<CompiledBuiltinPipelines>;
/**
 * Returns the y for BuiltinPipelines.
 * @returns {CompiledBuiltinPipelines | null} Returns the CompiledBuiltinPipelines value, or null when unavailable.
 */
  ready(): CompiledBuiltinPipelines | null;
/**
 * Performs the operation declared by this signature.
 * @param {UniformMap} values - Input accepted by this operation.
 * @param {ShaderReflection} [reflection] - Input accepted by this operation.
 * @returns {Uint8Array} Returns the Uint8Array value produced by the member.
 */
  pack(values: UniformMap, reflection?: ShaderReflection): Uint8Array;
/**
 * Releases native resources held by this BuiltinPipelines.
 * @returns {void} Completes without returning a value.
 */
dispose(): void }
/**
 * Configuration values accepted by native renderer.
 */

export interface NativeRendererOptions {
  /**
   * Boolean option for the owning declaration.
   */

  canvas?: HTMLCanvasElement | OffscreenCanvas | null;
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device?: NativeGpuDevice;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width?: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  pixelRatio?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  clearColor?: number | string | Color;
  /**
   * Numeric value stored by the owning declaration.
   */

  clearAlpha?: number;
  /**
   * Selected value carried by the owning declaration.
   */

  compositeMode?: 'replace' | 'alpha' | 'additive' | 'multiply';
}
/**
 * Three-compatible renderer that records scenes into an explicit native render graph.
 */

export class NativeRenderer {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {NativeRendererOptions} [options] - Options controlling this operation.
   */
  constructor(options?: NativeRendererOptions);
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  readonly device: NativeGpuDevice;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly backend: 'd3d12' | 'vulkan' | 'metal' | 'unsupported';
  /**
   * Boolean option for the owning declaration.
   */

  readonly isNative: boolean;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly domElement: HTMLCanvasElement | OffscreenCanvas | null;
  /**
   * Value stored by the owning declaration.
   */

  readonly renderGraph: RenderGraph;
  /**
   * Value stored by the owning declaration.
   */

  readonly accelerationStructures: AccelerationStructureManager;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly gBufferPipeline: NativeGBufferPipeline | null;
  /**
   * Selected value carried by the owning declaration.
   */

  gBuffer: GBufferTargets | null;
  /**
   * Boolean option for the owning declaration.
   */

  gBufferEnabled: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly info: { render: { frame: number; calls: number; triangles: number }; memory: { geometries: number; textures: number; buffers: number } };
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  pixelRatio: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  renderScale: number;
  /**
   * Returns the y for NativeRenderer.
   * @param {Scene} [scene] - Input accepted by this operation.
   * @returns {Promise<boolean>} Resolves with the boolean result.
   */
  ready(scene?: Scene): Promise<boolean>;
  /**
   * Sets the size represented by this NativeRenderer.
   * @param {number} width - Width in the coordinate space used by the owning declaration.
   * @param {number} height - Height in the coordinate space used by the owning declaration.
   * @param {boolean} [updateStyle] - Whether update style is enabled for this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setSize(width: number, height: number, updateStyle?: boolean): this;
  /**
   * Sets the pixel ratio represented by this NativeRenderer.
   * @param {number} pixelRatio - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setPixelRatio(pixelRatio: number): this;
  /**
   * Sets the render scale represented by this NativeRenderer.
   * @param {number} scale - Scale factors applied on each axis.
   * @returns {this} Returns this NativeRenderer for method chaining.
   */
  setRenderScale(scale: number): this;
  /**
   * Sets the shading rate represented by this NativeRenderer.
   * @param {{ image: TextureResource; baseRate?: string; combiner?: string | number }} options - Options controlling this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setShadingRate(options: { image: TextureResource; baseRate?: string; combiner?: string | number }): this;
  /**
   * Releases or resets resources owned by this type.
   * @returns {this} Returns this instance for method chaining.
   */
  clearShadingRate(): this;
  /**
   * Sets the viewport represented by this NativeRenderer.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} width - Width in the coordinate space used by the owning declaration.
   * @param {number} height - Height in the coordinate space used by the owning declaration.
   * @returns {this} Returns this instance for method chaining.
   */
  setViewport(x: number, y: number, width: number, height: number): this;
  /**
   * Sets the scissor represented by this NativeRenderer.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} width - Width in the coordinate space used by the owning declaration.
   * @param {number} height - Height in the coordinate space used by the owning declaration.
   * @returns {this} Returns this instance for method chaining.
   */
  setScissor(x: number, y: number, width: number, height: number): this;
  /**
   * Sets the clear color represented by this NativeRenderer.
   * @param {number | string | Color} color - Color value used for rendering. supplied to this operation.
   * @param {number} [alpha] - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setClearColor(color: number | string | Color, alpha?: number): this;
  /**
   * Performs the operation declared by this signature.
   * @param {Scene} scene - Input accepted by this operation.
   * @param {Camera} camera - Input accepted by this operation.
   * @param {number} [deltaSeconds] - Elapsed time in seconds.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  render(scene: Scene, camera: Camera, deltaSeconds?: number): boolean;
  /**
   * Returns the record target represented by this NativeRenderer.
   * @returns {TextureResource | null} Returns the TextureResource value, or null when unavailable.
   */
  getRecordTarget(): TextureResource | null;
  /**
   * Performs the operation declared by this signature.
   * @returns {RenderGraphDiagnosticSnapshot} Returns the RenderGraphDiagnosticSnapshot value produced by the member.
   */
  inspectRenderGraph(): RenderGraphDiagnosticSnapshot;
  /**
   * Sets the jitter represented by this NativeRenderer.
   * @param {number} [x] - X component of the value represented by this operation. supplied to this operation.
   * @param {number} [y] - Y component of the value represented by this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setJitter(x?: number, y?: number): this;
  /**
   * Releases or resets resources owned by this type.
   * @returns {this} Returns this instance for method chaining.
   */
  clearJitter(): this;
  /**
   * Updates the ray tracing scene state of this NativeRenderer.
   * @param {Scene} scene - Input accepted by this operation.
   * @param {{ encoder?: BinaryCommandEncoder }} [options] - Options controlling this operation.
   * @returns {AccelerationSceneRecord | null} Returns the AccelerationSceneRecord value, or null when unavailable.
   */
  updateRayTracingScene(scene: Scene, options?: { encoder?: BinaryCommandEncoder }): AccelerationSceneRecord | null;
  /**
   * Sets the animation loop represented by this NativeRenderer.
   * @param {((time: number, frame: null) => void) | null} callback - Numeric input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  setAnimationLoop(callback: ((time: number, frame: null) => void) | null): void;
  /**
   * Releases native resources held by this NativeRenderer.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}

/**
 * Configuration values accepted by meshlet asset.
 */

export interface MeshletAssetOptions {
  /**
   * max vertices bound used by MeshletAssetOptions.
   */

  maxVertices?: number;
  /**
   * max triangles bound used by MeshletAssetOptions.
   */

  maxTriangles?: number;
  /**
   * Boolean option for the owning declaration.
   */

  allowUpdate?: boolean;
}
/**
 * Related data structure.
 */

export interface PackedMeshletBuffers {
  /**
   * Value stored by the owning declaration.
   */

  vertexData?: Float32Array;
  /**
   * Value stored by the owning declaration.
   */

  vertexIndices?: Uint32Array;
  /**
   * Value stored by the owning declaration.
   */

  triangles?: Uint32Array;
  /**
   * Value stored by the owning declaration.
   */

  triangleIndices?: Uint32Array;
  /**
   * Value stored by the owning declaration.
   */

  meshlets?: Uint8Array;
  /**
   * Native GPU buffers GPU resource used by PackedMeshletBuffers.
   */

  gpuBuffers?: Partial<Record<'vertexData' | 'vertexIndices' | 'triangles' | 'triangleIndices' | 'meshlets', BufferResource>>;
  /**
   * Number of vertex values represented by PackedMeshletBuffers.
   */

  vertexCount?: number;
  /**
   * Number of triangle values represented by PackedMeshletBuffers.
   */

  triangleCount?: number;
  /**
   * Number of meshlet values represented by PackedMeshletBuffers.
   */

  meshletCount?: number;
}
/**
 * CPU meshlet partition and native GPU buffers for mesh-shader rendering or ray tracing.
 */

export class MeshletAsset {
  /**
   * Creates a MeshletAsset with default values.
   */
  private constructor();
  /**
   * Boolean option for the owning declaration.
   */

  readonly isMeshletAsset: true;
  /**
   * Number of vertex values represented by MeshletAsset.
   */

  vertexCount: number;
  /**
   * Number of triangle values represented by MeshletAsset.
   */

  triangleCount: number;
  /**
   * Number of meshlet values represented by MeshletAsset.
   */

  meshletCount: number;
  /**
   * Selected value carried by the owning declaration.
   */

  vertexData: Float32Array | null;
  /**
   * Selected value carried by the owning declaration.
   */

  vertexIndices: Uint32Array | null;
  /**
   * Selected value carried by the owning declaration.
   */

  triangles: Uint32Array | null;
  /**
   * Selected value carried by the owning declaration.
   */

  triangleIndices: Uint32Array | null;
  /**
   * Selected value carried by the owning declaration.
   */

  meshlets: Uint8Array | null;
  /**
   * Native GPU buffers GPU resource used by MeshletAsset.
   */

  gpuBuffers: Partial<Record<'vertexData' | 'vertexIndices' | 'triangles' | 'triangleIndices' | 'meshlets', BufferResource>>;
  /**
   * Numeric value stored by the owning declaration.
   */

  srvIndices: Partial<Record<'vertexData' | 'vertexIndices' | 'triangles' | 'triangleIndices' | 'meshlets', number>>;
  /**
   * Performs the operation declared by this signature.
   * @param {BufferGeometry} geometry - Input accepted by this operation.
   * @param {MeshletAssetOptions} [options] - Options controlling this operation.
   * @returns {MeshletAsset} Returns the MeshletAsset value produced by the member.
   */
  static fromGeometry(geometry: BufferGeometry, options?: MeshletAssetOptions): MeshletAsset;
  /**
   * Performs the operation declared by this signature.
   * @param {PackedMeshletBuffers} packed - Input accepted by this operation.
   * @returns {MeshletAsset} Returns the MeshletAsset value produced by the member.
   */
  static fromPacked(packed: PackedMeshletBuffers): MeshletAsset;
  /**
   * Performs the operation declared by this signature.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {this} Returns this instance for method chaining.
   */
  upload(device: NativeGpuDevice): this;
  /**
   * Releases native resources held by this MeshletAsset.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Renderable meshlet cluster object using mesh-shader execution on compatible hardware.
 */

export class MeshletMesh extends Object3D {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {MeshletAsset} asset - Input accepted by this operation.
   * @param {MeshBasicMaterial | MeshStandardMaterial | HLSLMaterial} [material] - Material assigned to the renderable object. supplied to this operation.
   * @param {{ frustumCulled?: boolean; coneCulling?: boolean; statistics?: boolean; indirectArgsBuffer?: BufferResource | null; indirectCountBuffer?: BufferResource | null; indirectMaxCommandCount?: number; }} [options] - Options controlling this operation.
   */
  constructor(asset: MeshletAsset, material?: MeshBasicMaterial | MeshStandardMaterial | HLSLMaterial, options?: {
    frustumCulled?: boolean; coneCulling?: boolean; statistics?: boolean;
    indirectArgsBuffer?: BufferResource | null; indirectCountBuffer?: BufferResource | null;
    indirectMaxCommandCount?: number;
  });
  /**
   * Boolean option for the owning declaration.
   */

  readonly isMeshletMesh: true;
  /**
   * Value stored by the owning declaration.
   */

  asset: MeshletAsset;
  /**
   * Material assigned to the renderable object.
   */

  material: MeshBasicMaterial | MeshStandardMaterial | HLSLMaterial;
  /**
   * Boolean option for the owning declaration.
   */

  frustumCulled: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  coneCulling: boolean;
  /**
   * Native indirect args buffer GPU resource used by MeshletMesh.
   */

  indirectArgsBuffer: BufferResource | null;
  /**
   * Compiles the shader and pipeline resources required by MeshletMesh.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} [renderer] - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Resolves with the this result.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<this>;
  /**
   * Returns the statistics async for MeshletMesh.
   * @param {NativeGpuDevice} [device] - Native Casimir GPU device that owns and executes the resource.
   * @returns {Promise<{ surviving: number; total: number }>} Resolves with the { surviving: number; total: number } result.
   */
  readStatisticsAsync(device?: NativeGpuDevice): Promise<{ surviving: number; total: number }>;
  /**
   * Releases or resets resources owned by this type.
   * @param {NativeGpuDevice} [device] - Native Casimir GPU device that owns and executes the resource.
   * @returns {this} Returns this instance for method chaining.
   */
  resetStatistics(device?: NativeGpuDevice): this;
  /**
   * Performs the operation declared by this signature.
   * @param {Vector3} origin - Input accepted by this operation.
   * @param {Vector3} direction - Input accepted by this operation.
   * @param {number} [near] - Numeric input accepted by this operation.
   * @param {number} [far] - Numeric input accepted by this operation.
   * @returns {{ distance: number; point: Vector3; faceIndex: number; barycentrics: number[]; } | null} Returns the { distance: number; point: Vector3; faceIndex: number; barycentrics: number[]; } value, or null when unavailable.
   */
  castRay(origin: Vector3, direction: Vector3, near?: number, far?: number): {
    distance: number; point: Vector3; faceIndex: number; barycentrics: number[];
  } | null;
  /**
   * Releases native resources held by this MeshletMesh.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Result returned by this operation.
 */

export interface AccelerationSceneRecord {
  /**
   * Selected value carried by the owning declaration.
   */

  tlas: TlasResource | null;
  /**
   * Zero-based srv index used by AccelerationSceneRecord.
   */

  srvIndex: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  mapping: Map<number, { object: Mesh | MeshletMesh; instanceIndex: number; blas: BufferResource }>;
}
/**
 * Manages DXR 1.1 bottom-level geometry and top-level scene acceleration structures.
 */

export class AccelerationStructureManager {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {GpuResourceCache} cache - Native cache GPU resource used by this operation.
   */
  constructor(device: NativeGpuDevice, cache: GpuResourceCache);
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly stats: {
    createBLAS: number; updateBLAS: number; createTLAS: number; updateTLAS: number;
    blasResources: number; tlasResources: number;
  };
  /**
   * Performs the operation declared by this signature.
   * @param {Scene} scene - Input accepted by this operation.
   * @param {BinaryCommandEncoder | { encoder?: BinaryCommandEncoder }} [options] - Options controlling this operation.
   * @returns {AccelerationSceneRecord | null} Returns the AccelerationSceneRecord value, or null when unavailable.
   */
  ensure(scene: Scene, options?: BinaryCommandEncoder | { encoder?: BinaryCommandEncoder }): AccelerationSceneRecord | null;
  /**
   * Returns the instance for AccelerationStructureManager.
   * @param {Scene} scene - Input accepted by this operation.
   * @param {number} instanceId - Numeric input accepted by this operation.
   * @returns {{ object: Mesh | MeshletMesh; instanceIndex: number } | null} Returns the { object: Mesh | MeshletMesh; instanceIndex: number } value, or null when unavailable.
   */
  resolveInstance(scene: Scene, instanceId: number): { object: Mesh | MeshletMesh; instanceIndex: number } | null;
  /**
   * Returns the current value from AccelerationStructureManager.
   * @param {Scene} scene - Input accepted by this operation.
   * @returns {AccelerationSceneRecord | null} Returns the AccelerationSceneRecord value, or null when unavailable.
   */
  get(scene: Scene): AccelerationSceneRecord | null;
  /**
   * Releases native resources held by this AccelerationStructureManager.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Configuration values accepted by ray tracing pass.
 */

export interface RayTracingPassOptions {
  /**
   * Stable identifier.
   */

  id?: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  name?: string;
  /**
   * Mode selected for this operation.
   */

  mode?: 'rtpso' | 'rayquery';
  /**
   * Boolean option for the owning declaration.
   */

  asyncCompute?: boolean;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width?: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height?: number;
  /**
   * Text associated with the owning declaration.
   */

  hlslSource?: string;
  /**
   * Text associated with the owning declaration.
   */

  rayGenEntry?: string;
  /**
   * Text associated with the owning declaration.
   */

  missEntry?: string;
  /**
   * Text associated with the owning declaration.
   */

  closestHitEntry?: string;
  /**
   * Text associated with the owning declaration.
   */

  entryPoint?: string;
  /**
   * Output resource or value.
   */

  output?: Texture | StorageBuffer | TextureResource | BufferResource | null;
  /**
   * Numeric value stored by the owning declaration.
   */

  constants?: number[] | null;
}
/**
 * DXR 1.1 ray-tracing pass using ray-tracing pipeline state objects or inline RayQuery.
 */

export class RayTracingPass {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {RayTracingPassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: RayTracingPassOptions);
  /**
   * Boolean option for the owning declaration.
   */

  readonly isRayTracingPass: true;
  /**
   * Stable identifier.
   */

  readonly id: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  readonly name: string;
  /**
   * Mode selected for this operation.
   */

  readonly mode: 'rtpso' | 'rayquery';
  /**
   * Boolean option for the owning declaration.
   */

  readonly asyncCompute: boolean;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  readonly width: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  readonly height: number;
  /**
   * Output resource or value.
   */

  output: Texture | TextureResource | null;
  /**
   * Compiles the shader and pipeline resources required by RayTracingPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer | GpuResourceCache} [renderer] - Casimir renderer associated with the operation.
   * @returns {Promise<CompiledRayTracingPass>} Resolves with the CompiledRayTracingPass result.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer | GpuResourceCache): Promise<CompiledRayTracingPass>;
  /**
   * Records the record command through RayTracingPass.
   * @param {BinaryCommandEncoder | CommandEncoderLike} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  record(encoder: BinaryCommandEncoder | CommandEncoderLike, context?: PassRecordContext): this;
  /**
   * Releases native resources held by this RayTracingPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Displays a ray-tracing pass output in an inset viewport of a frame target.
 */

export class RayTracingBlitPass {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {RayTracingPass} tracingPass - Input accepted by this operation.
   * @param {TextureResource} frameTarget - Native frame target GPU resource used by this operation.
   * @param {{ id?: string; name?: string; targetWidth?: number; targetHeight?: number; margin?: number; }} [options] - Options controlling this operation.
   */
  constructor(tracingPass: RayTracingPass, frameTarget: TextureResource, options?: {
    id?: string; name?: string; targetWidth?: number; targetHeight?: number; margin?: number;
  });
  /**
   * Boolean option for the owning declaration.
   */

  readonly isRayTracingBlitPass: true;
  /**
   * Stable identifier.
   */

  readonly id: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  readonly name: string;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  readonly width: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  readonly height: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly margin: number;
  /**
   * Compiles the shader and pipeline resources required by RayTracingBlitPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {Promise<CompiledRayTracingBlit>} Resolves with the CompiledRayTracingBlit result.
   */
  compile(device: NativeGpuDevice): Promise<CompiledRayTracingBlit>;
  /**
   * Records the record command through RayTracingBlitPass.
   * @param {BinaryCommandEncoder | CommandEncoderLike} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  record(encoder: BinaryCommandEncoder | CommandEncoderLike, context?: PassRecordContext): this;
  /**
   * Releases native resources held by this RayTracingBlitPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Related data structure.
 */

export interface GpuRayHit {
  /**
   * Numeric value stored by the owning declaration.
   */

  distance: number;
  /**
   * Value stored by the owning declaration.
   */

  point: Vector3;
  /**
   * Selected value carried by the owning declaration.
   */

  object: Mesh | MeshletMesh;
  /**
   * Numeric value stored by the owning declaration.
   */

  instanceId: number;
  /**
   * Zero-based face index used by GpuRayHit.
   */

  faceIndex: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  barycentrics: number[];
  /**
   * Zero-based ray index used by GpuRayHit.
   */

  rayIndex: number;
}
/**
 * GPU ray-query tool for scene picking, using hardware DXR 1.1 RayQuery support.
 */

export class GpuRaycaster {
  /**
   * Creates a GpuRaycaster with default values.
   */
  constructor();
  /**
   * Boolean option for the owning declaration.
   */

  readonly isGpuRaycaster: true;
  /**
   * Value stored by the owning declaration.
   */

  origin: Vector3;
  /**
   * Value stored by the owning declaration.
   */

  direction: Vector3;
  /**
   * Numeric value stored by the owning declaration.
   */

  near: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  far: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  layers: { mask: number };
  /**
   * Bit mask controlling which instances participate.
   */

  mask: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  lastGpuHits: Array<{
    hit: number; instanceId: number; primitiveIndex: number; distance: number;
    barycentrics: [number, number];
  }>;
  /**
   * Sets the value represented by GpuRaycaster.
   * @param {Vector3} origin - Input accepted by this operation.
   * @param {Vector3} direction - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(origin: Vector3, direction: Vector3): this;
  /**
   * Sets the from camera represented by this GpuRaycaster.
   * @param {{ x: number; y: number }} ndc - Normalized device coordinates in x and y order.
   * @param {Camera} camera - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromCamera(ndc: { x: number; y: number }, camera: Camera): this;
  /**
   * Computes intersect scene async results for GpuRaycaster.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @param {Scene} scene - Input accepted by this operation.
   * @returns {Promise<GpuRayHit | null>} Resolves with the GpuRayHit | null result.
   */
  intersectSceneAsync(renderer: NativeRenderer, scene: Scene): Promise<GpuRayHit | null>;
  /**
   * Computes intersect rays async results for GpuRaycaster.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @param {Scene} scene - Input accepted by this operation.
   * @param {{ origin: Vector3; direction: Vector3; near?: number; far?: number; }[]} rays - Ray descriptions with world-space origins, directions, and optional distance limits.
   * @returns {Promise<GpuRayHit[]>} Resolves with the GpuRayHit[] result.
   */
  intersectRaysAsync(renderer: NativeRenderer, scene: Scene, rays: {
    origin: Vector3; direction: Vector3; near?: number; far?: number;
  }[]): Promise<GpuRayHit[]>;
  /**
   * Releases native resources held by this GpuRaycaster.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
