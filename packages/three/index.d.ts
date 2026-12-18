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

/** Base for parametric curves consumed by upstream geometry classes. */
export class Curve<T> {
  /** Creates an empty parametric curve. */
  constructor();
  /** Samples a point at normalized curve position. */
  getPoint(t: number, optionalTarget?: T): T;
}

/** Catmull-Rom spline through an ordered list of 3D points. */
export class CatmullRomCurve3 extends Curve<Vector3> {
  /** Creates a spline through points with the requested parameterization. */
  constructor(points?: Vector3[], closed?: boolean, curveType?: 'centripetal' | 'chordal' | 'catmullrom', tension?: number);
  /** Control points defining the spline. */
  points: Vector3[];
  /** Whether the final point connects back to the first. */
  closed: boolean;
}

/** Closed 2D path used by extrusion and shape geometry. */
export class Shape {
  /** Creates an empty two-dimensional shape. */
  constructor(points?: Vector2[]);
  /** Moves the current contour to a position. */
  moveTo(x: number, y: number): this;
  /** Adds a straight segment to the contour. */
  lineTo(x: number, y: number): this;
  /** Closes the current contour. */
  closePath(): this;
}

/** Tube mesh sampled along a curve. */
export class TubeGeometry extends BufferGeometry {
  /** Sweeps a circular cross-section along a curve. */
  constructor(path: Curve<Vector3>, tubularSegments?: number, radius?: number, radialSegments?: number, closed?: boolean);
  /** Parameters used to build the mesh. */
  parameters: { path: Curve<Vector3>; tubularSegments: number; radius: number; radialSegments: number; closed: boolean };
}

/** Mesh produced by extruding a 2D shape. */
export class ExtrudeGeometry extends BufferGeometry {
  /** Extrudes two-dimensional shapes with optional bevels. */
  constructor(shapes: Shape | Shape[], options?: { depth?: number; bevelEnabled?: boolean; bevelSize?: number; bevelThickness?: number; bevelSegments?: number });
}

/** Infinite-looking reference grid represented as LineSegments. */
export class GridHelper extends LineSegments {
  /** Creates a colored grid as line segments. */
  constructor(size?: number, divisions?: number, color1?: Color | number, color2?: Color | number);
}

/** Three colored world-axis LineSegments. */
export class AxesHelper extends LineSegments {
  /** Creates three axis segments with the requested length. */
  constructor(size?: number);
}

/** Updating world-space box outline around an Object3D. */
export class BoxHelper extends LineSegments {
  /** Creates an outline around an object. */
  constructor(object?: Object3D, color?: Color | number);
  /** Recomputes the outline from an object hierarchy. */
  setFromObject(object: Object3D): this;
  /** Updates the outline from its remembered object. */
  update(): void;
}

/** Material that visualizes world normals instead of lighting them. */
export class MeshNormalMaterial extends Material {
  /** Creates an unlit material displaying world normals. */
  constructor(parameters?: MaterialParameters);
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
   * Creates the native wrapper and prepares its resource bindings.
   * @param {number} [x] - X component of the value represented by this operation.
   * @param {number} [y] - Y component of the value represented by this operation.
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
   * Read-only type-guard flag for the `isVector2` capability check.
   */

  readonly isVector2: true;
  /**
   * Sets the value represented by Vector2.
   * @param {number} x - X component of the value represented by this operation.
   * @param {number} y - Y component of the value represented by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(x: number, y: number): this;
  /**
   * Copies every component of the source Vector2 into this instance.
   * @param {Vector2} v - Target vector whose components are read or written.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(v: Vector2): this;
  /**
   * Returns a new independent Vector2 cloned from this object.
   * @returns {Vector2}
   */
  clone(): Vector2;
  /**
   * Adds the supplied input to this Vector2.
   * @param {Vector2} v - Target vector whose components are read or written.
   * @returns {this} Returns this instance for method chaining.
   */
  add(v: Vector2): this;
  /**
   * Subtracts the supplied value from Vector2.
   * @param {Vector2} v - Target vector whose components are read or written.
   * @returns {this} Returns this instance for method chaining.
   */
  sub(v: Vector2): this;
  /**
   * Multiplies each component of Vector2 by the supplied scalar.
   * @param {number} s - Scale or source value consumed by the calculation.
   * @returns {this} Returns this instance for method chaining.
   */
  multiplyScalar(s: number): this;
  /**
   * Returns the magnitude represented by Vector2.
   * @returns {number} Returns the scalar quantity computed by this call.
   */
  length(): number;
  /**
   * Normalizes Vector2 and returns it for chaining.
   * @returns {this} Returns this instance for method chaining.
   */
  normalize(): this;
  /**
   * Returns the dot product of Vector2 and the supplied operand.
   * @param {Vector2} v - Target vector whose components are read or written.
   * @returns {number} Returns the scalar quantity computed by this call.
   */
  dot(v: Vector2): number;
  /**
   * Returns the distance from Vector2 to the supplied point.
   * @param {Vector2} v - Target vector whose components are read or written.
   * @returns {number} Returns the scalar quantity computed by this call.
   */
  distanceTo(v: Vector2): number;
  /**
   * Copies the components of Vector2 into an array.
   * @param {number[]} [a] - First vector or scalar operand.
   * @param {number} [o] - Origin point of the ray or segment.
   * @returns {number[]}
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * A three-dimensional vector with Euclidean geometry operations.
 */

export class Vector3 {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {number} [x] - X component of the value represented by this operation.
   * @param {number} [y] - Y component of the value represented by this operation.
   * @param {number} [z] - Z component of the value represented by this operation.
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
   * Read-only type-guard flag for the `isVector3` capability check.
   */

  readonly isVector3: true;
  /**
   * Sets the value represented by Vector3.
   * @param {number} x - X component of the value represented by this operation.
   * @param {number} y - Y component of the value represented by this operation.
   * @param {number} z - Z component of the value represented by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(x: number, y: number, z: number): this;
  /**
   * Sets the scalar represented by this Vector3.
   * @param {number} s - Scale or source value consumed by the calculation.
   * @returns {this} Returns this instance for method chaining.
   */
  setScalar(s: number): this;
  /**
   * Copies every component of the source Vector3 into this instance.
   * @param {Vector3} v - Target vector whose components are read or written.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(v: Vector3): this;
  /**
   * Returns a new independent Vector3 cloned from this object.
   * @returns {Vector3}
   */
  clone(): Vector3;
  /**
   * Adds the supplied input to this Vector3.
   * @param {Vector3} v - Target vector whose components are read or written.
   * @returns {this} Returns this instance for method chaining.
   */
  add(v: Vector3): this;
  /**
   * Subtracts the supplied value from Vector3.
   * @param {Vector3} v - Target vector whose components are read or written.
   * @returns {this} Returns this instance for method chaining.
   */
  sub(v: Vector3): this;
  /**
   * Multiplies each component of Vector3 by the supplied scalar.
   * @param {number} s - Scale or source value consumed by the calculation.
   * @returns {this} Returns this instance for method chaining.
   */
  multiplyScalar(s: number): this;
  /**
   * Returns the dot product of Vector3 and the supplied operand.
   * @param {Vector3} v - Target vector whose components are read or written.
   * @returns {number} Returns the scalar quantity computed by this call.
   */
  dot(v: Vector3): number;
  /**
   * Replaces Vector3 with the cross product of its components and the supplied vector.
   * @param {Vector3} v - Target vector whose components are read or written.
   * @returns {this} Returns this instance for method chaining.
   */
  cross(v: Vector3): this;
  /**
   * Returns the magnitude represented by Vector3.
   * @returns {number} Returns the scalar quantity computed by this call.
   */
  length(): number;
  /**
   * Normalizes Vector3 and returns it for chaining.
   * @returns {this} Returns this instance for method chaining.
   */
  normalize(): this;
  /**
   * Returns the distance from Vector3 to the supplied point.
   * @param {Vector3} v - Target vector whose components are read or written.
   * @returns {number} Returns the scalar quantity computed by this call.
   */
  distanceTo(v: Vector3): number;
  /**
   * Applies matrix4 to the values held by Vector3.
   * @param {Matrix4} m - 4x4 transformation matrix applied by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  applyMatrix4(m: Matrix4): this;
  /**
   * Applies quaternion to the values held by Vector3.
   * @param {Quaternion} q - Quaternion operand used by the calculation.
   * @returns {this} Returns this instance for method chaining.
   */
  applyQuaternion(q: Quaternion): this;
  /**
   * Reads components from the supplied array into Vector3.
   * @param {ArrayLike<number>} a - First vector or scalar operand.
   * @param {number} [o] - Origin point of the ray or segment.
   * @returns {this} Returns this instance for method chaining.
   */
  fromArray(a: ArrayLike<number>, o?: number): this;
  /**
   * Copies the components of Vector3 into an array.
   * @param {number[]} [a] - First vector or scalar operand.
   * @param {number} [o] - Origin point of the ray or segment.
   * @returns {number[]}
   */
  toArray(a?: number[], o?: number): number[];
  /**
   * Tests component-wise equality between Vector3 and the supplied value.
   * @param {Vector3} v - Target vector whose components are read or written.
   * @returns {boolean} Returns true when the native operation accepts the request.
   */
  equals(v: Vector3): boolean;
}
/**
 * A four-dimensional vector of numbers.
 */

export class Vector4 {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {number} [x] - X component of the value represented by this operation.
   * @param {number} [y] - Y component of the value represented by this operation.
   * @param {number} [z] - Z component of the value represented by this operation.
   * @param {number} [w] - W component of the value represented by this operation.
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
   * @param {number} x - X component of the value represented by this operation.
   * @param {number} y - Y component of the value represented by this operation.
   * @param {number} z - Z component of the value represented by this operation.
   * @param {number} w - W component of the value represented by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(x: number, y: number, z: number, w: number): this;
  /**
   * Copies every component of the source Vector4 into this instance.
   * @param {Vector4} v - Target vector whose components are read or written.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(v: Vector4): this;
  /**
   * Returns a new independent Vector4 cloned from this object.
   * @returns {Vector4}
   */
  clone(): Vector4;
  /**
   * Multiplies each component of Vector4 by the supplied scalar.
   * @param {number} s - Scale or source value consumed by the calculation.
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
   * @param {number[]} [a] - First vector or scalar operand.
   * @param {number} [o] - Origin point of the ray or segment.
   * @returns {number[]}
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * A unit-quaternion value used to represent three-dimensional rotation.
 */

export class Quaternion {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {number} [x] - X component of the value represented by this operation.
   * @param {number} [y] - Y component of the value represented by this operation.
   * @param {number} [z] - Z component of the value represented by this operation.
   * @param {number} [w] - W component of the value represented by this operation.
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
   * @param {number} x - X component of the value represented by this operation.
   * @param {number} y - Y component of the value represented by this operation.
   * @param {number} z - Z component of the value represented by this operation.
   * @param {number} w - W component of the value represented by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  set(x: number, y: number, z: number, w: number): this;
  /**
   * Copies every component of the source Quaternion into this instance.
   * @param {Quaternion} q - Quaternion operand used by the calculation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(q: Quaternion): this;
  /**
   * Returns a new independent Quaternion cloned from this object.
   * @returns {Quaternion}
   */
  clone(): Quaternion;
  /**
   * Resets this matrix or quaternion to its identity transform.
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
   * @param {Quaternion} q - Quaternion operand used by the calculation.
   * @returns {this} Returns this instance for method chaining.
   */
  multiply(q: Quaternion): this;
  /**
   * Applies  to the values held by Quaternion.
   * @param {Quaternion} q - Quaternion operand used by the calculation.
   * @returns {this} Returns this instance for method chaining.
   */
  premultiply(q: Quaternion): this;
  /**
   * Sets this quaternion from a normalized rotation axis and angle in radians.
   * @param {Vector3} axis - Axis used by this call.
   * @param {number} angle - Angle used by this call.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromAxisAngle(axis: Vector3, angle: number): this;
  /**
   * Sets this quaternion from Euler angles in their stored order.
   * @param {Euler} e - Fifth vector component.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromEuler(e: Euler): this;
  /**
   * Sets this quaternion from a pure rotation matrix.
   * @param {Matrix4} m - 4x4 transformation matrix applied by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromRotationMatrix(m: Matrix4): this;
  /**
   * Interpolates this quaternion toward another by spherical linear interpolation.
   * @param {Quaternion} q - Quaternion operand used by the calculation.
   * @param {number} t - Interpolation factor in the range zero to one.
   * @returns {this} Returns this instance for method chaining.
   */
  slerp(q: Quaternion, t: number): this;
  /**
   * Returns the angle in radians from this vector to the target.
   * @param {Quaternion} q - Quaternion operand used by the calculation.
   * @returns {number} Returns the scalar quantity computed by this call.
   */
  angleTo(q: Quaternion): number;
  /**
   * Copies the components of Quaternion into an array.
   * @param {number[]} [a] - First vector or scalar operand.
   * @param {number} [o] - Origin point of the ray or segment.
   * @returns {number[]}
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * Euler rotation angles in radians with an axis order.
 */

export class Euler {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {number} [x] - X component of the value represented by this operation.
   * @param {number} [y] - Y component of the value represented by this operation.
   * @param {number} [z] - Z component of the value represented by this operation.
   * @param {string} [order] - Order used by this call.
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
   * Text identifier or label for `order`.
   */

