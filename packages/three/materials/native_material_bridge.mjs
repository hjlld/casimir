import {
  CASIMIR_GPU_USAGE,
  CASIMIR_RASTER_FLAGS,
} from '../../gpu/index.mjs';
import {
  contentHash,
  finite,
  matrixElements,
  multiplyMatrices,
  normalMatrix4,
  resourceHandle,
  shaderDiagnostic,
} from './material_utils.mjs';

const FRAME_BUFFER_SIZE = 256;
const MATERIAL_BUFFER_MINIMUM = 256;

function bytesEqual(left, right) {
  if (!left || !right || left.byteLength !== right.byteLength) return false;
  for (let index = 0; index < left.byteLength; index++) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function writeBuffer(gpu, entry, bytes) {
  if (entry.snapshot && bytesEqual(entry.snapshot, bytes)) return false;
  if (gpu.writeBuffer(entry.resource, 0, bytes) === false) {
    throw new Error('CasimirNativeMaterialBridge: uniform buffer write failed');
  }
  entry.snapshot = new Uint8Array(bytes);
  return true;
}

function attributeComponent(attribute, index, component, fallback = 0) {
  if (!attribute || index < 0 || index >= Number(attribute.count || 0)) return fallback;
  const getter = ['getX', 'getY', 'getZ', 'getW'][component];
  if (typeof attribute[getter] === 'function') {
    return finite(attribute[getter](index), fallback);
  }
  const source = attribute.array;
  const itemSize = Math.max(1, Number(attribute.itemSize) || 1);
  const value = source?.[index * itemSize + component];
  return finite(value, fallback);
}

function packAttribute(attribute, count, defaults) {
  const itemSize = defaults.length;
  const bytes = new Float32Array(count * itemSize);
  for (let index = 0; index < count; index++) {
    for (let component = 0; component < itemSize; component++) {
      bytes[index * itemSize + component] = attributeComponent(
        attribute,
        index,
        component,
        defaults[component],
      );
    }
  }
  return bytes;
}

function geometrySignature(geometry) {
  const attributes = geometry?.attributes ?? {};
  const attributePart = Object.entries(attributes)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, attribute]) => [
      name,
      Number(attribute?.count || 0),
      Number(attribute?.itemSize || 0),
      Number(attribute?.version || 0),
      Number(attribute?.data?.version || 0),
      geometry?.morphAttributes?.[name]?.length || 0,
    ]);
  const index = geometry?.getIndex?.() ?? geometry?.index;
  return contentHash(
    attributePart,
    Number(index?.count || index?.array?.length || 0),
    Number(index?.version || 0),
  );
}

function pipelineState(material) {
  return {
    frontCounterClockwise: true,
    cullMode: Number(material.side) === 2 ? 'none'
      : Number(material.side) === 1 ? 'front' : 'back',
    depthTest: material.depthTest !== false,
    depthWrite: material.depthWrite !== false,
    depthCompare: 'greater-equal',
    colorFormat: 'rgba16float',
    depthFormat: 'depth32float',
    blendMode: Number(material.blending) === 2 ? 'additive'
      : material.transparent === true || finite(material.opacity, 1) < 1
        ? 'alpha' : 'replace',
    topology: 0,
    rasterFlags: material.wireframe === true ? CASIMIR_RASTER_FLAGS.WIREFRAME : 0,
  };
}

function reversedProjection(projection) {
  const reversed = new Float32Array(projection);
  // Three.js stores an OpenGL clip-space projection in column-major order.
  // Row z becomes (w - z) / 2, mapping near to 1 and far to 0 in D3D clip space.
  reversed[2] = projection[3] * 0.5 - projection[2] * 0.5;
  reversed[6] = projection[7] * 0.5 - projection[6] * 0.5;
  reversed[10] = projection[11] * 0.5 - projection[10] * 0.5;
  reversed[14] = projection[15] * 0.5 - projection[14] * 0.5;
  return reversed;
}

