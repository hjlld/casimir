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
 * Constant value exported as REVISION.
 */

export const REVISION: string;
/**
 * Constant value exported as FrontSide.
 */

export const FrontSide: 0, BackSide: 1, DoubleSide: 2;
/**
 * Constant value exported as NoBlending.
 */

export const NoBlending: 0, NormalBlending: 1, AdditiveBlending: 2, SubtractBlending: 3, MultiplyBlending: 4;
/**
 * Constant value exported as CullFaceNone.
 */

export const CullFaceNone: 0, CullFaceBack: 1, CullFaceFront: 2, CullFaceFrontBack: 3;
/**
 * Constant value exported as NeverDepth.
 */

export const NeverDepth: 0, AlwaysDepth: 1, LessDepth: 2, LessEqualDepth: 3, EqualDepth: 4,
  GreaterEqualDepth: 5, GreaterDepth: 6, NotEqualDepth: 7;
/**
 * Constant value exported as RepeatWrapping.
 */

export const RepeatWrapping: 1000, ClampToEdgeWrapping: 1001, MirroredRepeatWrapping: 1002;
/**
 * Constant value exported as NearestFilter.
 */

export const NearestFilter: 1003, NearestMipmapNearestFilter: 1004, NearestMipmapLinearFilter: 1005,
  LinearFilter: 1006, LinearMipmapNearestFilter: 1007, LinearMipmapLinearFilter: 1008;
/**
 * Constant value exported as UnsignedByteType.
 */

export const UnsignedByteType: 1009, ByteType: 1010, ShortType: 1011, UnsignedShortType: 1012,
  IntType: 1013, UnsignedIntType: 1014, FloatType: 1015, HalfFloatType: 1016;
/**
 * Constant value exported as RGBAFormat.
 */

export const RGBAFormat: 1023, RGBFormat: 1022, AlphaFormat: 1021, RedFormat: 1028,
  RGFormat: 1030, DepthFormat: 1026, DepthStencilFormat: 1027;
/**
 * Constant value exported as NoColorSpace.
 */

export const NoColorSpace: '', SRGBColorSpace: 'srgb', LinearSRGBColorSpace: 'srgb-linear';
/**
 * Constant value exported as NoToneMapping.
 */

export const NoToneMapping: 0, LinearToneMapping: 1, ReinhardToneMapping: 2, CineonToneMapping: 3,
  ACESFilmicToneMapping: 4, AgXToneMapping: 6, NeutralToneMapping: 7;
/**
 * Constant value exported as LoopOnce.
 */

export const LoopOnce: 2200, LoopRepeat: 2201, LoopPingPong: 2202;
/**
 * Constant value exported as StaticDrawUsage.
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
   * Creates a Vector2; supplied values configure x, y.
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
   * Controls whether Vector2 uses vector2.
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
   * @param {Vector2} v - Structured v value retained by this operation.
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
   * @param {Vector2} v - Structured v value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  add(v: Vector2): this;
  /**
   * Subtracts the supplied value from Vector2.
   * @param {Vector2} v - Structured v value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  sub(v: Vector2): this;
  /**
   * Multiplies each component of Vector2 by the supplied scalar.
   * @param {number} s - Numeric s parameter retained by this operation.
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
   * @param {Vector2} v - Structured v value retained by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  dot(v: Vector2): number;
  /**
   * Returns the distance from Vector2 to the supplied point.
   * @param {Vector2} v - Structured v value retained by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  distanceTo(v: Vector2): number;
  /**
   * Copies the components of Vector2 into an array.
   * @param {number[]} [a] - Numeric a parameter retained by this operation.
   * @param {number} [o] - Numeric o parameter retained by this operation.
   * @returns {number[]} Returns the number[] value produced by the member.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * A three-dimensional vector with Euclidean geometry operations.
 */

export class Vector3 {
  /**
   * Creates a Vector3; supplied values configure x, y, z.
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
   * Controls whether Vector3 uses vector3.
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
   * @param {number} s - Numeric s parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setScalar(s: number): this;
  /**
   * Copies the supplied values into Vector3.
   * @param {Vector3} v - Structured v value retained by this operation.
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
   * @param {Vector3} v - Structured v value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  add(v: Vector3): this;
  /**
   * Subtracts the supplied value from Vector3.
   * @param {Vector3} v - Structured v value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  sub(v: Vector3): this;
  /**
   * Multiplies each component of Vector3 by the supplied scalar.
   * @param {number} s - Numeric s parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  multiplyScalar(s: number): this;
  /**
   * Returns the dot product of Vector3 and the supplied operand.
   * @param {Vector3} v - Structured v value retained by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  dot(v: Vector3): number;
  /**
   * Replaces Vector3 with the cross product of its components and the supplied vector.
   * @param {Vector3} v - Structured v value retained by this operation.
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
   * @param {Vector3} v - Structured v value retained by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  distanceTo(v: Vector3): number;
  /**
   * Applies matrix4 to the values held by Vector3.
   * @param {Matrix4} m - Structured m value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  applyMatrix4(m: Matrix4): this;
  /**
   * Applies quaternion to the values held by Vector3.
   * @param {Quaternion} q - Structured q value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  applyQuaternion(q: Quaternion): this;
  /**
   * Reads components from the supplied array into Vector3.
   * @param {ArrayLike<number>} a - Numeric a parameter retained by this operation.
   * @param {number} [o] - Numeric o parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  fromArray(a: ArrayLike<number>, o?: number): this;
  /**
   * Copies the components of Vector3 into an array.
   * @param {number[]} [a] - Numeric a parameter retained by this operation.
   * @param {number} [o] - Numeric o parameter retained by this operation.
   * @returns {number[]} Returns the number[] value produced by the member.
   */
  toArray(a?: number[], o?: number): number[];
  /**
   * Tests component-wise equality between Vector3 and the supplied value.
   * @param {Vector3} v - Structured v value retained by this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  equals(v: Vector3): boolean;
}
/**
 * A four-dimensional vector of numbers.
 */

export class Vector4 {
  /**
   * Creates a Vector4; supplied values configure x, y, z, w.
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
   * @param {Vector4} v - Structured v value retained by this operation.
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
   * @param {number} s - Numeric s parameter retained by this operation.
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
   * @param {number[]} [a] - Numeric a parameter retained by this operation.
   * @param {number} [o] - Numeric o parameter retained by this operation.
   * @returns {number[]} Returns the number[] value produced by the member.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * A unit-quaternion value used to represent three-dimensional rotation.
 */

export class Quaternion {
  /**
   * Creates a Quaternion; supplied values configure x, y, z, w.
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
   * @param {Quaternion} q - Structured q value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(q: Quaternion): this;
  /**
   * Copies the supplied values into Quaternion.
   * @returns {Quaternion} Returns the Quaternion value produced by the member.
   */
  clone(): Quaternion;
  /**
   * Invokes the identity operation on Quaternion.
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
   * @param {Quaternion} q - Structured q value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  multiply(q: Quaternion): this;
  /**
   * Applies  to the values held by Quaternion.
   * @param {Quaternion} q - Structured q value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  premultiply(q: Quaternion): this;
  /**
   * Sets the from axis angle represented by this Quaternion.
   * @param {Vector3} axis - Structured axis value retained by this operation.
   * @param {number} angle - Numeric angle parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromAxisAngle(axis: Vector3, angle: number): this;
  /**
   * Sets the from euler represented by this Quaternion.
   * @param {Euler} e - Structured e value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromEuler(e: Euler): this;
  /**
   * Sets the from rotation matrix represented by this Quaternion.
   * @param {Matrix4} m - Structured m value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromRotationMatrix(m: Matrix4): this;
  /**
   * Invokes the slerp operation on Quaternion.
   * @param {Quaternion} q - Structured q value retained by this operation.
   * @param {number} t - Numeric t parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  slerp(q: Quaternion, t: number): this;
  /**
   * Invokes the angle to operation on Quaternion.
   * @param {Quaternion} q - Structured q value retained by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  angleTo(q: Quaternion): number;
  /**
   * Copies the components of Quaternion into an array.
   * @param {number[]} [a] - Numeric a parameter retained by this operation.
   * @param {number} [o] - Numeric o parameter retained by this operation.
   * @returns {number[]} Returns the number[] value produced by the member.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * Euler rotation angles in radians with an axis order.
 */

export class Euler {
  /**
   * Creates an Euler; supplied values configure x, y, z, order.
   * @param {number} [x] - X component of the value represented by this operation. supplied to this operation.
   * @param {number} [y] - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} [z] - Z component of the value represented by this operation. supplied to this operation.
   * @param {string} [order] - Text identifying order for this operation.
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
   * Text identifying order for Euler.
   */

  order: string;
  /**
   * Sets the value represented by Euler.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} z - Z component of the value represented by this operation. supplied to this operation.
   * @param {string} [order] - Text identifying order for this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(x: number, y: number, z: number, order?: string): this;
  /**
   * Copies the supplied values into Euler.
   * @param {Euler} e - Structured e value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(e: Euler): this;
  /**
   * Sets the from quaternion represented by this Euler.
   * @param {Quaternion} q - Structured q value retained by this operation.
   * @param {string} [order] - Text identifying order for this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromQuaternion(q: Quaternion, order?: string): this;
  /**
   * Sets the from rotation matrix represented by this Euler.
   * @param {Matrix4} m - Structured m value retained by this operation.
   * @param {string} [order] - Text identifying order for this operation.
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
   * Creates a Matrix3; supplied values configure values.
   * @param {number[]} values - Numeric values parameter retained by this operation.
   */
  constructor(...values: number[]);
  /**
   * Numeric elements parameter retained by Matrix3.
   */

  elements: number[];
  /**
   * Controls whether Matrix3 uses matrix3.
   */

  readonly isMatrix3: true;
  /**
   * Invokes the identity operation on Matrix3.
   * @returns {this} Returns this instance for method chaining.
   */
  identity(): this;
  /**
   * Copies the supplied values into Matrix3.
   * @param {Matrix3} m - Structured m value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(m: Matrix3): this;
  /**
   * Copies the supplied values into Matrix3.
   * @returns {Matrix3} Returns the Matrix3 value produced by the member.
   */
  clone(): Matrix3;
  /**
   * Invokes the transpose operation on Matrix3.
   * @returns {this} Returns this instance for method chaining.
   */
  transpose(): this;
}
/**
 * A column-major four-by-four matrix for affine and projective transforms.
 */

export class Matrix4 {
  /**
   * Creates a Matrix4; supplied values configure values.
   * @param {number[]} values - Numeric values parameter retained by this operation.
   */
  constructor(...values: number[]);
  /**
   * Numeric elements parameter retained by Matrix4.
   */

  elements: number[];
  /**
   * Controls whether Matrix4 uses matrix4.
   */