  order: string;
  /**
   * Sets the value represented by Euler.
   * @param {number} x - X component of the value represented by this operation.
   * @param {number} y - Y component of the value represented by this operation.
   * @param {number} z - Z component of the value represented by this operation.
   * @param {string} [order] - Order used by this call.
   * @returns {this} Returns this instance for method chaining.
   */
  set(x: number, y: number, z: number, order?: string): this;
  /**
   * Copies every component of the source Euler into this instance.
   * @param {Euler} e - Fifth vector component.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(e: Euler): this;
  /**
   * Sets these Euler angles from the supplied quaternion.
   * @param {Quaternion} q - Quaternion operand used by the calculation.
   * @param {string} [order] - Order used by this call.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromQuaternion(q: Quaternion, order?: string): this;
  /**
   * Sets this quaternion from a pure rotation matrix.
   * @param {Matrix4} m - 4x4 transformation matrix applied by this operation.
   * @param {string} [order] - Order used by this call.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromRotationMatrix(m: Matrix4, order?: string): this;
  /**
   * Copies the components of Euler into an array.
   * @returns {(number | string)[]}
   */
  toArray(): (number | string)[];
}
/**
 * A column-major three-by-three matrix.
 */

export class Matrix3 {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {number[]} values - Values used by this call.
   */
  constructor(...values: number[]);
  /**
   * Column-major numeric matrix elements.
   */

  elements: number[];
  /**
   * Read-only type-guard flag for the `isMatrix3` capability check.
   */

  readonly isMatrix3: true;
  /**
   * Resets this matrix or quaternion to its identity transform.
   * @returns {this} Returns this instance for method chaining.
   */
  identity(): this;
  /**
   * Copies every component of the source Matrix3 into this instance.
   * @param {Matrix3} m - 4x4 transformation matrix applied by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(m: Matrix3): this;
  /**
   * Returns a new independent Matrix3 cloned from this object.
   * @returns {Matrix3}
   */
  clone(): Matrix3;
  /**
   * Replaces this matrix with its transpose.
   * @returns {this} Returns this instance for method chaining.
   */
  transpose(): this;
}
/**
 * A column-major four-by-four matrix for affine and projective transforms.
 */

export class Matrix4 {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {number[]} values - Values used by this call.
   */
  constructor(...values: number[]);
  /**
   * Column-major numeric matrix elements.
   */

  elements: number[];
  /**
   * Read-only type-guard flag for the `isMatrix4` capability check.
   */

  readonly isMatrix4: true;
  /**
   * Resets this matrix or quaternion to its identity transform.
   * @returns {this} Returns this instance for method chaining.
   */
  identity(): this;
  /**
   * Copies every component of the source Matrix4 into this instance.
   * @param {Matrix4} m - 4x4 transformation matrix applied by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(m: Matrix4): this;
  /**
   * Returns a new independent Matrix4 cloned from this object.
   * @returns {Matrix4}
   */
  clone(): Matrix4;
  /**
   * Applies  to the values held by Matrix4.
   * @param {Matrix4} m - 4x4 transformation matrix applied by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  multiply(m: Matrix4): this;
  /**
   * Applies  to the values held by Matrix4.
   * @param {Matrix4} m - 4x4 transformation matrix applied by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  premultiply(m: Matrix4): this;
  /**
   * Applies  to the values held by Matrix4.
   * @param {Vector3} p - First operand vector or matrix.
   * @param {Quaternion} q - Quaternion operand used by the calculation.
   * @param {Vector3} s - Scale or source value consumed by the calculation.
   * @returns {this} Returns this instance for method chaining.
   */
  compose(p: Vector3, q: Quaternion, s: Vector3): this;
  /**
   * Applies  to the values held by Matrix4.
   * @param {Vector3} p - First operand vector or matrix.
   * @param {Quaternion} q - Quaternion operand used by the calculation.
   * @param {Vector3} s - Scale or source value consumed by the calculation.
   * @returns {Quaternion}
   */
  decompose(p: Vector3, q: Quaternion, s: Vector3): Quaternion;
  /**
   * Creates a perspective for Matrix4.
   * @param {number} fov - Vertical field of view in radians.
   * @param {number} aspect - Aspect used by this call.
   * @param {number} near - Near clipping-plane distance in world units.
   * @param {number} far - Far clipping-plane distance in world units.
   * @returns {this} Returns this instance for method chaining.
   */
  makePerspective(fov: number, aspect: number, near: number, far: number): this;
  /**
   * Creates a orthographic for Matrix4.
   * @param {number} l - W coordinate of the first operand.
   * @param {number} r - Radius or right bound of the source region.
   * @param {number} t - Interpolation factor in the range zero to one.
   * @param {number} b - Second vector or scalar operand.
   * @param {number} n - First operand vector or matrix.
   * @param {number} f - Sixth vector component.
   * @returns {this} Returns this instance for method chaining.
   */
  makeOrthographic(l: number, r: number, t: number, b: number, n: number, f: number): this;
  /**
   * Orients the object so its forward axis points at a target.
   * @param {Vector3} eye - Camera position in world coordinates.
   * @param {Vector3} target - Operand consumed by this operation.
   * @param {Vector3} up - Up used by this call.
   * @returns {this} Returns this instance for method chaining.
   */
  lookAt(eye: Vector3, target: Vector3, up: Vector3): this;
  /**
   * Determinant using the native resources bound to the owning object.
   * @returns {number} Returns the scalar quantity computed by this call.
   */
  determinant(): number;
  /**
   * Replaces this matrix with its inverse when invertible.
   * @returns {this} Returns this instance for method chaining.
   */
  invert(): this;
  /**
   * Replaces this matrix with its transpose.
   * @returns {this} Returns this instance for method chaining.
   */
  transpose(): this;
  /**
   * Sets the position represented by this Matrix4.
   * @param {Vector3} p - First operand vector or matrix.
   * @returns {this} Returns this instance for method chaining.
   */
  setPosition(p: Vector3): this;
  /**
   * Reads components from the supplied array into Matrix4.
   * @param {ArrayLike<number>} a - First vector or scalar operand.
   * @param {number} [o] - Origin point of the ray or segment.
   * @returns {this} Returns this instance for method chaining.
   */
  fromArray(a: ArrayLike<number>, o?: number): this;
  /**
   * Copies the components of Matrix4 into an array.
   * @param {number[]} [a] - First vector or scalar operand.
   * @param {number} [o] - Origin point of the ray or segment.
   * @returns {number[]}
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * Linear RGB color with normalized channels.
 */

export class Color {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {number | string} [r] - Radius or right bound of the source region.
   * @param {number} [g] - Seventh vector component.
   * @param {number} [b] - Second vector or scalar operand.
   */
  constructor(r?: number | string, g?: number, b?: number);
  /**
   * Numeric setting or measurement for `r`.
   */

  r: number;
  /**
   * Numeric setting or measurement for `g`.
   */

  g: number;
  /**
   * Numeric setting or measurement for `b`.
   */

  b: number;
  /**
   * Sets the value represented by Color.
   * @param {number | string} r - Radius or right bound of the source region.
   * @param {number} [g] - Seventh vector component.
   * @param {number} [b] - Second vector or scalar operand.
   * @returns {this} Returns this instance for method chaining.
   */
  set(r: number | string, g?: number, b?: number): this;
  /**
   * Sets the hex represented by this Color.
   * @param {number} hex - Hex used by this call.
   * @returns {this} Returns this instance for method chaining.
   */
  setHex(hex: number): this;
  /**
   * Sets the rgb represented by this Color.
   * @param {number} r - Radius or right bound of the source region.
   * @param {number} g - Seventh vector component.
   * @param {number} b - Second vector or scalar operand.
   * @returns {this} Returns this instance for method chaining.
   */
  setRGB(r: number, g: number, b: number): this;
  /**
   * Copies every component of the source Color into this instance.
   * @param {Color} c - Third vector or scalar operand.
   * @returns {this} Returns this instance for method chaining.
   */
  copy(c: Color): this;
  /**
   * Returns a new independent Color cloned from this object.
   * @returns {Color}
   */
  clone(): Color;
  /**
   * Linearly interpolates this color toward `c` by `t` without clamping the result.
   * @param {Color} c - Target color.
   * @param {number} t - Linear interpolation fraction; values outside 0 through 1 extrapolate.
   * @returns {Color}
   */
  lerp(c: Color, t: number): Color;
  /**
   * Copies the components of Color into an array.
   * @param {number[]} [a] - First vector or scalar operand.
   * @param {number} [o] - Origin point of the ray or segment.
   * @returns {number[]}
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
 * Resets this box to an empty state with +Infinity minimum and -Infinity maximum bounds.
 * @returns {this} Returns this instance for method chaining.
 */
makeEmpty(): this;
/**
 * Expand by point using the native resources bound to the owning object.
 * @param {Vector2} p - First operand vector or matrix.
 * @returns {this} Returns this instance for method chaining.
 */
expandByPoint(p: Vector2): this;
/**
 * Returns the boolean result of this operation.
 * @param {Vector2} p - First operand vector or matrix.
 * @returns {boolean} Returns true when the native operation accepts the request.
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
   * Resets this box to an empty state with +Infinity minimum and -Infinity maximum bounds.
   * @returns {this} Returns this instance for method chaining.
   */
  makeEmpty(): this;
  /**
   * Computes the tightest box enclosing the supplied points.
   * @param {Vector3[]} points - Points that must be enclosed by the resulting bounds.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromPoints(points: Vector3[]): this;
  /**
   * Expand by point using the native resources bound to the owning object.
   * @param {Vector3} p - First operand vector or matrix.
   * @returns {this} Returns this instance for method chaining.
   */
  expandByPoint(p: Vector3): this;
  /**
   * Expands this volume to enclose the supplied volume or point.
   * @param {Box3} b - Second vector or scalar operand.
   * @returns {this} Returns this instance for method chaining.
   */
  union(b: Box3): this;
  /**
   * Applies matrix4 to the values held by Box3.
   * @param {Matrix4} m - 4x4 transformation matrix applied by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  applyMatrix4(m: Matrix4): this;
  /**
   * Returns the center represented by this Box3.
   * @param {Vector3} [v] - Target vector whose components are read or written.
   * @returns {Vector3}
   */
  getCenter(v?: Vector3): Vector3;
  /**
   * Returns the size represented by this Box3.
   * @param {Vector3} [v] - Target vector whose components are read or written.
   * @returns {Vector3}
   */
  getSize(v?: Vector3): Vector3;
  /**
   * Returns the boolean result of this operation.
   * @param {Vector3} p - First operand vector or matrix.
   * @returns {boolean} Returns true when the native operation accepts the request.
   */
  containsPoint(p: Vector3): boolean;
}
/**
 * Sphere defined by a center and radius.
 */

export class Sphere {
/**
 * Center point in local coordinates.
 */

center: Vector3;
/**
 * Radius in scene units.
 */

radius: number;
/**
 * Sets the value represented by Sphere.
 * @param {Vector3} c - Third vector or scalar operand.
 * @param {number} r - Radius or right bound of the source region.
 * @returns {this} Returns this instance for method chaining.
 */
set(c: Vector3, r: number): this;
/**
 * Returns the boolean result of this operation.
 * @param {Vector3} p - First operand vector or matrix.
 * @returns {boolean} Returns true when the native operation accepts the request.
 */
containsPoint(p: Vector3): boolean;
/**
 * Applies matrix4 to the values held by Sphere.
 * @param {Matrix4} m - 4x4 transformation matrix applied by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
applyMatrix4(m: Matrix4): this;
/**
 * Returns a new independent Sphere cloned from this object.
 * @returns {Sphere}
 */
clone(): Sphere; }
/**
 * Plane defined by a unit normal and signed distance constant.
 */

export class Plane {
/**
 * Unit surface normal in the relevant coordinate space.
 */

normal: Vector3;
/**
 * Numeric setting or measurement for `constant`.
 */

constant: number;
/**
 * Sets the components represented by this Plane.
 * @param {number} x - X component of the value represented by this operation.
 * @param {number} y - Y component of the value represented by this operation.
 * @param {number} z - Z component of the value represented by this operation.
 * @param {number} c - Third vector or scalar operand.
 * @returns {this} Returns this instance for method chaining.
 */
setComponents(x: number, y: number, z: number, c: number): this;
/**
 * Returns the Euclidean distance from this object to a point.
 * @param {Vector3} p - First operand vector or matrix.
 * @returns {number} Returns the scalar quantity computed by this call.
 */
distanceToPoint(p: Vector3): number;
/**
 * Returns a new independent Plane cloned from this object.
 * @returns {Plane}
 */
clone(): Plane; }
/**
 * Half-line defined by an origin and direction.
 */

export class Ray {
/**
 * Start point of the ray or coordinate frame.
 */

origin: Vector3;
/**
 * Normalized direction in the active coordinate system.
 */

direction: Vector3;
/**
 * At using the native resources bound to the owning object.
 * @param {number} t - Interpolation factor in the range zero to one.
 * @param {Vector3} [v] - Target vector whose components are read or written.
 * @returns {Vector3}
 */
at(t: number, v?: Vector3): Vector3;
/**
 * Copies every component of the source Ray into this instance.
 * @param {Ray} r - Radius or right bound of the source region.
 * @returns {this} Returns this instance for method chaining.
 */
copy(r: Ray): this; }
/**
 * Six normalized planes used for conservative frustum tests.
 */

export class Frustum {
/**
 * Ordered entries exposed through `planes`.
 */

planes: Plane[];
/**
 * Sets the six clipping planes from a camera projection matrix.
 * @param {Matrix4} m - 4x4 transformation matrix applied by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
setFromProjectionMatrix(m: Matrix4): this;
/**
 * Computes intersects sphere results for Frustum.
 * @param {Sphere} s - Scale or source value consumed by the calculation.
 * @returns {boolean} Returns true when the native operation accepts the request.
 */
intersectsSphere(s: Sphere): boolean;
/**
 * Computes intersects box results for Frustum.
 * @param {Box3} b - Second vector or scalar operand.
 * @returns {boolean} Returns true when the native operation accepts the request.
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
 * Numeric setting or measurement for `phi`.
 */

phi: number;
/**
 * Numeric setting or measurement for `theta`.
 */

theta: number;
/**
 * Sets the value represented by Spherical.
 * @param {number} r - Radius or right bound of the source region.
 * @param {number} p - First operand vector or matrix.
 * @param {number} t - Interpolation factor in the range zero to one.
 * @returns {this} Returns this instance for method chaining.
 */
set(r: number, p: number, t: number): this;
/**
 * Copies the x, y, and z coordinates from the supplied vector.
 * @param {Vector3} v - Target vector whose components are read or written.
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
 * Numeric setting or measurement for `theta`.
 */

theta: number;
/**
 * The y component of Cylindrical.
 */

y: number;
/**
 * Sets the value represented by Cylindrical.
 * @param {number} r - Radius or right bound of the source region.
 * @param {number} t - Interpolation factor in the range zero to one.
 * @param {number} y - Y component of the value represented by this operation.
 * @returns {this} Returns this instance for method chaining.
 */
set(r: number, t: number, y: number): this;
/**
 * Copies the x, y, and z coordinates from the supplied vector.
 * @param {Vector3} v - Target vector whose components are read or written.
 * @returns {this} Returns this instance for method chaining.
 */
setFromVector3(v: Vector3): this; }

/**
 * Structured native record returned or accepted by this facade.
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
   * @returns {boolean} Returns true when the native operation accepts the request.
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
   * @param {EventLike} event - Event used by this call.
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
 * @param {number} channel - Channel used by this call.
 * @returns {this} Returns this instance for method chaining.
 */
set(channel: number): this;
/**
 * Enables this feature for subsequent frames.
 * @param {number} channel - Channel used by this call.
 * @returns {this} Returns this instance for method chaining.
 */
enable(channel: number): this;
/**
 * Switches a boolean feature between its enabled and disabled states.
 * @param {number} channel - Channel used by this call.
 * @returns {this} Returns this instance for method chaining.
 */
toggle(channel: number): this;
/**
 * Disables this feature for subsequent frames.
 * @param {number} channel - Channel used by this call.
 * @returns {this} Returns this instance for method chaining.
 */
disable(channel: number): this;
/**
 * Tests the condition and returns its boolean result.
 * @param {Layers} layers - Layers used by this call.
 * @returns {boolean} Returns true when the native operation accepts the request.
 */
test(layers: Layers): boolean; }
/**
 * Node in a transform hierarchy with rendering and traversal state.
 */

export class Object3D extends EventDispatcher {
  /**
   * Read-only type-guard flag for the `isObject3D` capability check.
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
   * Text identifier or label for `uuid`.
   */

