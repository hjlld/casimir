import type {
  BinaryCommandEncoder, BufferResource, Handle, NativeGpuDevice, PipelineResource, ShaderReflection,
  TextureResource, TlasResource,
} from '@casimir-gpu/gpu';

export type NumberArray = number[] | Float32Array | Uint16Array | Uint32Array | Int32Array;
export type VectorLike = Vector2 | Vector3 | Vector4 | Color;
export const REVISION: string;
export const FrontSide: 0, BackSide: 1, DoubleSide: 2;
export const NoBlending: 0, NormalBlending: 1, AdditiveBlending: 2, SubtractBlending: 3, MultiplyBlending: 4;
export const CullFaceNone: 0, CullFaceBack: 1, CullFaceFront: 2, CullFaceFrontBack: 3;
export const NeverDepth: 0, AlwaysDepth: 1, LessDepth: 2, LessEqualDepth: 3, EqualDepth: 4,
  GreaterEqualDepth: 5, GreaterDepth: 6, NotEqualDepth: 7;
export const RepeatWrapping: 1000, ClampToEdgeWrapping: 1001, MirroredRepeatWrapping: 1002;
export const NearestFilter: 1003, NearestMipmapNearestFilter: 1004, NearestMipmapLinearFilter: 1005,
  LinearFilter: 1006, LinearMipmapNearestFilter: 1007, LinearMipmapLinearFilter: 1008;
export const UnsignedByteType: 1009, ByteType: 1010, ShortType: 1011, UnsignedShortType: 1012,
  IntType: 1013, UnsignedIntType: 1014, FloatType: 1015, HalfFloatType: 1016;
export const RGBAFormat: 1023, RGBFormat: 1022, AlphaFormat: 1021, RedFormat: 1028,
  RGFormat: 1030, DepthFormat: 1026, DepthStencilFormat: 1027;
export const NoColorSpace: '', SRGBColorSpace: 'srgb', LinearSRGBColorSpace: 'srgb-linear';
export const NoToneMapping: 0, LinearToneMapping: 1, ReinhardToneMapping: 2, CineonToneMapping: 3,
  ACESFilmicToneMapping: 4, AgXToneMapping: 6, NeutralToneMapping: 7;
export const LoopOnce: 2200, LoopRepeat: 2201, LoopPingPong: 2202;
export const StaticDrawUsage: 35044, DynamicDrawUsage: 35048, StreamDrawUsage: 35040;