export class NativeMaterialBridge {
  constructor(gpu, options = {}) {
    if (!gpu) throw new TypeError('NativeMaterialBridge requires a Casimir GPU device');
    this.gpu = gpu;
    this.textureCache = options.textureCache ?? null;
    this._materials = new WeakMap();
    this._geometry = new WeakMap();
    this._uniforms = new WeakMap();
    this._shaderCache = new Map();
    this._pipelineCache = new Map();
    this._owned = new Set();
    this._disposed = false;
    this._normalScratch = new Float32Array(16);
    this.stats = {
      materials: 0,
      shaderModules: 0,
      pipelines: 0,
      geometryUploads: 0,
      uniformWrites: 0,
      draws: 0,
    };
  }

  _own(resource) {
    if (resourceHandle(resource)) this._owned.add(resource);
    return resource;
  }

  _createBuffer(descriptor) {
    const resource = this.gpu.createBuffer(descriptor);
    if (!resourceHandle(resource)) {
      throw new Error('CasimirNativeMaterialBridge: buffer allocation failed');
    }
    return this._own(resource);
  }

  _compileMaterial(material) {
    if (material.isCasimirNodeMaterial === true) {
      const compiled = material.compileHLSL();
      return {
        key: compiled.cacheKey,
        vertexHLSL: compiled.vertexHLSL,
        fragmentHLSL: compiled.fragmentHLSL,
        vertexEntry: compiled.vertexEntry ?? 'VSMain',
        fragmentEntry: compiled.fragmentEntry ?? 'PSMain',
        vertexTarget: compiled.vertexTarget ?? 'vs_6_6',
        fragmentTarget: compiled.fragmentTarget ?? 'ps_6_6',
        uniformLayout: compiled.uniformLayout,
      };
    }
    if (material.isCasimirHLSLMaterial === true) {
      return {
        key: material.getCacheKey(),
        vertexHLSL: material.buildVertexHLSL(),
        fragmentHLSL: material.buildFragmentHLSL(),
        vertexEntry: material.vertexEntry,
        fragmentEntry: material.fragmentEntry,
        vertexTarget: material.vertexTarget,
        fragmentTarget: material.fragmentTarget,
        uniformLayout: material.buildUniformLayout(),
      };
    }
    throw new TypeError('NativeMaterialBridge expects a CasimirHLSLMaterial or CasimirNodeMaterial');
  }

  _shaderModule(compiled, stage) {
    const source = stage === 'vertex' ? compiled.vertexHLSL : compiled.fragmentHLSL;
    const entryPoint = stage === 'vertex' ? compiled.vertexEntry : compiled.fragmentEntry;
    const target = stage === 'vertex' ? compiled.vertexTarget : compiled.fragmentTarget;
    const key = contentHash(stage, source, entryPoint, target);
    const existing = this._shaderCache.get(key);
    if (existing) return { key, resource: existing };
    let resource;
    try {
      resource = this.gpu.createShaderModule({
        hlsl: source,
        entryPoint,
        target,
      });
    } catch (error) {
      throw shaderDiagnostic(this.gpu, stage, error);
    }
    if (!resourceHandle(resource)) throw shaderDiagnostic(this.gpu, stage, null);
    this._own(resource);
    this._shaderCache.set(key, resource);
    this.stats.shaderModules++;
    return { key, resource };
  }

  _materialRecord(material) {
    const compiled = this._compileMaterial(material);
    let record = this._materials.get(material);
    if (record?.key === compiled.key) return record;
    const vertex = this._shaderModule(compiled, 'vertex');
    const fragment = this._shaderModule(compiled, 'fragment');
    record = {
      ...compiled,
      vertexShader: vertex.resource,
      fragmentShader: fragment.resource,
      shaderKey: `${vertex.key}:${fragment.key}`,
    };
    this._materials.set(material, record);
    this.stats.materials++;
    return record;
  }