  uuid: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * Selected state of `parent`.
   */

  parent: Object3D | null;
  /**
   * Ordered entries exposed through `children`.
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
   * Unit rotation encoded as X, Y, Z, and W.
   */

  quaternion: Quaternion;
  /**
   * Scale factors applied on each axis.
   */

  scale: Vector3;
  /**
   * Up direction of the camera coordinate frame.
   */

  up: Vector3;
  /**
   * Matrix in column-major order.
   */

  matrix: Matrix4;
  /**
   * Object-to-world transform matrix.
   */

  matrixWorld: Matrix4;
  /**
   * Matrix auto update stored by this object.
   */

  matrixAutoUpdate: boolean;
  /**
   * Whether this object participates in rendering.
   */

  visible: boolean;
  /**
   * Numeric setting or measurement for `renderOrder`.
   */

  renderOrder: number;
  /**
   * Cast shadow stored by this object.
   */

  castShadow: boolean;
  /**
   * Receive shadow stored by this object.
   */

  receiveShadow: boolean;
  /**
   * Whether the renderer skips this object when outside the camera frustum.
   */

  frustumCulled: boolean;
  /**
   * Bit mask selecting the scene layers included in rendering.
   */

  layers: Layers;
  /**
   * Open-ended application metadata attached to this object.
   */

  userData: JsonObject;
  /**
   * Adds the supplied input to this Object3D.
   * @param {Object3D[]} objects - Scene objects to register or traverse.
   * @returns {this} Returns this instance for method chaining.
   */
  add(...objects: Object3D[]): this;
  /**
   * Removes the identified item from this Object3D.
   * @param {Object3D[]} objects - Scene objects to register or traverse.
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
   * Visits this object and every descendant in depth-first order.
   * @param {(object: Object3D) => void} callback - Callback that handles callback for this operation.
   * @returns {void} Completes without returning a value.
   */
  traverse(callback: (object: Object3D) => void): void;
  /**
   * Visits visible objects in this hierarchy in depth-first order.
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
   * @returns {Vector3}
   */
  getWorldPosition(target?: Vector3): Vector3;
  /**
   * Returns the world quaternion represented by this Object3D.
   * @param {Quaternion} [target] - Operand consumed by this operation.
   * @returns {Quaternion}
   */
  getWorldQuaternion(target?: Quaternion): Quaternion;
  /**
   * Returns the world scale represented by this Object3D.
   * @param {Vector3} [target] - Operand consumed by this operation.
   * @returns {Vector3}
   */
  getWorldScale(target?: Vector3): Vector3;
  /**
   * Returns the world direction represented by this Object3D.
   * @param {Vector3} [target] - Operand consumed by this operation.
   * @returns {Vector3}
   */
  getWorldDirection(target?: Vector3): Vector3;
  /**
   * Orients the object so its forward axis points at a target.
   * @param {Vector3} target - Operand consumed by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  lookAt(target: Vector3): this;
  /**
   * Orients the object so its forward axis points at a target.
   * @param {number} x - X component of the value represented by this operation.
   * @param {number} y - Y component of the value represented by this operation.
   * @param {number} z - Z component of the value represented by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  lookAt(x: number, y: number, z: number): this;
  /**
   * Local to world using the native resources bound to the owning object.
   * @param {Vector3} v - Target vector whose components are read or written.
   * @returns {Vector3}
   */
  localToWorld(v: Vector3): Vector3;
  /**
   * Transforms a world-space vector into this object coordinate space.
   * @param {Vector3} v - Target vector whose components are read or written.
   * @returns {Vector3}
   */
  worldToLocal(v: Vector3): Vector3;
  /**
   * Returns the object by name represented by this Object3D.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @returns {Object3D | undefined}
   */
  getObjectByName(name: string): Object3D | undefined;
}
/**
 * Root node containing a background, environment, fog, and scene objects.
 */

export class Scene extends Object3D {
/**
 * Read-only type-guard flag for the `isScene` capability check.
 */

readonly isScene: true;
/**
 * Selected state of `background`.
 */

background: Color | Texture | null;
/**
 * Selected state of `environment`.
 */

environment: Texture | null;
/**
 * Selected state of `fog`.
 */

fog: Fog | FogExp2 | null; }
/**
 * Transform node used to organize related objects.
 */

export class Group extends Object3D {
/**
 * Read-only type-guard flag for the `isGroup` capability check.
 */

readonly isGroup: true; }
/**
 * Array-backed vertex attribute with a fixed component count per item.
 */

export class BufferAttribute {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {NumberArray} array - Array used by this call.
   * @param {number} itemSize - Components copied into each vertex or buffer element.
   * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
   */
  constructor(array: NumberArray, itemSize: number, normalized?: boolean);
  /**
   * Numeric setting or measurement for `array`.
   */

  array: NumberArray;
  /**
   * Number of scalar components stored per vertex attribute.
   */

  itemSize: number;
  /**
   * Number of represented items.
   */

  count: number;
  /**
   * Normalized stored by this object.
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
   * Whether the owning object requires recompilation or upload before reuse.
   */

  needsUpdate: boolean;
  /**
   * GPU buffer that stores this attribute or payload.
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
   * @param {number} i - X coordinate of the first operand.
   * @returns {number} Returns the scalar quantity computed by this call.
   */
  getX(i: number): number;
  /**
   * Returns the y represented by this BufferAttribute.
   * @param {number} i - X coordinate of the first operand.
   * @returns {number} Returns the scalar quantity computed by this call.
   */
  getY(i: number): number;
  /**
   * Returns the z represented by this BufferAttribute.
   * @param {number} i - X coordinate of the first operand.
   * @returns {number} Returns the scalar quantity computed by this call.
   */
  getZ(i: number): number;
  /**
   * Returns the w represented by this BufferAttribute.
   * @param {number} i - X coordinate of the first operand.
   * @returns {number} Returns the scalar quantity computed by this call.
   */
  getW(i: number): number;
  /**
   * Sets the x represented by this BufferAttribute.
   * @param {number} i - X coordinate of the first operand.
   * @param {number} v - Target vector whose components are read or written.
   * @returns {this} Returns this instance for method chaining.
   */
  setX(i: number, v: number): this;
  /**
   * Sets the y represented by this BufferAttribute.
   * @param {number} i - X coordinate of the first operand.
   * @param {number} v - Target vector whose components are read or written.
   * @returns {this} Returns this instance for method chaining.
   */
  setY(i: number, v: number): this;
  /**
   * Sets the z represented by this BufferAttribute.
   * @param {number} i - X coordinate of the first operand.
   * @param {number} v - Target vector whose components are read or written.
   * @returns {this} Returns this instance for method chaining.
   */
  setZ(i: number, v: number): this;
  /**
   * Sets the xyz represented by this BufferAttribute.
   * @param {number} i - X coordinate of the first operand.
   * @param {number} x - X component of the value represented by this operation.
   * @param {number} y - Y component of the value represented by this operation.
   * @param {number} z - Z component of the value represented by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setXYZ(i: number, x: number, y: number, z: number): this;
  /**
   * Returns a new independent BufferAttribute cloned from this object.
   * @returns {BufferAttribute}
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
 * Creates the native wrapper and prepares its resource bindings.
 * @param {NumberArray} array - Array used by this call.
 * @param {number} itemSize - Components copied into each vertex or buffer element.
 * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
/**
 * Vertex attribute stored in a Uint16Array.
 */

export class Uint16BufferAttribute extends BufferAttribute {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {NumberArray} array - Array used by this call.
 * @param {number} itemSize - Components copied into each vertex or buffer element.
 * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
/**
 * Vertex attribute stored in a Uint32Array.
 */

export class Uint32BufferAttribute extends BufferAttribute {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {NumberArray} array - Array used by this call.
 * @param {number} itemSize - Components copied into each vertex or buffer element.
 * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
/**
 * Shared storage for attributes with a common item stride.
 */

export class InterleavedBuffer {
/**
 * Numeric setting or measurement for `array`.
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
 * Whether the owning object requires recompilation or upload before reuse.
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
 * Number of scalar components stored per vertex attribute.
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
 * @param {number} i - X coordinate of the first operand.
 * @returns {number} Returns the scalar quantity computed by this call.
 */
getX(i: number): number; }
/**
 * Per-instance attribute advanced once for each instance.
 */

export class InstancedBufferAttribute extends BufferAttribute {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {NumberArray} array - Array used by this call.
 * @param {number} itemSize - Components copied into each vertex or buffer element.
 * @param {boolean} [normalized] - Whether normalized is enabled for this operation.
 * @param {number} [meshPerAttribute] - Mesh per attribute used by this call.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean, meshPerAttribute?: number);
/**
 * Numeric setting or measurement for `meshPerAttribute`.
 */

meshPerAttribute: number; }
/**
 * Interleaved storage with per-instance advancement.
 */

export class InstancedInterleavedBuffer extends InterleavedBuffer {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {NumberArray} array - Array used by this call.
 * @param {number} stride - Distance between adjacent elements in the units defined by the owning declaration.
 * @param {number} [meshPerAttribute] - Mesh per attribute used by this call.
 */
constructor(array: NumberArray, stride: number, meshPerAttribute?: number); }
/**
 * Geometry defined by named attributes, indices, groups, and bounds.
 */

export class BufferGeometry extends EventDispatcher {
  /**
   * Read-only type-guard flag for the `isBufferGeometry` capability check.
   */

  readonly isBufferGeometry: true;
  /**
   * Text identifier or label for `attributes`.
   */