export const MathUtils: Readonly<{
  DEG2RAD: number; RAD2DEG: number; generateUUID(): string; clamp(v: number, min: number, max: number): number;
  lerp(a: number, b: number, t: number): number; degToRad(v: number): number; radToDeg(v: number): number;
  smoothstep(x: number, min: number, max: number): number;
}>;
export class Vector2 {
  constructor(x?: number, y?: number); x: number; y: number; readonly isVector2: true;
  set(x: number, y: number): this; copy(v: Vector2): this; clone(): Vector2; add(v: Vector2): this;
  sub(v: Vector2): this; multiplyScalar(s: number): this; length(): number; normalize(): this;
  dot(v: Vector2): number; distanceTo(v: Vector2): number; toArray(a?: number[], o?: number): number[];
}
export class Vector3 {
  constructor(x?: number, y?: number, z?: number); x: number; y: number; z: number; readonly isVector3: true;
  set(x: number, y: number, z: number): this; setScalar(s: number): this; copy(v: Vector3): this; clone(): Vector3;
  add(v: Vector3): this; sub(v: Vector3): this; multiplyScalar(s: number): this; dot(v: Vector3): number;
  cross(v: Vector3): this; length(): number; normalize(): this; distanceTo(v: Vector3): number;
  applyMatrix4(m: Matrix4): this; applyQuaternion(q: Quaternion): this; fromArray(a: ArrayLike<number>, o?: number): this;
  toArray(a?: number[], o?: number): number[]; equals(v: Vector3): boolean;
}
export class Vector4 {
  constructor(x?: number, y?: number, z?: number, w?: number); x: number; y: number; z: number; w: number;
  set(x: number, y: number, z: number, w: number): this; copy(v: Vector4): this; clone(): Vector4;
  multiplyScalar(s: number): this; normalize(): this; toArray(a?: number[], o?: number): number[];
}
export class Quaternion {
  constructor(x?: number, y?: number, z?: number, w?: number); x: number; y: number; z: number; w: number;
  set(x: number, y: number, z: number, w: number): this; copy(q: Quaternion): this; clone(): Quaternion;
  identity(): this; normalize(): this; multiply(q: Quaternion): this; premultiply(q: Quaternion): this;
  setFromAxisAngle(axis: Vector3, angle: number): this; setFromEuler(e: Euler): this;
  setFromRotationMatrix(m: Matrix4): this; slerp(q: Quaternion, t: number): this; angleTo(q: Quaternion): number;
  toArray(a?: number[], o?: number): number[];
}
export class Euler {
  constructor(x?: number, y?: number, z?: number, order?: string); x: number; y: number; z: number; order: string;
  set(x: number, y: number, z: number, order?: string): this; copy(e: Euler): this;
  setFromQuaternion(q: Quaternion, order?: string): this; setFromRotationMatrix(m: Matrix4, order?: string): this;
  toArray(): (number | string)[];
}
export class Matrix3 {
  constructor(...values: number[]); elements: number[]; readonly isMatrix3: true;
  identity(): this; copy(m: Matrix3): this; clone(): Matrix3; transpose(): this;
}
export class Matrix4 {
  constructor(...values: number[]); elements: number[]; readonly isMatrix4: true;
  identity(): this; copy(m: Matrix4): this; clone(): Matrix4; multiply(m: Matrix4): this; premultiply(m: Matrix4): this;
  compose(p: Vector3, q: Quaternion, s: Vector3): this; decompose(p: Vector3, q: Quaternion, s: Vector3): Quaternion;
  makePerspective(fov: number, aspect: number, near: number, far: number): this;
  makeOrthographic(l: number, r: number, t: number, b: number, n: number, f: number): this;
  lookAt(eye: Vector3, target: Vector3, up: Vector3): this; determinant(): number; invert(): this;
  transpose(): this; setPosition(p: Vector3): this; fromArray(a: ArrayLike<number>, o?: number): this;
  toArray(a?: number[], o?: number): number[];
}
export class Color {
  constructor(r?: number | string, g?: number, b?: number); r: number; g: number; b: number;
  set(r: number | string, g?: number, b?: number): this; setHex(hex: number): this;
  setRGB(r: number, g: number, b: number): this; copy(c: Color): this; clone(): Color; lerp(c: Color, t: number): Color;
  toArray(a?: number[], o?: number): number[];
}
export class Box2 { min: Vector2; max: Vector2; makeEmpty(): this; expandByPoint(p: Vector2): this; containsPoint(p: Vector2): boolean; }
export class Box3 {
  min: Vector3; max: Vector3; makeEmpty(): this; setFromPoints(points: Vector3[]): this; expandByPoint(p: Vector3): this;
  union(b: Box3): this; applyMatrix4(m: Matrix4): this; getCenter(v?: Vector3): Vector3; getSize(v?: Vector3): Vector3;
  containsPoint(p: Vector3): boolean;
}
export class Sphere { center: Vector3; radius: number; set(c: Vector3, r: number): this; containsPoint(p: Vector3): boolean; applyMatrix4(m: Matrix4): this; clone(): Sphere; }
export class Plane { normal: Vector3; constant: number; setComponents(x: number, y: number, z: number, c: number): this; distanceToPoint(p: Vector3): number; clone(): Plane; }
export class Ray { origin: Vector3; direction: Vector3; at(t: number, v?: Vector3): Vector3; copy(r: Ray): this; }
export class Frustum { planes: Plane[]; setFromProjectionMatrix(m: Matrix4): this; intersectsSphere(s: Sphere): boolean; intersectsBox(b: Box3): boolean; }
export class Spherical { radius: number; phi: number; theta: number; set(r: number, p: number, t: number): this; setFromVector3(v: Vector3): this; }
export class Cylindrical { radius: number; theta: number; y: number; set(r: number, t: number, y: number): this; setFromVector3(v: Vector3): this; }

