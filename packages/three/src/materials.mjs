import { EventDispatcher } from './events.mjs';
import {
  AddEquation, AlwaysStencilFunc, BackSide, ClampToEdgeWrapping, FrontSide,
  KeepStencilOp, LinearFilter, LinearMipmapLinearFilter, NoBlending,
  NoColorSpace, NoToneMapping, NormalBlending, OneFactor, OneMinusSrcAlphaFactor,
  RGBAFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType, ZeroFactor,
} from './constants.mjs';
import { Color, MathUtils, Matrix3, Vector2, Vector3, Vector4 } from './math.mjs';

/** @typedef {{ mapping?: number; wrapS?: number; wrapT?: number; magFilter?: number; minFilter?: number; format?: number; type?: number; anisotropy?: number; colorSpace?: string; generateMipmaps?: boolean; depthBuffer?: boolean; stencilBuffer?: boolean; depthTexture?: Texture | null; samples?: number }} RenderTargetParameters */

/** Shared source data and version for one or more textures. */
export class Source {
    /**
     * Creates a texture source.
     * @param {import('@casimir-gpu/three').TextureDataSource | null} [data=null] - Image, typed array, or other source data.
     */
  constructor(data = null) { this.isSource = true; this.data = data; this.uuid = MathUtils.generateUUID(); this.version = 0; }
    /**
     * Whether the source data changed.
     * @type {boolean}
     */
  get needsUpdate() { return false; }
    /**
     * Marks source data changed.
     * @param {boolean} v - Whether the source changed.
     */
  set needsUpdate(v) { if (v) this.version++; }
}
/** Texture image storage, sampling settings, and UV transform. */
export class Texture extends EventDispatcher {
    /**
     * Creates a texture.
     * @param {import('@casimir-gpu/three').TextureDataSource | null} [image] - Source image or data.
     * @param {number} [mapping] - UV mapping mode.
     * @param {number} [wrapS] - Horizontal wrap mode.
     * @param {number} [wrapT] - Vertical wrap mode.
     * @param {number} [magFilter] - Magnification filter.
     * @param {number} [minFilter] - Minification filter.
     * @param {number} [format] - Pixel format.
     * @param {number} [type] - Component type.
     * @param {number} [anisotropy=1] - Anisotropic filtering level.
     * @param {number} [colorSpace] - Color-space conversion.
     */
  constructor(image = Texture.DEFAULT_IMAGE, mapping, wrapS = ClampToEdgeWrapping, wrapT = ClampToEdgeWrapping,
    magFilter = LinearFilter, minFilter = LinearMipmapLinearFilter, format = RGBAFormat, type = UnsignedByteType,
    anisotropy = 1, colorSpace = NoColorSpace) {
    super(); this.isTexture = true; this.uuid = MathUtils.generateUUID(); this.name = '';
    this.source = image?.isSource ? image : new Source(image); this.mapping = mapping;
    this.wrapS = wrapS; this.wrapT = wrapT; this.magFilter = magFilter; this.minFilter = minFilter;
    this.format = format; this.type = type; this.anisotropy = anisotropy; this.colorSpace = colorSpace;
    this.flipY = true; this.generateMipmaps = true; this.premultiplyAlpha = false; this.unpackAlignment = 4;
    this.matrix = new Matrix3(); this.matrixAutoUpdate = true; this.offset = new Vector2(); this.repeat = new Vector2(1, 1);
    this.center = new Vector2(); this.rotation = 0; this.version = 0; this.userData = {};
  }
    /**
     * Image or data stored by the source.
     * @type {import('@casimir-gpu/three').TextureDataSource | null}
     */
  get image() { return this.source.data; }
  /**
   * Replaces the source image or binary pixel data.
   * @param {import('@casimir-gpu/three').TextureDataSource | null} v - New image or pixel data.
   */
  set image(v) { this.source.data = v; }
  /** Recomputes the texture matrix from offset, repeat, rotation, and center. */
  updateMatrix() { this.matrix.setUvTransform?.(this.offset.x, this.offset.y, this.repeat.x, this.repeat.y, this.rotation, this.center.x, this.center.y); }
    /**
     * Whether the texture data changed.
     * @type {boolean}
     */
  get needsUpdate() { return false; }
    /**
     * Requests a texture resource refresh.
     * @param {boolean} v - Whether the texture changed.
     */
  set needsUpdate(v) { if (v) { this.version++; this.dispatchEvent({ type: 'dispose' }); } }
  /** Signals listeners to release texture resources. */
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
    /**
     * Returns an independent texture copy.
     * @returns {Texture} Texture copy.
     */
  clone() { const t = new this.constructor().copy(this); return t; }
    /**
     * Copies sampling and image settings from another texture.
     * @param {Texture} source - Source texture.
     * @returns {this} This texture.
     */
  copy(source) {
    Object.assign(this, {
      source: source.source, mapping: source.mapping, wrapS: source.wrapS, wrapT: source.wrapT,
      magFilter: source.magFilter, minFilter: source.minFilter, format: source.format, type: source.type,
      anisotropy: source.anisotropy, colorSpace: source.colorSpace, flipY: source.flipY,
      premultiplyAlpha: source.premultiplyAlpha, generateMipmaps: source.generateMipmaps,
    }); this.needsUpdate = true; return this;
  }
}
Texture.DEFAULT_IMAGE = null;
/** Texture backed by explicitly supplied pixel data. */
export class DataTexture extends Texture {
    /**
     * Creates a data texture.
     * @param {ArrayBufferView|Array} data - Pixel data.
     * @param {number} width - Width in pixels.
     * @param {number} height - Height in pixels.
     * @param {number} [format] - Pixel format.
     * @param {number} [type] - Component type.
     */
  constructor(data, width, height, format = RGBAFormat, type = UnsignedByteType) {
    super(data); this.isDataTexture = true; this.width = width; this.height = height;
    this.format = format; this.type = type; this.generateMipmaps = false; this.flipY = false; this.unpackAlignment = 1;
  }
}
/** Texture backed by compressed mip levels. */
export class CompressedTexture extends Texture {
    /**
     * Creates a compressed texture.
     * @param {ConstructorParameters<typeof import('@casimir-gpu/three').CompressedTexture>[0]} mipmaps - Compressed mip levels.
     * @param {number} width - Width in pixels.
     * @param {number} height - Height in pixels.
     * @param {number} format - Compressed pixel format.
     * @param {number} [type] - Component type.
     */
  constructor(mipmaps, width, height, format, type = UnsignedByteType) {
    super(mipmaps?.[0]?.data ?? null); this.isCompressedTexture = true; this.image = { width, height };
    this.mipmaps = mipmaps; this.width = width; this.height = height; this.format = format; this.type = type;
    this.generateMipmaps = false; this.flipY = false;
  }
}
/** Texture containing six cube-map faces. */
export class CubeTexture extends Texture {
    /**
     * Creates a cube texture.
     * @param {ConstructorParameters<typeof import('@casimir-gpu/three').CubeTexture>[0]} [images] - Face images.
     * @param {number} [mapping] - UV mapping mode.
     * @param {number} [wrapS] - Horizontal wrap mode.
     * @param {number} [wrapT] - Vertical wrap mode.
     * @param {number} [magFilter] - Magnification filter.
     * @param {number} [minFilter] - Minification filter.
     * @param {number} [format] - Pixel format.
     * @param {number} [type] - Component type.
     * @param {number} [anisotropy=1] - Anisotropic filtering level.
     * @param {number} [colorSpace] - Color-space conversion.
     */
  constructor(images = [], mapping, wrapS = ClampToEdgeWrapping, wrapT = ClampToEdgeWrapping, magFilter = LinearFilter, minFilter = LinearMipmapLinearFilter, format = RGBAFormat, type = UnsignedByteType, anisotropy = 1, colorSpace = NoColorSpace) {
    super(images, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy, colorSpace);
    this.isCubeTexture = true; this.images = images;
  }
    /**
     * Six cube-map face images.
     * @type {Array<import('@casimir-gpu/three').TextureDataSource>}
     */
  get image() { return this.images; }
  /**
   * Replaces the ordered list of six cube-map face images.
   * @param {Array<import('@casimir-gpu/three').TextureDataSource>} v - Face images in cube-map face order.
   */
  set image(v) { this.images = v; }
}
/** Depth texture used as a render target attachment. */
export class DepthTexture extends Texture {
    /**
     * Creates a depth texture.
     * @param {number} width - Width in pixels.
     * @param {number} height - Height in pixels.
     * @param {number} type - Depth component type.
     * @param {number} mapping - UV mapping mode.
     * @param {number} wrapS - Horizontal wrap mode.
     * @param {number} wrapT - Vertical wrap mode.
     * @param {number} [magFilter] - Magnification filter.
     * @param {number} [minFilter] - Minification filter.
     */
  constructor(width, height, type, mapping, wrapS, wrapT, magFilter = LinearFilter, minFilter = LinearFilter) {
    super(null, mapping, wrapS, wrapT, magFilter, minFilter);
    this.isDepthTexture = true; this.width = width; this.height = height; this.type = type;
    this.compareFunction = null; this.flipY = false;
  }
}
/** Offscreen color texture and depth attachments with viewport state. */
export class RenderTarget extends EventDispatcher {
    /**
     * Creates a render target.
     * @param {number} [width=1] - Width in pixels.
     * @param {number} [height=1] - Height in pixels.
     * @param {RenderTargetParameters} [options] - Texture and attachment settings.
     */
  constructor(width = 1, height = 1, options = {}) {
    super(); this.isRenderTarget = true; this.width = width; this.height = height; this.scissor = new Vector4();
    this.scissorTest = false; this.viewport = new Vector4(0, 0, width, height);
    this.texture = new Texture(null, options.mapping, options.wrapS, options.wrapT, options.magFilter, options.minFilter,
      options.format ?? RGBAFormat, options.type ?? UnsignedByteType, options.anisotropy ?? 1, options.colorSpace ?? NoColorSpace);
    this.texture.isRenderTargetTexture = true; this.texture.generateMipmaps = options.generateMipmaps ?? false;
    this.depthBuffer = options.depthBuffer !== false; this.stencilBuffer = options.stencilBuffer === true;
    this.depthTexture = options.depthTexture ?? null; this.samples = options.samples ?? 0;
  }
    /**
     * Resizes the target and texture.
     * @param {number} width - Width in pixels.
     * @param {number} height - Height in pixels.
     */
  setSize(width, height) { this.width = width; this.height = height; this.viewport.set(0, 0, width, height); this.texture.needsUpdate = true; }
  /** Signals listeners to release render-target resources. */
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
    /**
     * Creates a target with the same dimensions.
     * @returns {RenderTarget} Render-target copy.
     */
  clone() { return new this.constructor(this.width, this.height); }
}