  attributes: Record<string, BufferAttribute>;
  /**
   * Zero-based position in the owning collection.
   */

  index: BufferAttribute | null;
  /**
   * Numeric setting or measurement for `groups`.
   */

  groups: { start: number; count: number; materialIndex: number }[];
  /**
   * Selected state of `boundingBox`.
   */

  boundingBox: Box3 | null;
  /**
   * Selected state of `boundingSphere`.
   */

  boundingSphere: Sphere | null;
  /**
   * Numeric setting or measurement for `drawRange`.
   */

  drawRange: { start: number; count: number };
  /**
   * Sets the attribute represented by this BufferGeometry.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @param {BufferAttribute} attribute - Attribute used by this call.
   * @returns {this} Returns this instance for method chaining.
   */
  setAttribute(name: string, attribute: BufferAttribute): this;
  /**
   * Returns the attribute represented by this BufferGeometry.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @returns {BufferAttribute | undefined}
   */
  getAttribute(name: string): BufferAttribute | undefined;
  /**
   * Sets the index represented by this BufferGeometry.
   * @param {BufferAttribute | number[] | number | null} index - Zero-based position in the owning collection.
   * @returns {this} Returns this instance for method chaining.
   */
  setIndex(index: BufferAttribute | number[] | number | null): this;
  /**
   * Sets the draw range represented by this BufferGeometry.
   * @param {number} start - Start used by this call.
   * @param {number} count - Number of represented items.
   * @returns {this} Returns this instance for method chaining.
   */
  setDrawRange(start: number, count: number): this;
  /**
   * Computes an axis-aligned box enclosing the geometry.
   * @returns {void} Completes without returning a value.
   */
  computeBoundingBox(): void;
  /**
   * Computes a sphere enclosing the geometry.
   * @returns {void} Completes without returning a value.
   */
  computeBoundingSphere(): void;
  /**
   * Recomputes smooth vertex normals from triangle adjacency.
   * @returns {this} Returns this instance for method chaining.
   */
  computeVertexNormals(): this;
  /**
   * Translates the object by a vector in its parent coordinate space.
   * @param {number} x - X component of the value represented by this operation.
   * @param {number} y - Y component of the value represented by this operation.
   * @param {number} z - Z component of the value represented by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  translate(x: number, y: number, z: number): this;
  /**
   * Scales the object along its local axes.
   * @param {number} x - X component of the value represented by this operation.
   * @param {number} y - Y component of the value represented by this operation.
   * @param {number} z - Z component of the value represented by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  scale(x: number, y: number, z: number): this;
  /**
   * Returns a new independent BufferGeometry cloned from this object.
   * @returns {BufferGeometry}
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
 * @param {number} count - Number of represented items.
 * @returns {this} Returns this instance for method chaining.
 */
setInstanceCount(count: number): this; }
/**
 * Subdivided rectangular plane in the XY plane.
 */

export class PlaneGeometry extends BufferGeometry {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {number} [width] - Width in the coordinate space used by the owning declaration.
 * @param {number} [height] - Height in the coordinate space used by the owning declaration.
 * @param {number} [widthSegments] - Subdivision count for width segments.
 * @param {number} [heightSegments] - Subdivision count for height segments.
 */
constructor(width?: number, height?: number, widthSegments?: number, heightSegments?: number); }
/**
 * Subdivided rectangular box.
 */

export class BoxGeometry extends BufferGeometry {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {number} [width] - Width in the coordinate space used by the owning declaration.
 * @param {number} [height] - Height in the coordinate space used by the owning declaration.
 * @param {number} [depth] - Depth in pixels or scene units, as defined by the operation.
 * @param {number} [widthSegments] - Subdivision count for width segments.
 * @param {number} [heightSegments] - Subdivision count for height segments.
 * @param {number} [depthSegments] - Subdivision count for depth segments.
 */
constructor(width?: number, height?: number, depth?: number, widthSegments?: number, heightSegments?: number, depthSegments?: number); }
/**
 * UV sphere with configurable angular ranges.
 */

export class SphereGeometry extends BufferGeometry {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {number} [radius] - Radius in scene units.
 * @param {number} [widthSegments] - Subdivision count for width segments.
 * @param {number} [heightSegments] - Subdivision count for height segments.
 * @param {number} [phiStart] - Phi start used by this call.
 * @param {number} [phiLength] - Phi length used by this call.
 * @param {number} [thetaStart] - Theta start used by this call.
 * @param {number} [thetaLength] - Theta length used by this call.
 */
constructor(radius?: number, widthSegments?: number, heightSegments?: number, phiStart?: number, phiLength?: number, thetaStart?: number, thetaLength?: number); }
/**
 * Cylinder or tapered frustum with optional end caps.
 */

export class CylinderGeometry extends BufferGeometry {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {number} [radiusTop] - Radius top used by this call.
 * @param {number} [radiusBottom] - Radius bottom used by this call.
 * @param {number} [height] - Height in the coordinate space used by the owning declaration.
 * @param {number} [radialSegments] - Subdivision count for radial segments.
 * @param {number} [heightSegments] - Subdivision count for height segments.
 * @param {boolean} [openEnded] - Whether open ended is enabled for this operation.
 */
constructor(radiusTop?: number, radiusBottom?: number, height?: number, radialSegments?: number, heightSegments?: number, openEnded?: boolean); }
/**
 * Cylinder with a point at one end.
 */

export class ConeGeometry extends CylinderGeometry {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {number} [radius] - Radius in scene units.
 * @param {number} [height] - Height in the coordinate space used by the owning declaration.
 * @param {number} [radialSegments] - Subdivision count for radial segments.
 * @param {number} [heightSegments] - Subdivision count for height segments.
 * @param {boolean} [openEnded] - Whether open ended is enabled for this operation.
 */
constructor(radius?: number, height?: number, radialSegments?: number, heightSegments?: number, openEnded?: boolean); }
/**
 * Closed torus with configurable major and minor segments.
 */

export class TorusGeometry extends BufferGeometry {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {number} [radius] - Radius in scene units.
 * @param {number} [tube] - Tube used by this call.
 * @param {number} [radialSegments] - Subdivision count for radial segments.
 * @param {number} [tubularSegments] - Subdivision count for tubular segments.
 */
constructor(radius?: number, tube?: number, radialSegments?: number, tubularSegments?: number); }

/**
 * Shared source data and version for one or more textures.
 */

export class Source {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {TextureDataSource} [data] - Initial contents stored in the resource or object.
 */
constructor(data?: TextureDataSource);
/**
 * Initial contents stored in the resource or object.
 */

data: TextureDataSource;
/**
 * Whether the owning object requires recompilation or upload before reuse.
 */

needsUpdate: boolean }
/**
 * Texture image storage, sampling settings, and UV transform.
 */

export class Texture extends EventDispatcher {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {TextureDataSource} [image] - Image used by this call.
   */
  constructor(image?: TextureDataSource);
  /**
   * Read-only type-guard flag for the `isTexture` capability check.
   */

  isTexture: true;
  /**
   * Source image used as a texture.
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
   * Numeric setting or measurement for `wrapS`.
   */

  wrapS: number;
  /**
   * Numeric setting or measurement for `wrapT`.
   */

  wrapT: number;
  /**
   * min filter bound used by Texture.
   */

  minFilter: number;
  /**
   * Numeric setting or measurement for `magFilter`.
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
   * Text identifier or label for `colorSpace`.
   */

  colorSpace: string;
  /**
   * Flip y stored by this object.
   */

  flipY: boolean;
  /**
   * Generate mipmaps stored by this object.
   */

  generateMipmaps: boolean;
  /**
   * Whether the owning object requires recompilation or upload before reuse.
   */

  needsUpdate: boolean;
  /**
   * Open-ended application metadata attached to this object.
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
   * Returns a new independent Texture cloned from this object.
   * @returns {Texture}
   */
  clone(): Texture;
  /**
   * Copies every component of the source Texture into this instance.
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
   * Read-only type-guard flag for the `isHardwareVideoTexture` capability check.
   */

  readonly isHardwareVideoTexture: true;
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  readonly device: NativeGpuDevice;
  /**
   * Standard relative or HTTP(S) video URL.
   */

  readonly assetUri: string;
  /**
   * Frame rate in frames per second.
   */

  fps: number;
  /**
   * Whether playback restarts after the final frame.
   */

  loop: boolean;
  /**
   * Playing stored by this object.
   */

  playing: boolean;
  /**
   * Numeric setting or measurement for `currentFrame`.
   */

  currentFrame: number;
  /**
   * Numeric setting or measurement for `currentTime`.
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
   * Opaque native handle used to identify the GPU resource.
   */

  readonly handle: Handle;
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {string} assetUri - Relative or HTTP(S) URL to read from hardware-backed storage.
   * @param {HardwareVideoTextureOptions} [options] - Native tuning and limit overrides applied to the call.
   */
  constructor(device: NativeGpuDevice, assetUri: string, options?: HardwareVideoTextureOptions);
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {string} assetUri - Relative or HTTP(S) URL to read from hardware-backed storage.
   * @param {HardwareVideoTextureOptions & { device: NativeGpuDevice }} options - Native tuning and limit overrides applied to the call.
   */
  constructor(assetUri: string, options: HardwareVideoTextureOptions & { device: NativeGpuDevice });
  /**
   * Starts or resumes playback.
   * @returns {this} Returns this instance for method chaining.
   */
  play(): this;
  /**
   * Pauses playback while retaining the current position.
   * @returns {this} Returns this instance for method chaining.
   */
  pause(): this;
  /**
   * Moves playback to the requested time or frame.
   * @param {number | string} frameOrTimeSec - Frame or time sec used by this call.
   * @param {{ unit?: 'frames' | 'seconds'; frame?: number; timeSec?: number }} [options] - Native tuning and limit overrides applied to the call.
   * @returns {this} Returns this instance for method chaining.
   */
  seek(frameOrTimeSec: number | string,
    options?: { unit?: 'frames' | 'seconds'; frame?: number; timeSec?: number }): this;
  /**
   * Updates frame on HardwareVideoTexture.
   * @param {number} frameIndex - Zero-based frame index used by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  stepFrame(frameIndex: number): this;
  /**
   * Updates the  state of this HardwareVideoTexture.
   * @param {number} [deltaSeconds] - Elapsed time in seconds.
   * @param {HardwareVideoEncoderLike | null} [encoder] - Command encoder receiving the recorded commands.
   * @returns {boolean} Returns true when the native operation accepts the request.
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
 * Creates the native wrapper and prepares its resource bindings.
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
 * Creates the native wrapper and prepares its resource bindings.
 * @param {CompressedMipmap[]} mipmaps - Ordered values supplied through `mipmaps`.
 * @param {number} width - Width in the coordinate space used by the owning declaration.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} format - Storage or pixel format of the resource.
 * @param {number} [type] - Kind or type selected for this value.
 */
constructor(mipmaps: CompressedMipmap[], width: number, height: number, format: number, type?: number);
/**
 * Ordered entries exposed through `mipmaps`.
 */

mipmaps: CompressedMipmap[]; }
/**
 * Texture containing six cube-map faces.
 */

export class CubeTexture extends Texture {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {Array<TextureDataSource | ImageBitmap>} [images] - Images used by this call.
 */
constructor(images?: Array<TextureDataSource | ImageBitmap>);
/**
 * Read-only type-guard flag for the `isCubeTexture` capability check.
 */

isCubeTexture: true;
/**
 * Selected state of `images`.
 */

images: Array<TextureDataSource | ImageBitmap>; }
/**
 * Depth texture used as a render target attachment.
 */

export class DepthTexture extends Texture {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {number} width - Width in the coordinate space used by the owning declaration.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} [type] - Kind or type selected for this value.
 */
constructor(width: number, height: number, type?: number);
/**
 * Read-only type-guard flag for the `isDepthTexture` capability check.
 */

isDepthTexture: true; }
/**
 * Offscreen color texture and depth attachments with viewport state.
 */

export class RenderTarget extends EventDispatcher {
/**
 * Creates the native wrapper and prepares its resource bindings.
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
 * Native texture resource displayed by this material.
 */

texture: Texture;
/**
 * Depth buffer stored by this object.
 */

depthBuffer: boolean;
/**
 * Stencil buffer stored by this object.
 */

stencilBuffer: boolean;
/**
 * Sets the size represented by this RenderTarget.
 * @param {number} w - W component of the value represented by this operation.
 * @param {number} h - Eighth vector component.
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
   * Creates the native wrapper and prepares its resource bindings.
   * @param {MaterialParameters} [parameters] - Parameters used by this call.
   */
  constructor(parameters?: MaterialParameters);
  /**
   * Read-only type-guard flag for the `isMaterial` capability check.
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
   * Transparent stored by this object.
   */

  transparent: boolean;
  /**
   * Numeric setting or measurement for `opacity`.
   */

  opacity: number;
  /**
   * Depth test stored by this object.
   */

  depthTest: boolean;
  /**
   * Depth write stored by this object.
   */

  depthWrite: boolean;
  /**
   * Numeric setting or measurement for `side`.
   */

  side: number;
  /**
   * Numeric setting or measurement for `blending`.
   */

  blending: number;
  /**
   * Vertex colors stored by this object.
   */