  readonly isMatrix4: true;
  /**
   * Invokes the identity operation on Matrix4.
   * @returns {this} Returns this instance for method chaining.
   */
  identity(): this;
  /**
   * Copies the supplied values into Matrix4.
   * @param {Matrix4} m - Structured m value retained by this operation.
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
   * @param {Matrix4} m - Structured m value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  multiply(m: Matrix4): this;
  /**
   * Applies  to the values held by Matrix4.
   * @param {Matrix4} m - Structured m value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  premultiply(m: Matrix4): this;
  /**
   * Applies  to the values held by Matrix4.
   * @param {Vector3} p - Structured p value retained by this operation.
   * @param {Quaternion} q - Structured q value retained by this operation.
   * @param {Vector3} s - Structured s value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  compose(p: Vector3, q: Quaternion, s: Vector3): this;
  /**
   * Applies  to the values held by Matrix4.
   * @param {Vector3} p - Structured p value retained by this operation.
   * @param {Quaternion} q - Structured q value retained by this operation.
   * @param {Vector3} s - Structured s value retained by this operation.
   * @returns {Quaternion} Returns the Quaternion value produced by the member.
   */
  decompose(p: Vector3, q: Quaternion, s: Vector3): Quaternion;
  /**
   * Creates a perspective for Matrix4.
   * @param {number} fov - Numeric FOV parameter retained by this operation.
   * @param {number} aspect - Numeric aspect parameter retained by this operation.
   * @param {number} near - Numeric near parameter retained by this operation.
   * @param {number} far - Numeric far parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  makePerspective(fov: number, aspect: number, near: number, far: number): this;
  /**
   * Creates a orthographic for Matrix4.
   * @param {number} l - Numeric l parameter retained by this operation.
   * @param {number} r - Numeric r parameter retained by this operation.
   * @param {number} t - Numeric t parameter retained by this operation.
   * @param {number} b - Numeric b parameter retained by this operation.
   * @param {number} n - Numeric n parameter retained by this operation.
   * @param {number} f - Numeric f parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  makeOrthographic(l: number, r: number, t: number, b: number, n: number, f: number): this;
  /**
   * Invokes the look at operation on Matrix4.
   * @param {Vector3} eye - Structured eye value retained by this operation.
   * @param {Vector3} target - Operand consumed by this operation.
   * @param {Vector3} up - Structured up value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  lookAt(eye: Vector3, target: Vector3, up: Vector3): this;
  /**
   * Invokes the determinant operation on Matrix4.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  determinant(): number;
  /**
   * Invokes the invert operation on Matrix4.
   * @returns {this} Returns this instance for method chaining.
   */
  invert(): this;
  /**
   * Invokes the transpose operation on Matrix4.
   * @returns {this} Returns this instance for method chaining.
   */
  transpose(): this;
  /**
   * Sets the position represented by this Matrix4.
   * @param {Vector3} p - Structured p value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setPosition(p: Vector3): this;
  /**
   * Reads components from the supplied array into Matrix4.
   * @param {ArrayLike<number>} a - Numeric a parameter retained by this operation.
   * @param {number} [o] - Numeric o parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  fromArray(a: ArrayLike<number>, o?: number): this;
  /**
   * Copies the components of Matrix4 into an array.
   * @param {number[]} [a] - Numeric a parameter retained by this operation.
   * @param {number} [o] - Numeric o parameter retained by this operation.
   * @returns {number[]} Returns the number[] value produced by the member.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * Linear RGB color with normalized channels.
 */

export class Color {
  /**
   * Creates a Color; supplied values configure r, g, b.
   * @param {number | string} [r] - Numeric r parameter retained by this operation.
   * @param {number} [g] - Numeric g parameter retained by this operation.
   * @param {number} [b] - Numeric b parameter retained by this operation.
   */
  constructor(r?: number | string, g?: number, b?: number);
  /**
   * Numeric r parameter retained by Color.
   */

  r: number;
  /**
   * Numeric g parameter retained by Color.
   */

  g: number;
  /**
   * Numeric b parameter retained by Color.
   */

  b: number;
  /**
   * Sets the value represented by Color.
   * @param {number | string} r - Numeric r parameter retained by this operation.
   * @param {number} [g] - Numeric g parameter retained by this operation.
   * @param {number} [b] - Numeric b parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(r: number | string, g?: number, b?: number): this;
  /**
   * Sets the hex represented by this Color.
   * @param {number} hex - Numeric hex parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setHex(hex: number): this;
  /**
   * Sets the rgb represented by this Color.
   * @param {number} r - Numeric r parameter retained by this operation.
   * @param {number} g - Numeric g parameter retained by this operation.
   * @param {number} b - Numeric b parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setRGB(r: number, g: number, b: number): this;
  /**
   * Copies the supplied values into Color.
   * @param {Color} c - Structured c value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(c: Color): this;
  /**
   * Copies the supplied values into Color.
   * @returns {Color} Returns the Color value produced by the member.
   */
  clone(): Color;
  /**
   * Invokes the lerp operation on Color.
   * @param {Color} c - Structured c value retained by this operation.
   * @param {number} t - Numeric t parameter retained by this operation.
   * @returns {Color} Returns the Color value produced by the member.
   */
  lerp(c: Color, t: number): Color;
  /**
   * Copies the components of Color into an array.
   * @param {number[]} [a] - Numeric a parameter retained by this operation.
   * @param {number} [o] - Numeric o parameter retained by this operation.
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
 * Invokes the expand by point operation on Box2.
 * @param {Vector2} p - Structured p value retained by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
expandByPoint(p: Vector2): this;
/**
 * Tests whether contains point holds for Box2.
 * @param {Vector2} p - Structured p value retained by this operation.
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
   * Invokes the expand by point operation on Box3.
   * @param {Vector3} p - Structured p value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  expandByPoint(p: Vector3): this;
  /**
   * Invokes the union operation on Box3.
   * @param {Box3} b - Structured b value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  union(b: Box3): this;
  /**
   * Applies matrix4 to the values held by Box3.
   * @param {Matrix4} m - Structured m value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  applyMatrix4(m: Matrix4): this;
  /**
   * Returns the center represented by this Box3.
   * @param {Vector3} [v] - Structured v value retained by this operation.
   * @returns {Vector3} Returns the Vector3 value produced by the member.
   */
  getCenter(v?: Vector3): Vector3;
  /**
   * Returns the size represented by this Box3.
   * @param {Vector3} [v] - Structured v value retained by this operation.
   * @returns {Vector3} Returns the Vector3 value produced by the member.
   */
  getSize(v?: Vector3): Vector3;
  /**
   * Tests whether contains point holds for Box3.
   * @param {Vector3} p - Structured p value retained by this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  containsPoint(p: Vector3): boolean;
}
/**
 * Sphere defined by a center and radius.
 */

export class Sphere {
/**
 * Structured center value retained by Sphere.
 */

center: Vector3;
/**
 * Radius in scene units.
 */

radius: number;
/**
 * Sets the value represented by Sphere.
 * @param {Vector3} c - Structured c value retained by this operation.
 * @param {number} r - Numeric r parameter retained by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
set(c: Vector3, r: number): this;
/**
 * Tests whether contains point holds for Sphere.
 * @param {Vector3} p - Structured p value retained by this operation.
 * @returns {boolean} Reports whether the condition or operation succeeded.
 */
containsPoint(p: Vector3): boolean;
/**
 * Applies matrix4 to the values held by Sphere.
 * @param {Matrix4} m - Structured m value retained by this operation.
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
 * Structured normal value retained by Plane.
 */

normal: Vector3;
/**
 * Numeric constant parameter retained by Plane.
 */

constant: number;
/**
 * Sets the components represented by this Plane.
 * @param {number} x - X component of the value represented by this operation. supplied to this operation.
 * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
 * @param {number} z - Z component of the value represented by this operation. supplied to this operation.
 * @param {number} c - Numeric c parameter retained by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
setComponents(x: number, y: number, z: number, c: number): this;
/**
 * Invokes the distance to point operation on Plane.
 * @param {Vector3} p - Structured p value retained by this operation.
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
 * Structured origin value retained by Ray.
 */

origin: Vector3;
/**
 * Structured direction value retained by Ray.
 */

direction: Vector3;
/**
 * Invokes the at operation on Ray.
 * @param {number} t - Numeric t parameter retained by this operation.
 * @param {Vector3} [v] - Structured v value retained by this operation.
 * @returns {Vector3} Returns the Vector3 value produced by the member.
 */
at(t: number, v?: Vector3): Vector3;
/**
 * Copies the supplied values into Ray.
 * @param {Ray} r - Structured r value retained by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
copy(r: Ray): this; }
/**
 * Six normalized planes used for conservative frustum tests.
 */

export class Frustum {
/**
 * Ordered planes values consumed by Frustum.
 */

planes: Plane[];
/**
 * Sets the from projection matrix represented by this Frustum.
 * @param {Matrix4} m - Structured m value retained by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
setFromProjectionMatrix(m: Matrix4): this;
/**
 * Computes intersects sphere results for Frustum.
 * @param {Sphere} s - Structured s value retained by this operation.
 * @returns {boolean} Reports whether the condition or operation succeeded.
 */
intersectsSphere(s: Sphere): boolean;
/**
 * Computes intersects box results for Frustum.
 * @param {Box3} b - Structured b value retained by this operation.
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
 * Numeric phi parameter retained by Spherical.
 */

phi: number;
/**
 * Numeric theta parameter retained by Spherical.
 */

theta: number;
/**
 * Sets the value represented by Spherical.
 * @param {number} r - Numeric r parameter retained by this operation.
 * @param {number} p - Numeric p parameter retained by this operation.
 * @param {number} t - Numeric t parameter retained by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
set(r: number, p: number, t: number): this;
/**
 * Sets the from vector3 represented by this Spherical.
 * @param {Vector3} v - Structured v value retained by this operation.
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
 * Numeric theta parameter retained by Cylindrical.
 */

theta: number;
/**
 * The y component of Cylindrical.
 */

y: number;
/**
 * Sets the value represented by Cylindrical.
 * @param {number} r - Numeric r parameter retained by this operation.
 * @param {number} t - Numeric t parameter retained by this operation.
 * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
 * @returns {this} Returns this instance for method chaining.
 */
set(r: number, t: number, y: number): this;
/**
 * Sets the from vector3 represented by this Cylindrical.
 * @param {Vector3} v - Structured v value retained by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
setFromVector3(v: Vector3): this; }

/**
 * Describes event like data exchanged with the Casimir SDK.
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
   * Tests whether has event listener holds for EventDispatcher.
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
   * @param {EventLike} event - Structured event value retained by this operation.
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
 * @param {number} channel - Numeric channel parameter retained by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
set(channel: number): this;
/**
 * Invokes the enable operation on Layers.
 * @param {number} channel - Numeric channel parameter retained by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
enable(channel: number): this;
/**
 * Invokes the toggle operation on Layers.
 * @param {number} channel - Numeric channel parameter retained by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
toggle(channel: number): this;
/**
 * Invokes the disable operation on Layers.
 * @param {number} channel - Numeric channel parameter retained by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
disable(channel: number): this;
/**
 * Invokes the test operation on Layers.
 * @param {Layers} layers - Structured layers value retained by this operation.
 * @returns {boolean} Reports whether the condition or operation succeeded.
 */
test(layers: Layers): boolean; }
/**
 * Node in a transform hierarchy with rendering and traversal state.
 */

export class Object3D extends EventDispatcher {
  /**
   * Controls whether Object3D uses object3 d.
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
   * Text identifying uuid for Object3D.
   */

  uuid: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * Selection for parent accepted by Object3D.
   */

  parent: Object3D | null;
  /**
   * Ordered children values consumed by Object3D.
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
   * Structured quaternion value retained by Object3D.
   */

