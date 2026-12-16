import { EventDispatcher } from './events.mjs';
import {
  AddEquation, AlwaysStencilFunc, BackSide, ClampToEdgeWrapping, FrontSide,
  KeepStencilOp, LinearFilter, LinearMipmapLinearFilter, NoBlending,
  NoColorSpace, NoToneMapping, NormalBlending, OneFactor, OneMinusSrcAlphaFactor,
  RGBAFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType, ZeroFactor,
} from './constants.mjs';
import { Color, MathUtils, Matrix3, Vector2, Vector3, Vector4 } from './math.mjs';

export class Source {
  constructor(data = null) { this.isSource = true; this.data = data; this.uuid = MathUtils.generateUUID(); this.version = 0; }
  get needsUpdate() { return false; } set needsUpdate(v) { if (v) this.version++; }
}
export class Texture extends EventDispatcher {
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
  get image() { return this.source.data; } set image(v) { this.source.data = v; }
  updateMatrix() { this.matrix.setUvTransform?.(this.offset.x, this.offset.y, this.repeat.x, this.repeat.y, this.rotation, this.center.x, this.center.y); }
  get needsUpdate() { return false; } set needsUpdate(v) { if (v) { this.version++; this.dispatchEvent({ type: 'dispose' }); } }
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
  clone() { const t = new this.constructor().copy(this); return t; }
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
export class DataTexture extends Texture {
  constructor(data, width, height, format = RGBAFormat, type = UnsignedByteType) {
    super(data); this.isDataTexture = true; this.width = width; this.height = height;
    this.format = format; this.type = type; this.generateMipmaps = false; this.flipY = false; this.unpackAlignment = 1;
  }
}
export class CompressedTexture extends Texture {
  constructor(mipmaps, width, height, format, type = UnsignedByteType) {
    super(mipmaps?.[0]?.data ?? null); this.isCompressedTexture = true; this.image = { width, height };
    this.mipmaps = mipmaps; this.width = width; this.height = height; this.format = format; this.type = type;
    this.generateMipmaps = false; this.flipY = false;
  }
}
export class CubeTexture extends Texture {
  constructor(images = [], mapping, wrapS = ClampToEdgeWrapping, wrapT = ClampToEdgeWrapping, magFilter = LinearFilter, minFilter = LinearMipmapLinearFilter, format = RGBAFormat, type = UnsignedByteType, anisotropy = 1, colorSpace = NoColorSpace) {
    super(images, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy, colorSpace);
    this.isCubeTexture = true; this.images = images;
  }
  get image() { return this.images; } set image(v) { this.images = v; }
}
export class DepthTexture extends Texture {
  constructor(width, height, type, mapping, wrapS, wrapT, magFilter = LinearFilter, minFilter = LinearFilter) {
    super(null, mapping, wrapS, wrapT, magFilter, minFilter);
    this.isDepthTexture = true; this.width = width; this.height = height; this.type = type;
    this.compareFunction = null; this.flipY = false;
  }
}
export class RenderTarget extends EventDispatcher {
  constructor(width = 1, height = 1, options = {}) {
    super(); this.isRenderTarget = true; this.width = width; this.height = height; this.scissor = new Vector4();
    this.scissorTest = false; this.viewport = new Vector4(0, 0, width, height);
    this.texture = new Texture(null, options.mapping, options.wrapS, options.wrapT, options.magFilter, options.minFilter,
      options.format ?? RGBAFormat, options.type ?? UnsignedByteType, options.anisotropy ?? 1, options.colorSpace ?? NoColorSpace);
    this.texture.isRenderTargetTexture = true; this.texture.generateMipmaps = options.generateMipmaps ?? false;
    this.depthBuffer = options.depthBuffer !== false; this.stencilBuffer = options.stencilBuffer === true;
    this.depthTexture = options.depthTexture ?? null; this.samples = options.samples ?? 0;
  }
  setSize(width, height) { this.width = width; this.height = height; this.viewport.set(0, 0, width, height); this.texture.needsUpdate = true; }
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
  clone() { return new this.constructor(this.width, this.height); }
}

export class Material extends EventDispatcher {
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
  setValues(values) {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) continue;
      if (this[key]?.isColor && (typeof value === 'number' || typeof value === 'string')) this[key].set(value);
      else this[key] = value;
    }
    return this;
  }
  get needsUpdate() { return this._needsUpdate; } set needsUpdate(v) { if (v) { this._version++; this._needsUpdate = true; } }
  onBeforeCompile() {}
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
  clone() { const out = new this.constructor(); for (const [key, value] of Object.entries(this)) if (key !== 'uuid' && value !== this._listeners) out[key] = value?.clone ? value.clone() : value; return out; }
}
export class MeshBasicMaterial extends Material {
  constructor(parameters = {}) {
    super(parameters); this.type = 'MeshBasicMaterial'; this.isMeshBasicMaterial = true;
    this.color = new Color(this.color ?? 0xffffff); this.map = this.map ?? null;
    this.lightMap = null; this.lightMapIntensity = 1; this.aoMap = null; this.alphaMap = null;
    this.wireframe = this.wireframe ?? false; this.wireframeLinewidth = 1; this.fog = true;
    this.setValues(parameters);
  }
}
export class MeshStandardMaterial extends Material {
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
export class MeshPhysicalMaterial extends MeshStandardMaterial {
  constructor(parameters = {}) {
    super(parameters); this.type = 'MeshPhysicalMaterial'; this.isMeshPhysicalMaterial = true;
    this.clearcoat = this.clearcoat ?? 0; this.clearcoatRoughness = this.clearcoatRoughness ?? 0;
    this.clearcoatMap = null; this.clearcoatRoughnessMap = null; this.clearcoatNormalMap = null;
    this.transmission = this.transmission ?? 0; this.thickness = this.thickness ?? 0; this.ior = this.ior ?? 1.5;
    this.sheen = this.sheen ?? 0; this.iridescence = this.iridescence ?? 0; this.specularIntensity = this.specularIntensity ?? 1;
    this.setValues(parameters);
  }
}
export class LineBasicMaterial extends Material {
  constructor(parameters = {}) { super(parameters); this.type='LineBasicMaterial'; this.color=new Color(this.color ?? 0xffffff);this.linewidth=this.linewidth??1;this.linecap='round';this.linejoin='round';this.fog=true;this.setValues(parameters); }
}
export class PointsMaterial extends Material {
  constructor(parameters = {}) { super(parameters);this.type='PointsMaterial';this.color=new Color(this.color ?? 0xffffff);this.map=null;this.size=this.size??1;this.sizeAttenuation=true;this.alphaMap=null;this.fog=true;this.setValues(parameters); }
}
export const ShaderMaterial = Material;
export const RawShaderMaterial = Material;