  vertexColors: boolean;
  /**
   * Whether the owning object requires recompilation or upload before reuse.
   */

  needsUpdate: boolean;
  /**
   * Open-ended application metadata attached to this object.
   */

  userData: JsonObject;
  /**
   * Sets the values represented by this Material.
   * @param {MaterialParameters} values - Values used by this call.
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
 * Read-only type-guard flag for the `isMeshBasicMaterial` capability check.
 */

readonly isMeshBasicMaterial: true;
/**
 * Color value used for rendering.
 */

color: Color;
/**
 * Selected state of `map`.
 */

map: Texture | null;
/**
 * Wireframe stored by this object.
 */

wireframe: boolean; }
/**
 * Metallic-roughness PBR material.
 */

export class MeshStandardMaterial extends Material {
  /**
   * Read-only type-guard flag for the `isMeshStandardMaterial` capability check.
   */

  readonly isMeshStandardMaterial: true;
  /**
   * Color value used for rendering.
   */

  color: Color;
  /**
   * Numeric setting or measurement for `roughness`.
   */

  roughness: number;
  /**
   * Numeric setting or measurement for `metalness`.
   */

  metalness: number;
  /**
   * Selected state of `map`.
   */

  map: Texture | null;
  /**
   * Selected state of `normalMap`.
   */

  normalMap: Texture | null;
  /**
   * Selected state of `roughnessMap`.
   */

  roughnessMap: Texture | null;
  /**
   * Selected state of `metalnessMap`.
   */

  metalnessMap: Texture | null;
  /**
   * Selected state of `emissiveMap`.
   */

  emissiveMap: Texture | null;
  /**
   * Self-illumination color contributed without incoming light.
   */

  emissive: Color;
}
/**
 * Standard PBR material with clearcoat, transmission, sheen, and iridescence.
 */

export class MeshPhysicalMaterial extends MeshStandardMaterial {
/**
 * Read-only type-guard flag for the `isMeshPhysicalMaterial` capability check.
 */

readonly isMeshPhysicalMaterial: true;
/**
 * Numeric setting or measurement for `clearcoat`.
 */

clearcoat: number;
/**
 * Numeric setting or measurement for `clearcoatRoughness`.
 */

clearcoatRoughness: number;
/**
 * Numeric setting or measurement for `transmission`.
 */

transmission: number;
/**
 * Numeric setting or measurement for `ior`.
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
 * Numeric setting or measurement for `linewidth`.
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
 * Size attenuation stored by this object.
 */

sizeAttenuation: boolean; }

/**
 * Base class for cameras with projection and world-transform state.
 */

export class Camera extends Object3D {
  /**
   * Read-only type-guard flag for the `isCamera` capability check.
   */

  readonly isCamera: true;
  /**
   * Camera projection transform.
   */

  projectionMatrix: Matrix4;
  /**
   * Inverse camera projection transform.
   */

  projectionMatrixInverse: Matrix4;
  /**
   * World-to-object transform matrix.
   */

  matrixWorldInverse: Matrix4;
}
/**
 * Perspective camera defined by a field of view and depth range.
 */

export class PerspectiveCamera extends Camera {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {number} [fov] - Vertical field of view in radians.
 * @param {number} [aspect] - Aspect used by this call.
 * @param {number} [near] - Near clipping-plane distance in world units.
 * @param {number} [far] - Far clipping-plane distance in world units.
 */
constructor(fov?: number, aspect?: number, near?: number, far?: number);
/**
 * Numeric setting or measurement for `fov`.
 */

fov: number;
/**
 * Numeric setting or measurement for `aspect`.
 */

aspect: number;
/**
 * Near clipping distance in scene units.
 */

near: number;
/**
 * Far clipping distance in scene units.
 */

far: number;
/**
 * Orthographic zoom multiplier.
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
 * Creates the native wrapper and prepares its resource bindings.
 * @param {number} [left] - Left used by this call.
 * @param {number} [right] - Right used by this call.
 * @param {number} [top] - Top used by this call.
 * @param {number} [bottom] - Bottom used by this call.
 * @param {number} [near] - Near clipping-plane distance in world units.
 * @param {number} [far] - Far clipping-plane distance in world units.
 */
constructor(left?: number, right?: number, top?: number, bottom?: number, near?: number, far?: number);
/**
 * Orthographic zoom multiplier.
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
 * Read-only type-guard flag for the `isArrayCamera` capability check.
 */

readonly isArrayCamera: true;
/**
 * Ordered entries exposed through `cameras`.
 */

cameras: Camera[]; }
/**
 * Base class for lights with a color and intensity.
 */

export class Light extends Object3D {
/**
 * Read-only type-guard flag for the `isLight` capability check.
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
 * Read-only type-guard flag for the `isAmbientLight` capability check.
 */

readonly isAmbientLight: true; }
/**
 * Light blended between sky and ground colors.
 */

export class HemisphereLight extends Light {
/**
 * Read-only type-guard flag for the `isHemisphereLight` capability check.
 */

readonly isHemisphereLight: true;
/**
 * Ground color stored by this object.
 */

groundColor: Color; }
/**
 * Parallel light with an orientable target and shadow state.
 */

export class DirectionalLight extends Light {
/**
 * Read-only type-guard flag for the `isDirectionalLight` capability check.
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
 * Read-only type-guard flag for the `isPointLight` capability check.
 */

readonly isPointLight: true;
/**
 * Distance along the ray from its origin to the intersection.
 */

distance: number;
/**
 * Non-negative attenuation factor per distance unit.
 */

decay: number; }
/**
 * Cone-shaped light with distance, angle, penumbra, and decay.
 */

export class SpotLight extends Light {
/**
 * Read-only type-guard flag for the `isSpotLight` capability check.
 */

readonly isSpotLight: true;
/**
 * Destination or target selected for this operation.
 */

target: Object3D;
/**
 * Distance along the ray from its origin to the intersection.
 */

distance: number;
/**
 * Numeric setting or measurement for `angle`.
 */

angle: number;
/**
 * Numeric setting or measurement for `penumbra`.
 */

penumbra: number;
/**
 * Non-negative attenuation factor per distance unit.
 */

decay: number; }
/**
 * Renderable object pairing geometry with a material.
 */

export class Mesh extends Object3D {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {BufferGeometry} [geometry] - Geometry used by this call.
   * @param {Material} [material] - Material assigned to the renderable object.
   */
  constructor(geometry?: BufferGeometry, material?: Material);
  /**
   * Read-only type-guard flag for the `isMesh` capability check.
   */

  readonly isMesh: true;
  /**
   * Geometry buffers and primitive layout used for rasterization.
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
   * Creates the native wrapper and prepares its resource bindings.
   * @param {BufferGeometry} geometry - Geometry used by this call.
   * @param {Material} material - Material assigned to the renderable object.
   * @param {number} count - Number of represented items.
   */
  constructor(geometry: BufferGeometry, material: Material, count: number);
  /**
   * Read-only type-guard flag for the `isInstancedMesh` capability check.
   */

  readonly isInstancedMesh: true;
  /**
   * Number of represented items.
   */

  count: number;
  /**
   * Instance matrix stored by this object.
   */

  instanceMatrix: { array: Float32Array; count: number; needsUpdate: boolean };
  /**
   * Instance color stored by this object.
   */