  quaternion: Quaternion;
  /**
   * Scale factors applied on each axis.
   */

  scale: Vector3;
  /**
   * Structured up value retained by Object3D.
   */

  up: Vector3;
  /**
   * Matrix in column-major order.
   */

  matrix: Matrix4;
  /**
   * Structured matrix world value retained by Object3D.
   */

  matrixWorld: Matrix4;
  /**
   * Whether matrix auto update is enabled for Object3D.
   */

  matrixAutoUpdate: boolean;
  /**
   * Whether this object participates in rendering.
   */

  visible: boolean;
  /**
   * Numeric render order parameter retained by Object3D.
   */

  renderOrder: number;
  /**
   * Whether cast shadow is enabled for Object3D.
   */

  castShadow: boolean;
  /**
   * Whether receive shadow is enabled for Object3D.
   */

  receiveShadow: boolean;
  /**
   * Whether frustum culled is enabled for Object3D.
   */

  frustumCulled: boolean;
  /**
   * Structured layers value retained by Object3D.
   */

  layers: Layers;
  /**
   * Controls whether Object3D uses r data.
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
   * Releases or resets resources controlled by Object3D.
   * @returns {this} Returns this instance for method chaining.
   */
  clear(): this;
  /**
   * Removes the identified item from this Object3D.
   * @returns {this} Returns this Object3D for method chaining.
   */
  removeFromParent(): this;
  /**
   * Invokes the traverse operation on Object3D.
   * @param {(object: Object3D) => void} callback - Callback that handles callback for this operation.
   * @returns {void} Completes without returning a value.
   */
  traverse(callback: (object: Object3D) => void): void;
  /**
   * Invokes the traverse visible operation on Object3D.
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
   * Invokes the look at operation on Object3D.
   * @param {Vector3} target - Operand consumed by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  lookAt(target: Vector3): this;
  /**
   * Invokes the look at operation on Object3D.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} z - Z component of the value represented by this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  lookAt(x: number, y: number, z: number): this;
  /**
   * Invokes the local to world operation on Object3D.
   * @param {Vector3} v - Structured v value retained by this operation.
   * @returns {Vector3} Returns the Vector3 value produced by the member.
   */
  localToWorld(v: Vector3): Vector3;
  /**
   * Invokes the world to local operation on Object3D.
   * @param {Vector3} v - Structured v value retained by this operation.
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
 * Controls whether Scene uses scene.
 */

readonly isScene: true;
/**
 * Selection for background accepted by Scene.
 */

background: Color | Texture | null;
/**
 * Selection for environment accepted by Scene.
 */

environment: Texture | null;
/**
 * Selection for fog accepted by Scene.
 */

fog: Fog | FogExp2 | null; }
/**
 * Transform node used to organize related objects.
 */

export class Group extends Object3D {
/**
 * Controls whether Group uses group.
 */

readonly isGroup: true; }
/**
 * Array-backed vertex attribute with a fixed component count per item.
 */

export class BufferAttribute {
  /**
   * Creates a BufferAttribute; supplied values configure array, itemSize, normalized.
   * @param {NumberArray} array - Numeric array parameter retained by this operation.
   * @param {number} itemSize - Numeric item size parameter retained by this operation.
   * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
   */
  constructor(array: NumberArray, itemSize: number, normalized?: boolean);
  /**
   * Numeric array parameter retained by BufferAttribute.
   */

  array: NumberArray;
  /**
   * Numeric item size parameter retained by BufferAttribute.
   */

  itemSize: number;
  /**
   * Number of represented items.
   */

  count: number;
  /**
   * Whether normalized is enabled for BufferAttribute.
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
   * Whether needs update is enabled for BufferAttribute.
   */

  needsUpdate: boolean;
  /**
   * Structured GPU buffer value retained by BufferAttribute.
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
   * @param {number} i - Numeric i parameter retained by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  getX(i: number): number;
  /**
   * Returns the y represented by this BufferAttribute.
   * @param {number} i - Numeric i parameter retained by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  getY(i: number): number;
  /**
   * Returns the z represented by this BufferAttribute.
   * @param {number} i - Numeric i parameter retained by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  getZ(i: number): number;
  /**
   * Returns the w represented by this BufferAttribute.
   * @param {number} i - Numeric i parameter retained by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  getW(i: number): number;
  /**
   * Sets the x represented by this BufferAttribute.
   * @param {number} i - Numeric i parameter retained by this operation.
   * @param {number} v - Numeric v parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setX(i: number, v: number): this;
  /**
   * Sets the y represented by this BufferAttribute.
   * @param {number} i - Numeric i parameter retained by this operation.
   * @param {number} v - Numeric v parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setY(i: number, v: number): this;
  /**
   * Sets the z represented by this BufferAttribute.
   * @param {number} i - Numeric i parameter retained by this operation.
   * @param {number} v - Numeric v parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setZ(i: number, v: number): this;
  /**
   * Sets the xyz represented by this BufferAttribute.
   * @param {number} i - Numeric i parameter retained by this operation.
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
 * Creates a Float32BufferAttribute; supplied values configure array, itemSize, normalized.
 * @param {NumberArray} array - Numeric array parameter retained by this operation.
 * @param {number} itemSize - Numeric item size parameter retained by this operation.
 * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
/**
 * Vertex attribute stored in a Uint16Array.
 */

export class Uint16BufferAttribute extends BufferAttribute {
/**
 * Creates an Uint16BufferAttribute; supplied values configure array, itemSize, normalized.
 * @param {NumberArray} array - Numeric array parameter retained by this operation.
 * @param {number} itemSize - Numeric item size parameter retained by this operation.
 * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
/**
 * Vertex attribute stored in a Uint32Array.
 */

export class Uint32BufferAttribute extends BufferAttribute {
/**
 * Creates an Uint32BufferAttribute; supplied values configure array, itemSize, normalized.
 * @param {NumberArray} array - Numeric array parameter retained by this operation.
 * @param {number} itemSize - Numeric item size parameter retained by this operation.
 * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
/**
 * Shared storage for attributes with a common item stride.
 */

export class InterleavedBuffer {
/**
 * Numeric array parameter retained by InterleavedBuffer.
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
 * Whether needs update is enabled for InterleavedBuffer.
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
 * Numeric item size parameter retained by InterleavedBufferAttribute.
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
 * @param {number} i - Numeric i parameter retained by this operation.
 * @returns {number} Returns the numeric result in the unit documented by the member.
 */
getX(i: number): number; }
/**
 * Per-instance attribute advanced once for each instance.
 */

export class InstancedBufferAttribute extends BufferAttribute {
/**
 * Creates an InstancedBufferAttribute; supplied values configure array, itemSize, normalized, meshPerAttribute.
 * @param {NumberArray} array - Numeric array parameter retained by this operation.
 * @param {number} itemSize - Numeric item size parameter retained by this operation.
 * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
 * @param {number} [meshPerAttribute] - Numeric mesh per attribute parameter retained by this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean, meshPerAttribute?: number);
/**
 * Numeric mesh per attribute parameter retained by InstancedBufferAttribute.
 */

meshPerAttribute: number; }
/**
 * Interleaved storage with per-instance advancement.
 */

export class InstancedInterleavedBuffer extends InterleavedBuffer {
/**
 * Creates an InstancedInterleavedBuffer; supplied values configure array, stride, meshPerAttribute.
 * @param {NumberArray} array - Numeric array parameter retained by this operation.
 * @param {number} stride - Distance between adjacent elements in the units defined by the owning declaration.
 * @param {number} [meshPerAttribute] - Numeric mesh per attribute parameter retained by this operation.
 */
constructor(array: NumberArray, stride: number, meshPerAttribute?: number); }
/**
 * Geometry defined by named attributes, indices, groups, and bounds.
 */

export class BufferGeometry extends EventDispatcher {
  /**
   * Controls whether BufferGeometry uses buffer geometry.
   */

  readonly isBufferGeometry: true;
  /**
   * Text identifying attributes for BufferGeometry.
   */

  attributes: Record<string, BufferAttribute>;
  /**
   * Zero-based position in the owning collection.
   */

  index: BufferAttribute | null;
  /**
   * Numeric groups parameter retained by BufferGeometry.
   */

  groups: { start: number; count: number; materialIndex: number }[];
  /**
   * Selection for bounding box accepted by BufferGeometry.
   */

  boundingBox: Box3 | null;
  /**
   * Selection for bounding sphere accepted by BufferGeometry.
   */

  boundingSphere: Sphere | null;
  /**
   * Numeric draw range parameter retained by BufferGeometry.
   */