export interface EventLike { type: string; target?: unknown }
export class EventDispatcher {
  addEventListener(type: string, listener: (event: EventLike) => void): void;
  hasEventListener(type: string, listener: (event: EventLike) => void): boolean;
  removeEventListener(type: string, listener: (event: EventLike) => void): void;
  dispatchEvent(event: EventLike): void;
}
export class Layers { mask: number; set(channel: number): this; enable(channel: number): this; toggle(channel: number): this; disable(channel: number): this; test(layers: Layers): boolean; }
export class Object3D extends EventDispatcher {
  isObject3D: true; type: string; id: number; uuid: string; name: string; parent: Object3D | null; children: Object3D[];
  position: Vector3; rotation: Euler; quaternion: Quaternion; scale: Vector3; up: Vector3;
  matrix: Matrix4; matrixWorld: Matrix4; matrixAutoUpdate: boolean; visible: boolean; renderOrder: number;
  castShadow: boolean; receiveShadow: boolean; frustumCulled: boolean; layers: Layers; userData: Record<string, unknown>;
  add(...objects: Object3D[]): this; remove(...objects: Object3D[]): this; clear(): this; removeFromParent(): this;
  traverse(callback: (object: Object3D) => void): void; traverseVisible(callback: (object: Object3D) => void): void;
  updateMatrix(): void; updateMatrixWorld(force?: boolean): void; updateWorldMatrix(parents: boolean, children: boolean): void;
  getWorldPosition(target?: Vector3): Vector3; getWorldQuaternion(target?: Quaternion): Quaternion; getWorldScale(target?: Vector3): Vector3;
  getWorldDirection(target?: Vector3): Vector3; lookAt(target: Vector3): this; lookAt(x: number, y: number, z: number): this;
  localToWorld(v: Vector3): Vector3; worldToLocal(v: Vector3): Vector3; getObjectByName(name: string): Object3D | undefined;
}
export class Scene extends Object3D { readonly isScene: true; background: unknown; environment: unknown; fog: unknown; }
export class Group extends Object3D { readonly isGroup: true; }
export class BufferAttribute {
  constructor(array: NumberArray, itemSize: number, normalized?: boolean); array: NumberArray; itemSize: number; count: number;
  normalized: boolean; usage: number; version: number; needsUpdate: boolean; gpuBuffer?: StorageBuffer; byteOffset?: number; byteStride?: number;
  getX(i: number): number; getY(i: number): number; getZ(i: number): number; getW(i: number): number;
  setX(i: number, v: number): this; setY(i: number, v: number): this; setZ(i: number, v: number): this;
  setXYZ(i: number, x: number, y: number, z: number): this; clone(): BufferAttribute; setUsage(usage: number): this;
}
export class Float32BufferAttribute extends BufferAttribute { constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
export class Uint16BufferAttribute extends BufferAttribute { constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
export class Uint32BufferAttribute extends BufferAttribute { constructor(array: NumberArray, itemSize: number, normalized?: boolean); }
export class InterleavedBuffer { array: NumberArray; stride: number; count: number; needsUpdate: boolean; setUsage(usage: number): this; }
export class InterleavedBufferAttribute { data: InterleavedBuffer; itemSize: number; offset: number; count: number; getX(i: number): number; }
export class InstancedBufferAttribute extends BufferAttribute { constructor(array: NumberArray, itemSize: number, normalized?: boolean, meshPerAttribute?: number); meshPerAttribute: number; }
export class InstancedInterleavedBuffer extends InterleavedBuffer { constructor(array: NumberArray, stride: number, meshPerAttribute?: number); }
export class BufferGeometry extends EventDispatcher {
  readonly isBufferGeometry: true; attributes: Record<string, BufferAttribute>; index: BufferAttribute | null; groups: { start: number; count: number; materialIndex: number }[];
  boundingBox: Box3 | null; boundingSphere: Sphere | null; drawRange: { start: number; count: number };
  setAttribute(name: string, attribute: BufferAttribute): this; getAttribute(name: string): BufferAttribute | undefined;
  setIndex(index: BufferAttribute | number[] | number | null): this; setDrawRange(start: number, count: number): this;
  computeBoundingBox(): void; computeBoundingSphere(): void; computeVertexNormals(): this; translate(x: number, y: number, z: number): this;
  scale(x: number, y: number, z: number): this; clone(): BufferGeometry; dispose(): void;
}
export class InstancedBufferGeometry extends BufferGeometry { instanceCount: number; setInstanceCount(count: number): this; }
export class PlaneGeometry extends BufferGeometry { constructor(width?: number, height?: number, widthSegments?: number, heightSegments?: number); }
export class BoxGeometry extends BufferGeometry { constructor(width?: number, height?: number, depth?: number, widthSegments?: number, heightSegments?: number, depthSegments?: number); }
export class SphereGeometry extends BufferGeometry { constructor(radius?: number, widthSegments?: number, heightSegments?: number, phiStart?: number, phiLength?: number, thetaStart?: number, thetaLength?: number); }
export class CylinderGeometry extends BufferGeometry { constructor(radiusTop?: number, radiusBottom?: number, height?: number, radialSegments?: number, heightSegments?: number, openEnded?: boolean); }
export class ConeGeometry extends CylinderGeometry { constructor(radius?: number, height?: number, radialSegments?: number, heightSegments?: number, openEnded?: boolean); }
export class TorusGeometry extends BufferGeometry { constructor(radius?: number, tube?: number, radialSegments?: number, tubularSegments?: number); }

export class Source { constructor(data?: unknown); data: unknown; needsUpdate: boolean }
export class Texture extends EventDispatcher {
  constructor(image?: unknown); isTexture: true; image: unknown; width?: number; height?: number; name: string;
  wrapS: number; wrapT: number; minFilter: number; magFilter: number; format: number; type: number; colorSpace: string;
  flipY: boolean; generateMipmaps: boolean; needsUpdate: boolean; userData: Record<string, unknown>; gpuResource?: TextureResource;
  dispose(): void; clone(): Texture; copy(source: Texture): this;
}
export class HardwareVideoTexture extends Texture {
  readonly isHardwareVideoTexture: true; readonly device: NativeGpuDevice;
  readonly assetUri: string; fps: number; loop: boolean; playing: boolean;
  currentFrame: number; currentTime: number; frameCount: number;
  gpuResource: TextureResource | undefined; readonly handle: Handle;
  constructor(device: NativeGpuDevice, assetUri: string, options?: Record<string, unknown>);
  constructor(assetUri: string, options: Record<string, unknown> & { device: NativeGpuDevice });
  play(): this; pause(): this; seek(frameOrTimeSec: number | string,
    options?: { unit?: 'frames' | 'seconds'; frame?: number; timeSec?: number }): this;
  stepFrame(frameIndex: number): this; update(deltaSeconds?: number,
    encoder?: { stepVideoTexture?: (texture: HardwareVideoTexture, options: Record<string, unknown>) => unknown }): boolean;
  dispose(): void;
}
export class DataTexture extends Texture { constructor(data: ArrayBufferView, width: number, height: number, format?: number, type?: number); width: number; height: number; }
export class CompressedTexture extends Texture { constructor(mipmaps: unknown[], width: number, height: number, format: number, type?: number); mipmaps: unknown[]; }
export class CubeTexture extends Texture { constructor(images?: unknown[]); isCubeTexture: true; images: unknown[]; }
export class DepthTexture extends Texture { constructor(width: number, height: number, type?: number); isDepthTexture: true; }
export class RenderTarget extends EventDispatcher { constructor(width?: number, height?: number); width: number; height: number; texture: Texture; depthBuffer: boolean; stencilBuffer: boolean; setSize(w: number, h: number): void; dispose(): void; }
export class Material extends EventDispatcher {
  constructor(parameters?: Record<string, unknown>); readonly isMaterial: true; type: string; name: string; visible: boolean;
  transparent: boolean; opacity: number; depthTest: boolean; depthWrite: boolean; side: number; blending: number; vertexColors: boolean;
  needsUpdate: boolean; userData: Record<string, unknown>; setValues(values: Record<string, unknown>): this; dispose(): void;
}
export class MeshBasicMaterial extends Material { readonly isMeshBasicMaterial: true; color: Color; map: Texture | null; wireframe: boolean; }
export class MeshStandardMaterial extends Material {
  readonly isMeshStandardMaterial: true; color: Color; roughness: number; metalness: number; map: Texture | null; normalMap: Texture | null;
  roughnessMap: Texture | null; metalnessMap: Texture | null; emissiveMap: Texture | null; emissive: Color;
}
export class MeshPhysicalMaterial extends MeshStandardMaterial { readonly isMeshPhysicalMaterial: true; clearcoat: number; clearcoatRoughness: number; transmission: number; ior: number; }
export class LineBasicMaterial extends Material { color: Color; linewidth: number; }
export class PointsMaterial extends Material { color: Color; size: number; sizeAttenuation: boolean; }

export class Camera extends Object3D {
  readonly isCamera: true; projectionMatrix: Matrix4; projectionMatrixInverse: Matrix4; matrixWorldInverse: Matrix4;
}
export class PerspectiveCamera extends Camera { constructor(fov?: number, aspect?: number, near?: number, far?: number); fov: number; aspect: number; near: number; far: number; zoom: number; updateProjectionMatrix(): this; }
export class OrthographicCamera extends Camera { constructor(left?: number, right?: number, top?: number, bottom?: number, near?: number, far?: number); zoom: number; updateProjectionMatrix(): this; }
export class ArrayCamera extends PerspectiveCamera { readonly isArrayCamera: true; cameras: Camera[]; }
export class Light extends Object3D { readonly isLight: true; color: Color; intensity: number; }
export class AmbientLight extends Light { readonly isAmbientLight: true; }
export class HemisphereLight extends Light { readonly isHemisphereLight: true; groundColor: Color; }
export class DirectionalLight extends Light { readonly isDirectionalLight: true; target: Object3D; }
export class PointLight extends Light { readonly isPointLight: true; distance: number; decay: number; }
export class SpotLight extends Light { readonly isSpotLight: true; target: Object3D; distance: number; angle: number; penumbra: number; decay: number; }
export class Mesh extends Object3D {
  constructor(geometry?: BufferGeometry, material?: Material); readonly isMesh: true; geometry: BufferGeometry; material: Material | Material[];
}
export class InstancedMesh extends Mesh {
  constructor(geometry: BufferGeometry, material: Material, count: number); readonly isInstancedMesh: true; count: number;
  instanceMatrix: { array: Float32Array; count: number; needsUpdate: boolean }; instanceColor: { array: Float32Array; needsUpdate: boolean } | null;
  setMatrixAt(index: number, matrix: Matrix4): this; getMatrixAt(index: number, matrix: Matrix4): Matrix4; setColorAt(index: number, color: Color): void;
}
export class Bone extends Object3D { readonly isBone: true; }
export class Skeleton { bones: Bone[]; boneInverses: Matrix4[]; boneMatrices: Float32Array; update(): void; clone(): Skeleton; dispose(): void; }
export class SkinnedMesh extends Mesh { readonly isSkinnedMesh: true; skeleton: Skeleton; bindMode: string; bind(skeleton: Skeleton, matrix?: Matrix4): void; }
export class LOD extends Object3D { addLevel(object: Object3D, distance?: number): this; getObjectForDistance(distance: number): Object3D | undefined; update(camera: Camera): void; }
export class Line extends Mesh { readonly isLine: true; }
export class LineSegments extends Line { readonly isLineSegments: true; }
export class Points extends Mesh { readonly isPoints: true; }
export class Sprite extends Mesh { readonly isSprite: true; center: Vector2; }
export class Clock { elapsedTime: number; running: boolean; start(): void; stop(): void; getDelta(): number; getElapsedTime(): number; }

export class KeyframeTrack { constructor(name: string, times: ArrayLike<number>, values: ArrayLike<number>, interpolation?: number); name: string; times: Float32Array; values: ArrayLike<number>; getValueAt(time: number): number[]; clone(): this; }
export class NumberKeyframeTrack extends KeyframeTrack {}
export class VectorKeyframeTrack extends KeyframeTrack {}
export class Vector2KeyframeTrack extends KeyframeTrack {}
export class Vector3KeyframeTrack extends KeyframeTrack {}
export class Vector4KeyframeTrack extends KeyframeTrack {}
export class QuaternionKeyframeTrack extends KeyframeTrack {}
export class BooleanKeyframeTrack extends KeyframeTrack {}
export class StringKeyframeTrack extends KeyframeTrack {}
export class AnimationClip { constructor(name?: string, duration?: number, tracks?: KeyframeTrack[]); name: string; duration: number; tracks: KeyframeTrack[]; resetDuration(): this; clone(): AnimationClip; }
export class AnimationAction { enabled: boolean; paused: boolean; time: number; loop: number; weight: number; timeScale: number; play(): this; stop(): this; reset(): this; pause(): this; setEffectiveWeight(weight: number): this; setEffectiveTimeScale(scale: number): this; }
export class AnimationMixer extends EventDispatcher { constructor(root: Object3D); time: number; clipAction(clip: AnimationClip, root?: Object3D, blendMode?: number): AnimationAction; update(deltaSeconds: number): this; stopAllAction(): this; }
export class LoadingManager { onLoad?: () => void; onError?: (url: string) => void; resolveURL(url: string): string; }
export const DefaultLoadingManager: LoadingManager;
export const Cache: { enabled: boolean; files: Map<string, unknown>; add(key: string, file: unknown): void; get(key: string): unknown; remove(key: string): void; clear(): void };
export class Loader { manager: LoadingManager; path: string; loadAsync(url: string, onProgress?: (event: ProgressEvent) => void): Promise<unknown>; setPath(path: string): this; setCrossOrigin(value: string): this; }
export class FileLoader extends Loader { load(url: string, onLoad?: (data: ArrayBuffer) => void, onProgress?: (event: ProgressEvent) => void, onError?: (error: unknown) => void): void; }
export class ImageBitmapLoader extends Loader { setOptions(options: ImageBitmapOptions): this; }
export class TextureLoader extends Loader { load(url: string, onLoad?: (texture: Texture) => void, onProgress?: (event: ProgressEvent) => void, onError?: (error: unknown) => void): Texture; }
export const LoaderUtils: Readonly<{ decodeText(array: ArrayBuffer | ArrayBufferView): string; extractUrlBase(url: string): string; resolveURL(url: string, path: string): string }>;

export interface StorageBufferOptions { device?: NativeGpuDevice; stride?: number; itemSize?: number; count?: number; usage?: number; bindless?: boolean; label?: string }
export class StorageBuffer {
  constructor(dataOrByteLength: number | ArrayBuffer | ArrayBufferView | number[], options?: StorageBufferOptions);
  readonly isStorageBuffer: true; readonly buffer: BufferResource | null; readonly byteLength: number; stride: number; itemSize: number; count: number;
  readonly srvIndex: number; readonly uavIndex: number; ensure(device?: NativeGpuDevice): BufferResource; write(data: ArrayBuffer | ArrayBufferView | number[], offsetBytes?: number): boolean;
  readbackAsync(offsetBytes?: number, sizeBytes?: number): Promise<Uint8Array>; asBufferAttribute(itemSize?: number, byteOffset?: number, byteStride?: number): BufferAttribute; dispose(): boolean;
}
export interface HLSLMaterialOptions extends Record<string, unknown> {
  vertexSource?: string; fragmentSource?: string; pixelSource?: string; hlslSource?: string;
  vertexEntry?: string; fragmentEntry?: string; pixelEntry?: string;
  uniforms?: Record<string, unknown>; defines?: Record<string, string | number | boolean>; cbufferName?: string;
}
export class HLSLMaterial extends Material {
  constructor(options?: HLSLMaterialOptions); readonly isHLSLMaterial: true; vertexSource: string; fragmentSource: string; pixelSource: string;
  uniforms: Record<string, unknown>; defines: Record<string, string | number | boolean>; vertexEntry: string; fragmentEntry: string; pixelEntry: string;
  compile(device: NativeGpuDevice, cache?: GpuResourceCache | null): Promise<{ pipeline: PipelineResource; uniformBuffer: BufferResource | null; uniformBytes: Uint8Array; vertexReflection: ShaderReflection | null; fragmentReflection: ShaderReflection | null }>;
  setUniform(name: string, value: unknown): this; getUniform(name: string): unknown;
}
export interface ComputePassOptions { name?: string; hlslSource: string; entryPoint?: string; uniforms?: Record<string, unknown>; pushConstants?: ArrayLike<number>; workgroups?: ArrayLike<number> | number; asyncCompute?: boolean; bindless?: boolean; defines?: Record<string, string | number | boolean> }
export class ComputePass {
  constructor(options: ComputePassOptions); readonly isComputePass: true; name: string; workgroups: number[]; asyncCompute: boolean;
  compile(device: NativeGpuDevice, cache?: GpuResourceCache | null): Promise<unknown>; record(encoder: BinaryCommandEncoder | CommandEncoderLike, overrides?: Record<string, unknown>): unknown;
  dispatch(rendererOrEncoder: NativeRenderer | BinaryCommandEncoder | CommandEncoderLike, workgroups?: ArrayLike<number>, overrides?: Record<string, unknown>): boolean; dispose(): void;
}
export interface CommandEncoderLike { dispatchCompute(desc: Record<string, unknown>): unknown; dispatchAsyncCompute(desc: Record<string, unknown>): unknown }
export type RenderPassCallback = (encoder: BinaryCommandEncoder | CommandEncoderLike, context: RenderGraphContext) => void;
export interface RenderGraphPass {
  id?: string; name?: string; pass?: { record?: RenderPassCallback; execute?: RenderPassCallback; isComputePass?: boolean; asyncCompute?: boolean };
  callback?: RenderPassCallback; inputs?: unknown[]; outputs?: unknown[]; dependencies?: unknown[]; enabled?: boolean; asyncCompute?: boolean; kind?: string;
  vrs?: { image?: TextureResource; baseRate?: string; combiner?: string | number };
}
export interface RenderGraphContext { device: NativeGpuDevice; graph: RenderGraph; passId: string; resources: Map<string, { resource: TextureResource }>; [key: string]: unknown }
export interface RenderGraphPassInspection {
  readonly id: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly executed: boolean;
  readonly skippedReason: string | null;
  readonly degradedReason: string | null;
  readonly kind: string;
  readonly asyncCompute: boolean;
  readonly fenceValue: number | null;
  readonly inputs: readonly unknown[];
  readonly outputs: readonly unknown[];
  readonly dependencies: readonly string[];
  readonly gpuTimeMs: number | null;
  readonly timing: unknown;
}
export interface RenderGraphTransientInspection {
  readonly key: string;
  readonly handle: number;
  readonly width: number;
  readonly height: number;
  readonly format: string;
  readonly firstPass: string | null;
  readonly lastPass: string | null;
}
export interface RenderGraphInspection {
  readonly name: string; readonly frame: number; readonly timings: unknown;
  readonly passes: readonly RenderGraphPassInspection[];
  readonly lastRecorded: readonly { id: string; name: string; kind: string; asyncCompute: boolean }[];
  readonly transients: readonly RenderGraphTransientInspection[];
}
export interface RenderGraphDiagnosticSnapshot {
  readonly schemaVersion: '2.0.0';
  readonly frame: number;
  readonly renderSize: readonly [number, number];
  readonly displaySize: readonly [number, number];
  readonly renderScale: number;
  readonly gBufferActive: boolean;
  readonly vrs: {
    readonly enabled: boolean;
    readonly baseRate: string | null;
    readonly combiner: string | null;
    readonly tileSize: number;
  };
  readonly descriptors: {
    readonly activeResourceCount: number;
    readonly maxSrvDescriptors: number;
    readonly maxUavDescriptors: number;
    readonly cachedTextures: number;
    readonly cachedGeometries: number;
  };
  readonly memory: Readonly<Record<string, number | null>>;
  readonly vendor: {
    readonly dlssSrEvaluated: boolean;
    readonly dlssRrEvaluated: boolean;
    readonly fsr3Evaluated: boolean;
    readonly reflexMode: number;
  };
  readonly passes: readonly RenderGraphPassInspection[];
  readonly transients: readonly RenderGraphTransientInspection[];
  readonly lastError: Readonly<Record<string, unknown>>;
}
export class RenderGraph {
  constructor(device: NativeGpuDevice, options?: { name?: string }); device: NativeGpuDevice; frame: number;
  addPass(pass: RenderGraphPass | RenderPassCallback): string; insertPassBefore(reference: string | RenderGraphPass, pass: RenderGraphPass | RenderPassCallback): string;
  removePass(reference: string | RenderGraphPass): RenderGraphPass; setPassEnabled(reference: string | RenderGraphPass, enabled: boolean): this;
  setShadingRate(reference: string | RenderGraphPass, options: { image: TextureResource; baseRate?: string; combiner?: string | number }): this;
  clearShadingRate(reference: string | RenderGraphPass): this;
  setPassDependencies(reference: string | RenderGraphPass, dependencies: unknown[]): this; clearPasses(): this;
  record(encoder: BinaryCommandEncoder | CommandEncoderLike, context?: Record<string, unknown>): typeof encoder; inspect(): RenderGraphInspection; dispose(): void;
}
export class GpuResourceCache {
  constructor(device: NativeGpuDevice); device: NativeGpuDevice; info: { geometries: number; textures: number; buffers: number; pipelines: number };
  getGeometry(owner: BufferGeometry | Mesh): unknown; ensureTexture(texture: Texture): TextureResource; getDescriptorIndex(resource: BufferResource | TextureResource, view?: 'srv' | 'uav'): number;
  getPipeline(key: string): PipelineResource | null; setPipeline(key: string, pipeline: PipelineResource): PipelineResource; releaseGeometry(owner: BufferGeometry | Mesh): void; releaseTexture(texture: Texture): void; dispose(): void;
}
export class BuiltinPipelines { constructor(device: NativeGpuDevice, cache: GpuResourceCache); compile(): Promise<unknown>; ready(): unknown; pack(values: Record<string, unknown>, reflection?: ShaderReflection): Uint8Array; dispose(): void }
export interface NativeRendererOptions {
  canvas?: HTMLCanvasElement | OffscreenCanvas | null; device?: NativeGpuDevice; width?: number; height?: number; pixelRatio?: number;
  clearColor?: number | string | Color; clearAlpha?: number; compositeMode?: 'replace' | 'alpha' | 'additive' | 'multiply';
}
export class NativeRenderer {
  constructor(options?: NativeRendererOptions); readonly device: NativeGpuDevice; readonly backend: 'd3d12' | 'vulkan' | 'metal' | 'unsupported';
  readonly isNative: boolean; readonly domElement: HTMLCanvasElement | OffscreenCanvas | null; readonly renderGraph: RenderGraph;
  readonly accelerationStructures: AccelerationStructureManager;
  readonly gBufferPipeline: unknown; gBuffer: unknown; gBufferEnabled: boolean;
  readonly info: { render: { frame: number; calls: number; triangles: number }; memory: { geometries: number; textures: number; buffers: number } };
  width: number; height: number; pixelRatio: number;
  renderScale: number;
  ready(scene?: Scene): Promise<boolean>; setSize(width: number, height: number, updateStyle?: boolean): this; setPixelRatio(pixelRatio: number): this;
  setRenderScale(scale: number): this;
  setShadingRate(options: { image: TextureResource; baseRate?: string; combiner?: string | number }): this;
  clearShadingRate(): this;
  setViewport(x: number, y: number, width: number, height: number): this; setScissor(x: number, y: number, width: number, height: number): this;
  setClearColor(color: number | string | Color, alpha?: number): this; render(scene: Scene, camera: Camera, deltaSeconds?: number): boolean;
  getRecordTarget(): TextureResource | null;
  inspectRenderGraph(): RenderGraphDiagnosticSnapshot;
  setJitter(x?: number, y?: number): this; clearJitter(): this;
  updateRayTracingScene(scene: Scene, options?: { encoder?: BinaryCommandEncoder }): AccelerationSceneRecord | null;
  setAnimationLoop(callback: ((time: number, frame: unknown) => void) | null): void; dispose(): void;
}

export interface MeshletAssetOptions {
  maxVertices?: number;
  maxTriangles?: number;
  allowUpdate?: boolean;
}
export interface PackedMeshletBuffers {
  vertexData?: Float32Array;
  vertexIndices?: Uint32Array;
  triangles?: Uint32Array;
  triangleIndices?: Uint32Array;
  meshlets?: Uint8Array;
  gpuBuffers?: Partial<Record<'vertexData' | 'vertexIndices' | 'triangles' | 'triangleIndices' | 'meshlets', BufferResource>>;
  vertexCount?: number;
  triangleCount?: number;
  meshletCount?: number;
}
export class MeshletAsset {
  private constructor();
  readonly isMeshletAsset: true;
  vertexCount: number;
  triangleCount: number;
  meshletCount: number;
  vertexData: Float32Array | null;
  vertexIndices: Uint32Array | null;
  triangles: Uint32Array | null;
  triangleIndices: Uint32Array | null;
  meshlets: Uint8Array | null;
  gpuBuffers: Partial<Record<'vertexData' | 'vertexIndices' | 'triangles' | 'triangleIndices' | 'meshlets', BufferResource>>;
  srvIndices: Partial<Record<'vertexData' | 'vertexIndices' | 'triangles' | 'triangleIndices' | 'meshlets', number>>;
  static fromGeometry(geometry: BufferGeometry, options?: MeshletAssetOptions): MeshletAsset;
  static fromPacked(packed: PackedMeshletBuffers): MeshletAsset;
  upload(device: NativeGpuDevice): this;
  dispose(): void;
}
export class MeshletMesh extends Object3D {
  constructor(asset: MeshletAsset, material?: MeshBasicMaterial | MeshStandardMaterial | HLSLMaterial, options?: {
    frustumCulled?: boolean; coneCulling?: boolean; statistics?: boolean;
    indirectArgsBuffer?: BufferResource | null; indirectCountBuffer?: BufferResource | null;
    indirectMaxCommandCount?: number;
  });
  readonly isMeshletMesh: true;
  asset: MeshletAsset;
  material: MeshBasicMaterial | MeshStandardMaterial | HLSLMaterial;
  frustumCulled: boolean;
  coneCulling: boolean;
  indirectArgsBuffer: BufferResource | null;
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<this>;
  readStatisticsAsync(device?: NativeGpuDevice): Promise<{ surviving: number; total: number }>;
  resetStatistics(device?: NativeGpuDevice): this;
  castRay(origin: Vector3, direction: Vector3, near?: number, far?: number): {
    distance: number; point: Vector3; faceIndex: number; barycentrics: number[];
  } | null;
  dispose(): void;
}
export interface AccelerationSceneRecord {
  tlas: TlasResource | null;
  srvIndex: number;
  mapping: Map<number, { object: Mesh | MeshletMesh; instanceIndex: number; blas: BufferResource }>;
}
export class AccelerationStructureManager {
  constructor(device: NativeGpuDevice, cache: GpuResourceCache);
  readonly stats: {
    createBLAS: number; updateBLAS: number; createTLAS: number; updateTLAS: number;
    blasResources: number; tlasResources: number;
  };
  ensure(scene: Scene, options?: BinaryCommandEncoder | { encoder?: BinaryCommandEncoder }): AccelerationSceneRecord | null;
  resolveInstance(scene: Scene, instanceId: number): { object: Mesh | MeshletMesh; instanceIndex: number } | null;
  get(scene: Scene): AccelerationSceneRecord | null;
  dispose(): void;
}
export interface RayTracingPassOptions {
  id?: string; name?: string; mode?: 'rtpso' | 'rayquery'; asyncCompute?: boolean;
  width?: number; height?: number; hlslSource?: string; rayGenEntry?: string;
  missEntry?: string; closestHitEntry?: string; entryPoint?: string;
  output?: Texture | StorageBuffer | TextureResource | BufferResource | null; constants?: number[] | null;
}
export class RayTracingPass {
  constructor(options?: RayTracingPassOptions);
  readonly isRayTracingPass: true;
  readonly id: string;
  readonly name: string;
  readonly mode: 'rtpso' | 'rayquery';
  readonly asyncCompute: boolean;
  readonly width: number;
  readonly height: number;
  output: Texture | TextureResource | null;
  compile(device: NativeGpuDevice, renderer?: NativeRenderer | GpuResourceCache): Promise<unknown>;
  record(encoder: BinaryCommandEncoder | CommandEncoderLike, context: Record<string, unknown>): this;
  dispose(): void;
}
export class RayTracingBlitPass {
  constructor(tracingPass: RayTracingPass, frameTarget: TextureResource, options?: {
    id?: string; name?: string; targetWidth?: number; targetHeight?: number; margin?: number;
  });
  readonly isRayTracingBlitPass: true;
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly margin: number;
  compile(device: NativeGpuDevice): Promise<unknown>;
  record(encoder: BinaryCommandEncoder | CommandEncoderLike, context?: Record<string, unknown>): this;
  dispose(): void;
}
export interface GpuRayHit {
  distance: number;
  point: Vector3;
  object: Mesh | MeshletMesh;
  instanceId: number;
  faceIndex: number;
  barycentrics: number[];
  rayIndex: number;
}
export class GpuRaycaster {
  constructor();
  readonly isGpuRaycaster: true;
  origin: Vector3;
  direction: Vector3;
  near: number;
  far: number;
  layers: { mask: number };
  mask: number;
  lastGpuHits: Array<{
    hit: number; instanceId: number; primitiveIndex: number; distance: number;
    barycentrics: [number, number];
  }>;
  set(origin: Vector3, direction: Vector3): this;
  setFromCamera(ndc: { x: number; y: number }, camera: Camera): this;
  intersectSceneAsync(renderer: NativeRenderer, scene: Scene): Promise<GpuRayHit | null>;
  intersectRaysAsync(renderer: NativeRenderer, scene: Scene, rays: {
    origin: Vector3; direction: Vector3; near?: number; far?: number;
  }[]): Promise<GpuRayHit[]>;
  dispose(): void;
}