  instanceColor: { array: Float32Array; needsUpdate: boolean } | null;
  /**
   * Sets the matrix at represented by this InstancedMesh.
   * @param {number} index - Zero-based position in the owning collection.
   * @param {Matrix4} matrix - Matrix in column-major order.
   * @returns {this} Returns this instance for method chaining.
   */
  setMatrixAt(index: number, matrix: Matrix4): this;
  /**
   * Returns the matrix at represented by this InstancedMesh.
   * @param {number} index - Zero-based position in the owning collection.
   * @param {Matrix4} matrix - Matrix in column-major order.
   * @returns {Matrix4}
   */
  getMatrixAt(index: number, matrix: Matrix4): Matrix4;
  /**
   * Sets the color at represented by this InstancedMesh.
   * @param {number} index - Zero-based position in the owning collection.
   * @param {Color} color - Color value used for rendering.
   * @returns {void} Completes without returning a value.
   */
  setColorAt(index: number, color: Color): void;
}
/**
 * Transform node in a skeletal hierarchy.
 */

export class Bone extends Object3D {
/**
 * Read-only type-guard flag for the `isBone` capability check.
 */

readonly isBone: true; }
/**
 * Set of bones and inverse bind matrices used for skinning.
 */

export class Skeleton {
/**
 * Ordered entries exposed through `bones`.
 */

bones: Bone[];
/**
 * Ordered entries exposed through `boneInverses`.
 */

boneInverses: Matrix4[];
/**
 * Skinned bone matrices in column-major order.
 */

boneMatrices: Float32Array;
/**
 * Updates the  state of this Skeleton.
 * @returns {void} Completes without returning a value.
 */
update(): void;
/**
 * Returns a new independent Skeleton cloned from this object.
 * @returns {Skeleton}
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
 * Read-only type-guard flag for the `isSkinnedMesh` capability check.
 */

readonly isSkinnedMesh: true;
/**
 * Skeleton whose joints and inverse bind matrices drive skinning.
 */

skeleton: Skeleton;
/**
 * Text identifier or label for `bindMode`.
 */

bindMode: string;
/**
 * Bind using the native resources bound to the owning object.
 * @param {Skeleton} skeleton - Skeleton used by this call.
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
 * @param {Object3D} object - Object used by this call.
 * @param {number} [distance] - Distance used by this call.
 * @returns {this} Returns this instance for method chaining.
 */
addLevel(object: Object3D, distance?: number): this;
/**
 * Returns the object for distance represented by this LOD.
 * @param {number} distance - Distance used by this call.
 * @returns {Object3D | undefined}
 */
getObjectForDistance(distance: number): Object3D | undefined;
/**
 * Updates the  state of this LOD.
 * @param {Camera} camera - Camera supplying view and projection state.
 * @returns {void} Completes without returning a value.
 */
update(camera: Camera): void; }
/**
 * Mesh rendered as a connected line strip.
 */

export class Line extends Mesh {
/**
 * Read-only type-guard flag for the `isLine` capability check.
 */

readonly isLine: true; }
/**
 * Mesh rendered as independent line segments.
 */

export class LineSegments extends Line {
/**
 * Read-only type-guard flag for the `isLineSegments` capability check.
 */

readonly isLineSegments: true; }
/**
 * Mesh rendered as individual points.
 */

export class Points extends Mesh {
/**
 * Read-only type-guard flag for the `isPoints` capability check.
 */

readonly isPoints: true; }
/**
 * Screen-facing renderable using a texture material.
 */

export class Sprite extends Mesh {
/**
 * Read-only type-guard flag for the `isSprite` capability check.
 */

readonly isSprite: true;
/**
 * Center point in local coordinates.
 */

center: Vector2; }
/**
 * Monotonic timer for animation and simulation deltas.
 */

export class Clock {
/**
 * Numeric setting or measurement for `elapsedTime`.
 */

elapsedTime: number;
/**
 * Running stored by this object.
 */

running: boolean;
/**
 * Starts the activity or playback loop.
 * @returns {void} Completes without returning a value.
 */
start(): void;
/**
 * Stops the activity and releases transient work.
 * @returns {void} Completes without returning a value.
 */
stop(): void;
/**
 * Returns the delta represented by this Clock.
 * @returns {number} Returns the scalar quantity computed by this call.
 */
getDelta(): number;
/**
 * Returns the elapsed time represented by this Clock.
 * @returns {number} Returns the scalar quantity computed by this call.
 */
getElapsedTime(): number; }

/**
 * Timed keyframes with interpolation data for one property.
 */

export class KeyframeTrack {
/**
 * Creates the native wrapper and prepares its resource bindings.
 * @param {string} name - Name used to identify this object in diagnostics.
 * @param {ArrayLike<number>} times - Times used by this call.
 * @param {ArrayLike<number>} values - Values used by this call.
 * @param {number} [interpolation] - Interpolation used by this call.
 */
constructor(name: string, times: ArrayLike<number>, values: ArrayLike<number>, interpolation?: number);
/**
 * Name used to identify this object in diagnostics.
 */

name: string;
/**
 * Sample times used by the animation tracks.
 */

times: Float32Array;
/**
 * Numeric setting or measurement for `values`.
 */

values: ArrayLike<number>;
/**
 * Returns the value at represented by this KeyframeTrack.
 * @param {number} time - Time value in the units specified by the owning declaration.
 * @returns {number[]}
 */
getValueAt(time: number): number[];
/**
 * Returns a new independent KeyframeTrack cloned from this object.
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
 * Creates the native wrapper and prepares its resource bindings.
 * @param {string} [name] - Name used to identify this object in diagnostics.
 * @param {number} [duration] - Duration used by this call.
 * @param {KeyframeTrack[]} [tracks] - Ordered values supplied through `this parameter`.
 */
constructor(name?: string, duration?: number, tracks?: KeyframeTrack[]);
/**
 * Name used to identify this object in diagnostics.
 */

name: string;
/**
 * Numeric setting or measurement for `duration`.
 */

duration: number;
/**
 * Ordered entries exposed through `tracks`.
 */

tracks: KeyframeTrack[];
/**
 * Recomputes `duration` from the latest keyframe time across all tracks.
 * @returns {this} Returns this instance for method chaining.
 */
resetDuration(): this;
/**
 * Returns a new independent AnimationClip cloned from this object.
 * @returns {AnimationClip}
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
 * Paused stored by this object.
 */

paused: boolean;
/**
 * Time value in the units specified by the owning declaration.
 */

time: number;
/**
 * Whether playback restarts after the final frame.
 */

loop: number;
/**
 * Numeric setting or measurement for `weight`.
 */

weight: number;
/**
 * Numeric setting or measurement for `timeScale`.
 */

timeScale: number;
/**
 * Starts or resumes playback.
 * @returns {this} Returns this instance for method chaining.
 */
play(): this;
/**
 * Stops the activity and releases transient work.
 * @returns {this} Returns this instance for method chaining.
 */
stop(): this;
/**
 * Releases or resets resources owned by this type.
 * @returns {this} Returns this instance for method chaining.
 */
reset(): this;
/**
 * Pauses playback while retaining the current position.
 * @returns {this} Returns this instance for method chaining.
 */
pause(): this;
/**
 * Sets the effective weight represented by this AnimationAction.
 * @param {number} weight - Weight used by this call.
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
 * Creates the native wrapper and prepares its resource bindings.
 * @param {Object3D} root - Root used by this call.
 */
constructor(root: Object3D);
/**
 * Time value in the units specified by the owning declaration.
 */

time: number;
/**
 * Clip action using the native resources bound to the owning object.
 * @param {AnimationClip} clip - Clip used by this call.
 * @param {Object3D} [root] - Root used by this call.
 * @param {number} [blendMode] - Blend mode used by this call.
 * @returns {AnimationAction}
 */
clipAction(clip: AnimationClip, root?: Object3D, blendMode?: number): AnimationAction;
/**
 * Updates the  state of this AnimationMixer.
 * @param {number} deltaSeconds - Elapsed time in seconds.
 * @returns {this} Returns this AnimationMixer for method chaining.
 */
update(deltaSeconds: number): this;
/**
 * Stop all action using the native resources bound to the owning object.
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
 * Text identifier or label for `onError`.
 */

onError?: (url: string) => void;
/**
 * Returns the url for LoadingManager.
 * @param {string} url - Address supplying the url resource.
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
 * Manager stored by this object.
 */

manager: LoadingManager;
/**
 * Text identifier or label for `path`.
 */

path: string;
/**
 * Loads and resolves the requested resource for Loader.
 * @param {string} url - Address supplying the url resource.
 * @param {(event: ProgressEvent) => void} [onProgress] - Callback that handles on progress for this operation.
 * @returns {Promise<T>}
 */
loadAsync<T = ArrayBuffer>(url: string, onProgress?: (event: ProgressEvent) => void): Promise<T>;
/**
 * Sets the path represented by this Loader.
 * @param {string} path - Path used by this call.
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
 * @param {string} url - Address supplying the url resource.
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
 * @param {ImageBitmapOptions} options - Native tuning and limit overrides applied to the call.
 * @returns {this} Returns this instance for method chaining.
 */
setOptions(options: ImageBitmapOptions): this; }
/**
 * Loader that assigns decoded images to a texture.
 */

export class TextureLoader extends Loader {
/**
 * Loads data into TextureLoader.
 * @param {string} url - Address supplying the url resource.
 * @param {(texture: Texture) => void} [onLoad] - Callback that handles on load for this operation.
 * @param {(event: ProgressEvent) => void} [onProgress] - Callback that handles on progress for this operation.
 * @param {(error: Error) => void} [onError] - Callback that handles on error for this operation.
 * @returns {Texture}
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
 * Number of scalar components stored per vertex attribute.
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
 * Whether the resource or operation uses descriptor-heap indexing.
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
   * Creates the native wrapper and prepares its resource bindings.
   * @param {number | ArrayBuffer | ArrayBufferView | number[]} dataOrByteLength - Data or byte length used by this call.
   * @param {StorageBufferOptions} [options] - Native tuning and limit overrides applied to the call.
   */
  constructor(dataOrByteLength: number | ArrayBuffer | ArrayBufferView | number[], options?: StorageBufferOptions);
  /**
   * Read-only type-guard flag identifying StorageBuffer instances.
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
   * Number of scalar components stored per vertex attribute.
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
   * Creates the required resource when it is not already present.
   * @param {NativeGpuDevice} [device] - Native Casimir GPU device that owns and executes the resource.
   * @returns {BufferResource}
   */
  ensure(device?: NativeGpuDevice): BufferResource;
  /**
   * Writes the supplied data and reports whether the update succeeded.
   * @param {ArrayBuffer | ArrayBufferView | number[]} data - Initial contents stored in the resource or object.
   * @param {number} [offsetBytes] - Byte offset from the start of the allocation.
   * @returns {boolean} Returns true when the native operation accepts the request.
   */
  write(data: ArrayBuffer | ArrayBufferView | number[], offsetBytes?: number): boolean;
  /**
   * Returns the back async for StorageBuffer.
   * @param {number} [offsetBytes] - Byte offset from the start of the allocation.
   * @param {number} [sizeBytes] - Allocation size in bytes.
   * @returns {Promise<Uint8Array>}
   */
  readbackAsync(offsetBytes?: number, sizeBytes?: number): Promise<Uint8Array>;
  /**
   * As buffer attribute using the native resources bound to the owning object.
   * @param {number} [itemSize] - Components copied into each vertex or buffer element.
   * @param {number} [byteOffset] - Byte offset for byte offset.
   * @param {number} [byteStride] - Size or offset in bytes.
   * @returns {BufferAttribute}
   */
  asBufferAttribute(itemSize?: number, byteOffset?: number, byteStride?: number): BufferAttribute;
  /**
   * Releases native resources held by this StorageBuffer.
   * @returns {boolean} Returns true when the native operation accepts the request.
   */
  dispose(): boolean;
}
/**
 * Configuration values accepted by hlslmaterial.
 */

export interface HLSLMaterialOptions {
  /**
   * HLSL source containing the vertex shader entry point.
   */

  vertexSource?: string;
  /**
   * HLSL source containing the fragment shader entry point.
   */

  fragmentSource?: string;
  /**
   * HLSL source containing the pixel shader entry point.
   */

  pixelSource?: string;
  /**
   * Text identifier or label for `hlslSource`.
   */

  hlslSource?: string;
  /**
   * Vertex shader entry-point name.
   */

  vertexEntry?: string;
  /**
   * Fragment shader entry-point name.
   */

  fragmentEntry?: string;
  /**
   * Pixel shader entry-point name.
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
   * Text identifier or label for `cbufferName`.
   */

  cbufferName?: string;
}
/**
 * Material compiled from HLSL vertex and pixel entry points with reflected uniform packing.
 */

export class HLSLMaterial extends Material {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {HLSLMaterialOptions} [options] - Native tuning and limit overrides applied to the call.
   */
  constructor(options?: HLSLMaterialOptions);
  /**
   * Read-only type-guard flag for the `isHLSLMaterial` capability check.
   */

  readonly isHLSLMaterial: true;
  /**
   * HLSL source containing the vertex shader entry point.
   */

  vertexSource: string;
  /**
   * HLSL source containing the fragment shader entry point.
   */

  fragmentSource: string;
  /**
   * HLSL source containing the pixel shader entry point.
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
   * Vertex shader entry-point name.
   */

  vertexEntry: string;
  /**
   * Fragment shader entry-point name.
   */

  fragmentEntry: string;
  /**
   * Pixel shader entry-point name.
   */

  pixelEntry: string;
  /**
   * Compiles the shader and pipeline resources required by HLSLMaterial.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {GpuResourceCache | null} [cache] - Native cache GPU resource used by this operation.
   * @returns {Promise<{ pipeline: PipelineResource; uniformBuffer: BufferResource | null; uniformBytes: Uint8Array; vertexReflection: ShaderReflection | null; fragmentReflection: ShaderReflection | null }>}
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
   * @returns {UniformValue | undefined}
   */
  getUniform(name: string): UniformValue | undefined;
  /**
   * Repacks live uniforms with cached DXC reflection and uploads them to the existing buffer.
   * @param device - Native graphics device that compiled the material.
   * @param cache - Resource cache for newly assigned texture uniforms.
   * @returns Whether an existing uniform buffer was updated.
   */
  syncUniforms(device?: NativeGpuDevice, cache?: GpuResourceCache | null): boolean;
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
 * Text identifier or label for `hlslSource`.
 */

hlslSource: string;
/**
 * Shader entry-point name compiled for this stage.
 */

entryPoint?: string;
/**
 * Named uniform values keyed by reflected shader name.
 */

uniforms?: UniformMap;
/**
 * Numeric setting or measurement for `pushConstants`.
 */

pushConstants?: ArrayLike<number>;
/**
 * Thread-group dimensions used by the compute dispatch.
 */

workgroups?: ArrayLike<number> | number;
/**
 * Whether this pass or operation is assigned to the asynchronous compute queue.
 */

asyncCompute?: boolean;
/**
 * Whether the resource or operation uses descriptor-heap indexing.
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
   * Creates the native wrapper and prepares its resource bindings.
   * @param {ComputePassOptions} options - Native tuning and limit overrides applied to the call.
   */
  constructor(options: ComputePassOptions);
  /**
   * Read-only type-guard flag identifying ComputePass instances.
   */

  readonly isComputePass: true;
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * Thread-group dimensions used by the compute dispatch.
   */

  workgroups: number[];
  /**
   * Whether this pass or operation is assigned to the asynchronous compute queue.
   */

  asyncCompute: boolean;
  /**
   * Compiles the shader and pipeline resources required by ComputePass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {GpuResourceCache | null} [cache] - Native cache GPU resource used by this operation.
   * @returns {Promise<CompiledComputePass>}
   */
  compile(device: NativeGpuDevice, cache?: GpuResourceCache | null): Promise<CompiledComputePass>;
  /**
   * Encodes this pass into the command stream through ComputePass.
   * @param {T} encoder - Command encoder receiving the recorded commands.
   * @param {ComputePassOverrides} [overrides] - Overrides used by this call.
   * @returns {T}
   */
  record<T extends BinaryCommandEncoder | CommandEncoderLike>(encoder: T, overrides?: ComputePassOverrides): T;
  /**
   * Records the dispatch command through ComputePass.
   * @param {NativeRenderer | BinaryCommandEncoder | CommandEncoderLike} rendererOrEncoder - Renderer or encoder used by this call.
   * @param {ArrayLike<number>} [workgroups] - Compute thread-group counts along X, Y, and Z.
   * @param {ComputePassOverrides} [overrides] - Overrides used by this call.
   * @returns {boolean} Returns true when the native operation accepts the request.
   */
  dispatch(rendererOrEncoder: NativeRenderer | BinaryCommandEncoder | CommandEncoderLike, workgroups?: ArrayLike<number>, overrides?: ComputePassOverrides): boolean;
  /**
   * Releases native resources held by this ComputePass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Structured native record returned or accepted by this facade.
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
 * Structured native record returned or accepted by this facade.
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
   * Pass stored by this object.
   */

  pass?: { record?: RenderPassCallback; execute?: RenderPassCallback; isComputePass?: boolean; asyncCompute?: boolean };
  /**
   * Function invoked when the operation completes.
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
   * Whether this pass or operation is assigned to the asynchronous compute queue.
   */

  asyncCompute?: boolean;
  /**
   * Category selected for this item.
   */

  kind?: string;
  /**
   * Variable-rate shading attachment and its per-pass decoding state.
   */

  vrs?: { image?: TextureResource; baseRate?: string; combiner?: string | number };
}
/**
 * Structured native record returned or accepted by this facade.
 */

export interface RenderGraphContext extends PassRecordContext {
/**
 * Native Casimir GPU device that owns and executes the resource.
 */

device: NativeGpuDevice;
/**
 * Render graph that schedules the recorded passes.
 */

graph: RenderGraph;
/**
 * Text identifier or label for `passId`.
 */

passId: string;
/**
 * Text identifier or label for `resources`.
 */

resources: Map<string, { resource: TextureResource }>;
}
/**
 * Structured native record returned or accepted by this facade.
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
   * Executed stored by this object.
   */

  readonly executed: boolean;
  /**
   * Text identifier or label for `skippedReason`.
   */

  readonly skippedReason: string | null;
  /**
   * Text identifier or label for `degradedReason`.
   */

  readonly degradedReason: string | null;
  /**
   * Category selected for this item.
   */

  readonly kind: string;
  /**
   * Whether this pass or operation is assigned to the asynchronous compute queue.
   */

  readonly asyncCompute: boolean;
  /**
   * Numeric setting or measurement for `fenceValue`.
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
 * Structured native record returned or accepted by this facade.
 */

export interface RenderGraphTransientInspection {
  /**
   * Text identifier or label for `key`.
   */

  readonly key: string;
  /**
   * Native resource handle used to identify the GPU object.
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
   * Text identifier or label for `firstPass`.
   */

  readonly firstPass: string | null;
  /**
   * Text identifier or label for `lastPass`.
   */