  drawRange: { start: number; count: number };
  /**
   * Sets the attribute represented by this BufferGeometry.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @param {BufferAttribute} attribute - Structured attribute value retained by this operation.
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
   * @param {number} start - Numeric start parameter retained by this operation.
   * @param {number} count - Number of represented items. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setDrawRange(start: number, count: number): this;
  /**
   * Invokes the compute bounding box operation on BufferGeometry.
   * @returns {void} Completes without returning a value.
   */
  computeBoundingBox(): void;
  /**
   * Invokes the compute bounding sphere operation on BufferGeometry.
   * @returns {void} Completes without returning a value.
   */
  computeBoundingSphere(): void;
  /**
   * Invokes the compute vertex normals operation on BufferGeometry.
   * @returns {this} Returns this instance for method chaining.
   */
  computeVertexNormals(): this;
  /**
   * Invokes the translate operation on BufferGeometry.
   * @param {number} x - X component of the value represented by this operation. supplied to this operation.
   * @param {number} y - Y component of the value represented by this operation. supplied to this operation.
   * @param {number} z - Z component of the value represented by this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  translate(x: number, y: number, z: number): this;
  /**
   * Invokes the scale operation on BufferGeometry.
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
 * Creates a PlaneGeometry; supplied values configure width, height, widthSegments, heightSegments.
 * @param {number} [width] - Width in the coordinate space used by the owning declaration.
 * @param {number} [height] - Height in the coordinate space used by the owning declaration.
 * @param {number} [widthSegments] - Numeric width segments parameter retained by this operation.
 * @param {number} [heightSegments] - Numeric height segments parameter retained by this operation.
 */
constructor(width?: number, height?: number, widthSegments?: number, heightSegments?: number); }
/**
 * Subdivided rectangular box.
 */

export class BoxGeometry extends BufferGeometry {
/**
 * Creates a BoxGeometry; supplied values configure width, height, depth, widthSegments, heightSegments, depthSegments.
 * @param {number} [width] - Width in the coordinate space used by the owning declaration.
 * @param {number} [height] - Height in the coordinate space used by the owning declaration.
 * @param {number} [depth] - Depth in pixels or scene units, as defined by the operation.
 * @param {number} [widthSegments] - Numeric width segments parameter retained by this operation.
 * @param {number} [heightSegments] - Numeric height segments parameter retained by this operation.
 * @param {number} [depthSegments] - Numeric depth segments parameter retained by this operation.
 */
constructor(width?: number, height?: number, depth?: number, widthSegments?: number, heightSegments?: number, depthSegments?: number); }
/**
 * UV sphere with configurable angular ranges.
 */

export class SphereGeometry extends BufferGeometry {
/**
 * Creates a SphereGeometry; supplied values configure radius, widthSegments, heightSegments, phiStart, phiLength, thetaStart, thetaLength.
 * @param {number} [radius] - Radius in scene units. supplied to this operation.
 * @param {number} [widthSegments] - Numeric width segments parameter retained by this operation.
 * @param {number} [heightSegments] - Numeric height segments parameter retained by this operation.
 * @param {number} [phiStart] - Numeric phi start parameter retained by this operation.
 * @param {number} [phiLength] - Numeric phi length parameter retained by this operation.
 * @param {number} [thetaStart] - Numeric theta start parameter retained by this operation.
 * @param {number} [thetaLength] - Numeric theta length parameter retained by this operation.
 */
constructor(radius?: number, widthSegments?: number, heightSegments?: number, phiStart?: number, phiLength?: number, thetaStart?: number, thetaLength?: number); }
/**
 * Cylinder or tapered frustum with optional end caps.
 */

export class CylinderGeometry extends BufferGeometry {
/**
 * Creates a CylinderGeometry; supplied values configure radiusTop, radiusBottom, height, radialSegments, heightSegments, openEnded.
 * @param {number} [radiusTop] - Numeric radius top parameter retained by this operation.
 * @param {number} [radiusBottom] - Numeric radius bottom parameter retained by this operation.
 * @param {number} [height] - Height in the coordinate space used by the owning declaration.
 * @param {number} [radialSegments] - Numeric radial segments parameter retained by this operation.
 * @param {number} [heightSegments] - Numeric height segments parameter retained by this operation.
 * @param {boolean} [openEnded] - Whether open ended is enabled for this operation.
 */
constructor(radiusTop?: number, radiusBottom?: number, height?: number, radialSegments?: number, heightSegments?: number, openEnded?: boolean); }
/**
 * Cylinder with a point at one end.
 */

export class ConeGeometry extends CylinderGeometry {
/**
 * Creates a ConeGeometry; supplied values configure radius, height, radialSegments, heightSegments, openEnded.
 * @param {number} [radius] - Radius in scene units. supplied to this operation.
 * @param {number} [height] - Height in the coordinate space used by the owning declaration.
 * @param {number} [radialSegments] - Numeric radial segments parameter retained by this operation.
 * @param {number} [heightSegments] - Numeric height segments parameter retained by this operation.
 * @param {boolean} [openEnded] - Whether open ended is enabled for this operation.
 */
constructor(radius?: number, height?: number, radialSegments?: number, heightSegments?: number, openEnded?: boolean); }
/**
 * Closed torus with configurable major and minor segments.
 */

export class TorusGeometry extends BufferGeometry {
/**
 * Creates a TorusGeometry; supplied values configure radius, tube, radialSegments, tubularSegments.
 * @param {number} [radius] - Radius in scene units. supplied to this operation.
 * @param {number} [tube] - Numeric tube parameter retained by this operation.
 * @param {number} [radialSegments] - Numeric radial segments parameter retained by this operation.
 * @param {number} [tubularSegments] - Numeric tubular segments parameter retained by this operation.
 */
constructor(radius?: number, tube?: number, radialSegments?: number, tubularSegments?: number); }

/**
 * Shared source data and version for one or more textures.
 */

export class Source {
/**
 * Creates a Source; supplied values configure data.
 * @param {TextureDataSource} [data] - Initial contents stored in the resource or object.
 */
constructor(data?: TextureDataSource);
/**
 * Initial contents stored in the resource or object.
 */

data: TextureDataSource;
/**
 * Whether needs update is enabled for Source.
 */

needsUpdate: boolean }
/**
 * Texture image storage, sampling settings, and UV transform.
 */

export class Texture extends EventDispatcher {
  /**
   * Creates a Texture; supplied values configure image.
   * @param {TextureDataSource} [image] - Structured image value retained by this operation.
   */
  constructor(image?: TextureDataSource);
  /**
   * Controls whether Texture uses texture.
   */

  isTexture: true;
  /**
   * Structured image value retained by Texture.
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
   * Numeric wrap s parameter retained by Texture.
   */

  wrapS: number;
  /**
   * Numeric wrap t parameter retained by Texture.
   */

  wrapT: number;
  /**
   * min filter bound used by Texture.
   */

  minFilter: number;
  /**
   * Numeric mag filter parameter retained by Texture.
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
   * Text identifying color space for Texture.
   */

  colorSpace: string;
  /**
   * Whether flip y is enabled for Texture.
   */

  flipY: boolean;
  /**
   * Whether generate mipmaps is enabled for Texture.
   */

  generateMipmaps: boolean;
  /**
   * Whether needs update is enabled for Texture.
   */

  needsUpdate: boolean;
  /**
   * Controls whether Texture uses r data.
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
   * Controls whether HardwareVideoTexture uses hardware video texture.
   */

  readonly isHardwareVideoTexture: true;
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  readonly device: NativeGpuDevice;
  /**
   * Text identifying asset URI for HardwareVideoTexture.
   */

  readonly assetUri: string;
  /**
   * Frame rate in frames per second.
   */

  fps: number;
  /**
   * Whether loop is true for HardwareVideoTexture.
   */

  loop: boolean;
  /**
   * Whether playing is enabled for HardwareVideoTexture.
   */

  playing: boolean;
  /**
   * Numeric current frame parameter retained by HardwareVideoTexture.
   */

  currentFrame: number;
  /**
   * Numeric current time parameter retained by HardwareVideoTexture.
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
   * Structured handle value retained by HardwareVideoTexture.
   */

  readonly handle: Handle;
  /**
   * Creates a HardwareVideoTexture; supplied values configure device, assetUri, options.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {string} assetUri - Text identifying asset URI for this operation.
   * @param {HardwareVideoTextureOptions} [options] - Options controlling this operation.
   */
  constructor(device: NativeGpuDevice, assetUri: string, options?: HardwareVideoTextureOptions);
  /**
   * Creates a HardwareVideoTexture; supplied values configure assetUri, options.
   * @param {string} assetUri - Text identifying asset URI for this operation.
   * @param {HardwareVideoTextureOptions & { device: NativeGpuDevice }} options - Options controlling this operation.
   */
  constructor(assetUri: string, options: HardwareVideoTextureOptions & { device: NativeGpuDevice });
  /**
   * Invokes the play operation on HardwareVideoTexture.
   * @returns {this} Returns this instance for method chaining.
   */
  play(): this;
  /**
   * Invokes the pause operation on HardwareVideoTexture.
   * @returns {this} Returns this instance for method chaining.
   */
  pause(): this;
  /**
   * Invokes the seek operation on HardwareVideoTexture.
   * @param {number | string} frameOrTimeSec - Numeric frame or time sec parameter retained by this operation.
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
 * Creates a DataTexture; supplied values configure data, width, height, format, type.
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
 * Creates a CompressedTexture; supplied values configure mipmaps, width, height, format, type.
 * @param {CompressedMipmap[]} mipmaps - Ordered mipmaps values consumed by this operation.
 * @param {number} width - Width in the coordinate space used by the owning declaration.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} format - Storage or pixel format of the resource.
 * @param {number} [type] - Kind or type selected for this value.
 */
constructor(mipmaps: CompressedMipmap[], width: number, height: number, format: number, type?: number);
/**
 * Ordered mipmaps values consumed by CompressedTexture.
 */

mipmaps: CompressedMipmap[]; }
/**
 * Texture containing six cube-map faces.
 */

export class CubeTexture extends Texture {
/**
 * Creates a CubeTexture; supplied values configure images.
 * @param {Array<TextureDataSource | ImageBitmap>} [images] - Selection for images accepted by this operation.
 */
constructor(images?: Array<TextureDataSource | ImageBitmap>);
/**
 * Controls whether CubeTexture uses cube texture.
 */

isCubeTexture: true;
/**
 * Selection for images accepted by CubeTexture.
 */

images: Array<TextureDataSource | ImageBitmap>; }
/**
 * Depth texture used as a render target attachment.
 */

export class DepthTexture extends Texture {
/**
 * Creates a DepthTexture; supplied values configure width, height, type.
 * @param {number} width - Width in the coordinate space used by the owning declaration.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} [type] - Kind or type selected for this value.
 */
constructor(width: number, height: number, type?: number);
/**
 * Controls whether DepthTexture uses depth texture.
 */

isDepthTexture: true; }
/**
 * Offscreen color texture and depth attachments with viewport state.
 */

export class RenderTarget extends EventDispatcher {
/**
 * Creates a RenderTarget; supplied values configure width, height.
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
 * Structured texture value retained by RenderTarget.
 */

texture: Texture;
/**
 * Whether depth buffer is enabled for RenderTarget.
 */

depthBuffer: boolean;
/**
 * Whether stencil buffer is enabled for RenderTarget.
 */

stencilBuffer: boolean;
/**
 * Sets the size represented by this RenderTarget.
 * @param {number} w - W component of the value represented by this operation. supplied to this operation.
 * @param {number} h - Numeric h parameter retained by this operation.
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
   * Creates a Material; supplied values configure parameters.
   * @param {MaterialParameters} [parameters] - Structured parameters value retained by this operation.
   */
  constructor(parameters?: MaterialParameters);
  /**
   * Controls whether Material uses material.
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
   * Whether transparent is enabled for Material.
   */

  transparent: boolean;
  /**
   * Numeric opacity parameter retained by Material.
   */

  opacity: number;
  /**
   * Whether depth test is enabled for Material.
   */

  depthTest: boolean;
  /**
   * Whether depth write is enabled for Material.
   */

  depthWrite: boolean;
  /**
   * Numeric side parameter retained by Material.
   */

  side: number;
  /**
   * Numeric blending parameter retained by Material.
   */

  blending: number;
  /**
   * Whether vertex colors is enabled for Material.
   */

  vertexColors: boolean;
  /**
   * Whether needs update is enabled for Material.
   */

  needsUpdate: boolean;
  /**
   * Controls whether Material uses r data.
   */

  userData: JsonObject;
  /**
   * Sets the values represented by this Material.
   * @param {MaterialParameters} values - Structured values value retained by this operation.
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
 * Controls whether MeshBasicMaterial uses mesh basic material.
 */

readonly isMeshBasicMaterial: true;
/**
 * Color value used for rendering.
 */

color: Color;
/**
 * Selection for map accepted by MeshBasicMaterial.
 */

map: Texture | null;
/**
 * Whether wireframe is enabled for MeshBasicMaterial.
 */

wireframe: boolean; }
/**
 * Metallic-roughness PBR material.
 */

export class MeshStandardMaterial extends Material {
  /**
   * Controls whether MeshStandardMaterial uses mesh standard material.
   */

  readonly isMeshStandardMaterial: true;
  /**
   * Color value used for rendering.
   */

  color: Color;
  /**
   * Numeric roughness parameter retained by MeshStandardMaterial.
   */

  roughness: number;
  /**
   * Numeric metalness parameter retained by MeshStandardMaterial.
   */

  metalness: number;
  /**
   * Selection for map accepted by MeshStandardMaterial.
   */

  map: Texture | null;
  /**
   * Selection for normal map accepted by MeshStandardMaterial.
   */

  normalMap: Texture | null;
  /**
   * Selection for roughness map accepted by MeshStandardMaterial.
   */

