/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type {
  BinaryCommandEncoder, BufferResource, Handle, NativeGpuDevice, PipelineResource, ShaderReflection,
  TextureResource, TlasResource,
} from '@casimir-gpu/gpu';

/**
 * Names the number array values used by the Casimir SDK.
 */

export type NumberArray = number[] | Float32Array | Uint16Array | Uint32Array | Int32Array;
/**
 * Names the vector like values used by the Casimir SDK.
 */

export type VectorLike = Vector2 | Vector3 | Vector4 | Color;
/**
 * Constants or factory values exported as REVISION.
 */

export const REVISION: string;
/**
 * Constants or factory values exported as FrontSide.
 */

export const FrontSide: 0, BackSide: 1, DoubleSide: 2;
/**
 * Constants or factory values exported as NoBlending.
 */

export const NoBlending: 0, NormalBlending: 1, AdditiveBlending: 2, SubtractBlending: 3, MultiplyBlending: 4;
/**
 * Constants or factory values exported as CullFaceNone.
 */

export const CullFaceNone: 0, CullFaceBack: 1, CullFaceFront: 2, CullFaceFrontBack: 3;
/**
 * Constants or factory values exported as NeverDepth.
 */

export const NeverDepth: 0, AlwaysDepth: 1, LessDepth: 2, LessEqualDepth: 3, EqualDepth: 4,
  GreaterEqualDepth: 5, GreaterDepth: 6, NotEqualDepth: 7;
/**
 * Constants or factory values exported as RepeatWrapping.
 */

export const RepeatWrapping: 1000, ClampToEdgeWrapping: 1001, MirroredRepeatWrapping: 1002;
/**
 * Constants or factory values exported as NearestFilter.
 */

export const NearestFilter: 1003, NearestMipmapNearestFilter: 1004, NearestMipmapLinearFilter: 1005,
  LinearFilter: 1006, LinearMipmapNearestFilter: 1007, LinearMipmapLinearFilter: 1008;
/**
 * Constants or factory values exported as UnsignedByteType.
 */

export const UnsignedByteType: 1009, ByteType: 1010, ShortType: 1011, UnsignedShortType: 1012,
  IntType: 1013, UnsignedIntType: 1014, FloatType: 1015, HalfFloatType: 1016;
/**
 * Constants or factory values exported as RGBAFormat.
 */

export const RGBAFormat: 1023, RGBFormat: 1022, AlphaFormat: 1021, RedFormat: 1028,
  RGFormat: 1030, DepthFormat: 1026, DepthStencilFormat: 1027;
/**
 * Constants or factory values exported as NoColorSpace.
 */

export const NoColorSpace: '', SRGBColorSpace: 'srgb', LinearSRGBColorSpace: 'srgb-linear';
/**
 * Constants or factory values exported as NoToneMapping.
 */

export const NoToneMapping: 0, LinearToneMapping: 1, ReinhardToneMapping: 2, CineonToneMapping: 3,
  ACESFilmicToneMapping: 4, AgXToneMapping: 6, NeutralToneMapping: 7;
/**
 * Constants or factory values exported as LoopOnce.
 */

export const LoopOnce: 2200, LoopRepeat: 2201, LoopPingPong: 2202;
/**
 * Constants or factory values exported as StaticDrawUsage.
 */

export const StaticDrawUsage: 35044, DynamicDrawUsage: 35048, StreamDrawUsage: 35040;

/**
 * Constants or factory values exported as MathUtils.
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
   * Creates a Vector2 using the supplied configuration.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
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
   * Performs set for this Vector2.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @returns {this} Returns this Vector2 for method chaining.
   */
  set(x: number, y: number): this;
  /**
   * Performs copy for this Vector2.
   * @param {Vector2} v - Input value consumed by this operation.
   * @returns {this} Returns this Vector2 for method chaining.
   */
  copy(v: Vector2): this;
  /**
   * Performs clone for this Vector2.
   * @returns {Vector2} Returns the result produced by the operation.
   */
  clone(): Vector2;
  /**
   * Adds the supplied input to this Vector2.
   * @param {Vector2} v - Input value consumed by this operation.
   * @returns {this} Returns this Vector2 for method chaining.
   */
  add(v: Vector2): this;
  /**
   * Performs sub for this Vector2.
   * @param {Vector2} v - Input value consumed by this operation.
   * @returns {this} Returns this Vector2 for method chaining.
   */
  sub(v: Vector2): this;
  /**
   * Performs multiply scalar for this Vector2.
   * @param {number} s - Input value consumed by this operation.
   * @returns {this} Returns this Vector2 for method chaining.
   */
  multiplyScalar(s: number): this;
  /**
   * Performs length for this Vector2.
   * @returns {number} Returns the result produced by the operation.
   */
  length(): number;
  /**
   * Performs normalize for this Vector2.
   * @returns {this} Returns this Vector2 for method chaining.
   */
  normalize(): this;
  /**
   * Performs dot for this Vector2.
   * @param {Vector2} v - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  dot(v: Vector2): number;
  /**
   * Performs distance to for this Vector2.
   * @param {Vector2} v - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  distanceTo(v: Vector2): number;
  /**
   * Performs to array for this Vector2.
   * @param {number[]} a - Input value consumed by this operation.
   * @param {number} o - Input value consumed by this operation.
   * @returns {number[]} Returns the result produced by the operation.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * A three-dimensional vector with Euclidean geometry operations.
 */

export class Vector3 {
  /**
   * Creates a Vector3 using the supplied configuration.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} z - Input value consumed by this operation.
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
   * Performs set for this Vector3.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} z - Input value consumed by this operation.
   * @returns {this} Returns this Vector3 for method chaining.
   */
  set(x: number, y: number, z: number): this;
  /**
   * Sets the scalar represented by this Vector3.
   * @param {number} s - Input value consumed by this operation.
   * @returns {this} Returns this Vector3 for method chaining.
   */
  setScalar(s: number): this;
  /**
   * Performs copy for this Vector3.
   * @param {Vector3} v - Input value consumed by this operation.
   * @returns {this} Returns this Vector3 for method chaining.
   */
  copy(v: Vector3): this;
  /**
   * Performs clone for this Vector3.
   * @returns {Vector3} Returns the result produced by the operation.
   */
  clone(): Vector3;
  /**
   * Adds the supplied input to this Vector3.
   * @param {Vector3} v - Input value consumed by this operation.
   * @returns {this} Returns this Vector3 for method chaining.
   */
  add(v: Vector3): this;
  /**
   * Performs sub for this Vector3.
   * @param {Vector3} v - Input value consumed by this operation.
   * @returns {this} Returns this Vector3 for method chaining.
   */
  sub(v: Vector3): this;
  /**
   * Performs multiply scalar for this Vector3.
   * @param {number} s - Input value consumed by this operation.
   * @returns {this} Returns this Vector3 for method chaining.
   */
  multiplyScalar(s: number): this;
  /**
   * Performs dot for this Vector3.
   * @param {Vector3} v - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  dot(v: Vector3): number;
  /**
   * Performs cross for this Vector3.
   * @param {Vector3} v - Input value consumed by this operation.
   * @returns {this} Returns this Vector3 for method chaining.
   */
  cross(v: Vector3): this;
  /**
   * Performs length for this Vector3.
   * @returns {number} Returns the result produced by the operation.
   */
  length(): number;
  /**
   * Performs normalize for this Vector3.
   * @returns {this} Returns this Vector3 for method chaining.
   */
  normalize(): this;
  /**
   * Performs distance to for this Vector3.
   * @param {Vector3} v - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  distanceTo(v: Vector3): number;
  /**
   * Performs apply matrix4 for this Vector3.
   * @param {Matrix4} m - Input value consumed by this operation.
   * @returns {this} Returns this Vector3 for method chaining.
   */
  applyMatrix4(m: Matrix4): this;
  /**
   * Performs apply quaternion for this Vector3.
   * @param {Quaternion} q - Input value consumed by this operation.
   * @returns {this} Returns this Vector3 for method chaining.
   */
  applyQuaternion(q: Quaternion): this;
  /**
   * Performs from array for this Vector3.
   * @param {ArrayLike<number>} a - Input value consumed by this operation.
   * @param {number} o - Input value consumed by this operation.
   * @returns {this} Returns this Vector3 for method chaining.
   */
  fromArray(a: ArrayLike<number>, o?: number): this;
  /**
   * Performs to array for this Vector3.
   * @param {number[]} a - Input value consumed by this operation.
   * @param {number} o - Input value consumed by this operation.
   * @returns {number[]} Returns the result produced by the operation.
   */
  toArray(a?: number[], o?: number): number[];
  /**
   * Performs equals for this Vector3.
   * @param {Vector3} v - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  equals(v: Vector3): boolean;
}
/**
 * A four-dimensional vector of numbers.
 */

export class Vector4 {
  /**
   * Creates a Vector4 using the supplied configuration.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} z - Input value consumed by this operation.
   * @param {number} w - Input value consumed by this operation.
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
   * Performs set for this Vector4.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} z - Input value consumed by this operation.
   * @param {number} w - Input value consumed by this operation.
   * @returns {this} Returns this Vector4 for method chaining.
   */
  set(x: number, y: number, z: number, w: number): this;
  /**
   * Performs copy for this Vector4.
   * @param {Vector4} v - Input value consumed by this operation.
   * @returns {this} Returns this Vector4 for method chaining.
   */
  copy(v: Vector4): this;
  /**
   * Performs clone for this Vector4.
   * @returns {Vector4} Returns the result produced by the operation.
   */
  clone(): Vector4;
  /**
   * Performs multiply scalar for this Vector4.
   * @param {number} s - Input value consumed by this operation.
   * @returns {this} Returns this Vector4 for method chaining.
   */
  multiplyScalar(s: number): this;
  /**
   * Performs normalize for this Vector4.
   * @returns {this} Returns this Vector4 for method chaining.
   */
  normalize(): this;
  /**
   * Performs to array for this Vector4.
   * @param {number[]} a - Input value consumed by this operation.
   * @param {number} o - Input value consumed by this operation.
   * @returns {number[]} Returns the result produced by the operation.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * A unit-quaternion value used to represent three-dimensional rotation.
 */

export class Quaternion {
  /**
   * Creates a Quaternion using the supplied configuration.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} z - Input value consumed by this operation.
   * @param {number} w - Input value consumed by this operation.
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
   * Performs set for this Quaternion.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} z - Input value consumed by this operation.
   * @param {number} w - Input value consumed by this operation.
   * @returns {this} Returns this Quaternion for method chaining.
   */
  set(x: number, y: number, z: number, w: number): this;
  /**
   * Performs copy for this Quaternion.
   * @param {Quaternion} q - Input value consumed by this operation.
   * @returns {this} Returns this Quaternion for method chaining.
   */
  copy(q: Quaternion): this;
  /**
   * Performs clone for this Quaternion.
   * @returns {Quaternion} Returns the result produced by the operation.
   */
  clone(): Quaternion;
  /**
   * Performs identity for this Quaternion.
   * @returns {this} Returns this Quaternion for method chaining.
   */
  identity(): this;
  /**
   * Performs normalize for this Quaternion.
   * @returns {this} Returns this Quaternion for method chaining.
   */
  normalize(): this;
  /**
   * Performs multiply for this Quaternion.
   * @param {Quaternion} q - Input value consumed by this operation.
   * @returns {this} Returns this Quaternion for method chaining.
   */
  multiply(q: Quaternion): this;
  /**
   * Performs premultiply for this Quaternion.
   * @param {Quaternion} q - Input value consumed by this operation.
   * @returns {this} Returns this Quaternion for method chaining.
   */
  premultiply(q: Quaternion): this;
  /**
   * Sets the from axis angle represented by this Quaternion.
   * @param {Vector3} axis - Input value consumed by this operation.
   * @param {number} angle - Input value consumed by this operation.
   * @returns {this} Returns this Quaternion for method chaining.
   */
  setFromAxisAngle(axis: Vector3, angle: number): this;
  /**
   * Sets the from euler represented by this Quaternion.
   * @param {Euler} e - Input value consumed by this operation.
   * @returns {this} Returns this Quaternion for method chaining.
   */
  setFromEuler(e: Euler): this;
  /**
   * Sets the from rotation matrix represented by this Quaternion.
   * @param {Matrix4} m - Input value consumed by this operation.
   * @returns {this} Returns this Quaternion for method chaining.
   */
  setFromRotationMatrix(m: Matrix4): this;
  /**
   * Performs slerp for this Quaternion.
   * @param {Quaternion} q - Input value consumed by this operation.
   * @param {number} t - Input value consumed by this operation.
   * @returns {this} Returns this Quaternion for method chaining.
   */
  slerp(q: Quaternion, t: number): this;
  /**
   * Performs angle to for this Quaternion.
   * @param {Quaternion} q - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  angleTo(q: Quaternion): number;
  /**
   * Performs to array for this Quaternion.
   * @param {number[]} a - Input value consumed by this operation.
   * @param {number} o - Input value consumed by this operation.
   * @returns {number[]} Returns the result produced by the operation.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * Euler rotation angles in radians with an axis order.
 */

export class Euler {
  /**
   * Creates a Euler using the supplied configuration.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} z - Input value consumed by this operation.
   * @param {string} order - Input value consumed by this operation.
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
   * The order setting or value used by Euler.
   */

  order: string;
  /**
   * Performs set for this Euler.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} z - Input value consumed by this operation.
   * @param {string} order - Input value consumed by this operation.
   * @returns {this} Returns this Euler for method chaining.
   */
  set(x: number, y: number, z: number, order?: string): this;
  /**
   * Performs copy for this Euler.
   * @param {Euler} e - Input value consumed by this operation.
   * @returns {this} Returns this Euler for method chaining.
   */
  copy(e: Euler): this;
  /**
   * Sets the from quaternion represented by this Euler.
   * @param {Quaternion} q - Input value consumed by this operation.
   * @param {string} order - Input value consumed by this operation.
   * @returns {this} Returns this Euler for method chaining.
   */
  setFromQuaternion(q: Quaternion, order?: string): this;
  /**
   * Sets the from rotation matrix represented by this Euler.
   * @param {Matrix4} m - Input value consumed by this operation.
   * @param {string} order - Input value consumed by this operation.
   * @returns {this} Returns this Euler for method chaining.
   */
  setFromRotationMatrix(m: Matrix4, order?: string): this;
  /**
   * Performs to array for this Euler.
   * @returns {(number | string)[]} Returns the result produced by the operation.
   */
  toArray(): (number | string)[];
}
/**
 * A column-major three-by-three matrix.
 */

export class Matrix3 {
  /**
   * Creates a Matrix3 using the supplied configuration.
   * @param {number[]} values - Input value consumed by this operation.
   */
  constructor(...values: number[]);
  /**
   * The elements setting or value used by Matrix3.
   */

  elements: number[];
  /**
   * Controls whether Matrix3 uses matrix3.
   */