  readonly lastPass: string | null;
}
/**
 * Stable display name used in diagnostics.
 */

export interface RenderGraphInspection {
  /**
   * Name used to identify this object in diagnostics.
   */

  readonly name: string;
  /**
   * Numeric setting or measurement for `frame`.
   */

  readonly frame: number;
  /**
   * timings bound used by RenderGraphInspection.
   */

  readonly timings: RenderGraphTiming;
  /**
   * Ordered entries exposed through `passes`.
   */

  readonly passes: readonly RenderGraphPassInspection[];
  /**
   * Last recorded stored by this object.
   */

  readonly lastRecorded: readonly { id: string; name: string; kind: string; asyncCompute: boolean }[];
  /**
   * Ordered entries exposed through `transients`.
   */

  readonly transients: readonly RenderGraphTransientInspection[];
}
/**
 * Value returned by this operation.
 */

export interface RenderGraphDiagnosticSnapshot {
  /**
   * Schema version stored by this object.
   */

  readonly schemaVersion: '2.0.0';
  /**
   * Numeric setting or measurement for `frame`.
   */

  readonly frame: number;
  /**
   * Numeric setting or measurement for `renderSize`.
   */

  readonly renderSize: readonly [number, number];
  /**
   * Numeric setting or measurement for `displaySize`.
   */

  readonly displaySize: readonly [number, number];
  /**
   * Scale factor applied to internal render dimensions.
   */

  readonly renderScale: number;
  /**
   * G buffer active stored by this object.
   */

  readonly gBufferActive: boolean;
  /**
   * Variable-rate shading attachment and its per-pass decoding state.
   */

  readonly vrs: {
    readonly enabled: boolean;
    readonly baseRate: string | null;
    readonly combiner: string | null;
    readonly tileSize: number;
  };
  /**
   * Numeric setting or measurement for `descriptors`.
   */

  readonly descriptors: {
    readonly activeResourceCount: number;
    readonly maxSrvDescriptors: number;
    readonly maxUavDescriptors: number;
    readonly cachedTextures: number;
    readonly cachedGeometries: number;
  };
  /**
   * Numeric setting or measurement for `memory`.
   */

  readonly memory: Readonly<Record<string, number | null>>;
  /**
   * Vendor and adapter metadata reported by the GPU.
   */

  readonly vendor: {
    readonly dlssSrEvaluated: boolean;
    readonly dlssRrEvaluated: boolean;
    readonly fsr3Evaluated: boolean;
    readonly reflexMode: number;
  };
  /**
   * Ordered entries exposed through `passes`.
   */

  readonly passes: readonly RenderGraphPassInspection[];
  /**
   * Ordered entries exposed through `transients`.
   */

  readonly transients: readonly RenderGraphTransientInspection[];
  /**
   * Selected state of `lastError`.
   */

  readonly lastError: Readonly<DeviceErrorRecord> | null;
}
/**
 * Ordered graph of render and compute passes with dependency and transient-resource management.
 */

export class RenderGraph {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {{ name?: string }} [options] - Native tuning and limit overrides applied to the call.
   */
  constructor(device: NativeGpuDevice, options?: { name?: string });
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device: NativeGpuDevice;
  /**
   * Numeric setting or measurement for `frame`.
   */

  frame: number;
  /**
   * Adds the supplied input to this RenderGraph.
   * @param {RenderGraphPass | RenderPassCallback} pass - Pass used by this call.
   * @returns {string} Returns the textual result produced by the operation.
   */
  addPass(pass: RenderGraphPass | RenderPassCallback): string;
  /**
   * Adds the supplied input to this RenderGraph.
   * @param {string | RenderGraphPass} reference - Reference used by this call.
   * @param {RenderGraphPass | RenderPassCallback} pass - Pass used by this call.
   * @returns {string} Returns the textual result produced by the operation.
   */
  insertPassBefore(reference: string | RenderGraphPass, pass: RenderGraphPass | RenderPassCallback): string;
  /**
   * Removes the identified item from this RenderGraph.
   * @param {string | RenderGraphPass} reference - Reference used by this call.
   * @returns {RenderGraphPass}
   */
  removePass(reference: string | RenderGraphPass): RenderGraphPass;
  /**
   * Sets the pass enabled represented by this RenderGraph.
   * @param {string | RenderGraphPass} reference - Reference used by this call.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this instance for method chaining.
   */
  setPassEnabled(reference: string | RenderGraphPass, enabled: boolean): this;
  /**
   * Sets the shading rate represented by this RenderGraph.
   * @param {string | RenderGraphPass} reference - Reference used by this call.
   * @param {{ image: TextureResource; baseRate?: string; combiner?: string | number }} options - Native tuning and limit overrides applied to the call.
   * @returns {this} Returns this instance for method chaining.
   */
  setShadingRate(reference: string | RenderGraphPass, options: { image: TextureResource; baseRate?: string; combiner?: string | number }): this;
  /**
   * Releases or resets resources owned by this type.
   * @param {string | RenderGraphPass} reference - Reference used by this call.
   * @returns {this} Returns this instance for method chaining.
   */
  clearShadingRate(reference: string | RenderGraphPass): this;
  /**
   * Sets the pass dependencies represented by this RenderGraph.
   * @param {RenderGraphPassReference} reference - Reference used by this call.
   * @param {readonly RenderGraphPassReference[]} dependencies - Operations that must complete before this one.
   * @returns {this} Returns this instance for method chaining.
   */
  setPassDependencies(reference: RenderGraphPassReference, dependencies: readonly RenderGraphPassReference[]): this;
  /**
   * Releases or resets resources owned by this type.
   * @returns {this} Returns this instance for method chaining.
   */
  clearPasses(): this;
  /**
   * Encodes this pass into the command stream through RenderGraph.
   * @param {T} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Canvas context selector used to create or replace the drawing context.
   * @returns {T}
   */
  record<T extends BinaryCommandEncoder | CommandEncoderLike>(encoder: T, context?: PassRecordContext): T;
  /**
   * Returns a snapshot of the current resource or render state.
   * @returns {RenderGraphInspection}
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
   * Creates the native wrapper and prepares its resource bindings.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   */
  constructor(device: NativeGpuDevice);
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device: NativeGpuDevice;
  /**
   * Numeric setting or measurement for `info`.
   */

  info: { geometries: number; textures: number; buffers: number; pipelines: number };
  /**
   * Returns the geometry represented by this GpuResourceCache.
   * @param {BufferGeometry | Mesh} owner - Owner used by this call.
   * @returns {GeometryCacheRecord}
   */
  getGeometry(owner: BufferGeometry | Mesh): GeometryCacheRecord;
  /**
   * Returns an existing texture or allocates and initializes one.
   * @param {Texture} texture - Native texture resource used by this operation.
   * @returns {TextureResource}
   */
  ensureTexture(texture: Texture): TextureResource;
  /**
   * Returns the descriptor index represented by this GpuResourceCache.
   * @param {BufferResource | TextureResource} resource - Native GPU resource.
   * @param {'srv' | 'uav'} [view] - View used by this call.
   * @returns {number} Returns the scalar quantity computed by this call.
   */
  getDescriptorIndex(resource: BufferResource | TextureResource, view?: 'srv' | 'uav'): number;
  /**
   * Returns the pipeline represented by this GpuResourceCache.
   * @param {string} key - Key used by this call.
   * @returns {PipelineResource | null} Returns the PipelineResource value, or null when unavailable.
   */
  getPipeline(key: string): PipelineResource | null;
  /**
   * Sets the pipeline represented by this GpuResourceCache.
   * @param {string} key - Key used by this call.
   * @param {PipelineResource} pipeline - Native pipeline GPU resource used by this operation.
   * @returns {PipelineResource}
   */
  setPipeline(key: string, pipeline: PipelineResource): PipelineResource;
  /**
   * Releases native resources held by this GpuResourceCache.
   * @param {BufferGeometry | Mesh} owner - Owner used by this call.
   * @returns {void} Completes without returning a value.
   */
  releaseGeometry(owner: BufferGeometry | Mesh): void;
  /**
   * Releases native resources held by this GpuResourceCache.
   * @param {Texture} texture - Native texture resource used by this operation.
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
 * Creates the native wrapper and prepares its resource bindings.
 * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
 * @param {GpuResourceCache} cache - Native cache GPU resource used by this operation.
 */
constructor(device: NativeGpuDevice, cache: GpuResourceCache);
/**
 * Compiles the shader and pipeline resources required by BuiltinPipelines.
 * @returns {Promise<CompiledBuiltinPipelines>}
 */
  compile(): Promise<CompiledBuiltinPipelines>;
/**
 * Returns the y for BuiltinPipelines.
 * @returns {CompiledBuiltinPipelines | null} Returns the CompiledBuiltinPipelines value, or null when unavailable.
 */
  ready(): CompiledBuiltinPipelines | null;
/**
 * Packs reflected values into a GPU constant-buffer layout.
 * @param {UniformMap} values - Values used by this call.
 * @param {ShaderReflection} [reflection] - Reflection used by this call.
 * @returns {Uint8Array}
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
   * Canvas stored by this object.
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
   * Device-pixel ratio applied to the renderer drawing buffer.
   */

  pixelRatio?: number;
  /**
   * Numeric setting or measurement for `clearColor`.
   */

  clearColor?: number | string | Color;
  /**
   * Numeric setting or measurement for `clearAlpha`.
   */

  clearAlpha?: number;
  /**
   * Selected state of `compositeMode`.
   */

  compositeMode?: 'replace' | 'alpha' | 'additive' | 'multiply';
}
/**
 * Three-compatible renderer that records scenes into an explicit native render graph.
 */

export class NativeRenderer {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {NativeRendererOptions} [options] - Native tuning and limit overrides applied to the call.
   */
  constructor(options?: NativeRendererOptions);
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  readonly device: NativeGpuDevice;
  /**
   * Selected state of `backend`.
   */

  readonly backend: 'd3d12' | 'vulkan' | 'metal' | 'unsupported';
  /**
   * Whether this facade is backed by the native implementation.
   */

  readonly isNative: boolean;
  /**
   * Selected state of `domElement`.
   */

  readonly domElement: HTMLCanvasElement | OffscreenCanvas | null;
  /**
   * Render graph stored by this object.
   */

  readonly renderGraph: RenderGraph;
  /**
   * Top-level and bottom-level acceleration structures owned by the scene.
   */

  readonly accelerationStructures: AccelerationStructureManager;
  /**
   * Selected state of `gBufferPipeline`.
   */

  readonly gBufferPipeline: NativeGBufferPipeline | null;
  /**
   * Selected state of `gBuffer`.
   */

  gBuffer: GBufferTargets | null;
  /**
   * G buffer enabled stored by this object.
   */

  gBufferEnabled: boolean;
  /**
   * Numeric setting or measurement for `info`.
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
   * Device-pixel ratio applied to the renderer drawing buffer.
   */

  pixelRatio: number;
  /**
   * Scale factor applied to internal render dimensions.
   */

  renderScale: number;
  /**
   * Returns the y for NativeRenderer.
   * @param {Scene} [scene] - Root scene graph to render.
   * @returns {Promise<boolean>}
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
   * @param {number} pixelRatio - Device-pixel ratio applied to the render target.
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
   * @param {{ image: TextureResource; baseRate?: string; combiner?: string | number }} options - Native tuning and limit overrides applied to the call.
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
   * @param {number} x - X component of the value represented by this operation.
   * @param {number} y - Y component of the value represented by this operation.
   * @param {number} width - Width in the coordinate space used by the owning declaration.
   * @param {number} height - Height in the coordinate space used by the owning declaration.
   * @returns {this} Returns this instance for method chaining.
   */
  setViewport(x: number, y: number, width: number, height: number): this;
  /**
   * Sets the scissor represented by this NativeRenderer.
   * @param {number} x - X component of the value represented by this operation.
   * @param {number} y - Y component of the value represented by this operation.
   * @param {number} width - Width in the coordinate space used by the owning declaration.
   * @param {number} height - Height in the coordinate space used by the owning declaration.
   * @returns {this} Returns this instance for method chaining.
   */
  setScissor(x: number, y: number, width: number, height: number): this;
  /**
   * Sets the clear color represented by this NativeRenderer.
   * @param {number | string | Color} color - Color value used for rendering.
   * @param {number} [alpha] - Alpha used by this call.
   * @returns {this} Returns this instance for method chaining.
   */
  setClearColor(color: number | string | Color, alpha?: number): this;
  /**
   * Records and submits one rendered frame.
   * @param {Scene} scene - Root scene graph to render.
   * @param {Camera} camera - Camera supplying view and projection state.
   * @param {number} [deltaSeconds] - Elapsed time in seconds.
   * @returns {boolean} Returns true when the native operation accepts the request.
   */
  render(scene: Scene, camera: Camera, deltaSeconds?: number): boolean;
  /**
   * Returns the record target represented by this NativeRenderer.
   * @returns {TextureResource | null} Returns the TextureResource value, or null when unavailable.
   */
  getRecordTarget(): TextureResource | null;
  /**
   * Returns pass execution order, flags, and dependencies.
   * @returns {RenderGraphDiagnosticSnapshot}
   */
  inspectRenderGraph(): RenderGraphDiagnosticSnapshot;
  /**
   * Sets the jitter represented by this NativeRenderer.
   * @param {number} [x] - X component of the value represented by this operation.
   * @param {number} [y] - Y component of the value represented by this operation.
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
   * @param {Scene} scene - Root scene graph to render.
   * @param {{ encoder?: BinaryCommandEncoder }} [options] - Native tuning and limit overrides applied to the call.
   * @returns {AccelerationSceneRecord | null} Returns the AccelerationSceneRecord value, or null when unavailable.
   */
  updateRayTracingScene(scene: Scene, options?: { encoder?: BinaryCommandEncoder }): AccelerationSceneRecord | null;
  /**
   * Sets the animation loop represented by this NativeRenderer.
   * @param {((time: number, frame: null) => void) | null} callback - Callback used by this call.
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
   * Whether the acceleration structure permits refit updates.
   */