  _pipeline(material, record) {
    const state = pipelineState(material);
    const key = contentHash(record.shaderKey, state);
    const existing = this._pipelineCache.get(key);
    if (existing) return existing;
    const pipeline = this.gpu.createGraphicsPipeline({
      vertexShader: record.vertexShader,
      fragmentShader: record.fragmentShader,
      ...state,
      bindless: true,
      inputStreams: [
        { semanticName: 'POSITION', semanticIndex: 0, format: 2, inputSlot: 0, alignedByteOffset: 0, stride: 12, stepRate: 0 },
        { semanticName: 'NORMAL', semanticIndex: 0, format: 2, inputSlot: 1, alignedByteOffset: 0, stride: 12, stepRate: 0 },
        { semanticName: 'TEXCOORD', semanticIndex: 0, format: 1, inputSlot: 2, alignedByteOffset: 0, stride: 8, stepRate: 0 },
        { semanticName: 'COLOR', semanticIndex: 0, format: 3, inputSlot: 3, alignedByteOffset: 0, stride: 16, stepRate: 0 },
        { semanticName: 'TANGENT', semanticIndex: 0, format: 3, inputSlot: 4, alignedByteOffset: 0, stride: 16, stepRate: 0 },
      ],
    });
    if (!resourceHandle(pipeline)) {
      throw new Error('CasimirNativeMaterialBridge: graphics pipeline allocation failed');
    }
    this._own(pipeline);
    this._pipelineCache.set(key, pipeline);
    this.stats.pipelines++;
    return pipeline;
  }

  _geometryRecord(geometry) {
    const signature = geometrySignature(geometry);
    let record = this._geometry.get(geometry);
    if (record?.signature === signature) return record;
    if (record) {
      for (const resource of record.owned) this._destroyResource(resource);
    }
    const attributes = geometry?.attributes ?? {};
    const positionCount = Number(attributes.position?.count || 0);
    if (!positionCount) return null;
    const specs = [
      ['position', 3, [0, 0, 0]],
      ['normal', 3, [0, 0, 1]],
      ['uv', 2, [0, 0]],
      ['color', 4, [1, 1, 1, 1]],
      ['tangent', 4, [1, 0, 0, 1]],
    ];
    const owned = [];
    const vertexBuffers = [];
    const strides = [];
    for (const [name, itemSize, defaults] of specs) {
      const bytes = packAttribute(attributes[name], positionCount, defaults);
      const resource = this._createBuffer({
        size: bytes.byteLength,
        usage: CASIMIR_GPU_USAGE.VERTEX | CASIMIR_GPU_USAGE.COPY_DST,
        data: bytes,
      });
      owned.push(resource);
      vertexBuffers.push(resourceHandle(resource));
      strides.push(itemSize * 4);
    }
    const indexAttribute = geometry.getIndex?.() ?? geometry.index;
    let index = null;
    if (indexAttribute?.array?.length) {
      const source = indexAttribute.array instanceof Uint32Array
        ? indexAttribute.array : new Uint16Array(indexAttribute.array);
      const bytes = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
      const resource = this._createBuffer({
        size: bytes.byteLength,
        usage: CASIMIR_GPU_USAGE.INDEX | CASIMIR_GPU_USAGE.COPY_DST,
        data: bytes,
      });
      owned.push(resource);
      index = {
        handle: resourceHandle(resource),
        format: source instanceof Uint32Array ? 1 : 0,
        count: source.length,
      };
    }
    record = {
      signature,
      owned,
      vertexBuffers,
      strides,
      index,
      vertexCount: positionCount,
    };
    this._geometry.set(geometry, record);
    this.stats.geometryUploads++;
    return record;
  }