  readonly isMatrix3: true;
  /**
   * Performs identity for this Matrix3.
   * @returns {this} Returns this Matrix3 for method chaining.
   */
  identity(): this;
  /**
   * Performs copy for this Matrix3.
   * @param {Matrix3} m - Input value consumed by this operation.
   * @returns {this} Returns this Matrix3 for method chaining.
   */
  copy(m: Matrix3): this;
  /**
   * Performs clone for this Matrix3.
   * @returns {Matrix3} Returns the result produced by the operation.
   */
  clone(): Matrix3;
  /**
   * Performs transpose for this Matrix3.
   * @returns {this} Returns this Matrix3 for method chaining.
   */
  transpose(): this;
}
/**
 * A column-major four-by-four matrix for affine and projective transforms.
 */

export class Matrix4 {
  /**
   * Creates a Matrix4 using the supplied configuration.
   * @param {number[]} values - Input value consumed by this operation.
   */
  constructor(...values: number[]);
  /**
   * The elements setting or value used by Matrix4.
   */

  elements: number[];
  /**
   * Controls whether Matrix4 uses matrix4.
   */

  readonly isMatrix4: true;
  /**
   * Performs identity for this Matrix4.
   * @returns {this} Returns this Matrix4 for method chaining.
   */
  identity(): this;
  /**
   * Performs copy for this Matrix4.
   * @param {Matrix4} m - Input value consumed by this operation.
   * @returns {this} Returns this Matrix4 for method chaining.
   */
  copy(m: Matrix4): this;
  /**
   * Performs clone for this Matrix4.
   * @returns {Matrix4} Returns the result produced by the operation.
   */
  clone(): Matrix4;
  /**
   * Performs multiply for this Matrix4.
   * @param {Matrix4} m - Input value consumed by this operation.
   * @returns {this} Returns this Matrix4 for method chaining.
   */
  multiply(m: Matrix4): this;
  /**
   * Performs premultiply for this Matrix4.
   * @param {Matrix4} m - Input value consumed by this operation.
   * @returns {this} Returns this Matrix4 for method chaining.
   */
  premultiply(m: Matrix4): this;
  /**
   * Performs compose for this Matrix4.
   * @param {Vector3} p - Input value consumed by this operation.
   * @param {Quaternion} q - Input value consumed by this operation.
   * @param {Vector3} s - Input value consumed by this operation.
   * @returns {this} Returns this Matrix4 for method chaining.
   */
  compose(p: Vector3, q: Quaternion, s: Vector3): this;
  /**
   * Performs decompose for this Matrix4.
   * @param {Vector3} p - Input value consumed by this operation.
   * @param {Quaternion} q - Input value consumed by this operation.
   * @param {Vector3} s - Input value consumed by this operation.
   * @returns {Quaternion} Returns the result produced by the operation.
   */
  decompose(p: Vector3, q: Quaternion, s: Vector3): Quaternion;
  /**
   * Performs make perspective for this Matrix4.
   * @param {number} fov - Input value consumed by this operation.
   * @param {number} aspect - Input value consumed by this operation.
   * @param {number} near - Input value consumed by this operation.
   * @param {number} far - Input value consumed by this operation.
   * @returns {this} Returns this Matrix4 for method chaining.
   */
  makePerspective(fov: number, aspect: number, near: number, far: number): this;
  /**
   * Performs make orthographic for this Matrix4.
   * @param {number} l - Input value consumed by this operation.
   * @param {number} r - Input value consumed by this operation.
   * @param {number} t - Input value consumed by this operation.
   * @param {number} b - Input value consumed by this operation.
   * @param {number} n - Input value consumed by this operation.
   * @param {number} f - Input value consumed by this operation.
   * @returns {this} Returns this Matrix4 for method chaining.
   */
  makeOrthographic(l: number, r: number, t: number, b: number, n: number, f: number): this;
  /**
   * Performs look at for this Matrix4.
   * @param {Vector3} eye - Input value consumed by this operation.
   * @param {Vector3} target - Operand consumed by this operation.
   * @param {Vector3} up - Input value consumed by this operation.
   * @returns {this} Returns this Matrix4 for method chaining.
   */
  lookAt(eye: Vector3, target: Vector3, up: Vector3): this;
  /**
   * Performs determinant for this Matrix4.
   * @returns {number} Returns the result produced by the operation.
   */
  determinant(): number;
  /**
   * Performs invert for this Matrix4.
   * @returns {this} Returns this Matrix4 for method chaining.
   */
  invert(): this;
  /**
   * Performs transpose for this Matrix4.
   * @returns {this} Returns this Matrix4 for method chaining.
   */
  transpose(): this;
  /**
   * Sets the position represented by this Matrix4.
   * @param {Vector3} p - Input value consumed by this operation.
   * @returns {this} Returns this Matrix4 for method chaining.
   */
  setPosition(p: Vector3): this;
  /**
   * Performs from array for this Matrix4.
   * @param {ArrayLike<number>} a - Input value consumed by this operation.
   * @param {number} o - Input value consumed by this operation.
   * @returns {this} Returns this Matrix4 for method chaining.
   */
  fromArray(a: ArrayLike<number>, o?: number): this;
  /**
   * Performs to array for this Matrix4.
   * @param {number[]} a - Input value consumed by this operation.
   * @param {number} o - Input value consumed by this operation.
   * @returns {number[]} Returns the result produced by the operation.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * Linear RGB color with normalized channels.
 */

export class Color {
  /**
   * Creates a Color using the supplied configuration.
   * @param {number | string} r - Input value consumed by this operation.
   * @param {number} g - Input value consumed by this operation.
   * @param {number} b - Input value consumed by this operation.
   */
  constructor(r?: number | string, g?: number, b?: number);
  /**
   * The r setting or value used by Color.
   */

  r: number;
  /**
   * The g setting or value used by Color.
   */

  g: number;
  /**
   * The b setting or value used by Color.
   */

  b: number;
  /**
   * Performs set for this Color.
   * @param {number | string} r - Input value consumed by this operation.
   * @param {number} g - Input value consumed by this operation.
   * @param {number} b - Input value consumed by this operation.
   * @returns {this} Returns this Color for method chaining.
   */
  set(r: number | string, g?: number, b?: number): this;
  /**
   * Sets the hex represented by this Color.
   * @param {number} hex - Input value consumed by this operation.
   * @returns {this} Returns this Color for method chaining.
   */
  setHex(hex: number): this;
  /**
   * Sets the rgb represented by this Color.
   * @param {number} r - Input value consumed by this operation.
   * @param {number} g - Input value consumed by this operation.
   * @param {number} b - Input value consumed by this operation.
   * @returns {this} Returns this Color for method chaining.
   */
  setRGB(r: number, g: number, b: number): this;
  /**
   * Performs copy for this Color.
   * @param {Color} c - Input value consumed by this operation.
   * @returns {this} Returns this Color for method chaining.
   */
  copy(c: Color): this;
  /**
   * Performs clone for this Color.
   * @returns {Color} Returns the result produced by the operation.
   */
  clone(): Color;
  /**
   * Performs lerp for this Color.
   * @param {Color} c - Input value consumed by this operation.
   * @param {number} t - Input value consumed by this operation.
   * @returns {Color} Returns the result produced by the operation.
   */
  lerp(c: Color, t: number): Color;
  /**
   * Performs to array for this Color.
   * @param {number[]} a - Input value consumed by this operation.
   * @param {number} o - Input value consumed by this operation.
   * @returns {number[]} Returns the result produced by the operation.
   */
  toArray(a?: number[], o?: number): number[];
}
/**
 * Axis-aligned rectangle in two dimensions.
 */

export class Box2 {
/**
 * The min setting or value used by Box2.
 */

min: Vector2;
/**
 * The max setting or value used by Box2.
 */

max: Vector2;
/**
 * Performs make empty for this Box2.
 * @returns {this} Returns this Box2 for method chaining.
 */
makeEmpty(): this;
/**
 * Performs expand by point for this Box2.
 * @param {Vector2} p - Input value consumed by this operation.
 * @returns {this} Returns this Box2 for method chaining.
 */
expandByPoint(p: Vector2): this;
/**
 * Performs contains point for this Box2.
 * @param {Vector2} p - Input value consumed by this operation.
 * @returns {boolean} Returns the result produced by the operation.
 */
containsPoint(p: Vector2): boolean; }
/**
 * Axis-aligned box in three dimensions.
 */

export class Box3 {
  /**
   * The min setting or value used by Box3.
   */

  min: Vector3;
  /**
   * The max setting or value used by Box3.
   */

  max: Vector3;
  /**
   * Performs make empty for this Box3.
   * @returns {this} Returns this Box3 for method chaining.
   */
  makeEmpty(): this;
  /**
   * Sets the from points represented by this Box3.
   * @param {Vector3[]} points - Input value consumed by this operation.
   * @returns {this} Returns this Box3 for method chaining.
   */
  setFromPoints(points: Vector3[]): this;
  /**
   * Performs expand by point for this Box3.
   * @param {Vector3} p - Input value consumed by this operation.
   * @returns {this} Returns this Box3 for method chaining.
   */
  expandByPoint(p: Vector3): this;
  /**
   * Performs union for this Box3.
   * @param {Box3} b - Input value consumed by this operation.
   * @returns {this} Returns this Box3 for method chaining.
   */
  union(b: Box3): this;
  /**
   * Performs apply matrix4 for this Box3.
   * @param {Matrix4} m - Input value consumed by this operation.
   * @returns {this} Returns this Box3 for method chaining.
   */
  applyMatrix4(m: Matrix4): this;
  /**
   * Returns the center represented by this Box3.
   * @param {Vector3} v - Input value consumed by this operation.
   * @returns {Vector3} Returns the result produced by the operation.
   */
  getCenter(v?: Vector3): Vector3;
  /**
   * Returns the size represented by this Box3.
   * @param {Vector3} v - Input value consumed by this operation.
   * @returns {Vector3} Returns the result produced by the operation.
   */
  getSize(v?: Vector3): Vector3;
  /**
   * Performs contains point for this Box3.
   * @param {Vector3} p - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  containsPoint(p: Vector3): boolean;
}
/**
 * Sphere defined by a center and radius.
 */

export class Sphere {
/**
 * The center setting or value used by Sphere.
 */

center: Vector3;
/**
 * The radius setting or value used by Sphere.
 */

radius: number;
/**
 * Performs set for this Sphere.
 * @param {Vector3} c - Input value consumed by this operation.
 * @param {number} r - Input value consumed by this operation.
 * @returns {this} Returns this Sphere for method chaining.
 */
set(c: Vector3, r: number): this;
/**
 * Performs contains point for this Sphere.
 * @param {Vector3} p - Input value consumed by this operation.
 * @returns {boolean} Returns the result produced by the operation.
 */
containsPoint(p: Vector3): boolean;
/**
 * Performs apply matrix4 for this Sphere.
 * @param {Matrix4} m - Input value consumed by this operation.
 * @returns {this} Returns this Sphere for method chaining.
 */
applyMatrix4(m: Matrix4): this;
/**
 * Performs clone for this Sphere.
 * @returns {Sphere} Returns the result produced by the operation.
 */
clone(): Sphere; }
/**
 * Plane defined by a unit normal and signed distance constant.
 */

export class Plane {
/**
 * The normal setting or value used by Plane.
 */

normal: Vector3;
/**
 * The constant setting or value used by Plane.
 */

constant: number;
/**
 * Sets the components represented by this Plane.
 * @param {number} x - Input value consumed by this operation.
 * @param {number} y - Input value consumed by this operation.
 * @param {number} z - Input value consumed by this operation.
 * @param {number} c - Input value consumed by this operation.
 * @returns {this} Returns this Plane for method chaining.
 */
setComponents(x: number, y: number, z: number, c: number): this;
/**
 * Performs distance to point for this Plane.
 * @param {Vector3} p - Input value consumed by this operation.
 * @returns {number} Returns the result produced by the operation.
 */
distanceToPoint(p: Vector3): number;
/**
 * Performs clone for this Plane.
 * @returns {Plane} Returns the result produced by the operation.
 */
clone(): Plane; }
/**
 * Half-line defined by an origin and direction.
 */

export class Ray {
/**
 * The origin setting or value used by Ray.
 */

origin: Vector3;
/**
 * The direction setting or value used by Ray.
 */

direction: Vector3;
/**
 * Performs at for this Ray.
 * @param {number} t - Input value consumed by this operation.
 * @param {Vector3} v - Input value consumed by this operation.
 * @returns {Vector3} Returns the result produced by the operation.
 */
at(t: number, v?: Vector3): Vector3;
/**
 * Performs copy for this Ray.
 * @param {Ray} r - Input value consumed by this operation.
 * @returns {this} Returns this Ray for method chaining.
 */
copy(r: Ray): this; }
/**
 * Six normalized planes used for conservative frustum tests.
 */

export class Frustum {
/**
 * The planes setting or value used by Frustum.
 */

planes: Plane[];
/**
 * Sets the from projection matrix represented by this Frustum.
 * @param {Matrix4} m - Input value consumed by this operation.
 * @returns {this} Returns this Frustum for method chaining.
 */
setFromProjectionMatrix(m: Matrix4): this;
/**
 * Performs intersects sphere for this Frustum.
 * @param {Sphere} s - Input value consumed by this operation.
 * @returns {boolean} Returns the result produced by the operation.
 */
intersectsSphere(s: Sphere): boolean;
/**
 * Performs intersects box for this Frustum.
 * @param {Box3} b - Input value consumed by this operation.
 * @returns {boolean} Returns the result produced by the operation.
 */
intersectsBox(b: Box3): boolean; }
/**
 * Spherical coordinates around the origin.
 */

export class Spherical {
/**
 * The radius setting or value used by Spherical.
 */

radius: number;
/**
 * The phi setting or value used by Spherical.
 */

phi: number;
/**
 * The theta setting or value used by Spherical.
 */

theta: number;
/**
 * Performs set for this Spherical.
 * @param {number} r - Input value consumed by this operation.
 * @param {number} p - Input value consumed by this operation.
 * @param {number} t - Input value consumed by this operation.
 * @returns {this} Returns this Spherical for method chaining.
 */
set(r: number, p: number, t: number): this;
/**
 * Sets the from vector3 represented by this Spherical.
 * @param {Vector3} v - Input value consumed by this operation.
 * @returns {this} Returns this Spherical for method chaining.
 */
setFromVector3(v: Vector3): this; }
/**
 * Cylindrical coordinates around the Y axis.
 */

export class Cylindrical {
/**
 * The radius setting or value used by Cylindrical.
 */

radius: number;
/**
 * The theta setting or value used by Cylindrical.
 */

theta: number;
/**
 * The y component of Cylindrical.
 */

y: number;
/**
 * Performs set for this Cylindrical.
 * @param {number} r - Input value consumed by this operation.
 * @param {number} t - Input value consumed by this operation.
 * @param {number} y - Input value consumed by this operation.
 * @returns {this} Returns this Cylindrical for method chaining.
 */
set(r: number, t: number, y: number): this;
/**
 * Sets the from vector3 represented by this Cylindrical.
 * @param {Vector3} v - Input value consumed by this operation.
 * @returns {this} Returns this Cylindrical for method chaining.
 */
setFromVector3(v: Vector3): this; }

/**
 * Defines the fields required to configure or inspect event like.
 */

export interface EventLike {
/**
 * Kind or type selected for this value.
 */

type: string;
/**
 * The target setting or value used by EventLike.
 */

target?: JsonValue }
/**
 * Base class for objects that notify typed event listeners.
 */

export class EventDispatcher {
  /**
   * Adds the supplied input to this EventDispatcher.
   * @param {string} type - Kind or type selected for this value.
   * @param {(event: EventLike) => void} listener - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  addEventListener(type: string, listener: (event: EventLike) => void): void;
  /**
   * Performs has event listener for this EventDispatcher.
   * @param {string} type - Kind or type selected for this value.
   * @param {(event: EventLike) => void} listener - Input value consumed by this operation.
   * @returns {boolean} Returns whether the tested condition holds.
   */
  hasEventListener(type: string, listener: (event: EventLike) => void): boolean;
  /**
   * Removes the identified item from this EventDispatcher.
   * @param {string} type - Kind or type selected for this value.
   * @param {(event: EventLike) => void} listener - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  removeEventListener(type: string, listener: (event: EventLike) => void): void;
  /**
   * Performs dispatch event for this EventDispatcher.
   * @param {EventLike} event - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  dispatchEvent(event: EventLike): void;
}
/**
 * Bit mask of rendering layers.
 */

export class Layers {
/**
 * The mask setting or value used by Layers.
 */

mask: number;
/**
 * Performs set for this Layers.
 * @param {number} channel - Input value consumed by this operation.
 * @returns {this} Returns this Layers for method chaining.
 */
set(channel: number): this;
/**
 * Performs enable for this Layers.
 * @param {number} channel - Input value consumed by this operation.
 * @returns {this} Returns this Layers for method chaining.
 */
enable(channel: number): this;
/**
 * Performs toggle for this Layers.
 * @param {number} channel - Input value consumed by this operation.
 * @returns {this} Returns this Layers for method chaining.
 */
toggle(channel: number): this;
/**
 * Performs disable for this Layers.
 * @param {number} channel - Input value consumed by this operation.
 * @returns {this} Returns this Layers for method chaining.
 */
disable(channel: number): this;
/**
 * Performs test for this Layers.
 * @param {Layers} layers - Input value consumed by this operation.
 * @returns {boolean} Returns the result produced by the operation.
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
   * The id setting or value used by Object3D.
   */