  allowUpdate?: boolean;
}
/**
 * Structured native record returned or accepted by this facade.
 */

export interface PackedMeshletBuffers {
  /**
   * Interleaved vertex bytes uploaded to the mesh buffer.
   */

  vertexData?: Float32Array;
  /**
   * Vertex indices defining the indexed primitive topology.
   */

  vertexIndices?: Uint32Array;
  /**
   * Triangle topology produced or consumed by the mesh.
   */

  triangles?: Uint32Array;
  /**
   * Vertex indices grouped in triples for each triangle.
   */

  triangleIndices?: Uint32Array;
  /**
   * Meshlet descriptors and geometry ranges produced for rendering.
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
   * Read-only type-guard flag for the `isMeshletAsset` capability check.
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
   * Selected state of `vertexData`.
   */

  vertexData: Float32Array | null;
  /**
   * Selected state of `vertexIndices`.
   */

  vertexIndices: Uint32Array | null;
  /**
   * Selected state of `triangles`.
   */

  triangles: Uint32Array | null;
  /**
   * Selected state of `triangleIndices`.
   */

  triangleIndices: Uint32Array | null;
  /**
   * Selected state of `meshlets`.
   */

  meshlets: Uint8Array | null;
  /**
   * Native GPU buffers GPU resource used by MeshletAsset.
   */

  gpuBuffers: Partial<Record<'vertexData' | 'vertexIndices' | 'triangles' | 'triangleIndices' | 'meshlets', BufferResource>>;
  /**
   * Numeric setting or measurement for `srvIndices`.
   */

  srvIndices: Partial<Record<'vertexData' | 'vertexIndices' | 'triangles' | 'triangleIndices' | 'meshlets', number>>;
  /**
   * From geometry using the native resources bound to the owning object.
   * @param {BufferGeometry} geometry - Geometry used by this call.
   * @param {MeshletAssetOptions} [options] - Native tuning and limit overrides applied to the call.
   * @returns {MeshletAsset}
   */
  static fromGeometry(geometry: BufferGeometry, options?: MeshletAssetOptions): MeshletAsset;
  /**
   * From packed using the native resources bound to the owning object.
   * @param {PackedMeshletBuffers} packed - Packed used by this call.
   * @returns {MeshletAsset}
   */
  static fromPacked(packed: PackedMeshletBuffers): MeshletAsset;
  /**
   * Copies the prepared payload into its native GPU resource.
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
   * Creates the native wrapper and prepares its resource bindings.
   * @param {MeshletAsset} asset - Resolved asset descriptor whose GPU resources are inspected.
   * @param {MeshBasicMaterial | MeshStandardMaterial | HLSLMaterial} [material] - Material assigned to the renderable object.
   * @param {{ frustumCulled?: boolean; coneCulling?: boolean; statistics?: boolean; indirectArgsBuffer?: BufferResource | null; indirectCountBuffer?: BufferResource | null; indirectMaxCommandCount?: number; }} [options] - Native tuning and limit overrides applied to the call.
   */
  constructor(asset: MeshletAsset, material?: MeshBasicMaterial | MeshStandardMaterial | HLSLMaterial, options?: {
    frustumCulled?: boolean; coneCulling?: boolean; statistics?: boolean;
    indirectArgsBuffer?: BufferResource | null; indirectCountBuffer?: BufferResource | null;
    indirectMaxCommandCount?: number;
  });
  /**
   * Read-only type-guard flag for the `isMeshletMesh` capability check.
   */

  readonly isMeshletMesh: true;
  /**
   * Loaded asset and its native resource state.
   */

  asset: MeshletAsset;
  /**
   * Material assigned to the renderable object.
   */

  material: MeshBasicMaterial | MeshStandardMaterial | HLSLMaterial;
  /**
   * Whether the renderer skips this object when outside the camera frustum.
   */

  frustumCulled: boolean;
  /**
   * Cone culling stored by this object.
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
   * @returns {Promise<this>}
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<this>;
  /**
   * Returns the statistics async for MeshletMesh.
   * @param {NativeGpuDevice} [device] - Native Casimir GPU device that owns and executes the resource.
   * @returns {Promise<{ surviving: number; total: number }>}
   */
  readStatisticsAsync(device?: NativeGpuDevice): Promise<{ surviving: number; total: number }>;
  /**
   * Releases or resets resources owned by this type.
   * @param {NativeGpuDevice} [device] - Native Casimir GPU device that owns and executes the resource.
   * @returns {this} Returns this instance for method chaining.
   */
  resetStatistics(device?: NativeGpuDevice): this;
  /**
   * Traces a ray through the world and returns the nearest hit.
   * @param {Vector3} origin - Origin used by this call.
   * @param {Vector3} direction - Normalized direction in world coordinates.
   * @param {number} [near] - Near clipping-plane distance in world units.
   * @param {number} [far] - Far clipping-plane distance in world units.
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
 * Value returned by this operation.
 */

export interface AccelerationSceneRecord {
  /**
   * Selected state of `tlas`.
   */

  tlas: TlasResource | null;
  /**
   * Zero-based srv index used by AccelerationSceneRecord.
   */

  srvIndex: number;
  /**
   * Numeric setting or measurement for `mapping`.
   */

  mapping: Map<number, { object: Mesh | MeshletMesh; instanceIndex: number; blas: BufferResource }>;
}
/**
 * Manages DXR 1.1 bottom-level geometry and top-level scene acceleration structures.
 */

export class AccelerationStructureManager {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {GpuResourceCache} cache - Native cache GPU resource used by this operation.
   */
  constructor(device: NativeGpuDevice, cache: GpuResourceCache);
  /**
   * Numeric setting or measurement for `stats`.
   */

  readonly stats: {
    createBLAS: number; updateBLAS: number; createTLAS: number; updateTLAS: number;
    blasResources: number; tlasResources: number;
  };
  /**
   * Creates the required resource when it is not already present.
   * @param {Scene} scene - Root scene graph to render.
   * @param {BinaryCommandEncoder | { encoder?: BinaryCommandEncoder }} [options] - Native tuning and limit overrides applied to the call.
   * @returns {AccelerationSceneRecord | null} Returns the AccelerationSceneRecord value, or null when unavailable.
   */
  ensure(scene: Scene, options?: BinaryCommandEncoder | { encoder?: BinaryCommandEncoder }): AccelerationSceneRecord | null;
  /**
   * Returns the instance for AccelerationStructureManager.
   * @param {Scene} scene - Root scene graph to render.
   * @param {number} instanceId - Instance id used by this call.
   * @returns {{ object: Mesh | MeshletMesh; instanceIndex: number } | null} Returns the { object: Mesh | MeshletMesh; instanceIndex: number } value, or null when unavailable.
   */
  resolveInstance(scene: Scene, instanceId: number): { object: Mesh | MeshletMesh; instanceIndex: number } | null;
  /**
   * Returns the current value from AccelerationStructureManager.
   * @param {Scene} scene - Root scene graph to render.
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
   * Whether this pass or operation is assigned to the asynchronous compute queue.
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
   * Text identifier or label for `hlslSource`.
   */

  hlslSource?: string;
  /**
   * Text identifier or label for `rayGenEntry`.
   */

  rayGenEntry?: string;
  /**
   * Text identifier or label for `missEntry`.
   */

  missEntry?: string;
  /**
   * Text identifier or label for `closestHitEntry`.
   */

  closestHitEntry?: string;
  /**
   * Shader entry-point name compiled for this stage.
   */

  entryPoint?: string;
  /**
   * Output resource or value.
   */

  output?: Texture | StorageBuffer | TextureResource | BufferResource | null;
  /**
   * Packed shader constants uploaded for the dispatch or draw.
   */

  constants?: number[] | null;
}
/**
 * DXR 1.1 ray-tracing pass using ray-tracing pipeline state objects or inline RayQuery.
 */

export class RayTracingPass {
  /**
   * Creates the native wrapper and prepares its resource bindings.
   * @param {RayTracingPassOptions} [options] - Native tuning and limit overrides applied to the call.
   */
  constructor(options?: RayTracingPassOptions);
  /**
   * Read-only type-guard flag for the `isRayTracingPass` capability check.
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
   * Whether this pass or operation is assigned to the asynchronous compute queue.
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
   * @returns {Promise<CompiledRayTracingPass>}
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer | GpuResourceCache): Promise<CompiledRayTracingPass>;
  /**
   * Encodes this pass into the command stream through RayTracingPass.
   * @param {BinaryCommandEncoder | CommandEncoderLike} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Canvas context selector used to create or replace the drawing context.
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
   * Creates the native wrapper and prepares its resource bindings.
   * @param {RayTracingPass} tracingPass - Tracing pass used by this call.
   * @param {TextureResource} frameTarget - Native frame target GPU resource used by this operation.
   * @param {{ id?: string; name?: string; targetWidth?: number; targetHeight?: number; margin?: number; }} [options] - Native tuning and limit overrides applied to the call.
   */
  constructor(tracingPass: RayTracingPass, frameTarget: TextureResource, options?: {
    id?: string; name?: string; targetWidth?: number; targetHeight?: number; margin?: number;
  });
  /**
   * Read-only type-guard flag for the `isRayTracingBlitPass` capability check.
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
   * Numeric setting or measurement for `margin`.
   */

  readonly margin: number;
  /**
   * Compiles the shader and pipeline resources required by RayTracingBlitPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {Promise<CompiledRayTracingBlit>}
   */
  compile(device: NativeGpuDevice): Promise<CompiledRayTracingBlit>;
  /**
   * Encodes this pass into the command stream through RayTracingBlitPass.
   * @param {BinaryCommandEncoder | CommandEncoderLike} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Canvas context selector used to create or replace the drawing context.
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
 * Distance along the ray from its origin to the intersection.
 */

export interface GpuRayHit {
  /**
   * Distance along the ray from its origin to the intersection.
   */

  distance: number;
  /**
   * Position in the coordinate system named by the property.
   */

  point: Vector3;
  /**
   * Selected state of `object`.
   */

  object: Mesh | MeshletMesh;
  /**
   * Stable application identifier for this acceleration-structure instance.
   */

  instanceId: number;
  /**
   * Zero-based face index used by GpuRayHit.
   */

  faceIndex: number;
  /**
   * Numeric setting or measurement for `barycentrics`.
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
   * Read-only type-guard flag for the `isGpuRaycaster` capability check.
   */

  readonly isGpuRaycaster: true;
  /**
   * Start point of the ray or coordinate frame.
   */

  origin: Vector3;
  /**
   * Normalized direction in the active coordinate system.
   */

  direction: Vector3;
  /**
   * Near clipping distance in scene units.
   */

  near: number;
  /**
   * Far clipping distance in scene units.
   */

  far: number;
  /**
   * Numeric setting or measurement for `layers`.
   */

  layers: { mask: number };
  /**
   * Bit mask controlling which instances participate.
   */

  mask: number;
  /**
   * Numeric setting or measurement for `lastGpuHits`.
   */

  lastGpuHits: Array<{
    hit: number; instanceId: number; primitiveIndex: number; distance: number;
    barycentrics: [number, number];
  }>;
  /**
   * Sets the value represented by GpuRaycaster.
   * @param {Vector3} origin - Origin used by this call.
   * @param {Vector3} direction - Normalized direction in world coordinates.
   * @returns {this} Returns this instance for method chaining.
   */
  set(origin: Vector3, direction: Vector3): this;
  /**
   * Configures the ray origin and direction for the supplied camera and pointer coordinates.
   * @param {{ x: number; y: number }} ndc - Normalized device coordinates in x and y order.
   * @param {Camera} camera - Camera supplying view and projection state.
   * @returns {this} Returns this instance for method chaining.
   */
  setFromCamera(ndc: { x: number; y: number }, camera: Camera): this;
  /**
   * Computes intersect scene async results for GpuRaycaster.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @param {Scene} scene - Root scene graph to render.
   * @returns {Promise<GpuRayHit | null>}
   */
  intersectSceneAsync(renderer: NativeRenderer, scene: Scene): Promise<GpuRayHit | null>;
  /**
   * Computes intersect rays async results for GpuRaycaster.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @param {Scene} scene - Root scene graph to render.
   * @param {{ origin: Vector3; direction: Vector3; near?: number; far?: number; }[]} rays - Ray descriptions with world-space origins, directions, and optional distance limits.
   * @returns {Promise<GpuRayHit[]>}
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