/** Base rendering material with blend, depth, stencil, and visibility state. */
export class Material extends EventDispatcher {
    /**
     * Creates a material.
     * @param {import('@casimir-gpu/three').MaterialParameters} [parameters] - Initial property values.
     */
  constructor(parameters = {}) {
    super(); this.isMaterial = true; this.uuid = MathUtils.generateUUID(); this.name = ''; this.type = 'Material';
    this.blending = NormalBlending; this.side = FrontSide; this.vertexColors = false; this.opacity = 1;
    this.transparent = false; this.blendSrc = OneFactor; this.blendDst = OneMinusSrcAlphaFactor;
    this.blendEquation = AddEquation; this.blendSrcAlpha = null; this.blendDstAlpha = null; this.blendEquationAlpha = null;
    this.depthFunc = 3; this.depthTest = true; this.depthWrite = true; this.stencilWrite = false;
    this.stencilWriteMask = 0xFF; this.stencilFunc = AlwaysStencilFunc; this.stencilRef = 0; this.stencilFuncMask = 0xFF;
    this.stencilFail = KeepStencilOp; this.stencilZFail = KeepStencilOp; this.stencilZPass = KeepStencilOp;
    this.clippingPlanes = null; this.clipIntersection = false; this.clipShadows = false;
    this.polygonOffset = false; this.polygonOffsetFactor = 0; this.polygonOffsetUnits = 0;
    this.dithering = false; this.alphaToCoverage = false; this.premultipliedAlpha = false;
    this.visible = true; this.toneMapped = true; this.userData = {};
    this._version = 0; this._needsUpdate = false; this.needsUpdate = true; Object.assign(this, parameters);
  }
    /**
     * Applies defined properties and converts color inputs.
     * @param {Parameters<import('@casimir-gpu/three').Material["setValues"]>[0]} values - Properties to apply.
     * @returns {this} This material.
     */
  setValues(values) {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) continue;
      if (this[key]?.isColor && (typeof value === 'number' || typeof value === 'string')) this[key].set(value);
      else this[key] = value;
    }
    return this;
  }
    /**
     * Whether the compiled material must be refreshed.
     * @type {boolean}
     */
  get needsUpdate() { return this._needsUpdate; }
    /**
     * Requests a compiled-material refresh.
     * @param {boolean} v - Whether an update is required.
     */
  set needsUpdate(v) { if (v) { this._version++; this._needsUpdate = true; } }
  /** Hook for modifying compilation state before a material is compiled. */
  onBeforeCompile() {}
  /** Signals listeners to release material resources. */
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
    /**
     * Returns an independent material with copied parameters.
     * @returns {Material} Material copy.
     */
  clone() { const out = new this.constructor(); for (const [key, value] of Object.entries(this)) if (key !== 'uuid' && value !== this._listeners) out[key] = value?.clone ? value.clone() : value; return out; }
}
/** Unlit material for meshes. */
export class MeshBasicMaterial extends Material {
    /**
     * Creates an unlit mesh material.
     * @param {import('@casimir-gpu/three').MaterialParameters} [parameters] - Initial material properties.
     */
  constructor(parameters = {}) {
    super(parameters); this.type = 'MeshBasicMaterial'; this.isMeshBasicMaterial = true;
    this.color = new Color(this.color ?? 0xffffff); this.map = this.map ?? null;
    this.lightMap = null; this.lightMapIntensity = 1; this.aoMap = null; this.alphaMap = null;
    this.wireframe = this.wireframe ?? false; this.wireframeLinewidth = 1; this.fog = true;
    this.setValues(parameters);
  }
}
/** Metallic-roughness PBR material. */
export class MeshStandardMaterial extends Material {
    /**
     * Creates a standard PBR material.
     * @param {import('@casimir-gpu/three').MaterialParameters} [parameters] - Initial material properties.
     */
  constructor(parameters = {}) {
    super(parameters); this.type = 'MeshStandardMaterial'; this.isMeshStandardMaterial = true;
    this.color = new Color(this.color ?? 0xffffff); this.roughness = this.roughness ?? 1; this.metalness = this.metalness ?? 0;
    this.map = this.map ?? null; this.normalMap = null; this.normalScale = new Vector2(1, 1); this.roughnessMap = null;
    this.metalnessMap = null; this.emissiveMap = null; this.emissive = new Color(this.emissive ?? 0); this.emissiveIntensity = 1;
    this.aoMap = null; this.envMap = null; this.envMapIntensity = 1; this.wireframe = false; this.flatShading = false;
    this.bumpMap = null; this.bumpScale = 1; this.alphaMap = null; this.displacementMap = null;
    this.displacementScale = 1; this.displacementBias = 0; this.fog = true;
    this.setValues(parameters);
  }
}
/** Standard PBR material with clearcoat, transmission, sheen, and iridescence. */
export class MeshPhysicalMaterial extends MeshStandardMaterial {
    /**
     * Creates a physical material.
     * @param {import('@casimir-gpu/three').MaterialParameters} [parameters] - Initial material properties.
     */
  constructor(parameters = {}) {
    super(parameters); this.type = 'MeshPhysicalMaterial'; this.isMeshPhysicalMaterial = true;
    this.clearcoat = this.clearcoat ?? 0; this.clearcoatRoughness = this.clearcoatRoughness ?? 0;
    this.clearcoatMap = null; this.clearcoatRoughnessMap = null; this.clearcoatNormalMap = null;
    this.transmission = this.transmission ?? 0; this.thickness = this.thickness ?? 0; this.ior = this.ior ?? 1.5;
    this.sheen = this.sheen ?? 0; this.iridescence = this.iridescence ?? 0; this.specularIntensity = this.specularIntensity ?? 1;
    this.setValues(parameters);
  }
}
/** Unlit material for line primitives. */
export class LineBasicMaterial extends Material {
    /**
     * Creates a line material.
     * @param {import('@casimir-gpu/three').MaterialParameters} [parameters] - Initial material properties.
     */
  constructor(parameters = {}) { super(parameters); this.type='LineBasicMaterial'; this.color=new Color(this.color ?? 0xffffff);this.linewidth=this.linewidth??1;this.linecap='round';this.linejoin='round';this.fog=true;this.setValues(parameters); }
}
/** Material for point primitives with optional size attenuation. */
export class PointsMaterial extends Material {
    /**
     * Creates a points material.
     * @param {import('@casimir-gpu/three').MaterialParameters} [parameters] - Initial material properties.
     */
  constructor(parameters = {}) { super(parameters);this.type='PointsMaterial';this.color=new Color(this.color ?? 0xffffff);this.map=null;this.size=this.size??1;this.sizeAttenuation=true;this.alphaMap=null;this.fog=true;this.setValues(parameters); }
}
/**
 * Material alias for custom shader parameters.
 * @type {typeof Material}
 */
export const ShaderMaterial = Material;
/**
 * Material alias for raw shader parameters.
 * @type {typeof Material}
 */
export const RawShaderMaterial = Material;