  id: number;
  /**
   * The uuid setting or value used by Object3D.
   */

  uuid: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  name: string;
  /**
   * The parent setting or value used by Object3D.
   */

  parent: Object3D | null;
  /**
   * The children setting or value used by Object3D.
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
   * The quaternion setting or value used by Object3D.
   */

  quaternion: Quaternion;
  /**
   * Scale factors applied on each axis.
   */

  scale: Vector3;
  /**
   * The up setting or value used by Object3D.
   */

  up: Vector3;
  /**
   * Matrix in column-major order.
   */

  matrix: Matrix4;
  /**
   * The matrix world setting or value used by Object3D.
   */

  matrixWorld: Matrix4;
  /**
   * The matrix auto update setting or value used by Object3D.
   */

  matrixAutoUpdate: boolean;
  /**
   * Whether this object participates in rendering.
   */

  visible: boolean;
  /**
   * The render order setting or value used by Object3D.
   */

  renderOrder: number;
  /**
   * The cast shadow setting or value used by Object3D.
   */

  castShadow: boolean;
  /**
   * The receive shadow setting or value used by Object3D.
   */

  receiveShadow: boolean;
  /**
   * The frustum culled setting or value used by Object3D.
   */

  frustumCulled: boolean;
  /**
   * The layers setting or value used by Object3D.
   */

  layers: Layers;
  /**
   * Controls whether Object3D uses r data.
   */

  userData: Record<string, JsonValue>;
  /**
   * Adds the supplied input to this Object3D.
   * @param {Object3D[]} objects - Input value consumed by this operation.
   * @returns {this} Returns this Object3D for method chaining.
   */
  add(...objects: Object3D[]): this;
  /**
   * Removes the identified item from this Object3D.
   * @param {Object3D[]} objects - Input value consumed by this operation.
   * @returns {this} Returns this Object3D for method chaining.
   */
  remove(...objects: Object3D[]): this;
  /**
   * Performs clear for this Object3D.
   * @returns {this} Returns this Object3D for method chaining.
   */
  clear(): this;
  /**
   * Removes the identified item from this Object3D.
   * @returns {this} Returns this Object3D for method chaining.
   */
  removeFromParent(): this;
  /**
   * Performs traverse for this Object3D.
   * @param {(object: Object3D) => void} callback - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  traverse(callback: (object: Object3D) => void): void;
  /**
   * Performs traverse visible for this Object3D.
   * @param {(object: Object3D) => void} callback - Input value consumed by this operation.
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
   * @param {boolean} force - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  updateMatrixWorld(force?: boolean): void;
  /**
   * Updates the world matrix state of this Object3D.
   * @param {boolean} parents - Input value consumed by this operation.
   * @param {boolean} children - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  updateWorldMatrix(parents: boolean, children: boolean): void;
  /**
   * Returns the world position represented by this Object3D.
   * @param {Vector3} target - Operand consumed by this operation.
   * @returns {Vector3} Returns the result produced by the operation.
   */
  getWorldPosition(target?: Vector3): Vector3;
  /**
   * Returns the world quaternion represented by this Object3D.
   * @param {Quaternion} target - Operand consumed by this operation.
   * @returns {Quaternion} Returns the result produced by the operation.
   */
  getWorldQuaternion(target?: Quaternion): Quaternion;
  /**
   * Returns the world scale represented by this Object3D.
   * @param {Vector3} target - Operand consumed by this operation.
   * @returns {Vector3} Returns the result produced by the operation.
   */
  getWorldScale(target?: Vector3): Vector3;
  /**
   * Returns the world direction represented by this Object3D.
   * @param {Vector3} target - Operand consumed by this operation.
   * @returns {Vector3} Returns the result produced by the operation.
   */
  getWorldDirection(target?: Vector3): Vector3;
  /**
   * Performs look at for this Object3D.
   * @param {Vector3} target - Operand consumed by this operation.
   * @returns {this} Returns this Object3D for method chaining.
   */
  lookAt(target: Vector3): this;
  /**
   * Performs look at for this Object3D.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} z - Input value consumed by this operation.
   * @returns {this} Returns this Object3D for method chaining.
   */
  lookAt(x: number, y: number, z: number): this;
  /**
   * Performs local to world for this Object3D.
   * @param {Vector3} v - Input value consumed by this operation.
   * @returns {Vector3} Returns the result produced by the operation.
   */
  localToWorld(v: Vector3): Vector3;
  /**
   * Performs world to local for this Object3D.
   * @param {Vector3} v - Input value consumed by this operation.
   * @returns {Vector3} Returns the result produced by the operation.
   */
  worldToLocal(v: Vector3): Vector3;
  /**
   * Returns the object by name represented by this Object3D.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @returns {Object3D | undefined} Returns the result produced by the operation.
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
 * The background setting or value used by Scene.
 */

background: JsonValue;
/**
 * The environment setting or value used by Scene.
 */

environment: JsonValue;
/**
 * The fog setting or value used by Scene.
 */

fog: JsonValue; }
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
   * Creates a BufferAttribute using the supplied configuration.
   * @param {NumberArray} array - Input value consumed by this operation.
   * @param {number} itemSize - Input value consumed by this operation.
   * @param {boolean} normalized - Input value consumed by this operation.
   */
  constructor(array: NumberArray, itemSize: number, normalized?: boolean);
  /**
   * The array setting or value used by BufferAttribute.
   */

  array: NumberArray;
  /**
   * The item size setting or value used by BufferAttribute.
   */

  itemSize: number;
  /**
   * Number of elements represented by this declaration.
   */

  count: number;
  /**
   * The normalized setting or value used by BufferAttribute.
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
   * The needs update setting or value used by BufferAttribute.
   */

  needsUpdate: boolean;
  /**
   * The gpu buffer setting or value used by BufferAttribute.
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
   * @param {number} i - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  getX(i: number): number;
  /**
   * Returns the y represented by this BufferAttribute.
   * @param {number} i - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  getY(i: number): number;
  /**
   * Returns the z represented by this BufferAttribute.
   * @param {number} i - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  getZ(i: number): number;
  /**
   * Returns the w represented by this BufferAttribute.
   * @param {number} i - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  getW(i: number): number;
  /**
   * Sets the x represented by this BufferAttribute.
   * @param {number} i - Input value consumed by this operation.
   * @param {number} v - Input value consumed by this operation.
   * @returns {this} Returns this BufferAttribute for method chaining.
   */
  setX(i: number, v: number): this;
  /**
   * Sets the y represented by this BufferAttribute.
   * @param {number} i - Input value consumed by this operation.
   * @param {number} v - Input value consumed by this operation.
   * @returns {this} Returns this BufferAttribute for method chaining.
   */
  setY(i: number, v: number): this;
  /**
   * Sets the z represented by this BufferAttribute.
   * @param {number} i - Input value consumed by this operation.
   * @param {number} v - Input value consumed by this operation.
   * @returns {this} Returns this BufferAttribute for method chaining.
   */
  setZ(i: number, v: number): this;
  /**
   * Sets the xyz represented by this BufferAttribute.
   * @param {number} i - Input value consumed by this operation.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} z - Input value consumed by this operation.
   * @returns {this} Returns this BufferAttribute for method chaining.
   */
  setXYZ(i: number, x: number, y: number, z: number): this;
  /**
   * Performs clone for this BufferAttribute.
   * @returns {BufferAttribute} Returns the result produced by the operation.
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
 * Creates a Float32BufferAttribute using the supplied configuration.
 * @param {NumberArray} array - Input value consumed by this operation.
 * @param {number} itemSize - Input value consumed by this operation.
 * @param {boolean} normalized - Input value consumed by this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
/**
 * Vertex attribute stored in a Uint16Array.
 */

export class Uint16BufferAttribute extends BufferAttribute {
/**
 * Creates a Uint16BufferAttribute using the supplied configuration.
 * @param {NumberArray} array - Input value consumed by this operation.
 * @param {number} itemSize - Input value consumed by this operation.
 * @param {boolean} normalized - Input value consumed by this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
/**
 * Vertex attribute stored in a Uint32Array.
 */

export class Uint32BufferAttribute extends BufferAttribute {
/**
 * Creates a Uint32BufferAttribute using the supplied configuration.
 * @param {NumberArray} array - Input value consumed by this operation.
 * @param {number} itemSize - Input value consumed by this operation.
 * @param {boolean} normalized - Input value consumed by this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
/**
 * Shared storage for attributes with a common item stride.
 */

export class InterleavedBuffer {
/**
 * The array setting or value used by InterleavedBuffer.
 */

array: NumberArray;
/**
 * Distance between adjacent elements in the units defined by the owning declaration.
 */

stride: number;
/**
 * Number of elements represented by this declaration.
 */

count: number;
/**
 * The needs update setting or value used by InterleavedBuffer.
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
 * The item size setting or value used by InterleavedBufferAttribute.
 */

itemSize: number;
/**
 * Offset within the owning range in the units defined by its type.
 */

offset: number;
/**
 * Number of elements represented by this declaration.
 */

count: number;
/**
 * Returns the x represented by this InterleavedBufferAttribute.
 * @param {number} i - Input value consumed by this operation.
 * @returns {number} Returns the result produced by the operation.
 */
getX(i: number): number; }
/**
 * Per-instance attribute advanced once for each instance.
 */

export class InstancedBufferAttribute extends BufferAttribute {
/**
 * Creates a InstancedBufferAttribute using the supplied configuration.
 * @param {NumberArray} array - Input value consumed by this operation.
 * @param {number} itemSize - Input value consumed by this operation.
 * @param {boolean} normalized - Input value consumed by this operation.
 * @param {number} meshPerAttribute - Input value consumed by this operation.
 */
constructor(array: NumberArray, itemSize: number, normalized?: boolean, meshPerAttribute?: number);
/**
 * The mesh per attribute setting or value used by InstancedBufferAttribute.
 */

meshPerAttribute: number; }
/**
 * Interleaved storage with per-instance advancement.
 */

export class InstancedInterleavedBuffer extends InterleavedBuffer {
/**
 * Creates a InstancedInterleavedBuffer using the supplied configuration.
 * @param {NumberArray} array - Input value consumed by this operation.
 * @param {number} stride - Distance between adjacent elements in the units defined by the owning declaration.
 * @param {number} meshPerAttribute - Input value consumed by this operation.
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
   * The attributes setting or value used by BufferGeometry.
   */

  attributes: Record<string, BufferAttribute>;
  /**
   * The index setting or value used by BufferGeometry.
   */

  index: BufferAttribute | null;
  /**
   * The groups setting or value used by BufferGeometry.
   */

  groups: { start: number; count: number; materialIndex: number }[];
  /**
   * The bounding box setting or value used by BufferGeometry.
   */

  boundingBox: Box3 | null;
  /**
   * The bounding sphere setting or value used by BufferGeometry.
   */

  boundingSphere: Sphere | null;
  /**
   * The draw range setting or value used by BufferGeometry.
   */