  _uniformRecord(material, object, layout, byteLength) {
    let byObject = this._uniforms.get(material);
    if (!byObject) {
      byObject = new WeakMap();
      this._uniforms.set(material, byObject);
    }
    let state = byObject.get(object);
    if (!state || state.byteLength < byteLength) {
      if (state) {
        this._destroyResource(state.frameBuffer);
        this._destroyResource(state.materialBuffer);
      }
      state = {
        byteLength,
        frameBuffer: this._createBuffer({ size: byteLength, usage: CASIMIR_GPU_USAGE.COPY_DST }),
        materialBuffer: this._createBuffer({ size: byteLength, usage: CASIMIR_GPU_USAGE.COPY_DST }),
        frameSnapshot: null,
        materialSnapshot: null,
      };
      byObject.set(object, state);
    }
    return state;
  }

  _resolveTexture(texture) {
    if (!texture) return 0;
    if (typeof texture === 'number') {
      const descriptor = Number(this.gpu.getDescriptorIndex(texture, 'srv'));
      return descriptor >>> 0;
    }
    if (Number.isFinite(Number(texture.descriptorIndex))) {
      return Number(texture.descriptorIndex) >>> 0;
    }
    if (Number(texture.srv) > 0) return Number(texture.srv) >>> 0;
    const cache = this.textureCache;
    let uploaded = null;
    if (cache) {
      if (typeof cache.resolveColorTexture === 'function') {
        uploaded = cache.resolveColorTexture(texture);
      } else if (typeof cache.resolveTexture === 'function') {
        uploaded = cache.resolveTexture(texture);
      } else if (typeof cache.get === 'function') {
        uploaded = cache.get(texture);
      }
    }
    if (uploaded && !(uploaded instanceof Promise)) {
        if (Number(uploaded.srv) > 0) return Number(uploaded.srv) >>> 0;
      const uploadedHandle = resourceHandle(uploaded.gpuTexture ?? uploaded.resource ?? uploaded);
      if (uploadedHandle) {
        return Number(this.gpu.getDescriptorIndex(
          uploaded.gpuTexture ?? uploaded.resource ?? uploadedHandle,
          'srv',
        )) >>> 0;
      }
    }
    const handle = resourceHandle(texture.gpuTexture ?? texture.resource ?? texture);
    if (!handle) return 0;
    const resource = texture.gpuTexture ?? texture.resource ?? texture;
    return Number(this.gpu.getDescriptorIndex(resource, 'srv')) >>> 0;
  }

  _packFrame(object, camera, context) {
    const bytes = new Uint8Array(FRAME_BUFFER_SIZE);
    const view = new DataView(bytes.buffer);
    const world = object.matrixWorld?.elements
      ? matrixElements(object.matrixWorld) : matrixElements(object.matrixWorld);
    const viewMatrix = matrixElements(camera.matrixWorldInverse ?? camera.viewMatrix);
    const projection = context.projectionMatrix
      ? matrixElements(context.projectionMatrix)
      : reversedProjection(matrixElements(camera.projectionMatrix));
    const viewProjection = multiplyMatrices(projection, viewMatrix);
    const normal = normalMatrix4(world, this._normalScratch);
    bytes.set(new Uint8Array(viewProjection.buffer), 0);
    bytes.set(new Uint8Array(world.buffer), 64);
    bytes.set(new Uint8Array(normal.buffer), 128);
    const cameraPosition = camera.position ?? camera.matrixWorld?.elements;
    if (camera.matrixWorld?.elements?.length >= 16) {
      const elements = camera.matrixWorld.elements;
      view.setFloat32(192, elements[12], true);
      view.setFloat32(196, elements[13], true);
      view.setFloat32(200, elements[14], true);
    } else {
      view.setFloat32(192, finite(cameraPosition?.x), true);
      view.setFloat32(196, finite(cameraPosition?.y), true);
      view.setFloat32(200, finite(cameraPosition?.z), true);
    }
    view.setFloat32(204, 1, true);
    view.setFloat32(208, finite(context.time), true);
    view.setUint32(212, Number(context.tlasSrv) >>> 0, true);
    return bytes;
  }