  roughnessMap: Texture | null;
  /**
   * Selection for metalness map accepted by MeshStandardMaterial.
   */

  metalnessMap: Texture | null;
  /**
   * Selection for emissive map accepted by MeshStandardMaterial.
   */

  emissiveMap: Texture | null;
  /**
   * Structured emissive value retained by MeshStandardMaterial.
   */

  emissive: Color;
}
/**
 * Standard PBR material with clearcoat, transmission, sheen, and iridescence.
 */

export class MeshPhysicalMaterial extends MeshStandardMaterial {
/**
 * Controls whether MeshPhysicalMaterial uses mesh physical material.
 */

readonly isMeshPhysicalMaterial: true;
/**
 * Numeric clearcoat parameter retained by MeshPhysicalMaterial.
 */

clearcoat: number;
/**
 * Numeric clearcoat roughness parameter retained by MeshPhysicalMaterial.
 */

clearcoatRoughness: number;
/**
 * Numeric transmission parameter retained by MeshPhysicalMaterial.
 */

transmission: number;
/**
 * Numeric ior parameter retained by MeshPhysicalMaterial.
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
 * Numeric linewidth parameter retained by LineBasicMaterial.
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
 * Whether size attenuation is enabled for PointsMaterial.
 */

sizeAttenuation: boolean; }

/**
 * Base class for cameras with projection and world-transform state.
 */

export class Camera extends Object3D {
  /**
   * Controls whether Camera uses camera.
   */

  readonly isCamera: true;
  /**
   * Structured projection matrix value retained by Camera.
   */

  projectionMatrix: Matrix4;
  /**
   * Structured projection matrix inverse value retained by Camera.
   */

  projectionMatrixInverse: Matrix4;
  /**
   * Structured matrix world inverse value retained by Camera.
   */

  matrixWorldInverse: Matrix4;
}
/**
 * Perspective camera defined by a field of view and depth range.
 */

export class PerspectiveCamera extends Camera {
/**
 * Creates a PerspectiveCamera; supplied values configure fov, aspect, near, far.
 * @param {number} [fov] - Numeric FOV parameter retained by this operation.
 * @param {number} [aspect] - Numeric aspect parameter retained by this operation.
 * @param {number} [near] - Numeric near parameter retained by this operation.
 * @param {number} [far] - Numeric far parameter retained by this operation.
 */
constructor(fov?: number, aspect?: number, near?: number, far?: number);
/**
 * Numeric FOV parameter retained by PerspectiveCamera.
 */

fov: number;
/**
 * Numeric aspect parameter retained by PerspectiveCamera.
 */

aspect: number;
/**
 * Numeric near parameter retained by PerspectiveCamera.
 */

near: number;
/**
 * Numeric far parameter retained by PerspectiveCamera.
 */

far: number;
/**
 * Numeric zoom parameter retained by PerspectiveCamera.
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
 * Creates an OrthographicCamera; supplied values configure left, right, top, bottom, near, far.
 * @param {number} [left] - Numeric left parameter retained by this operation.
 * @param {number} [right] - Numeric right parameter retained by this operation.
 * @param {number} [top] - Numeric top parameter retained by this operation.
 * @param {number} [bottom] - Numeric bottom parameter retained by this operation.
 * @param {number} [near] - Numeric near parameter retained by this operation.
 * @param {number} [far] - Numeric far parameter retained by this operation.
 */
constructor(left?: number, right?: number, top?: number, bottom?: number, near?: number, far?: number);
/**
 * Numeric zoom parameter retained by OrthographicCamera.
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
 * Controls whether ArrayCamera uses array camera.
 */

readonly isArrayCamera: true;
/**
 * Ordered cameras values consumed by ArrayCamera.
 */

cameras: Camera[]; }
/**
 * Base class for lights with a color and intensity.
 */

export class Light extends Object3D {
/**
 * Controls whether Light uses light.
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
 * Controls whether AmbientLight uses ambient light.
 */

readonly isAmbientLight: true; }
/**
 * Light blended between sky and ground colors.
 */

export class HemisphereLight extends Light {
/**
 * Controls whether HemisphereLight uses hemisphere light.
 */

readonly isHemisphereLight: true;
/**
 * Structured ground color value retained by HemisphereLight.
 */

groundColor: Color; }
/**
 * Parallel light with an orientable target and shadow state.
 */

export class DirectionalLight extends Light {
/**
 * Controls whether DirectionalLight uses directional light.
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
 * Controls whether PointLight uses point light.
 */

readonly isPointLight: true;
/**
 * Numeric distance parameter retained by PointLight.
 */

distance: number;
/**
 * Numeric decay parameter retained by PointLight.
 */

decay: number; }
/**
 * Cone-shaped light with distance, angle, penumbra, and decay.
 */

export class SpotLight extends Light {
/**
 * Controls whether SpotLight uses spot light.
 */

readonly isSpotLight: true;
/**
 * Destination or target selected for this operation.
 */

target: Object3D;
/**
 * Numeric distance parameter retained by SpotLight.
 */

distance: number;
/**
 * Numeric angle parameter retained by SpotLight.
 */

angle: number;
/**
 * Numeric penumbra parameter retained by SpotLight.
 */

penumbra: number;
/**
 * Numeric decay parameter retained by SpotLight.
 */

decay: number; }
/**
 * Renderable object pairing geometry with a material.
 */

export class Mesh extends Object3D {
  /**
   * Creates a Mesh; supplied values configure geometry, material.
   * @param {BufferGeometry} [geometry] - Structured geometry value retained by this operation.
   * @param {Material} [material] - Material assigned to the renderable object. supplied to this operation.
   */
  constructor(geometry?: BufferGeometry, material?: Material);
  /**
   * Controls whether Mesh uses mesh.
   */

  readonly isMesh: true;
  /**
   * Structured geometry value retained by Mesh.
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
   * Creates an InstancedMesh; supplied values configure geometry, material, count.
   * @param {BufferGeometry} geometry - Structured geometry value retained by this operation.
   * @param {Material} material - Material assigned to the renderable object. supplied to this operation.
   * @param {number} count - Number of represented items. supplied to this operation.
   */
  constructor(geometry: BufferGeometry, material: Material, count: number);
  /**
   * Controls whether InstancedMesh uses instanced mesh.
   */

  readonly isInstancedMesh: true;
  /**
   * Number of represented items.
   */

  count: number;
  /**
   * Whether instance matrix is enabled for InstancedMesh.
   */

  instanceMatrix: { array: Float32Array; count: number; needsUpdate: boolean };
  /**
   * Whether instance color is enabled for InstancedMesh.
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
 * Controls whether Bone uses bone.
 */

readonly isBone: true; }
/**
 * Set of bones and inverse bind matrices used for skinning.
 */

export class Skeleton {
/**
 * Ordered bones values consumed by Skeleton.
 */

bones: Bone[];
/**
 * Ordered bone inverses values consumed by Skeleton.
 */

boneInverses: Matrix4[];
/**
 * Structured bone matrices value retained by Skeleton.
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
 * Controls whether SkinnedMesh uses skinned mesh.
 */

readonly isSkinnedMesh: true;
/**
 * Structured skeleton value retained by SkinnedMesh.
 */

skeleton: Skeleton;
/**
 * Text identifying bind mode for SkinnedMesh.
 */

bindMode: string;
/**
 * Invokes the bind operation on SkinnedMesh.
 * @param {Skeleton} skeleton - Structured skeleton value retained by this operation.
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
 * @param {Object3D} object - Structured object value retained by this operation.
 * @param {number} [distance] - Numeric distance parameter retained by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
addLevel(object: Object3D, distance?: number): this;
/**
 * Returns the object for distance represented by this LOD.
 * @param {number} distance - Numeric distance parameter retained by this operation.
 * @returns {Object3D | undefined} Returns the Object3D | undefined value produced by the member.
 */
getObjectForDistance(distance: number): Object3D | undefined;
/**
 * Updates the  state of this LOD.
 * @param {Camera} camera - Structured camera value retained by this operation.
 * @returns {void} Completes without returning a value.
 */
update(camera: Camera): void; }
/**
 * Mesh rendered as a connected line strip.
 */

export class Line extends Mesh {
/**
 * Controls whether Line uses line.
 */

readonly isLine: true; }
/**
 * Mesh rendered as independent line segments.
 */

export class LineSegments extends Line {
/**
 * Controls whether LineSegments uses line segments.
 */

readonly isLineSegments: true; }
/**
 * Mesh rendered as individual points.
 */

export class Points extends Mesh {
/**
 * Controls whether Points uses points.
 */

readonly isPoints: true; }
/**
 * Screen-facing renderable using a texture material.
 */

export class Sprite extends Mesh {
/**
 * Controls whether Sprite uses sprite.
 */

readonly isSprite: true;
/**
 * Structured center value retained by Sprite.
 */

center: Vector2; }
/**
 * Monotonic timer for animation and simulation deltas.
 */

export class Clock {
/**
 * Numeric elapsed time parameter retained by Clock.
 */

elapsedTime: number;
/**
 * Whether running is enabled for Clock.
 */

running: boolean;
/**
 * Invokes the start operation on Clock.
 * @returns {void} Completes without returning a value.
 */
start(): void;
/**
 * Invokes the stop operation on Clock.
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
 * Creates a KeyframeTrack; supplied values configure name, times, values, interpolation.
 * @param {string} name - Name used to identify this object in diagnostics.
 * @param {ArrayLike<number>} times - Numeric times parameter retained by this operation.
 * @param {ArrayLike<number>} values - Numeric values parameter retained by this operation.
 * @param {number} [interpolation] - Numeric interpolation parameter retained by this operation.
 */
constructor(name: string, times: ArrayLike<number>, values: ArrayLike<number>, interpolation?: number);
/**
 * Name used to identify this object in diagnostics.
 */

name: string;
/**
 * Structured times value retained by KeyframeTrack.
 */

times: Float32Array;
/**
 * Numeric values parameter retained by KeyframeTrack.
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
 * Creates an AnimationClip; supplied values configure name, duration, tracks.
 * @param {string} [name] - Name used to identify this object in diagnostics.
 * @param {number} [duration] - Numeric duration parameter retained by this operation.
 * @param {KeyframeTrack[]} [tracks] - Ordered tracks values consumed by this operation.
 */
constructor(name?: string, duration?: number, tracks?: KeyframeTrack[]);
/**
 * Name used to identify this object in diagnostics.
 */

name: string;
/**
 * Numeric duration parameter retained by AnimationClip.
 */

duration: number;
/**
 * Ordered tracks values consumed by AnimationClip.
 */

tracks: KeyframeTrack[];
/**
 * Releases or resets resources controlled by AnimationClip.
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
 * Whether paused is enabled for AnimationAction.
 */

paused: boolean;
/**
 * Time value in the units specified by the owning declaration.
 */

time: number;
/**
 * Whether loop is true for AnimationAction.
 */

loop: number;
/**
 * Numeric weight parameter retained by AnimationAction.
 */

weight: number;
/**
 * Numeric time scale parameter retained by AnimationAction.
 */

timeScale: number;
/**
 * Invokes the play operation on AnimationAction.
 * @returns {this} Returns this instance for method chaining.
 */
play(): this;
/**
 * Invokes the stop operation on AnimationAction.
 * @returns {this} Returns this instance for method chaining.
 */
stop(): this;
/**
 * Releases or resets resources controlled by AnimationAction.
 * @returns {this} Returns this instance for method chaining.
 */
reset(): this;
/**
 * Invokes the pause operation on AnimationAction.
 * @returns {this} Returns this instance for method chaining.
 */
pause(): this;
/**
 * Sets the effective weight represented by this AnimationAction.
 * @param {number} weight - Numeric weight parameter retained by this operation.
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
 * Creates an AnimationMixer; supplied values configure root.
 * @param {Object3D} root - Structured root value retained by this operation.
 */
constructor(root: Object3D);
/**
 * Time value in the units specified by the owning declaration.
 */

time: number;
/**
 * Invokes the clip action operation on AnimationMixer.
 * @param {AnimationClip} clip - Structured clip value retained by this operation.
 * @param {Object3D} [root] - Structured root value retained by this operation.
 * @param {number} [blendMode] - Numeric blend mode parameter retained by this operation.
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
 * Invokes the stop all action operation on AnimationMixer.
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
 * Text identifying on error for LoadingManager.
 */

onError?: (url: string) => void;
/**
 * Returns the url for LoadingManager.
 * @param {string} url - Text identifying url for this operation.
 * @returns {string} Returns the textual result produced by the operation.
 */
resolveURL(url: string): string; }
/**
 * Constant value exported as DefaultLoadingManager.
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
 * Constant value exported as Cache.
 */

export const Cache: LoaderCache;
/**
 * Base class for resource loaders.
 */

export class Loader {
/**
 * Structured manager value retained by Loader.
 */

manager: LoadingManager;
/**
 * Text identifying path for Loader.
 */

path: string;
/**
 * Loads and resolves the requested resource for Loader.
 * @param {string} url - Text identifying url for this operation.
 * @param {(event: ProgressEvent) => void} [onProgress] - Callback that handles on progress for this operation.
 * @returns {Promise<T>} Resolves with the T result.
 */
loadAsync<T = ArrayBuffer>(url: string, onProgress?: (event: ProgressEvent) => void): Promise<T>;
/**
 * Sets the path represented by this Loader.
 * @param {string} path - Text identifying path for this operation.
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
 * @param {string} url - Text identifying url for this operation.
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
 * @param {string} url - Text identifying url for this operation.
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
 * Numeric item size parameter retained by StorageBufferOptions.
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
 * Whether bindless is true for StorageBufferOptions.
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
   * Creates a StorageBuffer; supplied values configure dataOrByteLength, options.
   * @param {number | ArrayBuffer | ArrayBufferView | number[]} dataOrByteLength - Numeric data or byte length parameter retained by this operation.
   * @param {StorageBufferOptions} [options] - Options controlling this operation.
   */
  constructor(dataOrByteLength: number | ArrayBuffer | ArrayBufferView | number[], options?: StorageBufferOptions);
  /**
   * Controls whether StorageBuffer uses storage buffer.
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
   * Numeric item size parameter retained by StorageBuffer.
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
   * Invokes the ensure operation on StorageBuffer.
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
   * Invokes the as buffer attribute operation on StorageBuffer.
   * @param {number} [itemSize] - Numeric item size parameter retained by this operation.
   * @param {number} [byteOffset] - Numeric byte offset parameter retained by this operation.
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
   * Text identifying vertex source for HLSLMaterialOptions.
   */