  drawRange: { start: number; count: number };
  /**
   * Sets the attribute represented by this BufferGeometry.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @param {BufferAttribute} attribute - Input value consumed by this operation.
   * @returns {this} Returns this BufferGeometry for method chaining.
   */
  setAttribute(name: string, attribute: BufferAttribute): this;
  /**
   * Returns the attribute represented by this BufferGeometry.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @returns {BufferAttribute | undefined} Returns the result produced by the operation.
   */
  getAttribute(name: string): BufferAttribute | undefined;
  /**
   * Sets the index represented by this BufferGeometry.
   * @param {BufferAttribute | number[] | number | null} index - Input value consumed by this operation.
   * @returns {this} Returns this BufferGeometry for method chaining.
   */
  setIndex(index: BufferAttribute | number[] | number | null): this;
  /**
   * Sets the draw range represented by this BufferGeometry.
   * @param {number} start - Input value consumed by this operation.
   * @param {number} count - Number of elements represented by this declaration.
   * @returns {this} Returns this BufferGeometry for method chaining.
   */
  setDrawRange(start: number, count: number): this;
  /**
   * Performs compute bounding box for this BufferGeometry.
   * @returns {void} Completes without returning a value.
   */
  computeBoundingBox(): void;
  /**
   * Performs compute bounding sphere for this BufferGeometry.
   * @returns {void} Completes without returning a value.
   */
  computeBoundingSphere(): void;
  /**
   * Performs compute vertex normals for this BufferGeometry.
   * @returns {this} Returns this BufferGeometry for method chaining.
   */
  computeVertexNormals(): this;
  /**
   * Performs translate for this BufferGeometry.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} z - Input value consumed by this operation.
   * @returns {this} Returns this BufferGeometry for method chaining.
   */
  translate(x: number, y: number, z: number): this;
  /**
   * Performs scale for this BufferGeometry.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} z - Input value consumed by this operation.
   * @returns {this} Returns this BufferGeometry for method chaining.
   */
  scale(x: number, y: number, z: number): this;
  /**
   * Performs clone for this BufferGeometry.
   * @returns {BufferGeometry} Returns the result produced by the operation.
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
 * The instance count setting or value used by InstancedBufferGeometry.
 */

instanceCount: number;
/**
 * Sets the instance count represented by this InstancedBufferGeometry.
 * @param {number} count - Number of elements represented by this declaration.
 * @returns {this} Returns this InstancedBufferGeometry for method chaining.
 */
setInstanceCount(count: number): this; }
/**
 * Subdivided rectangular plane in the XY plane.
 */

export class PlaneGeometry extends BufferGeometry {
/**
 * Creates a PlaneGeometry using the supplied configuration.
 * @param {number} width - Width in the coordinate space used by the owning declaration.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} widthSegments - Input value consumed by this operation.
 * @param {number} heightSegments - Input value consumed by this operation.
 */
constructor(width?: number, height?: number, widthSegments?: number, heightSegments?: number); }
/**
 * Subdivided rectangular box.
 */

export class BoxGeometry extends BufferGeometry {
/**
 * Creates a BoxGeometry using the supplied configuration.
 * @param {number} width - Width in the coordinate space used by the owning declaration.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} depth - Input value consumed by this operation.
 * @param {number} widthSegments - Input value consumed by this operation.
 * @param {number} heightSegments - Input value consumed by this operation.
 * @param {number} depthSegments - Input value consumed by this operation.
 */
constructor(width?: number, height?: number, depth?: number, widthSegments?: number, heightSegments?: number, depthSegments?: number); }
/**
 * UV sphere with configurable angular ranges.
 */

export class SphereGeometry extends BufferGeometry {
/**
 * Creates a SphereGeometry using the supplied configuration.
 * @param {number} radius - Input value consumed by this operation.
 * @param {number} widthSegments - Input value consumed by this operation.
 * @param {number} heightSegments - Input value consumed by this operation.
 * @param {number} phiStart - Input value consumed by this operation.
 * @param {number} phiLength - Input value consumed by this operation.
 * @param {number} thetaStart - Input value consumed by this operation.
 * @param {number} thetaLength - Input value consumed by this operation.
 */
constructor(radius?: number, widthSegments?: number, heightSegments?: number, phiStart?: number, phiLength?: number, thetaStart?: number, thetaLength?: number); }
/**
 * Cylinder or tapered frustum with optional end caps.
 */

export class CylinderGeometry extends BufferGeometry {
/**
 * Creates a CylinderGeometry using the supplied configuration.
 * @param {number} radiusTop - Input value consumed by this operation.
 * @param {number} radiusBottom - Input value consumed by this operation.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} radialSegments - Input value consumed by this operation.
 * @param {number} heightSegments - Input value consumed by this operation.
 * @param {boolean} openEnded - Input value consumed by this operation.
 */
constructor(radiusTop?: number, radiusBottom?: number, height?: number, radialSegments?: number, heightSegments?: number, openEnded?: boolean); }
/**
 * Cylinder with a point at one end.
 */

export class ConeGeometry extends CylinderGeometry {
/**
 * Creates a ConeGeometry using the supplied configuration.
 * @param {number} radius - Input value consumed by this operation.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} radialSegments - Input value consumed by this operation.
 * @param {number} heightSegments - Input value consumed by this operation.
 * @param {boolean} openEnded - Input value consumed by this operation.
 */
constructor(radius?: number, height?: number, radialSegments?: number, heightSegments?: number, openEnded?: boolean); }
/**
 * Closed torus with configurable major and minor segments.
 */

export class TorusGeometry extends BufferGeometry {
/**
 * Creates a TorusGeometry using the supplied configuration.
 * @param {number} radius - Input value consumed by this operation.
 * @param {number} tube - Input value consumed by this operation.
 * @param {number} radialSegments - Input value consumed by this operation.
 * @param {number} tubularSegments - Input value consumed by this operation.
 */
constructor(radius?: number, tube?: number, radialSegments?: number, tubularSegments?: number); }

/**
 * Shared source data and version for one or more textures.
 */

export class Source {
/**
 * Creates a Source using the supplied configuration.
 * @param {JsonValue} data - Initial contents stored in the resource or object.
 */
constructor(data?: JsonValue);
/**
 * Initial contents stored in the resource or object.
 */

data: JsonValue;
/**
 * The needs update setting or value used by Source.
 */

needsUpdate: boolean }
/**
 * Texture image storage, sampling settings, and UV transform.
 */

export class Texture extends EventDispatcher {
  /**
   * Creates a Texture using the supplied configuration.
   * @param {JsonValue} image - Input value consumed by this operation.
   */
  constructor(image?: JsonValue);
  /**
   * Controls whether Texture uses texture.
   */

  isTexture: true;
  /**
   * The image setting or value used by Texture.
   */

  image: JsonValue;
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
   * The wrap s setting or value used by Texture.
   */

  wrapS: number;
  /**
   * The wrap t setting or value used by Texture.
   */

  wrapT: number;
  /**
   * The min filter setting or value used by Texture.
   */

  minFilter: number;
  /**
   * The mag filter setting or value used by Texture.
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
   * The color space setting or value used by Texture.
   */

  colorSpace: string;
  /**
   * The flip y setting or value used by Texture.
   */

  flipY: boolean;
  /**
   * The generate mipmaps setting or value used by Texture.
   */

  generateMipmaps: boolean;
  /**
   * The needs update setting or value used by Texture.
   */

  needsUpdate: boolean;
  /**
   * Controls whether Texture uses r data.
   */

  userData: Record<string, JsonValue>;
  /**
   * The gpu resource setting or value used by Texture.
   */

  gpuResource?: TextureResource;
  /**
   * Releases native resources held by this Texture.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
  /**
   * Performs clone for this Texture.
   * @returns {Texture} Returns the result produced by the operation.
   */
  clone(): Texture;
  /**
   * Performs copy for this Texture.
   * @param {Texture} source - Operand consumed by this operation.
   * @returns {this} Returns this Texture for method chaining.
   */
  copy(source: Texture): this;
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
   * The asset uri setting or value used by HardwareVideoTexture.
   */

  readonly assetUri: string;
  /**
   * The fps setting or value used by HardwareVideoTexture.
   */

  fps: number;
  /**
   * The loop setting or value used by HardwareVideoTexture.
   */

  loop: boolean;
  /**
   * The playing setting or value used by HardwareVideoTexture.
   */

  playing: boolean;
  /**
   * The current frame setting or value used by HardwareVideoTexture.
   */

  currentFrame: number;
  /**
   * The current Time timing value used by HardwareVideoTexture, expressed in seconds where applicable.
   */

  currentTime: number;
  /**
   * The frame count setting or value used by HardwareVideoTexture.
   */

  frameCount: number;
  /**
   * The gpu resource setting or value used by HardwareVideoTexture.
   */

  gpuResource: TextureResource | undefined;
  /**
   * The handle setting or value used by HardwareVideoTexture.
   */

  readonly handle: Handle;
  /**
   * Creates a HardwareVideoTexture using the supplied configuration.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {string} assetUri - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} options - Configuration consumed by this operation.
   */
  constructor(device: NativeGpuDevice, assetUri: string, options?: Record<string, JsonValue>);
  /**
   * Creates a HardwareVideoTexture using the supplied configuration.
   * @param {string} assetUri - Input value consumed by this operation.
   * @param {Record<string, JsonValue> & { device: NativeGpuDevice }} options - Configuration consumed by this operation.
   */
  constructor(assetUri: string, options: Record<string, JsonValue> & { device: NativeGpuDevice });
  /**
   * Performs play for this HardwareVideoTexture.
   * @returns {this} Returns this HardwareVideoTexture for method chaining.
   */
  play(): this;
  /**
   * Performs pause for this HardwareVideoTexture.
   * @returns {this} Returns this HardwareVideoTexture for method chaining.
   */
  pause(): this;
  /**
   * Performs seek for this HardwareVideoTexture.
   * @param {number | string} frameOrTimeSec - Input value consumed by this operation.
   * @param {{ unit?: 'frames' | 'seconds'; frame?: number; timeSec?: number }} options - Configuration consumed by this operation.
   * @returns {this} Returns this HardwareVideoTexture for method chaining.
   */
  seek(frameOrTimeSec: number | string,
    options?: { unit?: 'frames' | 'seconds'; frame?: number; timeSec?: number }): this;
  /**
   * Performs step frame for this HardwareVideoTexture.
   * @param {number} frameIndex - Input value consumed by this operation.
   * @returns {this} Returns this HardwareVideoTexture for method chaining.
   */
  stepFrame(frameIndex: number): this;
  /**
   * Updates the  state of this HardwareVideoTexture.
   * @param {number} deltaSeconds - Elapsed time in seconds.
   * @param {{ stepVideoTexture?: (texture: HardwareVideoTexture, options: Record<string, JsonValue>) => JsonValue }} encoder - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  update(deltaSeconds?: number,
    encoder?: { stepVideoTexture?: (texture: HardwareVideoTexture, options: Record<string, JsonValue>) => JsonValue }): boolean;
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
 * Creates a DataTexture using the supplied configuration.
 * @param {ArrayBufferView} data - Initial contents stored in the resource or object.
 * @param {number} width - Width in the coordinate space used by the owning declaration.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} format - Storage or pixel format of the resource.
 * @param {number} type - Kind or type selected for this value.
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
 * Creates a CompressedTexture using the supplied configuration.
 * @param {JsonValue[]} mipmaps - Input value consumed by this operation.
 * @param {number} width - Width in the coordinate space used by the owning declaration.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} format - Storage or pixel format of the resource.
 * @param {number} type - Kind or type selected for this value.
 */
constructor(mipmaps: JsonValue[], width: number, height: number, format: number, type?: number);
/**
 * The mipmaps setting or value used by CompressedTexture.
 */

mipmaps: JsonValue[]; }
/**
 * Texture containing six cube-map faces.
 */

export class CubeTexture extends Texture {
/**
 * Creates a CubeTexture using the supplied configuration.
 * @param {JsonValue[]} images - Input value consumed by this operation.
 */
constructor(images?: JsonValue[]);
/**
 * Controls whether CubeTexture uses cube texture.
 */

isCubeTexture: true;
/**
 * The images setting or value used by CubeTexture.
 */

images: JsonValue[]; }
/**
 * Depth texture used as a render target attachment.
 */

export class DepthTexture extends Texture {
/**
 * Creates a DepthTexture using the supplied configuration.
 * @param {number} width - Width in the coordinate space used by the owning declaration.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
 * @param {number} type - Kind or type selected for this value.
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
 * Creates a RenderTarget using the supplied configuration.
 * @param {number} width - Width in the coordinate space used by the owning declaration.
 * @param {number} height - Height in the coordinate space used by the owning declaration.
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
 * The texture setting or value used by RenderTarget.
 */

texture: Texture;
/**
 * The depth buffer setting or value used by RenderTarget.
 */

depthBuffer: boolean;
/**
 * The stencil buffer setting or value used by RenderTarget.
 */

stencilBuffer: boolean;
/**
 * Sets the size represented by this RenderTarget.
 * @param {number} w - Input value consumed by this operation.
 * @param {number} h - Input value consumed by this operation.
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
   * Creates a Material using the supplied configuration.
   * @param {Record<string, JsonValue>} parameters - Input value consumed by this operation.
   */
  constructor(parameters?: Record<string, JsonValue>);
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
   * The transparent setting or value used by Material.
   */

  transparent: boolean;
  /**
   * The opacity setting or value used by Material.
   */

  opacity: number;
  /**
   * The depth test setting or value used by Material.
   */

  depthTest: boolean;
  /**
   * The depth write setting or value used by Material.
   */

  depthWrite: boolean;
  /**
   * The side setting or value used by Material.
   */

  side: number;
  /**
   * The blending setting or value used by Material.
   */

  blending: number;
  /**
   * The vertex colors setting or value used by Material.
   */

  vertexColors: boolean;
  /**
   * The needs update setting or value used by Material.
   */

  needsUpdate: boolean;
  /**
   * Controls whether Material uses r data.
   */

  userData: Record<string, JsonValue>;
  /**
   * Sets the values represented by this Material.
   * @param {Record<string, JsonValue>} values - Input value consumed by this operation.
   * @returns {this} Returns this Material for method chaining.
   */
  setValues(values: Record<string, JsonValue>): this;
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
 * The color setting or value used by MeshBasicMaterial.
 */

color: Color;
/**
 * The map setting or value used by MeshBasicMaterial.
 */

map: Texture | null;
/**
 * The wireframe setting or value used by MeshBasicMaterial.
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
   * The color setting or value used by MeshStandardMaterial.
   */

  color: Color;
  /**
   * The roughness setting or value used by MeshStandardMaterial.
   */

  roughness: number;
  /**
   * The metalness setting or value used by MeshStandardMaterial.
   */

  metalness: number;
  /**
   * The map setting or value used by MeshStandardMaterial.
   */

  map: Texture | null;
  /**
   * The normal map setting or value used by MeshStandardMaterial.
   */

  normalMap: Texture | null;
  /**
   * The roughness map setting or value used by MeshStandardMaterial.
   */

  roughnessMap: Texture | null;
  /**
   * The metalness map setting or value used by MeshStandardMaterial.
   */

  metalnessMap: Texture | null;
  /**
   * The emissive map setting or value used by MeshStandardMaterial.
   */

  emissiveMap: Texture | null;
  /**
   * The emissive setting or value used by MeshStandardMaterial.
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
 * The clearcoat setting or value used by MeshPhysicalMaterial.
 */

clearcoat: number;
/**
 * The clearcoat roughness setting or value used by MeshPhysicalMaterial.
 */

clearcoatRoughness: number;
/**
 * The transmission setting or value used by MeshPhysicalMaterial.
 */

transmission: number;
/**
 * The ior setting or value used by MeshPhysicalMaterial.
 */

ior: number; }
/**
 * Unlit material for line primitives.
 */

export class LineBasicMaterial extends Material {
/**
 * The color setting or value used by LineBasicMaterial.
 */

color: Color;
/**
 * The linewidth setting or value used by LineBasicMaterial.
 */

linewidth: number; }
/**
 * Material for point primitives with optional size attenuation.
 */

export class PointsMaterial extends Material {
/**
 * The color setting or value used by PointsMaterial.
 */

color: Color;
/**
 * Size in the unit specified by the owning declaration.
 */

size: number;
/**
 * The size attenuation setting or value used by PointsMaterial.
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
   * The projection matrix setting or value used by Camera.
   */