  _packMaterial(material, layout, context) {
    const byteLength = Math.max(MATERIAL_BUFFER_MINIMUM, layout.byteLength);
    const bytes = new Uint8Array(byteLength);
    if (layout.bytes?.byteLength) {
      bytes.set(layout.bytes.subarray(0, Math.min(layout.bytes.byteLength, byteLength)));
    }
    const view = new DataView(bytes.buffer);
    for (const slot of layout.textureSlots ?? []) {
      const texture = material.getTexture?.(slot.name);
      view.setUint32(slot.offset, this._resolveTexture(texture), true);
    }
    if (material.useTlas === true && material.isCasimirHLSLMaterial === true) {
      // gTlasSrv lives in the shared frame cbuffer. This context hook also
      // makes the intended binding explicit for raw shader consumers.
      context.tlasSrv = Number(context.tlasSrv) >>> 0;
    }
    return bytes;
  }

  beginDraw(material, object, camera, context = {}) {
    if (this._disposed) return null;
    if (!material || !object?.geometry || !camera) return null;
    const geometry = this._geometryRecord(object.geometry);
    if (!geometry) return null;
    const record = this._materialRecord(material);
    const pipeline = this._pipeline(material, record);
    const frameBytes = this._packFrame(object, camera, context);
    const layout = material.isCasimirNodeMaterial === true
      ? record.uniformLayout : material.buildUniformLayout();
    const materialBytes = this._packMaterial(material, layout, context);
    const uniformState = this._uniformRecord(
      material,
      object,
      layout,
      Math.max(FRAME_BUFFER_SIZE, materialBytes.byteLength),
    );
    if (writeBuffer(this.gpu, {
      resource: uniformState.frameBuffer,
      snapshot: uniformState.frameSnapshot,
    }, frameBytes)) {
      uniformState.frameSnapshot = frameBytes;
      this.stats.uniformWrites++;
    }
    if (writeBuffer(this.gpu, {
      resource: uniformState.materialBuffer,
      snapshot: uniformState.materialSnapshot,
    }, materialBytes)) {
      uniformState.materialSnapshot = materialBytes;
      this.stats.uniformWrites++;
    }
    const frameHandle = resourceHandle(uniformState.frameBuffer);
    const materialHandle = resourceHandle(uniformState.materialBuffer);
    const cbvHandles = new Array(8).fill(0);
    cbvHandles[0] = frameHandle;
    cbvHandles[1] = materialHandle;
    cbvHandles[4] = frameHandle;
    cbvHandles[5] = materialHandle;
    this.stats.draws++;
    return {
      material,
      pipeline,
      vertexBuffers: geometry.vertexBuffers,
      vertexBufferOffsets: new Array(geometry.vertexBuffers.length).fill(0),
      vertexBufferStrides: geometry.strides,
      indexBuffer: geometry.index?.handle ?? 0,
      indexFormat: geometry.index?.format ?? 0,
      indexOffsetBytes: 0,
      indexOrVertexCount: geometry.index?.count ?? geometry.vertexCount,
      instanceCount: object.isInstancedMesh === true ? Number(object.count) || 1 : 1,
      firstIndexOrVertex: 0,
      baseVertex: 0,
      cbvHandles,
      cbvOffsets: new Array(8).fill(0),
      srvTextures: new Array(16).fill(0),
      samplerModes: new Array(16).fill(0),
      renderOrder: Number(material.renderOrder ?? object.renderOrder ?? 0),
      transparent: material.transparent === true,
    };
  }

  _destroyResource(resource) {
    if (!resource || !this._owned.has(resource)) return false;
    this._owned.delete(resource);
    return this.gpu.destroy?.(resource) !== false;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    for (const resource of this._owned) this.gpu.destroy?.(resource);
    this._owned.clear();
    this._shaderCache.clear();
    this._pipelineCache.clear();
    this._materials = new WeakMap();
    this._geometry = new WeakMap();
    this._uniforms = new WeakMap();
  }
}