  vertexSource?: string;
  /**
   * Text identifying fragment source for HLSLMaterialOptions.
   */

  fragmentSource?: string;
  /**
   * Text identifying pixel source for HLSLMaterialOptions.
   */

  pixelSource?: string;
  /**
   * Text identifying HLSL source for HLSLMaterialOptions.
   */

  hlslSource?: string;
  /**
   * Text identifying vertex entry for HLSLMaterialOptions.
   */

  vertexEntry?: string;
  /**
   * Text identifying fragment entry for HLSLMaterialOptions.
   */

  fragmentEntry?: string;
  /**
   * Text identifying pixel entry for HLSLMaterialOptions.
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
   * Text identifying cbuffer name for HLSLMaterialOptions.
   */

  cbufferName?: string;
}
/**
 * Material compiled from HLSL vertex and pixel entry points with reflected uniform packing.
 */

export class HLSLMaterial extends Material {
  /**
   * Creates a HLSLMaterial; supplied values configure options.
   * @param {HLSLMaterialOptions} [options] - Options controlling this operation.
   */
  constructor(options?: HLSLMaterialOptions);
  /**
   * Controls whether HLSLMaterial uses hlslmaterial.
   */

  readonly isHLSLMaterial: true;
  /**
   * Text identifying vertex source for HLSLMaterial.
   */

  vertexSource: string;
  /**
   * Text identifying fragment source for HLSLMaterial.
   */

  fragmentSource: string;
  /**
   * Text identifying pixel source for HLSLMaterial.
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
   * Text identifying vertex entry for HLSLMaterial.
   */

  vertexEntry: string;
  /**
   * Text identifying fragment entry for HLSLMaterial.
   */

  fragmentEntry: string;
  /**
   * Text identifying pixel entry for HLSLMaterial.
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
 * Text identifying HLSL source for ComputePassOptions.
 */

hlslSource: string;
/**
 * Text identifying entry point for ComputePassOptions.
 */

entryPoint?: string;
/**
 * Named uniform values keyed by reflected shader name.
 */

uniforms?: UniformMap;
/**
 * Numeric push constants parameter retained by ComputePassOptions.
 */

pushConstants?: ArrayLike<number>;
/**
 * Numeric workgroups parameter retained by ComputePassOptions.
 */

workgroups?: ArrayLike<number> | number;
/**
 * Whether async compute is enabled for ComputePassOptions.
 */

asyncCompute?: boolean;
/**
 * Whether bindless is true for ComputePassOptions.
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
   * Creates a ComputePass; supplied values configure options.
   * @param {ComputePassOptions} options - Options controlling this operation.
   */
  constructor(options: ComputePassOptions);
  /**
   * Controls whether ComputePass uses compute pass.
   */

  readonly isComputePass: true;
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * Numeric workgroups parameter retained by ComputePass.
   */

  workgroups: number[];
  /**
   * Whether async compute is enabled for ComputePass.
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
   * @param {ComputePassOverrides} [overrides] - Structured overrides value retained by this operation.
   * @returns {T} Returns the T value produced by the member.
   */
  record<T extends BinaryCommandEncoder | CommandEncoderLike>(encoder: T, overrides?: ComputePassOverrides): T;
  /**
   * Records the dispatch command through ComputePass.
   * @param {NativeRenderer | BinaryCommandEncoder | CommandEncoderLike} rendererOrEncoder - Selection for renderer or encoder accepted by this operation.
   * @param {ArrayLike<number>} [workgroups] - Numeric workgroups parameter retained by this operation.
   * @param {ComputePassOverrides} [overrides] - Structured overrides value retained by this operation.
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
 * Describes command encoder like data exchanged with the Casimir SDK.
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
 * Describes render graph pass data exchanged with the Casimir SDK.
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
   * Whether pass is enabled for RenderGraphPass.
   */

  pass?: { record?: RenderPassCallback; execute?: RenderPassCallback; isComputePass?: boolean; asyncCompute?: boolean };
  /**
   * Structured callback value retained by RenderGraphPass.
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
   * Whether async compute is enabled for RenderGraphPass.
   */

  asyncCompute?: boolean;
  /**
   * Category selected for this item.
   */

  kind?: string;
  /**
   * Numeric VRS parameter retained by RenderGraphPass.
   */

  vrs?: { image?: TextureResource; baseRate?: string; combiner?: string | number };
}
/**
 * Describes render graph context data exchanged with the Casimir SDK.
 */

export interface RenderGraphContext extends PassRecordContext {
/**
 * Native Casimir GPU device that owns and executes the resource.
 */

device: NativeGpuDevice;
/**
 * Structured graph value retained by RenderGraphContext.
 */

graph: RenderGraph;
/**
 * Text identifying pass ID for RenderGraphContext.
 */

passId: string;
/**
 * Text identifying resources for RenderGraphContext.
 */

resources: Map<string, { resource: TextureResource }>;
}
/**
 * Describes render graph pass inspection data exchanged with the Casimir SDK.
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
   * Whether executed is enabled for RenderGraphPassInspection.
   */

  readonly executed: boolean;
  /**
   * Text identifying skipped reason for RenderGraphPassInspection.
   */

  readonly skippedReason: string | null;
  /**
   * Text identifying degraded reason for RenderGraphPassInspection.
   */

  readonly degradedReason: string | null;
  /**
   * Category selected for this item.
   */

  readonly kind: string;
  /**
   * Whether async compute is enabled for RenderGraphPassInspection.
   */

  readonly asyncCompute: boolean;
  /**
   * Numeric fence value parameter retained by RenderGraphPassInspection.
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
 * Describes render graph transient inspection data exchanged with the Casimir SDK.
 */

export interface RenderGraphTransientInspection {
  /**
   * Text identifying key for RenderGraphTransientInspection.
   */

  readonly key: string;
  /**
   * Numeric handle parameter retained by RenderGraphTransientInspection.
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
   * Text identifying first pass for RenderGraphTransientInspection.
   */

  readonly firstPass: string | null;
  /**
   * Text identifying last pass for RenderGraphTransientInspection.
   */

  readonly lastPass: string | null;
}
/**
 * Describes render graph inspection data exchanged with the Casimir SDK.
 */

export interface RenderGraphInspection {
  /**
   * Name used to identify this object in diagnostics.
   */

  readonly name: string;
  /**
   * Numeric frame parameter retained by RenderGraphInspection.
   */

  readonly frame: number;
  /**
   * timings bound used by RenderGraphInspection.
   */

  readonly timings: RenderGraphTiming;
  /**
   * Ordered passes values consumed by RenderGraphInspection.
   */

  readonly passes: readonly RenderGraphPassInspection[];
  /**
   * Whether last recorded is enabled for RenderGraphInspection.
   */

  readonly lastRecorded: readonly { id: string; name: string; kind: string; asyncCompute: boolean }[];
  /**
   * Ordered transients values consumed by RenderGraphInspection.
   */

  readonly transients: readonly RenderGraphTransientInspection[];
}
/**
 * Reports render graph diagnostic snapshot values returned by the operation.
 */

export interface RenderGraphDiagnosticSnapshot {
  /**
   * Structured schema version value retained by RenderGraphDiagnosticSnapshot.
   */

  readonly schemaVersion: '2.0.0';
  /**
   * Numeric frame parameter retained by RenderGraphDiagnosticSnapshot.
   */

  readonly frame: number;
  /**
   * Numeric render size parameter retained by RenderGraphDiagnosticSnapshot.
   */

  readonly renderSize: readonly [number, number];
  /**
   * Numeric display size parameter retained by RenderGraphDiagnosticSnapshot.
   */

  readonly displaySize: readonly [number, number];
  /**
   * Numeric render scale parameter retained by RenderGraphDiagnosticSnapshot.
   */

  readonly renderScale: number;
  /**
   * Whether g buffer active is enabled for RenderGraphDiagnosticSnapshot.
   */

  readonly gBufferActive: boolean;
  /**
   * Whether VRS is enabled for RenderGraphDiagnosticSnapshot.
   */