  projectionMatrix: Matrix4;
  /**
   * The projection matrix inverse setting or value used by Camera.
   */

  projectionMatrixInverse: Matrix4;
  /**
   * The matrix world inverse setting or value used by Camera.
   */

  matrixWorldInverse: Matrix4;
}
/**
 * Perspective camera defined by a field of view and depth range.
 */

export class PerspectiveCamera extends Camera {
/**
 * Creates a PerspectiveCamera using the supplied configuration.
 * @param {number} fov - Input value consumed by this operation.
 * @param {number} aspect - Input value consumed by this operation.
 * @param {number} near - Input value consumed by this operation.
 * @param {number} far - Input value consumed by this operation.
 */
constructor(fov?: number, aspect?: number, near?: number, far?: number);
/**
 * The fov setting or value used by PerspectiveCamera.
 */

fov: number;
/**
 * The aspect setting or value used by PerspectiveCamera.
 */

aspect: number;
/**
 * The near setting or value used by PerspectiveCamera.
 */

near: number;
/**
 * The far setting or value used by PerspectiveCamera.
 */

far: number;
/**
 * The zoom setting or value used by PerspectiveCamera.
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
 * Creates a OrthographicCamera using the supplied configuration.
 * @param {number} left - Input value consumed by this operation.
 * @param {number} right - Input value consumed by this operation.
 * @param {number} top - Input value consumed by this operation.
 * @param {number} bottom - Input value consumed by this operation.
 * @param {number} near - Input value consumed by this operation.
 * @param {number} far - Input value consumed by this operation.
 */
constructor(left?: number, right?: number, top?: number, bottom?: number, near?: number, far?: number);
/**
 * The zoom setting or value used by OrthographicCamera.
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
 * The cameras setting or value used by ArrayCamera.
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
 * The color setting or value used by Light.
 */

color: Color;
/**
 * The intensity setting or value used by Light.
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
 * The ground color setting or value used by HemisphereLight.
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
 * The target setting or value used by DirectionalLight.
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
 * The distance setting or value used by PointLight.
 */

distance: number;
/**
 * The decay setting or value used by PointLight.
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
 * The target setting or value used by SpotLight.
 */

target: Object3D;
/**
 * The distance setting or value used by SpotLight.
 */

distance: number;
/**
 * The angle setting or value used by SpotLight.
 */

angle: number;
/**
 * The penumbra setting or value used by SpotLight.
 */

penumbra: number;
/**
 * The decay setting or value used by SpotLight.
 */

decay: number; }
/**
 * Renderable object pairing geometry with a material.
 */

export class Mesh extends Object3D {
  /**
   * Creates a Mesh using the supplied configuration.
   * @param {BufferGeometry} geometry - Input value consumed by this operation.
   * @param {Material} material - Input value consumed by this operation.
   */
  constructor(geometry?: BufferGeometry, material?: Material);
  /**
   * Controls whether Mesh uses mesh.
   */

  readonly isMesh: true;
  /**
   * The geometry setting or value used by Mesh.
   */

  geometry: BufferGeometry;
  /**
   * The material setting or value used by Mesh.
   */

  material: Material | Material[];
}
/**
 * Mesh that renders multiple transformed instances of one geometry.
 */

export class InstancedMesh extends Mesh {
  /**
   * Creates a InstancedMesh using the supplied configuration.
   * @param {BufferGeometry} geometry - Input value consumed by this operation.
   * @param {Material} material - Input value consumed by this operation.
   * @param {number} count - Number of elements represented by this declaration.
   */
  constructor(geometry: BufferGeometry, material: Material, count: number);
  /**
   * Controls whether InstancedMesh uses instanced mesh.
   */

  readonly isInstancedMesh: true;
  /**
   * Number of elements represented by this declaration.
   */

  count: number;
  /**
   * The instance matrix setting or value used by InstancedMesh.
   */

  instanceMatrix: { array: Float32Array; count: number; needsUpdate: boolean };
  /**
   * The instance color setting or value used by InstancedMesh.
   */

  instanceColor: { array: Float32Array; needsUpdate: boolean } | null;
  /**
   * Sets the matrix at represented by this InstancedMesh.
   * @param {number} index - Input value consumed by this operation.
   * @param {Matrix4} matrix - Matrix in column-major order.
   * @returns {this} Returns this InstancedMesh for method chaining.
   */
  setMatrixAt(index: number, matrix: Matrix4): this;
  /**
   * Returns the matrix at represented by this InstancedMesh.
   * @param {number} index - Input value consumed by this operation.
   * @param {Matrix4} matrix - Matrix in column-major order.
   * @returns {Matrix4} Returns the result produced by the operation.
   */
  getMatrixAt(index: number, matrix: Matrix4): Matrix4;
  /**
   * Sets the color at represented by this InstancedMesh.
   * @param {number} index - Input value consumed by this operation.
   * @param {Color} color - Input value consumed by this operation.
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
 * The bones setting or value used by Skeleton.
 */

bones: Bone[];
/**
 * The bone inverses setting or value used by Skeleton.
 */

boneInverses: Matrix4[];
/**
 * The bone matrices setting or value used by Skeleton.
 */

boneMatrices: Float32Array;
/**
 * Updates the  state of this Skeleton.
 * @returns {void} Completes without returning a value.
 */
update(): void;
/**
 * Performs clone for this Skeleton.
 * @returns {Skeleton} Returns the result produced by the operation.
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
 * The skeleton setting or value used by SkinnedMesh.
 */

skeleton: Skeleton;
/**
 * The bind mode setting or value used by SkinnedMesh.
 */

bindMode: string;
/**
 * Performs bind for this SkinnedMesh.
 * @param {Skeleton} skeleton - Input value consumed by this operation.
 * @param {Matrix4} matrix - Matrix in column-major order.
 * @returns {void} Completes without returning a value.
 */
bind(skeleton: Skeleton, matrix?: Matrix4): void; }
/**
 * Object that selects detail levels by distance.
 */

export class LOD extends Object3D {
/**
 * Adds the supplied input to this LOD.
 * @param {Object3D} object - Input value consumed by this operation.
 * @param {number} distance - Input value consumed by this operation.
 * @returns {this} Returns this LOD for method chaining.
 */
addLevel(object: Object3D, distance?: number): this;
/**
 * Returns the object for distance represented by this LOD.
 * @param {number} distance - Input value consumed by this operation.
 * @returns {Object3D | undefined} Returns the result produced by the operation.
 */
getObjectForDistance(distance: number): Object3D | undefined;
/**
 * Updates the  state of this LOD.
 * @param {Camera} camera - Input value consumed by this operation.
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
 * The center setting or value used by Sprite.
 */

center: Vector2; }
/**
 * Monotonic timer for animation and simulation deltas.
 */

export class Clock {
/**
 * The elapsed Time timing value used by Clock, expressed in seconds where applicable.
 */

elapsedTime: number;
/**
 * The running setting or value used by Clock.
 */

running: boolean;
/**
 * Performs start for this Clock.
 * @returns {void} Completes without returning a value.
 */
start(): void;
/**
 * Performs stop for this Clock.
 * @returns {void} Completes without returning a value.
 */
stop(): void;
/**
 * Returns the delta represented by this Clock.
 * @returns {number} Returns the result produced by the operation.
 */
getDelta(): number;
/**
 * Returns the elapsed time represented by this Clock.
 * @returns {number} Returns the result produced by the operation.
 */
getElapsedTime(): number; }

/**
 * Timed keyframes with interpolation data for one property.
 */

export class KeyframeTrack {
/**
 * Creates a KeyframeTrack using the supplied configuration.
 * @param {string} name - Name used to identify this object in diagnostics.
 * @param {ArrayLike<number>} times - Input value consumed by this operation.
 * @param {ArrayLike<number>} values - Input value consumed by this operation.
 * @param {number} interpolation - Input value consumed by this operation.
 */
constructor(name: string, times: ArrayLike<number>, values: ArrayLike<number>, interpolation?: number);
/**
 * Name used to identify this object in diagnostics.
 */

name: string;
/**
 * The times setting or value used by KeyframeTrack.
 */

times: Float32Array;
/**
 * The values setting or value used by KeyframeTrack.
 */

values: ArrayLike<number>;
/**
 * Returns the value at represented by this KeyframeTrack.
 * @param {number} time - Time value in the units specified by the owning declaration.
 * @returns {number[]} Returns the result produced by the operation.
 */
getValueAt(time: number): number[];
/**
 * Performs clone for this KeyframeTrack.
 * @returns {this} Returns this KeyframeTrack for method chaining.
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
 * Creates a AnimationClip using the supplied configuration.
 * @param {string} name - Name used to identify this object in diagnostics.
 * @param {number} duration - Input value consumed by this operation.
 * @param {KeyframeTrack[]} tracks - Input value consumed by this operation.
 */
constructor(name?: string, duration?: number, tracks?: KeyframeTrack[]);
/**
 * Name used to identify this object in diagnostics.
 */

name: string;
/**
 * The duration setting or value used by AnimationClip.
 */

duration: number;
/**
 * The tracks setting or value used by AnimationClip.
 */

tracks: KeyframeTrack[];
/**
 * Performs reset duration for this AnimationClip.
 * @returns {this} Returns this AnimationClip for method chaining.
 */
resetDuration(): this;
/**
 * Performs clone for this AnimationClip.
 * @returns {AnimationClip} Returns the result produced by the operation.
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
 * The paused setting or value used by AnimationAction.
 */

paused: boolean;
/**
 * Time value in the units specified by the owning declaration.
 */

time: number;
/**
 * The loop setting or value used by AnimationAction.
 */

loop: number;
/**
 * The weight setting or value used by AnimationAction.
 */

weight: number;
/**
 * The time scale setting or value used by AnimationAction.
 */

timeScale: number;
/**
 * Performs play for this AnimationAction.
 * @returns {this} Returns this AnimationAction for method chaining.
 */
play(): this;
/**
 * Performs stop for this AnimationAction.
 * @returns {this} Returns this AnimationAction for method chaining.
 */
stop(): this;
/**
 * Performs reset for this AnimationAction.
 * @returns {this} Returns this AnimationAction for method chaining.
 */
reset(): this;
/**
 * Performs pause for this AnimationAction.
 * @returns {this} Returns this AnimationAction for method chaining.
 */
pause(): this;
/**
 * Sets the effective weight represented by this AnimationAction.
 * @param {number} weight - Input value consumed by this operation.
 * @returns {this} Returns this AnimationAction for method chaining.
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
 * Creates a AnimationMixer using the supplied configuration.
 * @param {Object3D} root - Input value consumed by this operation.
 */
constructor(root: Object3D);
/**
 * Time value in the units specified by the owning declaration.
 */

time: number;
/**
 * Performs clip action for this AnimationMixer.
 * @param {AnimationClip} clip - Input value consumed by this operation.
 * @param {Object3D} root - Input value consumed by this operation.
 * @param {number} blendMode - Input value consumed by this operation.
 * @returns {AnimationAction} Returns the result produced by the operation.
 */
clipAction(clip: AnimationClip, root?: Object3D, blendMode?: number): AnimationAction;
/**
 * Updates the  state of this AnimationMixer.
 * @param {number} deltaSeconds - Elapsed time in seconds.
 * @returns {this} Returns this AnimationMixer for method chaining.
 */
update(deltaSeconds: number): this;
/**
 * Performs stop all action for this AnimationMixer.
 * @returns {this} Returns this AnimationMixer for method chaining.
 */
stopAllAction(): this; }
/**
 * Coordinates completion callbacks and URL resolution for related loads.
 */

export class LoadingManager {
/**
 * The on load setting or value used by LoadingManager.
 */

onLoad?: () => void;
/**
 * The on error setting or value used by LoadingManager.
 */

onError?: (url: string) => void;
/**
 * Performs resolve url for this LoadingManager.
 * @param {string} url - Input value consumed by this operation.
 * @returns {string} Returns the result produced by the operation.
 */
resolveURL(url: string): string; }
/**
 * Constants or factory values exported as DefaultLoadingManager.
 */

export const DefaultLoadingManager: LoadingManager;
/**
 * Constants or factory values exported as Cache.
 */

export const Cache: { enabled: boolean; files: Map<string, JsonValue>; add(key: string, file: JsonValue): void; get(key: string): JsonValue; remove(key: string): void; clear(): void };
/**
 * Base class for resource loaders.
 */

export class Loader {
/**
 * The manager setting or value used by Loader.
 */

manager: LoadingManager;
/**
 * The path setting or value used by Loader.
 */

path: string;
/**
 * Performs load async for this Loader.
 * @param {string} url - Input value consumed by this operation.
 * @param {(event: ProgressEvent) => void} onProgress - Input value consumed by this operation.
 * @returns {Promise<JsonValue>} Returns the result produced by the operation.
 */
loadAsync(url: string, onProgress?: (event: ProgressEvent) => void): Promise<JsonValue>;
/**
 * Sets the path represented by this Loader.
 * @param {string} path - Input value consumed by this operation.
 * @returns {this} Returns this Loader for method chaining.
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
 * Performs load for this FileLoader.
 * @param {string} url - Input value consumed by this operation.
 * @param {(data: ArrayBuffer) => void} onLoad - Input value consumed by this operation.
 * @param {(event: ProgressEvent) => void} onProgress - Input value consumed by this operation.
 * @param {(error: JsonValue) => void} onError - Input value consumed by this operation.
 * @returns {void} Completes without returning a value.
 */
load(url: string, onLoad?: (data: ArrayBuffer) => void, onProgress?: (event: ProgressEvent) => void, onError?: (error: JsonValue) => void): void; }
/**
 * Loader that decodes image files into ImageBitmap objects.
 */

export class ImageBitmapLoader extends Loader {
/**
 * Sets the options represented by this ImageBitmapLoader.
 * @param {ImageBitmapOptions} options - Configuration consumed by this operation.
 * @returns {this} Returns this ImageBitmapLoader for method chaining.
 */
setOptions(options: ImageBitmapOptions): this; }
/**
 * Loader that assigns decoded images to a texture.
 */

export class TextureLoader extends Loader {
/**
 * Performs load for this TextureLoader.
 * @param {string} url - Input value consumed by this operation.
 * @param {(texture: Texture) => void} onLoad - Input value consumed by this operation.
 * @param {(event: ProgressEvent) => void} onProgress - Input value consumed by this operation.
 * @param {(error: JsonValue) => void} onError - Input value consumed by this operation.
 * @returns {Texture} Returns the result produced by the operation.
 */
load(url: string, onLoad?: (texture: Texture) => void, onProgress?: (event: ProgressEvent) => void, onError?: (error: JsonValue) => void): Texture; }
/**
 * Constants or factory values exported as LoaderUtils.
 */

export const LoaderUtils: Readonly<{ decodeText(array: ArrayBuffer | ArrayBufferView): string; extractUrlBase(url: string): string; resolveURL(url: string, path: string): string }>;

/**
 * Defines the fields required to configure or inspect storage buffer options.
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
 * The item size setting or value used by StorageBufferOptions.
 */

itemSize?: number;
/**
 * Number of elements represented by this declaration.
 */

count?: number;
/**
 * Bit mask of usage flags accepted by this resource.
 */

usage?: number;
/**
 * The bindless setting or value used by StorageBufferOptions.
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
   * Creates a StorageBuffer using the supplied configuration.
   * @param {number | ArrayBuffer | ArrayBufferView | number[]} dataOrByteLength - Input value consumed by this operation.
   * @param {StorageBufferOptions} options - Configuration consumed by this operation.
   */
  constructor(dataOrByteLength: number | ArrayBuffer | ArrayBufferView | number[], options?: StorageBufferOptions);
  /**
   * Controls whether StorageBuffer uses storage buffer.
   */

  readonly isStorageBuffer: true;
  /**
   * The buffer setting or value used by StorageBuffer.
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
   * The item size setting or value used by StorageBuffer.
   */

  itemSize: number;
  /**
   * Number of elements represented by this declaration.
   */

  count: number;
  /**
   * The srv index setting or value used by StorageBuffer.
   */

  readonly srvIndex: number;
  /**
   * The uav index setting or value used by StorageBuffer.
   */

  readonly uavIndex: number;
  /**
   * Performs ensure for this StorageBuffer.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {BufferResource} Returns the result produced by the operation.
   */
  ensure(device?: NativeGpuDevice): BufferResource;
  /**
   * Performs write for this StorageBuffer.
   * @param {ArrayBuffer | ArrayBufferView | number[]} data - Initial contents stored in the resource or object.
   * @param {number} offsetBytes - Byte offset from the start of the allocation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  write(data: ArrayBuffer | ArrayBufferView | number[], offsetBytes?: number): boolean;
  /**
   * Performs readback async for this StorageBuffer.
   * @param {number} offsetBytes - Byte offset from the start of the allocation.
   * @param {number} sizeBytes - Allocation size in bytes.
   * @returns {Promise<Uint8Array>} Returns the result produced by the operation.
   */
  readbackAsync(offsetBytes?: number, sizeBytes?: number): Promise<Uint8Array>;
  /**
   * Performs as buffer attribute for this StorageBuffer.
   * @param {number} itemSize - Input value consumed by this operation.
   * @param {number} byteOffset - Input value consumed by this operation.
   * @param {number} byteStride - Size or offset in bytes.
   * @returns {BufferAttribute} Returns the result produced by the operation.
   */
  asBufferAttribute(itemSize?: number, byteOffset?: number, byteStride?: number): BufferAttribute;
  /**
   * Releases native resources held by this StorageBuffer.
   * @returns {boolean} Returns the result produced by the operation.
   */
  dispose(): boolean;
}
/**
 * Defines the fields required to configure or inspect hlslmaterial options.
 */

export interface HLSLMaterialOptions extends Record<string, JsonValue> {
  /**
   * The vertex source setting or value used by HLSLMaterialOptions.
   */

  vertexSource?: string;
  /**
   * The fragment source setting or value used by HLSLMaterialOptions.
   */

  fragmentSource?: string;
  /**
   * The pixel source setting or value used by HLSLMaterialOptions.
   */

  pixelSource?: string;
  /**
   * The hlsl source setting or value used by HLSLMaterialOptions.
   */

  hlslSource?: string;
  /**
   * The vertex entry setting or value used by HLSLMaterialOptions.
   */

  vertexEntry?: string;
  /**
   * The fragment entry setting or value used by HLSLMaterialOptions.
   */

  fragmentEntry?: string;
  /**
   * The pixel entry setting or value used by HLSLMaterialOptions.
   */

  pixelEntry?: string;
  /**
   * The uniforms setting or value used by HLSLMaterialOptions.
   */

  uniforms?: Record<string, JsonValue>;
  /**
   * The defines setting or value used by HLSLMaterialOptions.
   */

  defines?: Record<string, string | number | boolean>;
  /**
   * The cbuffer name setting or value used by HLSLMaterialOptions.
   */

  cbufferName?: string;
}
/**
 * Material compiled from HLSL vertex and pixel entry points with reflected uniform packing.
 */

export class HLSLMaterial extends Material {
  /**
   * Creates a HLSLMaterial using the supplied configuration.
   * @param {HLSLMaterialOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: HLSLMaterialOptions);
  /**
   * Controls whether HLSLMaterial uses hlslmaterial.
   */

  readonly isHLSLMaterial: true;
  /**
   * The vertex source setting or value used by HLSLMaterial.
   */

  vertexSource: string;
  /**
   * The fragment source setting or value used by HLSLMaterial.
   */

  fragmentSource: string;
  /**
   * The pixel source setting or value used by HLSLMaterial.
   */

  pixelSource: string;
  /**
   * The uniforms setting or value used by HLSLMaterial.
   */

  uniforms: Record<string, JsonValue>;
  /**
   * The defines setting or value used by HLSLMaterial.
   */

  defines: Record<string, string | number | boolean>;
  /**
   * The vertex entry setting or value used by HLSLMaterial.
   */

  vertexEntry: string;
  /**
   * The fragment entry setting or value used by HLSLMaterial.
   */

  fragmentEntry: string;
  /**
   * The pixel entry setting or value used by HLSLMaterial.
   */

  pixelEntry: string;
  /**
   * Performs compile for this HLSLMaterial.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {GpuResourceCache | null} cache - Input value consumed by this operation.
   * @returns {Promise<{ pipeline: PipelineResource; uniformBuffer: BufferResource | null; uniformBytes: Uint8Array; vertexReflection: ShaderReflection | null; fragmentReflection: ShaderReflection | null }>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, cache?: GpuResourceCache | null): Promise<{ pipeline: PipelineResource; uniformBuffer: BufferResource | null; uniformBytes: Uint8Array; vertexReflection: ShaderReflection | null; fragmentReflection: ShaderReflection | null }>;
  /**
   * Sets the uniform represented by this HLSLMaterial.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @param {JsonValue} value - Operand consumed by this operation.
   * @returns {this} Returns this HLSLMaterial for method chaining.
   */
  setUniform(name: string, value: JsonValue): this;
  /**
   * Returns the uniform represented by this HLSLMaterial.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @returns {JsonValue} Returns the result produced by the operation.
   */
  getUniform(name: string): JsonValue;
}
/**
 * Defines the fields required to configure or inspect compute pass options.
 */

export interface ComputePassOptions {
/**
 * Name used to identify this object in diagnostics.
 */

name?: string;
/**
 * The hlsl source setting or value used by ComputePassOptions.
 */

hlslSource: string;
/**
 * The entry point setting or value used by ComputePassOptions.
 */

entryPoint?: string;
/**
 * The uniforms setting or value used by ComputePassOptions.
 */

uniforms?: Record<string, JsonValue>;
/**
 * The push constants setting or value used by ComputePassOptions.
 */

pushConstants?: ArrayLike<number>;
/**
 * The workgroups setting or value used by ComputePassOptions.
 */

workgroups?: ArrayLike<number> | number;
/**
 * The async compute setting or value used by ComputePassOptions.
 */

asyncCompute?: boolean;
/**
 * The bindless setting or value used by ComputePassOptions.
 */

bindless?: boolean;
/**
 * The defines setting or value used by ComputePassOptions.
 */

defines?: Record<string, string | number | boolean> }
/**
 * Reusable HLSL compute pass with uniforms, push constants, and direct or asynchronous dispatch.
 */

export class ComputePass {
  /**
   * Creates a ComputePass using the supplied configuration.
   * @param {ComputePassOptions} options - Configuration consumed by this operation.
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
   * The workgroups setting or value used by ComputePass.
   */

  workgroups: number[];
  /**
   * The async compute setting or value used by ComputePass.
   */

  asyncCompute: boolean;
  /**
   * Performs compile for this ComputePass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {GpuResourceCache | null} cache - Input value consumed by this operation.
   * @returns {Promise<JsonValue>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, cache?: GpuResourceCache | null): Promise<JsonValue>;
  /**
   * Performs record for this ComputePass.
   * @param {BinaryCommandEncoder | CommandEncoderLike} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} overrides - Input value consumed by this operation.
   * @returns {JsonValue} Returns the result produced by the operation.
   */
  record(encoder: BinaryCommandEncoder | CommandEncoderLike, overrides?: Record<string, JsonValue>): JsonValue;
  /**
   * Performs dispatch for this ComputePass.
   * @param {NativeRenderer | BinaryCommandEncoder | CommandEncoderLike} rendererOrEncoder - Input value consumed by this operation.
   * @param {ArrayLike<number>} workgroups - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} overrides - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  dispatch(rendererOrEncoder: NativeRenderer | BinaryCommandEncoder | CommandEncoderLike, workgroups?: ArrayLike<number>, overrides?: Record<string, JsonValue>): boolean;
  /**
   * Releases native resources held by this ComputePass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Defines the fields required to configure or inspect command encoder like.
 */

export interface CommandEncoderLike {
/**
 * Performs dispatch compute for this CommandEncoderLike.
 * @param {Record<string, JsonValue>} desc - Configuration consumed by this operation.
 * @returns {JsonValue} Returns the result produced by the operation.
 */
dispatchCompute(desc: Record<string, JsonValue>): JsonValue;
/**
 * Performs dispatch async compute for this CommandEncoderLike.
 * @param {Record<string, JsonValue>} desc - Configuration consumed by this operation.
 * @returns {JsonValue} Returns the result produced by the operation.
 */
dispatchAsyncCompute(desc: Record<string, JsonValue>): JsonValue }
/**
 * Names the render pass callback values used by the Casimir SDK.
 */

export type RenderPassCallback = (encoder: BinaryCommandEncoder | CommandEncoderLike, context: RenderGraphContext) => void;
/**
 * Defines the fields required to configure or inspect render graph pass.
 */

export interface RenderGraphPass {
  /**
   * The id setting or value used by RenderGraphPass.
   */

  id?: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  name?: string;
  /**
   * The pass setting or value used by RenderGraphPass.
   */

  pass?: { record?: RenderPassCallback; execute?: RenderPassCallback; isComputePass?: boolean; asyncCompute?: boolean };
  /**
   * The callback setting or value used by RenderGraphPass.
   */

  callback?: RenderPassCallback;
  /**
   * The inputs setting or value used by RenderGraphPass.
   */

  inputs?: JsonValue[];
  /**
   * The outputs setting or value used by RenderGraphPass.
   */

  outputs?: JsonValue[];
  /**
   * The dependencies setting or value used by RenderGraphPass.
   */

  dependencies?: JsonValue[];
  /**
   * Whether the feature is active.
   */

  enabled?: boolean;
  /**
   * The async compute setting or value used by RenderGraphPass.
   */

  asyncCompute?: boolean;
  /**
   * The kind setting or value used by RenderGraphPass.
   */

  kind?: string;
  /**
   * The vrs setting or value used by RenderGraphPass.
   */

  vrs?: { image?: TextureResource; baseRate?: string; combiner?: string | number };
}
/**
 * Defines the fields required to configure or inspect render graph context.
 */

export interface RenderGraphContext {
/**
 * Native Casimir GPU device that owns and executes the resource.
 */

device: NativeGpuDevice;
/**
 * The graph setting or value used by RenderGraphContext.
 */

graph: RenderGraph;
/**
 * The pass id setting or value used by RenderGraphContext.
 */

passId: string;
/**
 * The resources setting or value used by RenderGraphContext.
 */

resources: Map<string, { resource: TextureResource }>;
/**
 * The call setting or value used by RenderGraphContext.
 */

[key: string]: JsonValue }
/**
 * Defines the fields required to configure or inspect render graph pass inspection.
 */

export interface RenderGraphPassInspection {
  /**
   * The id setting or value used by RenderGraphPassInspection.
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
   * The executed setting or value used by RenderGraphPassInspection.
   */

  readonly executed: boolean;
  /**
   * The skipped reason setting or value used by RenderGraphPassInspection.
   */

  readonly skippedReason: string | null;
  /**
   * The degraded reason setting or value used by RenderGraphPassInspection.
   */

  readonly degradedReason: string | null;
  /**
   * The kind setting or value used by RenderGraphPassInspection.
   */

  readonly kind: string;
  /**
   * The async compute setting or value used by RenderGraphPassInspection.
   */

  readonly asyncCompute: boolean;
  /**
   * The fence value setting or value used by RenderGraphPassInspection.
   */

  readonly fenceValue: number | null;
  /**
   * The inputs setting or value used by RenderGraphPassInspection.
   */

  readonly inputs: readonly JsonValue[];
  /**
   * The outputs setting or value used by RenderGraphPassInspection.
   */

  readonly outputs: readonly JsonValue[];
  /**
   * The dependencies setting or value used by RenderGraphPassInspection.
   */

  readonly dependencies: readonly string[];
  /**
   * The gpu time ms setting or value used by RenderGraphPassInspection.
   */

  readonly gpuTimeMs: number | null;
  /**
   * The timing setting or value used by RenderGraphPassInspection.
   */

  readonly timing: JsonValue;
}
/**
 * Defines the fields required to configure or inspect render graph transient inspection.
 */

export interface RenderGraphTransientInspection {
  /**
   * The key setting or value used by RenderGraphTransientInspection.
   */

  readonly key: string;
  /**
   * The handle setting or value used by RenderGraphTransientInspection.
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
   * The first pass setting or value used by RenderGraphTransientInspection.
   */

  readonly firstPass: string | null;
  /**
   * The last pass setting or value used by RenderGraphTransientInspection.
   */

  readonly lastPass: string | null;
}
/**
 * Defines the fields required to configure or inspect render graph inspection.
 */

export interface RenderGraphInspection {
  /**
   * Name used to identify this object in diagnostics.
   */

  readonly name: string;
  /**
   * The frame setting or value used by RenderGraphInspection.
   */

  readonly frame: number;
  /**
   * The timings setting or value used by RenderGraphInspection.
   */

  readonly timings: JsonValue;
  /**
   * The passes setting or value used by RenderGraphInspection.
   */

  readonly passes: readonly RenderGraphPassInspection[];
  /**
   * The last recorded setting or value used by RenderGraphInspection.
   */

  readonly lastRecorded: readonly { id: string; name: string; kind: string; asyncCompute: boolean }[];
  /**
   * The transients setting or value used by RenderGraphInspection.
   */

  readonly transients: readonly RenderGraphTransientInspection[];
}
/**
 * Defines the fields required to configure or inspect render graph diagnostic snapshot.
 */

export interface RenderGraphDiagnosticSnapshot {
  /**
   * The schema version setting or value used by RenderGraphDiagnosticSnapshot.
   */

  readonly schemaVersion: '2.0.0';
  /**
   * The frame setting or value used by RenderGraphDiagnosticSnapshot.
   */

  readonly frame: number;
  /**
   * The render size setting or value used by RenderGraphDiagnosticSnapshot.
   */

  readonly renderSize: readonly [number, number];
  /**
   * The display size setting or value used by RenderGraphDiagnosticSnapshot.
   */