  readonly vrs: {
    readonly enabled: boolean;
    readonly baseRate: string | null;
    readonly combiner: string | null;
    readonly tileSize: number;
  };
  /**
   * Numeric descriptors parameter retained by RenderGraphDiagnosticSnapshot.
   */

  readonly descriptors: {
    readonly activeResourceCount: number;
    readonly maxSrvDescriptors: number;
    readonly maxUavDescriptors: number;
    readonly cachedTextures: number;
    readonly cachedGeometries: number;
  };
  /**
   * Numeric memory parameter retained by RenderGraphDiagnosticSnapshot.
   */

  readonly memory: Readonly<Record<string, number | null>>;
  /**
   * Whether vendor is enabled for RenderGraphDiagnosticSnapshot.
   */

  readonly vendor: {
    readonly dlssSrEvaluated: boolean;
    readonly dlssRrEvaluated: boolean;
    readonly fsr3Evaluated: boolean;
    readonly reflexMode: number;
  };
  /**
   * Ordered passes values consumed by RenderGraphDiagnosticSnapshot.
   */

  readonly passes: readonly RenderGraphPassInspection[];
  /**
   * Ordered transients values consumed by RenderGraphDiagnosticSnapshot.
   */

  readonly transients: readonly RenderGraphTransientInspection[];
  /**
   * Selection for last error accepted by RenderGraphDiagnosticSnapshot.
   */

  readonly lastError: Readonly<DeviceErrorRecord> | null;
}
/**
 * Ordered graph of render and compute passes with dependency and transient-resource management.
 */

export class RenderGraph {
  /**
   * Creates a RenderGraph; supplied values configure device, options.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {{ name?: string }} [options] - Options controlling this operation.
   */
  constructor(device: NativeGpuDevice, options?: { name?: string });
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device: NativeGpuDevice;
  /**
   * Numeric frame parameter retained by RenderGraph.
   */

  frame: number;
  /**
   * Adds the supplied input to this RenderGraph.
   * @param {RenderGraphPass | RenderPassCallback} pass - Selection for pass accepted by this operation.
   * @returns {string} Returns the textual result produced by the operation.
   */
  addPass(pass: RenderGraphPass | RenderPassCallback): string;
  /**
   * Adds the supplied input to this RenderGraph.
   * @param {string | RenderGraphPass} reference - Text identifying reference for this operation.
   * @param {RenderGraphPass | RenderPassCallback} pass - Selection for pass accepted by this operation.
   * @returns {string} Returns the textual result produced by the operation.
   */
  insertPassBefore(reference: string | RenderGraphPass, pass: RenderGraphPass | RenderPassCallback): string;
  /**
   * Removes the identified item from this RenderGraph.
   * @param {string | RenderGraphPass} reference - Text identifying reference for this operation.
   * @returns {RenderGraphPass} Returns the RenderGraphPass value produced by the member.
   */
  removePass(reference: string | RenderGraphPass): RenderGraphPass;
  /**
   * Sets the pass enabled represented by this RenderGraph.
   * @param {string | RenderGraphPass} reference - Text identifying reference for this operation.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this instance for method chaining.
   */
  setPassEnabled(reference: string | RenderGraphPass, enabled: boolean): this;
  /**
   * Sets the shading rate represented by this RenderGraph.
   * @param {string | RenderGraphPass} reference - Text identifying reference for this operation.
   * @param {{ image: TextureResource; baseRate?: string; combiner?: string | number }} options - Options controlling this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setShadingRate(reference: string | RenderGraphPass, options: { image: TextureResource; baseRate?: string; combiner?: string | number }): this;
  /**
   * Releases or resets resources controlled by RenderGraph.
   * @param {string | RenderGraphPass} reference - Text identifying reference for this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  clearShadingRate(reference: string | RenderGraphPass): this;
  /**
   * Sets the pass dependencies represented by this RenderGraph.
   * @param {RenderGraphPassReference} reference - Structured reference value retained by this operation.
   * @param {readonly RenderGraphPassReference[]} dependencies - Operations that must complete before this one. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setPassDependencies(reference: RenderGraphPassReference, dependencies: readonly RenderGraphPassReference[]): this;
  /**
   * Releases or resets resources controlled by RenderGraph.
   * @returns {this} Returns this instance for method chaining.
   */
  clearPasses(): this;
  /**
   * Records the record command through RenderGraph.
   * @param {T} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Structured context value retained by this operation.
   * @returns {T} Returns the T value produced by the member.
   */
  record<T extends BinaryCommandEncoder | CommandEncoderLike>(encoder: T, context?: PassRecordContext): T;
  /**
   * Invokes the inspect operation on RenderGraph.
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
   * Creates a GpuResourceCache; supplied values configure device.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   */
  constructor(device: NativeGpuDevice);
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device: NativeGpuDevice;
  /**
   * Numeric info parameter retained by GpuResourceCache.
   */

  info: { geometries: number; textures: number; buffers: number; pipelines: number };
  /**
   * Returns the geometry represented by this GpuResourceCache.
   * @param {BufferGeometry | Mesh} owner - Selection for owner accepted by this operation.
   * @returns {GeometryCacheRecord} Returns the GeometryCacheRecord value produced by the member.
   */
  getGeometry(owner: BufferGeometry | Mesh): GeometryCacheRecord;
  /**
   * Invokes the ensure texture operation on GpuResourceCache.
   * @param {Texture} texture - Structured texture value retained by this operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  ensureTexture(texture: Texture): TextureResource;
  /**
   * Returns the descriptor index represented by this GpuResourceCache.
   * @param {BufferResource | TextureResource} resource - Native GPU resource.
   * @param {'srv' | 'uav'} [view] - Selection for view accepted by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  getDescriptorIndex(resource: BufferResource | TextureResource, view?: 'srv' | 'uav'): number;
  /**
   * Returns the pipeline represented by this GpuResourceCache.
   * @param {string} key - Text identifying key for this operation.
   * @returns {PipelineResource | null} Returns the PipelineResource value, or null when unavailable.
   */
  getPipeline(key: string): PipelineResource | null;
  /**
   * Sets the pipeline represented by this GpuResourceCache.
   * @param {string} key - Text identifying key for this operation.
   * @param {PipelineResource} pipeline - Native pipeline GPU resource used by this operation.
   * @returns {PipelineResource} Returns the PipelineResource value produced by the member.
   */
  setPipeline(key: string, pipeline: PipelineResource): PipelineResource;
  /**
   * Releases native resources held by this GpuResourceCache.
   * @param {BufferGeometry | Mesh} owner - Selection for owner accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  releaseGeometry(owner: BufferGeometry | Mesh): void;
  /**
   * Releases native resources held by this GpuResourceCache.
   * @param {Texture} texture - Structured texture value retained by this operation.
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
 * Creates a BuiltinPipelines; supplied values configure device, cache.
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
 * Invokes the pack operation on BuiltinPipelines.
 * @param {UniformMap} values - Structured values value retained by this operation.
 * @param {ShaderReflection} [reflection] - Structured reflection value retained by this operation.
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
   * Controls whether NativeRendererOptions uses vas.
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
   * Numeric pixel ratio parameter retained by NativeRendererOptions.
   */

  pixelRatio?: number;
  /**
   * Numeric clear color parameter retained by NativeRendererOptions.
   */

  clearColor?: number | string | Color;
  /**
   * Numeric clear alpha parameter retained by NativeRendererOptions.
   */

  clearAlpha?: number;
  /**
   * Selection for composite mode accepted by NativeRendererOptions.
   */

  compositeMode?: 'replace' | 'alpha' | 'additive' | 'multiply';
}
/**
 * Three-compatible renderer that records scenes into an explicit native render graph.
 */

export class NativeRenderer {
  /**
   * Creates a NativeRenderer; supplied values configure options.
   * @param {NativeRendererOptions} [options] - Options controlling this operation.
   */
  constructor(options?: NativeRendererOptions);
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  readonly device: NativeGpuDevice;
  /**
   * Selection for backend accepted by NativeRenderer.
   */

  readonly backend: 'd3d12' | 'vulkan' | 'metal' | 'unsupported';
  /**
   * Controls whether NativeRenderer uses native.
   */

  readonly isNative: boolean;
  /**
   * Selection for dom element accepted by NativeRenderer.
   */

  readonly domElement: HTMLCanvasElement | OffscreenCanvas | null;
  /**
   * Structured render graph value retained by NativeRenderer.
   */

  readonly renderGraph: RenderGraph;
  /**
   * Structured acceleration structures value retained by NativeRenderer.
   */

  readonly accelerationStructures: AccelerationStructureManager;
  /**
   * Selection for g buffer pipeline accepted by NativeRenderer.
   */

  readonly gBufferPipeline: NativeGBufferPipeline | null;
  /**
   * Selection for g buffer accepted by NativeRenderer.
   */

  gBuffer: GBufferTargets | null;
  /**
   * Whether g buffer enabled is enabled for NativeRenderer.
   */

  gBufferEnabled: boolean;
  /**
   * Numeric info parameter retained by NativeRenderer.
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
   * Numeric pixel ratio parameter retained by NativeRenderer.
   */

  pixelRatio: number;
  /**
   * Numeric render scale parameter retained by NativeRenderer.
   */

  renderScale: number;
  /**
   * Returns the y for NativeRenderer.
   * @param {Scene} [scene] - Structured scene value retained by this operation.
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
   * @param {number} pixelRatio - Numeric pixel ratio parameter retained by this operation.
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
   * Releases or resets resources controlled by NativeRenderer.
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
   * @param {number} [alpha] - Numeric alpha parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setClearColor(color: number | string | Color, alpha?: number): this;
  /**
   * Invokes the render operation on NativeRenderer.
   * @param {Scene} scene - Structured scene value retained by this operation.
   * @param {Camera} camera - Structured camera value retained by this operation.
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
   * Invokes the inspect render graph operation on NativeRenderer.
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
   * Releases or resets resources controlled by NativeRenderer.
   * @returns {this} Returns this instance for method chaining.
   */
  clearJitter(): this;
  /**
   * Updates the ray tracing scene state of this NativeRenderer.
   * @param {Scene} scene - Structured scene value retained by this operation.
   * @param {{ encoder?: BinaryCommandEncoder }} [options] - Options controlling this operation.
   * @returns {AccelerationSceneRecord | null} Returns the AccelerationSceneRecord value, or null when unavailable.
   */
  updateRayTracingScene(scene: Scene, options?: { encoder?: BinaryCommandEncoder }): AccelerationSceneRecord | null;
  /**
   * Sets the animation loop represented by this NativeRenderer.
   * @param {((time: number, frame: null) => void) | null} callback - Numeric callback parameter retained by this operation.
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
   * Whether allow update is enabled for MeshletAssetOptions.
   */

  allowUpdate?: boolean;
}
/**
 * Describes packed meshlet buffers data exchanged with the Casimir SDK.
 */

export interface PackedMeshletBuffers {
  /**
   * Structured vertex data value retained by PackedMeshletBuffers.
   */

  vertexData?: Float32Array;
  /**
   * Structured vertex indices value retained by PackedMeshletBuffers.
   */

  vertexIndices?: Uint32Array;
  /**
   * Structured triangles value retained by PackedMeshletBuffers.
   */