  readonly displaySize: readonly [number, number];
  /**
   * The render scale setting or value used by RenderGraphDiagnosticSnapshot.
   */

  readonly renderScale: number;
  /**
   * The g buffer active setting or value used by RenderGraphDiagnosticSnapshot.
   */

  readonly gBufferActive: boolean;
  /**
   * The vrs setting or value used by RenderGraphDiagnosticSnapshot.
   */

  readonly vrs: {
    readonly enabled: boolean;
    readonly baseRate: string | null;
    readonly combiner: string | null;
    readonly tileSize: number;
  };
  /**
   * The descriptors setting or value used by RenderGraphDiagnosticSnapshot.
   */

  readonly descriptors: {
    readonly activeResourceCount: number;
    readonly maxSrvDescriptors: number;
    readonly maxUavDescriptors: number;
    readonly cachedTextures: number;
    readonly cachedGeometries: number;
  };
  /**
   * The memory setting or value used by RenderGraphDiagnosticSnapshot.
   */

  readonly memory: Readonly<Record<string, number | null>>;
  /**
   * The vendor setting or value used by RenderGraphDiagnosticSnapshot.
   */

  readonly vendor: {
    readonly dlssSrEvaluated: boolean;
    readonly dlssRrEvaluated: boolean;
    readonly fsr3Evaluated: boolean;
    readonly reflexMode: number;
  };
  /**
   * The passes setting or value used by RenderGraphDiagnosticSnapshot.
   */

  readonly passes: readonly RenderGraphPassInspection[];
  /**
   * The transients setting or value used by RenderGraphDiagnosticSnapshot.
   */

  readonly transients: readonly RenderGraphTransientInspection[];
  /**
   * The last error setting or value used by RenderGraphDiagnosticSnapshot.
   */

  readonly lastError: Readonly<Record<string, JsonValue>>;
}
/**
 * Ordered graph of render and compute passes with dependency and transient-resource management.
 */

export class RenderGraph {
  /**
   * Creates a RenderGraph using the supplied configuration.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {{ name?: string }} options - Configuration consumed by this operation.
   */
  constructor(device: NativeGpuDevice, options?: { name?: string });
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device: NativeGpuDevice;
  /**
   * The frame setting or value used by RenderGraph.
   */

  frame: number;
  /**
   * Adds the supplied input to this RenderGraph.
   * @param {RenderGraphPass | RenderPassCallback} pass - Input value consumed by this operation.
   * @returns {string} Returns the result produced by the operation.
   */
  addPass(pass: RenderGraphPass | RenderPassCallback): string;
  /**
   * Adds the supplied input to this RenderGraph.
   * @param {string | RenderGraphPass} reference - Input value consumed by this operation.
   * @param {RenderGraphPass | RenderPassCallback} pass - Input value consumed by this operation.
   * @returns {string} Returns the result produced by the operation.
   */
  insertPassBefore(reference: string | RenderGraphPass, pass: RenderGraphPass | RenderPassCallback): string;
  /**
   * Removes the identified item from this RenderGraph.
   * @param {string | RenderGraphPass} reference - Input value consumed by this operation.
   * @returns {RenderGraphPass} Returns the result produced by the operation.
   */
  removePass(reference: string | RenderGraphPass): RenderGraphPass;
  /**
   * Sets the pass enabled represented by this RenderGraph.
   * @param {string | RenderGraphPass} reference - Input value consumed by this operation.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this RenderGraph for method chaining.
   */
  setPassEnabled(reference: string | RenderGraphPass, enabled: boolean): this;
  /**
   * Sets the shading rate represented by this RenderGraph.
   * @param {string | RenderGraphPass} reference - Input value consumed by this operation.
   * @param {{ image: TextureResource; baseRate?: string; combiner?: string | number }} options - Configuration consumed by this operation.
   * @returns {this} Returns this RenderGraph for method chaining.
   */
  setShadingRate(reference: string | RenderGraphPass, options: { image: TextureResource; baseRate?: string; combiner?: string | number }): this;
  /**
   * Performs clear shading rate for this RenderGraph.
   * @param {string | RenderGraphPass} reference - Input value consumed by this operation.
   * @returns {this} Returns this RenderGraph for method chaining.
   */
  clearShadingRate(reference: string | RenderGraphPass): this;
  /**
   * Sets the pass dependencies represented by this RenderGraph.
   * @param {string | RenderGraphPass} reference - Input value consumed by this operation.
   * @param {JsonValue[]} dependencies - Input value consumed by this operation.
   * @returns {this} Returns this RenderGraph for method chaining.
   */
  setPassDependencies(reference: string | RenderGraphPass, dependencies: JsonValue[]): this;
  /**
   * Performs clear passes for this RenderGraph.
   * @returns {this} Returns this RenderGraph for method chaining.
   */
  clearPasses(): this;
  /**
   * Performs record for this RenderGraph.
   * @param {BinaryCommandEncoder | CommandEncoderLike} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {typeof encoder} Returns the result produced by the operation.
   */
  record(encoder: BinaryCommandEncoder | CommandEncoderLike, context?: Record<string, JsonValue>): typeof encoder;
  /**
   * Performs inspect for this RenderGraph.
   * @returns {RenderGraphInspection} Returns the result produced by the operation.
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
   * Creates a GpuResourceCache using the supplied configuration.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   */
  constructor(device: NativeGpuDevice);
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device: NativeGpuDevice;
  /**
   * The info setting or value used by GpuResourceCache.
   */

  info: { geometries: number; textures: number; buffers: number; pipelines: number };
  /**
   * Returns the geometry represented by this GpuResourceCache.
   * @param {BufferGeometry | Mesh} owner - Input value consumed by this operation.
   * @returns {JsonValue} Returns the result produced by the operation.
   */
  getGeometry(owner: BufferGeometry | Mesh): JsonValue;
  /**
   * Performs ensure texture for this GpuResourceCache.
   * @param {Texture} texture - Input value consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  ensureTexture(texture: Texture): TextureResource;
  /**
   * Returns the descriptor index represented by this GpuResourceCache.
   * @param {BufferResource | TextureResource} resource - Input value consumed by this operation.
   * @param {'srv' | 'uav'} view - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  getDescriptorIndex(resource: BufferResource | TextureResource, view?: 'srv' | 'uav'): number;
  /**
   * Returns the pipeline represented by this GpuResourceCache.
   * @param {string} key - Input value consumed by this operation.
   * @returns {PipelineResource | null} Returns the result produced by the operation.
   */
  getPipeline(key: string): PipelineResource | null;
  /**
   * Sets the pipeline represented by this GpuResourceCache.
   * @param {string} key - Input value consumed by this operation.
   * @param {PipelineResource} pipeline - Input value consumed by this operation.
   * @returns {PipelineResource} Returns the result produced by the operation.
   */
  setPipeline(key: string, pipeline: PipelineResource): PipelineResource;
  /**
   * Releases native resources held by this GpuResourceCache.
   * @param {BufferGeometry | Mesh} owner - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  releaseGeometry(owner: BufferGeometry | Mesh): void;
  /**
   * Releases native resources held by this GpuResourceCache.
   * @param {Texture} texture - Input value consumed by this operation.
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
 * Creates a BuiltinPipelines using the supplied configuration.
 * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
 * @param {GpuResourceCache} cache - Input value consumed by this operation.
 */
constructor(device: NativeGpuDevice, cache: GpuResourceCache);
/**
 * Performs compile for this BuiltinPipelines.
 * @returns {Promise<JsonValue>} Returns the result produced by the operation.
 */
compile(): Promise<JsonValue>;
/**
 * Performs ready for this BuiltinPipelines.
 * @returns {JsonValue} Returns the result produced by the operation.
 */
ready(): JsonValue;
/**
 * Performs pack for this BuiltinPipelines.
 * @param {Record<string, JsonValue>} values - Input value consumed by this operation.
 * @param {ShaderReflection} reflection - Input value consumed by this operation.
 * @returns {Uint8Array} Returns the result produced by the operation.
 */
pack(values: Record<string, JsonValue>, reflection?: ShaderReflection): Uint8Array;
/**
 * Releases native resources held by this BuiltinPipelines.
 * @returns {void} Completes without returning a value.
 */
dispose(): void }
/**
 * Defines the fields required to configure or inspect native renderer options.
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
   * The pixel ratio setting or value used by NativeRendererOptions.
   */

  pixelRatio?: number;
  /**
   * The clear color setting or value used by NativeRendererOptions.
   */

  clearColor?: number | string | Color;
  /**
   * The clear alpha setting or value used by NativeRendererOptions.
   */

  clearAlpha?: number;
  /**
   * The composite mode setting or value used by NativeRendererOptions.
   */

  compositeMode?: 'replace' | 'alpha' | 'additive' | 'multiply';
}
/**
 * Three-compatible renderer that records scenes into an explicit native render graph.
 */

export class NativeRenderer {
  /**
   * Creates a NativeRenderer using the supplied configuration.
   * @param {NativeRendererOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: NativeRendererOptions);
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  readonly device: NativeGpuDevice;
  /**
   * The backend setting or value used by NativeRenderer.
   */

  readonly backend: 'd3d12' | 'vulkan' | 'metal' | 'unsupported';
  /**
   * Controls whether NativeRenderer uses native.
   */

  readonly isNative: boolean;
  /**
   * The dom element setting or value used by NativeRenderer.
   */

  readonly domElement: HTMLCanvasElement | OffscreenCanvas | null;
  /**
   * The render graph setting or value used by NativeRenderer.
   */

  readonly renderGraph: RenderGraph;
  /**
   * The acceleration structures setting or value used by NativeRenderer.
   */

  readonly accelerationStructures: AccelerationStructureManager;
  /**
   * The g buffer pipeline setting or value used by NativeRenderer.
   */

  readonly gBufferPipeline: JsonValue;
  /**
   * The g buffer setting or value used by NativeRenderer.
   */

  gBuffer: JsonValue;
  /**
   * The g buffer enabled setting or value used by NativeRenderer.
   */

  gBufferEnabled: boolean;
  /**
   * The info setting or value used by NativeRenderer.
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
   * The pixel ratio setting or value used by NativeRenderer.
   */

  pixelRatio: number;
  /**
   * The render scale setting or value used by NativeRenderer.
   */

  renderScale: number;
  /**
   * Performs ready for this NativeRenderer.
   * @param {Scene} scene - Input value consumed by this operation.
   * @returns {Promise<boolean>} Returns the result produced by the operation.
   */
  ready(scene?: Scene): Promise<boolean>;
  /**
   * Sets the size represented by this NativeRenderer.
   * @param {number} width - Width in the coordinate space used by the owning declaration.
   * @param {number} height - Height in the coordinate space used by the owning declaration.
   * @param {boolean} updateStyle - Input value consumed by this operation.
   * @returns {this} Returns this NativeRenderer for method chaining.
   */
  setSize(width: number, height: number, updateStyle?: boolean): this;
  /**
   * Sets the pixel ratio represented by this NativeRenderer.
   * @param {number} pixelRatio - Input value consumed by this operation.
   * @returns {this} Returns this NativeRenderer for method chaining.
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
   * @param {{ image: TextureResource; baseRate?: string; combiner?: string | number }} options - Configuration consumed by this operation.
   * @returns {this} Returns this NativeRenderer for method chaining.
   */
  setShadingRate(options: { image: TextureResource; baseRate?: string; combiner?: string | number }): this;
  /**
   * Performs clear shading rate for this NativeRenderer.
   * @returns {this} Returns this NativeRenderer for method chaining.
   */
  clearShadingRate(): this;
  /**
   * Sets the viewport represented by this NativeRenderer.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} width - Width in the coordinate space used by the owning declaration.
   * @param {number} height - Height in the coordinate space used by the owning declaration.
   * @returns {this} Returns this NativeRenderer for method chaining.
   */
  setViewport(x: number, y: number, width: number, height: number): this;
  /**
   * Sets the scissor represented by this NativeRenderer.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @param {number} width - Width in the coordinate space used by the owning declaration.
   * @param {number} height - Height in the coordinate space used by the owning declaration.
   * @returns {this} Returns this NativeRenderer for method chaining.
   */
  setScissor(x: number, y: number, width: number, height: number): this;
  /**
   * Sets the clear color represented by this NativeRenderer.
   * @param {number | string | Color} color - Input value consumed by this operation.
   * @param {number} alpha - Input value consumed by this operation.
   * @returns {this} Returns this NativeRenderer for method chaining.
   */
  setClearColor(color: number | string | Color, alpha?: number): this;
  /**
   * Performs render for this NativeRenderer.
   * @param {Scene} scene - Input value consumed by this operation.
   * @param {Camera} camera - Input value consumed by this operation.
   * @param {number} deltaSeconds - Elapsed time in seconds.
   * @returns {boolean} Returns the result produced by the operation.
   */
  render(scene: Scene, camera: Camera, deltaSeconds?: number): boolean;
  /**
   * Returns the record target represented by this NativeRenderer.
   * @returns {TextureResource | null} Returns the result produced by the operation.
   */
  getRecordTarget(): TextureResource | null;
  /**
   * Performs inspect render graph for this NativeRenderer.
   * @returns {RenderGraphDiagnosticSnapshot} Returns the result produced by the operation.
   */
  inspectRenderGraph(): RenderGraphDiagnosticSnapshot;
  /**
   * Sets the jitter represented by this NativeRenderer.
   * @param {number} x - Input value consumed by this operation.
   * @param {number} y - Input value consumed by this operation.
   * @returns {this} Returns this NativeRenderer for method chaining.
   */
  setJitter(x?: number, y?: number): this;
  /**
   * Performs clear jitter for this NativeRenderer.
   * @returns {this} Returns this NativeRenderer for method chaining.
   */
  clearJitter(): this;
  /**
   * Updates the ray tracing scene state of this NativeRenderer.
   * @param {Scene} scene - Input value consumed by this operation.
   * @param {{ encoder?: BinaryCommandEncoder }} options - Configuration consumed by this operation.
   * @returns {AccelerationSceneRecord | null} Returns the result produced by the operation.
   */
  updateRayTracingScene(scene: Scene, options?: { encoder?: BinaryCommandEncoder }): AccelerationSceneRecord | null;
  /**
   * Sets the animation loop represented by this NativeRenderer.
   * @param {((time: number, frame: JsonValue) => void) | null} callback - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  setAnimationLoop(callback: ((time: number, frame: JsonValue) => void) | null): void;
  /**
   * Releases native resources held by this NativeRenderer.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}

/**
 * Defines the fields required to configure or inspect meshlet asset options.
 */

export interface MeshletAssetOptions {
  /**
   * The max vertices setting or value used by MeshletAssetOptions.
   */

  maxVertices?: number;
  /**
   * The max triangles setting or value used by MeshletAssetOptions.
   */

  maxTriangles?: number;
  /**
   * The allow update setting or value used by MeshletAssetOptions.
   */

  allowUpdate?: boolean;
}
/**
 * Defines the fields required to configure or inspect packed meshlet buffers.
 */

export interface PackedMeshletBuffers {
  /**
   * The vertex data setting or value used by PackedMeshletBuffers.
   */