  triangles?: Uint32Array;
  /**
   * Structured triangle indices value retained by PackedMeshletBuffers.
   */

  triangleIndices?: Uint32Array;
  /**
   * Structured meshlets value retained by PackedMeshletBuffers.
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
   * Controls whether MeshletAsset uses meshlet asset.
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
   * Selection for vertex data accepted by MeshletAsset.
   */

  vertexData: Float32Array | null;
  /**
   * Selection for vertex indices accepted by MeshletAsset.
   */

  vertexIndices: Uint32Array | null;
  /**
   * Selection for triangles accepted by MeshletAsset.
   */

  triangles: Uint32Array | null;
  /**
   * Selection for triangle indices accepted by MeshletAsset.
   */

  triangleIndices: Uint32Array | null;
  /**
   * Selection for meshlets accepted by MeshletAsset.
   */

  meshlets: Uint8Array | null;
  /**
   * Native GPU buffers GPU resource used by MeshletAsset.
   */

  gpuBuffers: Partial<Record<'vertexData' | 'vertexIndices' | 'triangles' | 'triangleIndices' | 'meshlets', BufferResource>>;
  /**
   * Numeric srv indices parameter retained by MeshletAsset.
   */

  srvIndices: Partial<Record<'vertexData' | 'vertexIndices' | 'triangles' | 'triangleIndices' | 'meshlets', number>>;
  /**
   * Invokes the from geometry operation on MeshletAsset.
   * @param {BufferGeometry} geometry - Structured geometry value retained by this operation.
   * @param {MeshletAssetOptions} [options] - Options controlling this operation.
   * @returns {MeshletAsset} Returns the MeshletAsset value produced by the member.
   */
  static fromGeometry(geometry: BufferGeometry, options?: MeshletAssetOptions): MeshletAsset;
  /**
   * Invokes the from packed operation on MeshletAsset.
   * @param {PackedMeshletBuffers} packed - Structured packed value retained by this operation.
   * @returns {MeshletAsset} Returns the MeshletAsset value produced by the member.
   */
  static fromPacked(packed: PackedMeshletBuffers): MeshletAsset;
  /**
   * Invokes the upload operation on MeshletAsset.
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
   * Creates a MeshletMesh; supplied values configure asset, material, options.
   * @param {MeshletAsset} asset - Structured asset value retained by this operation.
   * @param {MeshBasicMaterial | MeshStandardMaterial | HLSLMaterial} [material] - Material assigned to the renderable object. supplied to this operation.
   * @param {{ frustumCulled?: boolean; coneCulling?: boolean; statistics?: boolean; indirectArgsBuffer?: BufferResource | null; indirectCountBuffer?: BufferResource | null; indirectMaxCommandCount?: number; }} [options] - Options controlling this operation.
   */
  constructor(asset: MeshletAsset, material?: MeshBasicMaterial | MeshStandardMaterial | HLSLMaterial, options?: {
    frustumCulled?: boolean; coneCulling?: boolean; statistics?: boolean;
    indirectArgsBuffer?: BufferResource | null; indirectCountBuffer?: BufferResource | null;
    indirectMaxCommandCount?: number;
  });
  /**
   * Controls whether MeshletMesh uses meshlet mesh.
   */

  readonly isMeshletMesh: true;
  /**
   * Structured asset value retained by MeshletMesh.
   */

  asset: MeshletAsset;
  /**
   * Material assigned to the renderable object.
   */

  material: MeshBasicMaterial | MeshStandardMaterial | HLSLMaterial;
  /**
   * Whether frustum culled is enabled for MeshletMesh.
   */

  frustumCulled: boolean;
  /**
   * Whether cone culling is enabled for MeshletMesh.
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
   * Releases or resets resources controlled by MeshletMesh.
   * @param {NativeGpuDevice} [device] - Native Casimir GPU device that owns and executes the resource.
   * @returns {this} Returns this instance for method chaining.
   */
  resetStatistics(device?: NativeGpuDevice): this;
  /**
   * Invokes the cast ray operation on MeshletMesh.
   * @param {Vector3} origin - Structured origin value retained by this operation.
   * @param {Vector3} direction - Structured direction value retained by this operation.
   * @param {number} [near] - Numeric near parameter retained by this operation.
   * @param {number} [far] - Numeric far parameter retained by this operation.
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
 * Reports acceleration scene record values returned by the operation.
 */

export interface AccelerationSceneRecord {
  /**
   * Selection for TLAS accepted by AccelerationSceneRecord.
   */

  tlas: TlasResource | null;
  /**
   * Zero-based srv index used by AccelerationSceneRecord.
   */

  srvIndex: number;
  /**
   * Numeric mapping parameter retained by AccelerationSceneRecord.
   */

  mapping: Map<number, { object: Mesh | MeshletMesh; instanceIndex: number; blas: BufferResource }>;
}
/**
 * Manages DXR 1.1 bottom-level geometry and top-level scene acceleration structures.
 */

export class AccelerationStructureManager {
  /**
   * Creates an AccelerationStructureManager; supplied values configure device, cache.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {GpuResourceCache} cache - Native cache GPU resource used by this operation.
   */
  constructor(device: NativeGpuDevice, cache: GpuResourceCache);
  /**
   * Numeric stats parameter retained by AccelerationStructureManager.
   */

  readonly stats: {
    createBLAS: number; updateBLAS: number; createTLAS: number; updateTLAS: number;
    blasResources: number; tlasResources: number;
  };
  /**
   * Invokes the ensure operation on AccelerationStructureManager.
   * @param {Scene} scene - Structured scene value retained by this operation.
   * @param {BinaryCommandEncoder | { encoder?: BinaryCommandEncoder }} [options] - Options controlling this operation.
   * @returns {AccelerationSceneRecord | null} Returns the AccelerationSceneRecord value, or null when unavailable.
   */
  ensure(scene: Scene, options?: BinaryCommandEncoder | { encoder?: BinaryCommandEncoder }): AccelerationSceneRecord | null;
  /**
   * Returns the instance for AccelerationStructureManager.
   * @param {Scene} scene - Structured scene value retained by this operation.
   * @param {number} instanceId - Numeric instance ID parameter retained by this operation.
   * @returns {{ object: Mesh | MeshletMesh; instanceIndex: number } | null} Returns the { object: Mesh | MeshletMesh; instanceIndex: number } value, or null when unavailable.
   */
  resolveInstance(scene: Scene, instanceId: number): { object: Mesh | MeshletMesh; instanceIndex: number } | null;
  /**
   * Returns the current value from AccelerationStructureManager.
   * @param {Scene} scene - Structured scene value retained by this operation.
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
   * Whether async compute is enabled for RayTracingPassOptions.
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
   * Text identifying HLSL source for RayTracingPassOptions.
   */

  hlslSource?: string;
  /**
   * Text identifying ray gen entry for RayTracingPassOptions.
   */

  rayGenEntry?: string;
  /**
   * Text identifying miss entry for RayTracingPassOptions.
   */

  missEntry?: string;
  /**
   * Text identifying closest hit entry for RayTracingPassOptions.
   */

  closestHitEntry?: string;
  /**
   * Text identifying entry point for RayTracingPassOptions.
   */

  entryPoint?: string;
  /**
   * Output resource or value.
   */

  output?: Texture | StorageBuffer | TextureResource | BufferResource | null;
  /**
   * Numeric constants parameter retained by RayTracingPassOptions.
   */

  constants?: number[] | null;
}
/**
 * DXR 1.1 ray-tracing pass using ray-tracing pipeline state objects or inline RayQuery.
 */

export class RayTracingPass {
  /**
   * Creates a RayTracingPass; supplied values configure options.
   * @param {RayTracingPassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: RayTracingPassOptions);
  /**
   * Controls whether RayTracingPass uses ray tracing pass.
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
   * Whether async compute is enabled for RayTracingPass.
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
   * @param {PassRecordContext} [context] - Structured context value retained by this operation.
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
   * Creates a RayTracingBlitPass; supplied values configure tracingPass, frameTarget, options.
   * @param {RayTracingPass} tracingPass - Structured tracing pass value retained by this operation.
   * @param {TextureResource} frameTarget - Native frame target GPU resource used by this operation.
   * @param {{ id?: string; name?: string; targetWidth?: number; targetHeight?: number; margin?: number; }} [options] - Options controlling this operation.
   */
  constructor(tracingPass: RayTracingPass, frameTarget: TextureResource, options?: {
    id?: string; name?: string; targetWidth?: number; targetHeight?: number; margin?: number;
  });
  /**
   * Controls whether RayTracingBlitPass uses ray tracing blit pass.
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
   * Numeric margin parameter retained by RayTracingBlitPass.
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
   * @param {PassRecordContext} [context] - Structured context value retained by this operation.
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
 * Describes GPU ray hit data exchanged with the Casimir SDK.
 */

export interface GpuRayHit {
  /**
   * Numeric distance parameter retained by GpuRayHit.
   */

  distance: number;
  /**
   * Structured point value retained by GpuRayHit.
   */

  point: Vector3;
  /**
   * Selection for object accepted by GpuRayHit.
   */

  object: Mesh | MeshletMesh;
  /**
   * Numeric instance ID parameter retained by GpuRayHit.
   */

  instanceId: number;
  /**
   * Zero-based face index used by GpuRayHit.
   */

  faceIndex: number;
  /**
   * Numeric barycentrics parameter retained by GpuRayHit.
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
   * Controls whether GpuRaycaster uses gpu raycaster.
   */

  readonly isGpuRaycaster: true;
  /**
   * Structured origin value retained by GpuRaycaster.
   */

  origin: Vector3;
  /**
   * Structured direction value retained by GpuRaycaster.
   */

  direction: Vector3;
  /**
   * Numeric near parameter retained by GpuRaycaster.
   */

  near: number;
  /**
   * Numeric far parameter retained by GpuRaycaster.
   */

  far: number;
  /**
   * Numeric layers parameter retained by GpuRaycaster.
   */

  layers: { mask: number };
  /**
   * Bit mask controlling which instances participate.
   */

  mask: number;
  /**
   * Numeric last GPU hits parameter retained by GpuRaycaster.
   */

  lastGpuHits: Array<{
    hit: number; instanceId: number; primitiveIndex: number; distance: number;
    barycentrics: [number, number];
  }>;
  /**
   * Sets the value represented by GpuRaycaster.
   * @param {Vector3} origin - Structured origin value retained by this operation.
   * @param {Vector3} direction - Structured direction value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(origin: Vector3, direction: Vector3): this;
  /**
   * Sets the from camera represented by this GpuRaycaster.
   * @param {{ x: number; y: number }} ndc - Normalized device coordinates in x and y order.
   * @param {Camera} camera - Structured camera value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromCamera(ndc: { x: number; y: number }, camera: Camera): this;
  /**
   * Computes intersect scene async results for GpuRaycaster.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @param {Scene} scene - Structured scene value retained by this operation.
   * @returns {Promise<GpuRayHit | null>} Resolves with the GpuRayHit | null result.
   */
  intersectSceneAsync(renderer: NativeRenderer, scene: Scene): Promise<GpuRayHit | null>;
  /**
   * Computes intersect rays async results for GpuRaycaster.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @param {Scene} scene - Structured scene value retained by this operation.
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