  vertexData?: Float32Array;
  /**
   * The vertex indices setting or value used by PackedMeshletBuffers.
   */

  vertexIndices?: Uint32Array;
  /**
   * The triangles setting or value used by PackedMeshletBuffers.
   */

  triangles?: Uint32Array;
  /**
   * The triangle indices setting or value used by PackedMeshletBuffers.
   */

  triangleIndices?: Uint32Array;
  /**
   * The meshlets setting or value used by PackedMeshletBuffers.
   */

  meshlets?: Uint8Array;
  /**
   * The gpu buffers setting or value used by PackedMeshletBuffers.
   */

  gpuBuffers?: Partial<Record<'vertexData' | 'vertexIndices' | 'triangles' | 'triangleIndices' | 'meshlets', BufferResource>>;
  /**
   * The vertex count setting or value used by PackedMeshletBuffers.
   */

  vertexCount?: number;
  /**
   * The triangle count setting or value used by PackedMeshletBuffers.
   */

  triangleCount?: number;
  /**
   * The meshlet count setting or value used by PackedMeshletBuffers.
   */

  meshletCount?: number;
}
/**
 * CPU meshlet partition and native GPU buffers for mesh-shader rendering or ray tracing.
 */

export class MeshletAsset {
  /**
   * Creates a MeshletAsset using the supplied configuration.
   */
  private constructor();
  /**
   * Controls whether MeshletAsset uses meshlet asset.
   */

  readonly isMeshletAsset: true;
  /**
   * The vertex count setting or value used by MeshletAsset.
   */

  vertexCount: number;
  /**
   * The triangle count setting or value used by MeshletAsset.
   */

  triangleCount: number;
  /**
   * The meshlet count setting or value used by MeshletAsset.
   */

  meshletCount: number;
  /**
   * The vertex data setting or value used by MeshletAsset.
   */

  vertexData: Float32Array | null;
  /**
   * The vertex indices setting or value used by MeshletAsset.
   */

  vertexIndices: Uint32Array | null;
  /**
   * The triangles setting or value used by MeshletAsset.
   */

  triangles: Uint32Array | null;
  /**
   * The triangle indices setting or value used by MeshletAsset.
   */

  triangleIndices: Uint32Array | null;
  /**
   * The meshlets setting or value used by MeshletAsset.
   */

  meshlets: Uint8Array | null;
  /**
   * The gpu buffers setting or value used by MeshletAsset.
   */

  gpuBuffers: Partial<Record<'vertexData' | 'vertexIndices' | 'triangles' | 'triangleIndices' | 'meshlets', BufferResource>>;
  /**
   * The srv indices setting or value used by MeshletAsset.
   */

  srvIndices: Partial<Record<'vertexData' | 'vertexIndices' | 'triangles' | 'triangleIndices' | 'meshlets', number>>;
  /**
   * Performs from geometry for this MeshletAsset.
   * @param {BufferGeometry} geometry - Input value consumed by this operation.
   * @param {MeshletAssetOptions} options - Configuration consumed by this operation.
   * @returns {MeshletAsset} Returns the result produced by the operation.
   */
  static fromGeometry(geometry: BufferGeometry, options?: MeshletAssetOptions): MeshletAsset;
  /**
   * Performs from packed for this MeshletAsset.
   * @param {PackedMeshletBuffers} packed - Input value consumed by this operation.
   * @returns {MeshletAsset} Returns the result produced by the operation.
   */
  static fromPacked(packed: PackedMeshletBuffers): MeshletAsset;
  /**
   * Performs upload for this MeshletAsset.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {this} Returns this MeshletAsset for method chaining.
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
   * Creates a MeshletMesh using the supplied configuration.
   * @param {MeshletAsset} asset - Input value consumed by this operation.
   * @param {MeshBasicMaterial | MeshStandardMaterial | HLSLMaterial} material - Input value consumed by this operation.
   * @param {{ frustumCulled?: boolean; coneCulling?: boolean; statistics?: boolean; indirectArgsBuffer?: BufferResource | null; indirectCountBuffer?: BufferResource | null; indirectMaxCommandCount?: number; }} options - Configuration consumed by this operation.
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
   * The asset setting or value used by MeshletMesh.
   */

  asset: MeshletAsset;
  /**
   * The material setting or value used by MeshletMesh.
   */

  material: MeshBasicMaterial | MeshStandardMaterial | HLSLMaterial;
  /**
   * The frustum culled setting or value used by MeshletMesh.
   */

  frustumCulled: boolean;
  /**
   * The cone culling setting or value used by MeshletMesh.
   */

  coneCulling: boolean;
  /**
   * The indirect args buffer setting or value used by MeshletMesh.
   */

  indirectArgsBuffer: BufferResource | null;
  /**
   * Performs compile for this MeshletMesh.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<this>;
  /**
   * Performs read statistics async for this MeshletMesh.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {Promise<{ surviving: number; total: number }>} Returns the result produced by the operation.
   */
  readStatisticsAsync(device?: NativeGpuDevice): Promise<{ surviving: number; total: number }>;
  /**
   * Performs reset statistics for this MeshletMesh.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {this} Returns this MeshletMesh for method chaining.
   */
  resetStatistics(device?: NativeGpuDevice): this;
  /**
   * Performs cast ray for this MeshletMesh.
   * @param {Vector3} origin - Input value consumed by this operation.
   * @param {Vector3} direction - Input value consumed by this operation.
   * @param {number} near - Input value consumed by this operation.
   * @param {number} far - Input value consumed by this operation.
   * @returns {{ distance: number; point: Vector3; faceIndex: number; barycentrics: number[]; } | null} Returns the result produced by the operation.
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
 * Defines the fields required to configure or inspect acceleration scene record.
 */

export interface AccelerationSceneRecord {
  /**
   * The tlas setting or value used by AccelerationSceneRecord.
   */

  tlas: TlasResource | null;
  /**
   * The srv index setting or value used by AccelerationSceneRecord.
   */

  srvIndex: number;
  /**
   * The mapping setting or value used by AccelerationSceneRecord.
   */

  mapping: Map<number, { object: Mesh | MeshletMesh; instanceIndex: number; blas: BufferResource }>;
}
/**
 * Manages DXR 1.1 bottom-level geometry and top-level scene acceleration structures.
 */

export class AccelerationStructureManager {
  /**
   * Creates a AccelerationStructureManager using the supplied configuration.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {GpuResourceCache} cache - Input value consumed by this operation.
   */
  constructor(device: NativeGpuDevice, cache: GpuResourceCache);
  /**
   * The stats setting or value used by AccelerationStructureManager.
   */

  readonly stats: {
    createBLAS: number; updateBLAS: number; createTLAS: number; updateTLAS: number;
    blasResources: number; tlasResources: number;
  };
  /**
   * Performs ensure for this AccelerationStructureManager.
   * @param {Scene} scene - Input value consumed by this operation.
   * @param {BinaryCommandEncoder | { encoder?: BinaryCommandEncoder }} options - Configuration consumed by this operation.
   * @returns {AccelerationSceneRecord | null} Returns the result produced by the operation.
   */
  ensure(scene: Scene, options?: BinaryCommandEncoder | { encoder?: BinaryCommandEncoder }): AccelerationSceneRecord | null;
  /**
   * Performs resolve instance for this AccelerationStructureManager.
   * @param {Scene} scene - Input value consumed by this operation.
   * @param {number} instanceId - Input value consumed by this operation.
   * @returns {{ object: Mesh | MeshletMesh; instanceIndex: number } | null} Returns the result produced by the operation.
   */
  resolveInstance(scene: Scene, instanceId: number): { object: Mesh | MeshletMesh; instanceIndex: number } | null;
  /**
   * Performs get for this AccelerationStructureManager.
   * @param {Scene} scene - Input value consumed by this operation.
   * @returns {AccelerationSceneRecord | null} Returns the result produced by the operation.
   */
  get(scene: Scene): AccelerationSceneRecord | null;
  /**
   * Releases native resources held by this AccelerationStructureManager.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Defines the fields required to configure or inspect ray tracing pass options.
 */

export interface RayTracingPassOptions {
  /**
   * The id setting or value used by RayTracingPassOptions.
   */

  id?: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  name?: string;
  /**
   * The mode setting or value used by RayTracingPassOptions.
   */

  mode?: 'rtpso' | 'rayquery';
  /**
   * The async compute setting or value used by RayTracingPassOptions.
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
   * The hlsl source setting or value used by RayTracingPassOptions.
   */

  hlslSource?: string;
  /**
   * The ray gen entry setting or value used by RayTracingPassOptions.
   */

  rayGenEntry?: string;
  /**
   * The miss entry setting or value used by RayTracingPassOptions.
   */

  missEntry?: string;
  /**
   * The closest hit entry setting or value used by RayTracingPassOptions.
   */

  closestHitEntry?: string;
  /**
   * The entry point setting or value used by RayTracingPassOptions.
   */

  entryPoint?: string;
  /**
   * The output setting or value used by RayTracingPassOptions.
   */

  output?: Texture | StorageBuffer | TextureResource | BufferResource | null;
  /**
   * The constants setting or value used by RayTracingPassOptions.
   */

  constants?: number[] | null;
}
/**
 * DXR 1.1 ray-tracing pass using ray-tracing pipeline state objects or inline RayQuery.
 */

export class RayTracingPass {
  /**
   * Creates a RayTracingPass using the supplied configuration.
   * @param {RayTracingPassOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: RayTracingPassOptions);
  /**
   * Controls whether RayTracingPass uses ray tracing pass.
   */

  readonly isRayTracingPass: true;
  /**
   * The id setting or value used by RayTracingPass.
   */

  readonly id: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  readonly name: string;
  /**
   * The mode setting or value used by RayTracingPass.
   */

  readonly mode: 'rtpso' | 'rayquery';
  /**
   * The async compute setting or value used by RayTracingPass.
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
   * The output setting or value used by RayTracingPass.
   */

  output: Texture | TextureResource | null;
  /**
   * Performs compile for this RayTracingPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer | GpuResourceCache} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<JsonValue>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer | GpuResourceCache): Promise<JsonValue>;
  /**
   * Performs record for this RayTracingPass.
   * @param {BinaryCommandEncoder | CommandEncoderLike} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {this} Returns this RayTracingPass for method chaining.
   */
  record(encoder: BinaryCommandEncoder | CommandEncoderLike, context: Record<string, JsonValue>): this;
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
   * Creates a RayTracingBlitPass using the supplied configuration.
   * @param {RayTracingPass} tracingPass - Input value consumed by this operation.
   * @param {TextureResource} frameTarget - Input value consumed by this operation.
   * @param {{ id?: string; name?: string; targetWidth?: number; targetHeight?: number; margin?: number; }} options - Configuration consumed by this operation.
   */
  constructor(tracingPass: RayTracingPass, frameTarget: TextureResource, options?: {
    id?: string; name?: string; targetWidth?: number; targetHeight?: number; margin?: number;
  });
  /**
   * Controls whether RayTracingBlitPass uses ray tracing blit pass.
   */

  readonly isRayTracingBlitPass: true;
  /**
   * The id setting or value used by RayTracingBlitPass.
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
   * The margin setting or value used by RayTracingBlitPass.
   */

  readonly margin: number;
  /**
   * Performs compile for this RayTracingBlitPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {Promise<JsonValue>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice): Promise<JsonValue>;
  /**
   * Performs record for this RayTracingBlitPass.
   * @param {BinaryCommandEncoder | CommandEncoderLike} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {this} Returns this RayTracingBlitPass for method chaining.
   */
  record(encoder: BinaryCommandEncoder | CommandEncoderLike, context?: Record<string, JsonValue>): this;
  /**
   * Releases native resources held by this RayTracingBlitPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
/**
 * Defines the fields required to configure or inspect gpu ray hit.
 */

export interface GpuRayHit {
  /**
   * The distance setting or value used by GpuRayHit.
   */

  distance: number;
  /**
   * The point setting or value used by GpuRayHit.
   */

  point: Vector3;
  /**
   * The object setting or value used by GpuRayHit.
   */

  object: Mesh | MeshletMesh;
  /**
   * The instance id setting or value used by GpuRayHit.
   */

  instanceId: number;
  /**
   * The face index setting or value used by GpuRayHit.
   */

  faceIndex: number;
  /**
   * The barycentrics setting or value used by GpuRayHit.
   */

  barycentrics: number[];
  /**
   * The ray index setting or value used by GpuRayHit.
   */

  rayIndex: number;
}
/**
 * GPU ray-query tool for scene picking, using hardware DXR 1.1 RayQuery support.
 */

export class GpuRaycaster {
  /**
   * Creates a GpuRaycaster using the supplied configuration.
   */
  constructor();
  /**
   * Controls whether GpuRaycaster uses gpu raycaster.
   */

  readonly isGpuRaycaster: true;
  /**
   * The origin setting or value used by GpuRaycaster.
   */

  origin: Vector3;
  /**
   * The direction setting or value used by GpuRaycaster.
   */

  direction: Vector3;
  /**
   * The near setting or value used by GpuRaycaster.
   */

  near: number;
  /**
   * The far setting or value used by GpuRaycaster.
   */

  far: number;
  /**
   * The layers setting or value used by GpuRaycaster.
   */

  layers: { mask: number };
  /**
   * The mask setting or value used by GpuRaycaster.
   */

  mask: number;
  /**
   * The last gpu hits setting or value used by GpuRaycaster.
   */

  lastGpuHits: Array<{
    hit: number; instanceId: number; primitiveIndex: number; distance: number;
    barycentrics: [number, number];
  }>;
  /**
   * Performs set for this GpuRaycaster.
   * @param {Vector3} origin - Input value consumed by this operation.
   * @param {Vector3} direction - Input value consumed by this operation.
   * @returns {this} Returns this GpuRaycaster for method chaining.
   */
  set(origin: Vector3, direction: Vector3): this;
  /**
   * Sets the from camera represented by this GpuRaycaster.
   * @param {{ x: number; y: number }} ndc - Input value consumed by this operation.
   * @param {Camera} camera - Input value consumed by this operation.
   * @returns {this} Returns this GpuRaycaster for method chaining.
   */
  setFromCamera(ndc: { x: number; y: number }, camera: Camera): this;
  /**
   * Performs intersect scene async for this GpuRaycaster.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @param {Scene} scene - Input value consumed by this operation.
   * @returns {Promise<GpuRayHit | null>} Returns the result produced by the operation.
   */
  intersectSceneAsync(renderer: NativeRenderer, scene: Scene): Promise<GpuRayHit | null>;
  /**
   * Performs intersect rays async for this GpuRaycaster.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @param {Scene} scene - Input value consumed by this operation.
   * @param {{ origin: Vector3; direction: Vector3; near?: number; far?: number; }[]} rays - Input value consumed by this operation.
   * @returns {Promise<GpuRayHit[]>} Returns the result produced by the operation.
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
