import {
  CASIMIR_GPU_USAGE,
  CASIMIR_TEXTURE_USAGE,
} from '../gpu/index.mjs';
import {
  PMREM_HLSL,
  PMREM_CUBE_UV_ATLAS_HLSL,
  createPmremDispatchPlan,
} from './passes/pmrem_compute_pass.mjs';
import {
  extractThreeSkyParameters,
  findThreeSkyObject,
  isThreeSkyObject,
} from './three_sky.mjs';

const PMREM_TABLE_MIP_COUNT = 6;
const PMREM_TABLE_IRRADIANCE_WORD = PMREM_TABLE_MIP_COUNT;
const PMREM_TABLE_FLAGS_WORD = PMREM_TABLE_IRRADIANCE_WORD + 1;
const PMREM_TABLE_WORDS = PMREM_TABLE_FLAGS_WORD + 1;
const CUBE_FACE_COUNT = 6;
const CUBE_UV_REFLECTION_MAPPING = 306;

function createCubeTexture(gpu, extent) {
  const texture = gpu.createTexture({
    width: extent,
    height: extent,
    format: 'rgba16float',
    mipLevels: 1,
    arrayLayers: CUBE_FACE_COUNT,
    isCube: true,
    usage:
      CASIMIR_TEXTURE_USAGE.SAMPLED |
      CASIMIR_TEXTURE_USAGE.STORAGE |
      CASIMIR_TEXTURE_USAGE.COPY_DST,
  });
  texture.width = extent;
  texture.height = extent;
  texture.isCube = true;
  return texture;
}

function floatToHalf(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number === 0) return 0;
  const sign = number < 0 ? 0x8000 : 0;
  const absolute = Math.min(Math.abs(number), 65504);
  if (absolute >= 0.00006103515625) {
    const exponent = Math.floor(Math.log2(absolute));
    const mantissa = Math.round(
      (absolute / (2 ** exponent) - 1) * 1024,
    );
    const biased = exponent + 15;
    if (biased >= 31) return sign | 0x7c00;
    if (mantissa === 1024) return sign | ((biased + 1) << 10);
    return sign | (biased << 10) | mantissa;
  }
  return sign | Math.max(1, Math.round(absolute / 2 ** -24));
}

function createFacade(sourceTexture, base, mips, irradiance, table) {
  const facade = {
    isTexture: true,
    isCubeTexture: true,
    isRenderTargetTexture: false,
    isPMREMTexture: true,
    name: 'PMREM.cubeUv',
    mapping: CUBE_UV_REFLECTION_MAPPING,
    colorSpace: 'srgb-linear',
    version: 1,
    needsUpdate: false,
    image: [{ width: base.width, height: base.height }, ...Array(5)],
    sourceTexture,
    dispose() {
      this.__casimirPmrem?.dispose?.();
    },
  };
  facade.texture = facade;
  facade.__casimirPmrem = {
    format: 'rgba16float',
    mips,
    mipCount: mips.length,
    irradianceFaceSize: irradiance.width,
    flags: sourceTexture?.cubeXFlip === true ? 1 : 0,
    table,
    probeSource: irradiance,
    probeSources: Object.freeze({ base, irradiance }),
    probeReady: false,
  };
  facade.__casimirExternalEnvironment = {
    gpuTexture: base.gpuTexture,
    srv: base.srv,
    width: base.width,
    height: base.height,
    mipLevels: mips.length,
    arrayLayers: CUBE_FACE_COUNT,
    isCube: true,
    // PMREM_GGX_PREFILTER_CS and PMREM_IRRADIANCE_CS already consume the
    // source cube with the one required X-axis conversion. Sampling their
    // output must not apply that conversion a second time.
    cubeXFlip: false,
    pmremTableSrv: table.srv,
    pmremFlags: 0,
    pmremVersion: facade.version,
    version: `pmrem:${base.srv}:${table.srv}`,
  };
  return facade;
}

export class CasimirPMREMGenerator {
  constructor(renderer, options = {}) {
    if (!renderer?.isNative) {
      throw new Error(
        'CasimirPMREMGenerator requires an active native D3D12 renderer',
      );
    }
    this.renderer = renderer;
    this._gpu = renderer._gpu;
    this._plan = createPmremDispatchPlan(options);
    this._cache = new WeakMap();
    this._facadeCache = new Map();
    this._cubeUvAtlasCache = new WeakMap();
    this._owned = new Set();
    this._pipelines = Object.create(null);
    this._probeBuffer = null;
    this._probeRequestId = 1;
    this._deferredJobs = [];
    this._disposed = false;
    this._stats = {
      generations: 0,
      cacheHits: 0,
      equirectangularToCube: 0,
      proceduralSkyToCube: 0,
      roomEnvironmentToCube: 0,
      cubemapPrefilters: 0,
      irradianceConvolutions: 0,
      cubeUvAtlases: 0,
      runtimeDxcCompiles: 0,
      failures: 0,
      lastFailure: '',
    };
    Object.defineProperty(this, 'stats', {
      enumerable: true,
      get: () => Object.freeze({ ...this._stats }),
    });
  }

  _ensurePipelines() {
    if (this._pipelines.equirect &&
        this._pipelines.sky &&
        this._pipelines.room &&
        this._pipelines.ggx &&
        this._pipelines.irradiance &&
        this._pipelines.probe &&
        this._pipelines.cubeUvAtlas) {
      return true;
    }
    const create = (entryPoint) => {
      const module = this._gpu.createShaderModule({
        hlsl: PMREM_HLSL,
        entryPoint,
        target: 'cs_6_6',
        options: { hlslVersion: '2021', optimizationLevel: 3 },
      });
      return this._gpu.createComputePipeline({
        shader: module,
        bindless: true,
      });
    };
    this._pipelines.equirect = create('PMREM_EQUIRECT_TO_CUBE_CS');
    this._pipelines.sky = create('PMREM_SKY_TO_CUBE_CS');
    this._pipelines.room = create('PMREM_ROOM_ENV_TO_CUBE_CS');
    this._pipelines.ggx = create('PMREM_GGX_PREFILTER_CS');
    this._pipelines.irradiance = create('PMREM_IRRADIANCE_CS');
    this._pipelines.probe = create('PMREM_PROBE_CS');
    const atlasModule = this._gpu.createShaderModule({
      hlsl: PMREM_CUBE_UV_ATLAS_HLSL,
      entryPoint: 'PMREM_CUBE_UV_ATLAS_CS',
      target: 'cs_6_6',
      options: { hlslVersion: '2021', optimizationLevel: 3 },
    });
    this._pipelines.cubeUvAtlas = this._gpu.createComputePipeline({
      shader: atlasModule,
      bindless: true,
    });
    if (!this._probeBuffer?.handle) {
      this._probeBuffer = this._gpu.createBuffer({
        size: 256,
        usage:
          CASIMIR_GPU_USAGE.STORAGE |
          CASIMIR_GPU_USAGE.COPY_SRC |
          CASIMIR_GPU_USAGE.COPY_DST,
      });
    }
    return !!(
      this._pipelines.equirect?.handle &&
      this._pipelines.sky?.handle &&
      this._pipelines.room?.handle &&
      this._pipelines.ggx?.handle &&
      this._pipelines.irradiance?.handle &&
      this._pipelines.probe?.handle &&
      this._pipelines.cubeUvAtlas?.handle &&
      this._probeBuffer?.handle
    );
  }

  prepare() {
    return !this._disposed && this._ensurePipelines();
  }

  ensureCubeUvAtlas(environment, upload = null) {
    if (this._disposed || !environment || !this._ensurePipelines()) {
      return null;
    }
    const pmrem = environment.__casimirPmrem ?? null;
    const cached = pmrem?.cubeUvAtlas ??
      this._cubeUvAtlasCache.get(environment);
    if (cached?.gpuTexture?.handle && cached.stale !== true) return cached;
    if (cached?.gpuTexture?.handle) {
      this._owned.delete(cached.gpuTexture);
      this._gpu.destroy?.(cached.gpuTexture);
    }
    const resolved = upload ?? this._sourceCubemap(environment);
    const mips = Array.isArray(pmrem?.mips) && pmrem.mips.length > 0
      ? pmrem.mips
      : (resolved?.gpuTexture ? [{
          gpuTexture: resolved.gpuTexture,
          srv: Number(resolved.srv) >>> 0,
          width: Number(resolved.width || resolved.gpuTexture.width || 0),
        }] : []);
    if (mips.length === 0) return null;
    const baseWidth = Math.max(
      1,
      Number(mips[0]?.width || mips[0]?.gpuTexture?.width || 0),
    );
    const maxMip = Math.max(4, Math.floor(Math.log2(baseWidth)));
    const minMip = 4;
    const maxFace = 1 << maxMip;
    const width = 3 * maxFace;
    const height = 4 * maxFace;
    const atlasTexture = this._gpu.createTexture({
      width,
      height,
      format: 'rgba16float',
      mipLevels: 1,
      arrayLayers: 1,
      usage:
        CASIMIR_TEXTURE_USAGE.SAMPLED |
        CASIMIR_TEXTURE_USAGE.STORAGE,
    });
    if (!atlasTexture?.handle) return null;
    const destinationUav = Number(
      this._gpu.getDescriptorIndex(atlasTexture, 'uav'),
    ) >>> 0;
    const srv = Number(
      this._gpu.getDescriptorIndex(atlasTexture, 'srv'),
    ) >>> 0;
    const sourceResources = [];
    const sourceIds = new Array(8).fill(0);
    for (let index = 0; index < Math.min(8, mips.length); index++) {
      const mip = mips[index];
      const resource = mip.gpuTexture ?? mip;
      const sourceSrv = Number(mip.srv) || Number(
        this._gpu.getDescriptorIndex(resource, 'srv'),
      );
      sourceIds[index] = sourceSrv >>> 0;
      if (resource?.handle) sourceResources.push(resource);
    }
    if (!sourceIds.some(Boolean)) {
      this._gpu.destroy?.(atlasTexture);
      return null;
    }
    const constants = new Uint32Array(16);
    constants.set([
      width, height, maxMip, minMip, destinationUav,
      ...sourceIds,
    ], 0);
    if (!this.renderer.enqueuePrepassOps([{
      op: 'dispatchCompute',
      pipeline: this._pipelines.cubeUvAtlas,
      srvs: sourceResources,
      uavs: [atlasTexture],
      workgroups: [Math.ceil(width / 8), Math.ceil(height / 8), 1],
      constants,
    }])) {
      this._gpu.destroy?.(atlasTexture);
      return null;
    }
    const atlas = {
      gpuTexture: atlasTexture,
      srv,
      width,
      height,
      maxMip,
      minMip,
      version: String(environment.version || 0),
    };
    if (pmrem) pmrem.cubeUvAtlas = atlas;
    this._cubeUvAtlasCache.set(environment, atlas);
    this._owned.add(atlasTexture);
    this._stats.cubeUvAtlases =
      Number(this._stats.cubeUvAtlases || 0) + 1;
    return atlas;
  }

  advanceDeferredPrepass() {
    if (this._disposed || this._deferredJobs.length === 0) return;
    const nextJobs = [];
    for (const job of this._deferredJobs) {
      if (this.renderer._frameIndex <= job.createdFrame) {
        nextJobs.push(job);
        continue;
      }
      // Execute source -> GGX prefilter -> irradiance in ONE atomic command
      // list pass (with explicit UAV->SRV barriers on `base` via `srvs`) so a
      // fast renderer frame can never overwrite the source pass in frameCmds
      // before the GPU executes it.
      if (job.sourceStagePending) {
        let dispatched = false;
        if (job.sourceKind === 'equirectangular') {
          dispatched = this._dispatch(
            this._pipelines.equirect,
            job.sourceData,
            job.base,
            { faceSize: job.faceSize },
          );
          if (dispatched) this._stats.equirectangularToCube++;
        } else if (job.sourceKind === 'sky') {
          dispatched = this._dispatchSource(
            this._pipelines.sky,
            job.base,
            job.faceSize,
            job.sourceConstants,
          );
          if (dispatched) this._stats.proceduralSkyToCube++;
        } else if (job.sourceKind === 'room') {
          dispatched = this._dispatchSource(
            this._pipelines.room,
            job.base,
            job.faceSize,
            [],
          );
          if (dispatched) this._stats.roomEnvironmentToCube++;
        }
        if (!dispatched) {
          this._stats.failures++;
          nextJobs.push(job);
          continue;
        }
        job.sourceStagePending = false;
      }
      for (let mip = 1; mip < job.mips.length; mip++) {
        const destination = job.mips[mip];
        if (this._dispatch(
          this._pipelines.ggx,
          job.base,
          destination,
          {
            faceSize: destination.width,
            destinationMip: mip,
            sampleCount: this._plan.ggxLods[mip].sampleCount,
            flags: job.flags,
          },
        )) {
          continue;
        }
        this._stats.failures++;
      }
      if (this._dispatch(
        this._pipelines.irradiance,
        job.base,
        job.irradiance,
        {
          faceSize: job.irradiance.width,
          sampleCount: this._plan.irradiance.sampleCount,
          sourceMip: Math.min(3, job.mips.length - 1),
          flags: job.flags,
        },
      )) {
        this._stats.irradianceConvolutions++;
        if (job.facade?.__casimirPmrem) {
          job.facade.__casimirPmrem.probeReady = true;
          const atlas = job.facade.__casimirPmrem.cubeUvAtlas;
          if (atlas) atlas.stale = true;
          job.facade.__casimirPmrem.jobSpec = {
            base: job.base,
            mips: job.mips,
            irradiance: job.irradiance,
            sourceKind: job.sourceKind,
            sourceData: job.sourceData,
            sourceConstants: job.sourceConstants,
            faceSize: job.faceSize,
            flags: job.flags,
            needsSourceStage:
              job.sourceKind === 'equirectangular' ||
              job.sourceKind === 'sky' ||
              job.sourceKind === 'room',
          };
        }
      } else {
        this._stats.failures++;
      }
      this._stats.cubemapPrefilters++;
    }
    this._deferredJobs = nextJobs;
  }

  requeueFacadePrepass(facade) {
    const spec = facade?.__casimirPmrem?.jobSpec;
    if (this._disposed || !spec) return false;
    facade.__casimirPmrem.probeReady = false;
    this._deferredJobs.push({
      facade,
      base: spec.base,
      mips: spec.mips,
      irradiance: spec.irradiance,
      sourceKind: spec.sourceKind,
      sourceData: spec.sourceData,
      sourceConstants: spec.sourceConstants,
      faceSize: spec.faceSize,
      sourceStagePending: spec.needsSourceStage === true,
      sourceDispatchedFrame: null,
      flags: spec.flags,
      createdFrame: this.renderer._frameIndex - 1,
    });
    return true;
  }

  _dispatch(pipeline, source, destination, {
    faceSize,
    destinationMip = 0,
    sourceMip = 0,
    sampleCount = 1,
    flags = 0,
  }) {
    const sourceSrv = Number(source.srv) >>> 0;
    const destinationUav = Number(destination.uav) >>> 0;
    if (!sourceSrv || !destinationUav) return false;
    const constants = new Uint32Array(16);
    constants[0] = faceSize;
    constants[1] = destinationMip;
    constants[2] = sampleCount;
    constants[3] = sourceMip;
    constants[4] = sourceSrv;
    constants[5] = destinationUav;
    constants[6] = flags;
    const workgroups = [
      Math.ceil(faceSize / 8),
      Math.ceil(faceSize / 8),
      CUBE_FACE_COUNT,
    ];
    const srvResource = source?.handle
      ? source
      : (source?.gpuTexture?.handle ? source.gpuTexture : null);
    return this.renderer.enqueuePrepassOps([{
      op: 'dispatchCompute',
      pipeline,
      srvs: srvResource ? [srvResource] : [],
      uavs: [destination],
      workgroups,
      constants,
    }]);
  }

  _sourceEquirectangular(texture) {
    const upload = this.renderer.resolveEnvironmentTexture(texture);
    if (!upload || upload.isCube) return upload || null;
    return {
      ...upload,
      srv: Number(upload.srv) >>> 0,
      version: String(upload.version || texture?.version || 0),
    };
  }

  _sourceCubemap(texture) {
    const upload = this.renderer.resolveEnvironmentTexture(texture);
    if (!upload?.isCube) return null;
    return {
      ...upload,
      srv: Number(upload.srv) >>> 0,
      version: String(upload.version || texture?.version || 0),
    };
  }

  _dispatchSource(pipeline, destination, faceSize, constants) {
    const destinationUav = Number(destination.uav) >>> 0;
    if (!pipeline?.handle || !destinationUav) return false;
    const params = new Uint32Array(64);
    params[0] = faceSize;
    params[5] = destinationUav;
    for (let index = 0; index < constants.length; index++) {
      params[index + 8] = Number(constants[index]) >>> 0;
    }
    return this.renderer.enqueuePrepassOps([{
      op: 'dispatchCompute',
      pipeline,
      uavs: [destination],
      workgroups: [
        Math.ceil(faceSize / 8),
        Math.ceil(faceSize / 8),
        CUBE_FACE_COUNT,
      ],
      constants: params,
    }]);
  }

  _floatWords(values) {
    return new Uint32Array(Float32Array.from(
      values.map((value) => Number.isFinite(Number(value))
        ? Number(value)
        : 0),
    ).buffer);
  }

  fromEquirectangular(equirectangular, options = {}) {
    const source = this._sourceEquirectangular(equirectangular);
    if (!source?.srv || source.isCube) {
      return null;
    }
    return this._generate(source, 'equirectangular', {
      ...options,
      sourceTexture: equirectangular,
    });
  }

  fromCubemap(cubemap, options = {}) {
    const source = this._sourceCubemap(cubemap);
    if (!source?.srv) return null;
    return this._generate(source, 'cubemap', {
      ...options,
      sourceTexture: cubemap,
    });
  }

  fromSky(sky, options = {}) {
    const skyObject = isThreeSkyObject(sky) ? sky : findThreeSkyObject(sky);
    const parameters = extractThreeSkyParameters(skyObject);
    if (!parameters) return null;
    return this._generate({
      ...parameters,
      version: `three-sky:${parameters.signature}:${parameters.showSunDisc ? 1 : 0}`,
      cubeXFlip: false,
    }, 'sky', {
      ...options,
      sourceTexture: options.sourceTexture ?? skyObject,
      skyParameters: parameters,
    });
  }

  fromRoomEnvironment(scene = null, options = {}) {
    const environmentName =
      scene?.name === 'RoomEnvironment' ? 'RoomEnvironment' : 'SyntheticRoom';
    return this._generate({
      version: `${environmentName}:v1`,
      cubeXFlip: false,
    }, 'room', {
      ...options,
      sourceTexture: options.sourceTexture ?? scene,
    });
  }

  fromScene(scene, _sigma = 0, _near = 0.1, _far = 100, options = {}) {
    const skyObject = isThreeSkyObject(scene)
      ? scene
      : findThreeSkyObject(scene);
    if (skyObject) {
      return this.fromSky(skyObject, options);
    }
    if (scene?.name === 'RoomEnvironment') {
      return this.fromRoomEnvironment(scene, options);
    }
    const source = scene?.environment ?? scene?.background;
    if (source?.isCubeTexture === true) {
      return this.fromCubemap(source, options);
    }
    if (source?.isTexture === true) {
      return this.fromEquirectangular(source, options);
    }
    return null;
  }

  fromWebGlPmremTexture(sourceRenderer, pmremTexture) {
    if (this._disposed || !sourceRenderer || !pmremTexture) return null;
    const rt = pmremTexture.__casimirOwnerRenderTarget ??
      pmremTexture.__casimirRenderTargetOwner;
    if (!rt?.isWebGLCubeRenderTarget) return null;
    const gl = sourceRenderer.getContext?.();
    const fbTable = sourceRenderer.properties?.get?.(rt)?.__webglFramebuffer;
    if (!gl || !Array.isArray(fbTable) || fbTable.length !== CUBE_FACE_COUNT ||
        !Array.isArray(fbTable[0]) || fbTable[0].length < 2) {
      return null;
    }
    const baseSize = Math.max(8, Math.trunc(Number(rt.width) || 256));
    const cacheKey = [
      'webgl-pmrem',
      String(pmremTexture.uuid ?? pmremTexture.id ?? ''),
      Number(pmremTexture.version) || 0,
      baseSize,
    ].join(':');
    const cached = this._facadeCache.get(cacheKey);
    if (cached?.cacheKey === cacheKey) {
      this._stats.cacheHits++;
      return cached.facade;
    }
    try {
      gl.getExtension?.('EXT_color_buffer_float');
    } catch {}
    const readTarget = gl.READ_FRAMEBUFFER ?? gl.FRAMEBUFFER;
    const readBinding = gl.READ_FRAMEBUFFER_BINDING ?? gl.FRAMEBUFFER_BINDING;
    const prevReadFbo = gl.getParameter(readBinding);
    const maxLod = fbTable[0].length - 1;
    const isByte = Number(pmremTexture.type) === 1009;
    const owned = [];
    let maxLuma = 0;
    const uploadCubeFromLod = (srcLod) => {
      const clampedLod = Math.max(0, Math.min(maxLod, srcLod));
      const extent = Math.max(1, baseSize >> clampedLod);
      const cube = createCubeTexture(this._gpu, extent);
      if (!cube?.handle) return null;
      cube.uav = Number(this._gpu.getDescriptorIndex(cube, 'uav')) >>> 0;
      cube.srv = Number(this._gpu.getDescriptorIndex(cube, 'srv')) >>> 0;
      owned.push(cube);
      const texels = extent * extent * 4;
      const raw = isByte
        ? new Uint8Array(texels)
        : new Float32Array(texels);
      const half = new Uint16Array(texels);
      const halfBytes = new Uint8Array(
        half.buffer, half.byteOffset, half.byteLength,
      );
      for (let face = 0; face < CUBE_FACE_COUNT; face++) {
        const fbo = fbTable[face]?.[clampedLod];
        if (!fbo) return null;
        gl.bindFramebuffer(readTarget, fbo);
        gl.readPixels(
          0, 0, extent, extent,
          gl.RGBA, isByte ? gl.UNSIGNED_BYTE : gl.FLOAT, raw,
        );
        for (let i = 0; i < texels; i += 4) {
          const r = isByte ? raw[i] / 255 : raw[i];
          const g = isByte ? raw[i + 1] / 255 : raw[i + 1];
          const b = isByte ? raw[i + 2] / 255 : raw[i + 2];
          const a = isByte ? raw[i + 3] / 255 : raw[i + 3];
          const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (Number.isFinite(luma) && luma > maxLuma) maxLuma = luma;
          half[i] = floatToHalf(r);
          half[i + 1] = floatToHalf(g);
          half[i + 2] = floatToHalf(b);
          half[i + 3] = floatToHalf(Number.isFinite(a) ? a : 1);
        }
        if (!this._gpu.writeTexture(
          cube,
          {
            arrayLayer: face,
            width: extent,
            height: extent,
            bytesPerRow: extent * 8,
          },
          halfBytes,
        )) {
          return null;
        }
      }
      return cube;
    };
    try {
      const mips = [];
      for (let mip = 0; mip < PMREM_TABLE_MIP_COUNT; mip++) {
        const roughness = Math.min(1, mip * 0.2);
        const srcLod = Math.round(
          (1 - (1 - roughness) * (1 - roughness)) * maxLod,
        );
        const cube = uploadCubeFromLod(srcLod);
        if (!cube) throw new Error(`webgl-pmrem-mip-${mip}-upload-failed`);
        mips.push(cube);
      }
      const irradiance = uploadCubeFromLod(maxLod);
      if (!irradiance || maxLuma <= 0.0001) {
        throw new Error('webgl-pmrem-empty-or-black');
      }
      const base = mips[0];
      const tableData = new Uint32Array(PMREM_TABLE_WORDS);
      for (let mip = 0; mip < PMREM_TABLE_MIP_COUNT; mip++) {
        tableData[mip] = Number(mips[mip].srv) >>> 0;
      }
      tableData[PMREM_TABLE_IRRADIANCE_WORD] = Number(irradiance.srv) >>> 0;
      tableData[PMREM_TABLE_FLAGS_WORD] = 3;
      const table = this._gpu.createBuffer({
        size: PMREM_TABLE_WORDS * 4,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: tableData,
      });
      if (!table?.handle) throw new Error('webgl-pmrem-table-failed');
      table.srv = Number(this._gpu.getDescriptorIndex(table, 'srv')) >>> 0;
      owned.push(table);
      const facade = createFacade(pmremTexture, base, mips, irradiance, table);
      facade.__casimirPmrem.probeReady = true;
      facade.__casimirPmrem.directUpload = true;
      facade.__casimirPmrem.dispose = () => {
        const current = this._facadeCache.get(cacheKey);
        if (current?.facade === facade) this._facadeCache.delete(cacheKey);
        for (const resource of owned) {
          if (!this._owns(resource)) continue;
          this._gpu.destroy?.(resource);
          this._owned.delete(resource);
        }
      };
      for (const resource of owned) this._owned.add(resource);
      this._facadeCache.set(cacheKey, { cacheKey, facade });
      this._stats.generations++;
      return facade;
    } catch {
      for (const resource of owned) this._gpu.destroy?.(resource);
      return null;
    } finally {
      try {
        gl.bindFramebuffer(readTarget, prevReadFbo);
      } catch {}
    }
  }

  requestProbe(texture, options = {}) {
    const pmrem = texture?.__casimirPmrem;
    const source = options.sourceTexture
      ? this._sourceEquirectangular(options.sourceTexture)
      : pmrem?.probeSource;
    if (!source?.srv || !this._ensurePipelines()) return null;
    const buffer = this._probeBuffer;
    if (!buffer?.handle) return null;
    this._gpu.writeBuffer(
      buffer,
      0,
      new Uint32Array([0, 0, 0xffffffff, 0]),
    );
    const statsUav = Number(
      this._gpu.getDescriptorIndex(buffer, 'uav'),
    ) >>> 0;
    const requestId = this._probeRequestId++;
    const constants = new Uint32Array(16);
    constants[0] = Number(source.srv) >>> 0;
    constants[1] = statsUav;
    constants[2] = 32;
    constants[3] = source.cubeXFlip === true ? 1 : 0;
    constants[4] = source.isCube ? 0 : 1;
    const probeSrvs = [];
    const seenSrvHandles = new Set();
    const addProbeSrv = (candidate) => {
      const resource = candidate?.handle
        ? candidate
        : (candidate?.gpuTexture?.handle ? candidate.gpuTexture : null);
      if (resource?.handle && !seenSrvHandles.has(resource.handle)) {
        seenSrvHandles.add(resource.handle);
        probeSrvs.push(resource);
      }
    };
    addProbeSrv(source);
    if (Array.isArray(pmrem?.mips)) {
      for (const mipTex of pmrem.mips) addProbeSrv(mipTex);
    }
    const submitted = this.renderer.enqueuePrepassOps([
      {
        op: 'dispatchCompute',
        pipeline: this._pipelines.probe,
        srvs: probeSrvs,
        uavs: [buffer],
        workgroups: [4, 4, CUBE_FACE_COUNT],
        constants,
      },
      {
        op: 'readbackBuffer',
        buffer,
        offsetBytes: 0,
        dataBytes: 16,
        requestId,
      },
    ]);
    return {
      requestId,
      submitted,
      buffer,
      persistentBuffer: true,
    };
  }

  requestEquirectangularConversionProbe(texture, faceSize = 32) {
    const source = this._sourceEquirectangular(texture);
    if (!source?.srv || source.isCube || !this._ensurePipelines()) {
      return null;
    }
    const extent = Math.max(8, Math.trunc(faceSize));
    const destination = createCubeTexture(this._gpu, extent);
    if (!destination?.handle) return null;
    destination.uav = Number(
      this._gpu.getDescriptorIndex(destination, 'uav'),
    ) >>> 0;
    destination.srv = Number(
      this._gpu.getDescriptorIndex(destination, 'srv'),
    ) >>> 0;
    if (!this._dispatch(
      this._pipelines.equirect,
      source,
      destination,
      { faceSize: extent },
    )) {
      this._gpu.destroy?.(destination);
      return null;
    }
    const request = this.requestProbe({
      __casimirPmrem: {
        probeSource: {
          gpuTexture: destination,
          srv: destination.srv,
          isCube: true,
          cubeXFlip: false,
        },
      },
    });
    if (request) request.resourceToDispose = destination;
    return request;
  }

  pollProbe(request) {
    if (!request?.requestId) return null;
    const readback = this._gpu.getBufferReadback?.();
    if (!readback?.valid || readback.status !== 1 ||
        readback.requestId !== request.requestId ||
        Number(readback.dataBytes) < 16) {
      return null;
    }
    const values = new Uint32Array(
      readback.data.buffer,
      readback.data.byteOffset,
      4,
    );
    const count = Math.max(1, Number(values[3]) || 0);
    const scale = 16 / 65535;
    const result = Object.freeze({
      requestId: request.requestId,
      sampleCount: Number(values[3]) || 0,
      meanLuma: Number(values[0]) / count * scale,
      maxLuma: Number(values[1]) * scale,
      minLuma: Number(values[2]) * scale,
    });
    if (!request.persistentBuffer) {
      this._gpu.destroy?.(request.buffer);
    }
    if (request.resourceToDispose) {
      this._gpu.destroy?.(request.resourceToDispose);
    }
    return result;
  }

  _generate(source, sourceKind, options) {
    if (this._disposed || !this._ensurePipelines()) {
      this._stats.failures++;
      this._stats.lastFailure = 'pmrem-pipeline-unavailable';
      return null;
    }
    const faceSize = Math.max(
      8,
      Math.trunc(Number(options.cubeSize) || this._plan.cubeFaceSize),
    );
    const cacheKey = `${sourceKind}:${source.version}:${faceSize}`;
    const cached = this._facadeCache.get(cacheKey);
    if (cached?.cacheKey === cacheKey) {
      this._stats.cacheHits++;
      return cached.facade;
    }
    const sourceTexture = options.sourceTexture ?? source.probeSource ?? null;
    const owned = [];
    try {
      let base = null;
      let sourceStagePending = false;
      let sourceConstants = null;
      if (sourceKind === 'equirectangular') {
        base = createCubeTexture(this._gpu, faceSize);
        if (!base?.handle) throw new Error('pmrem-base-allocation-failed');
        base.uav = Number(this._gpu.getDescriptorIndex(base, 'uav')) >>> 0;
        base.srv = Number(this._gpu.getDescriptorIndex(base, 'srv')) >>> 0;
        owned.push(base);
        sourceStagePending = true;
      } else if (sourceKind === 'sky' || sourceKind === 'room') {
        base = createCubeTexture(this._gpu, faceSize);
        if (!base?.handle) throw new Error('pmrem-base-allocation-failed');
        base.uav = Number(this._gpu.getDescriptorIndex(base, 'uav')) >>> 0;
        base.srv = Number(this._gpu.getDescriptorIndex(base, 'srv')) >>> 0;
        owned.push(base);
        if (sourceKind === 'sky') {
          const sky = options.skyParameters ?? source;
          sourceConstants = [
            ...this._floatWords([...sky.sunPosition, sky.turbidity]),
            ...this._floatWords([
              Number(sky.rayleigh) || 0,
              0,
              0,
              sky.mieCoefficient,
            ]),
            ...this._floatWords([
              ...sky.up,
              sky.mieDirectionalG,
            ]),
            ...this._floatWords([
              ...sky.mieColor,
              sky.showSunDisc === false ? 0 : 1,
            ]),
            ...this._floatWords([
              ...sky.mieAlbedo,
              sky.absorptionScale,
            ]),
            ...this._floatWords([
              ...(sky.absorptionColor ?? [0.3125, 1, 0.04375]),
              0,
            ]),
          ];
        }
        sourceStagePending = true;
      } else {
        base = source;
      }

      const mips = [base];
      for (let mip = 1; mip < PMREM_TABLE_MIP_COUNT; mip++) {
        const extent = Math.max(1, faceSize >> mip);
        const destination = createCubeTexture(this._gpu, extent);
        if (!destination?.handle) {
          throw new Error(`pmrem-mip-${mip}-allocation-failed`);
        }
        destination.uav = Number(
          this._gpu.getDescriptorIndex(destination, 'uav'),
        ) >>> 0;
        destination.srv = Number(
          this._gpu.getDescriptorIndex(destination, 'srv'),
        ) >>> 0;
        owned.push(destination);
        mips.push(destination);
      }

      const irradianceSize = Math.max(
        8,
        Math.trunc(
          Number(options.irradianceSize) ||
          this._plan.irradianceFaceSize,
        ),
      );
      const irradiance = createCubeTexture(this._gpu, irradianceSize);
      if (!irradiance?.handle) {
        throw new Error('pmrem-irradiance-allocation-failed');
      }
      irradiance.uav = Number(
        this._gpu.getDescriptorIndex(irradiance, 'uav'),
      ) >>> 0;
      irradiance.srv = Number(
        this._gpu.getDescriptorIndex(irradiance, 'srv'),
      ) >>> 0;
      owned.push(irradiance);
      const tableData = new Uint32Array(PMREM_TABLE_WORDS);
      for (let mip = 0; mip < PMREM_TABLE_MIP_COUNT; mip++) {
        tableData[mip] = Number(mips[mip].srv) >>> 0;
      }
      tableData[PMREM_TABLE_IRRADIANCE_WORD] =
        Number(irradiance.srv) >>> 0;
      tableData[PMREM_TABLE_FLAGS_WORD] = 3;
      const table = this._gpu.createBuffer({
        size: PMREM_TABLE_WORDS * 4,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: tableData,
      });
      if (!table?.handle) throw new Error('pmrem-table-allocation-failed');
      table.srv = Number(
        this._gpu.getDescriptorIndex(table, 'srv'),
      ) >>> 0;
      owned.push(table);

      const facade = createFacade(
        sourceTexture,
        base,
        mips,
        irradiance,
        table,
      );
      facade.__casimirPmrem.dispose = () => {
        const current = this._facadeCache.get(cacheKey);
        if (current?.facade === facade) this._facadeCache.delete(cacheKey);
        for (const resource of owned) {
          if (!this._owns(resource)) continue;
          this._gpu.destroy?.(resource);
          this._owned.delete(resource);
        }
      };
      for (const resource of owned) this._owned.add(resource);
      this._deferredJobs.push({
        facade,
        base,
        mips,
        irradiance,
        sourceKind,
        sourceData: source,
        sourceConstants,
        faceSize,
        sourceStagePending,
        sourceDispatchedFrame: null,
        flags: source.cubeXFlip === true ? 1 : 0,
        createdFrame: this.renderer._frameIndex,
      });
      this._facadeCache.set(cacheKey, { cacheKey, facade });
      this._stats.generations++;
      return facade;
    } catch (error) {
      this._stats.failures++;
      this._stats.lastFailure = String(
        error?.message || 'pmrem-generation-failed',
      );
      for (const resource of owned) this._gpu.destroy?.(resource);
      return null;
    }
  }

  _owns(resource) {
    return this._owned.has(resource) || resource !== this.renderer?._gpu;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    for (const resource of this._owned) {
      this._gpu.destroy?.(resource);
    }
    this._owned.clear();
    this._deferredJobs = [];
    this._cache = new WeakMap();
    this._facadeCache.clear();
    this._cubeUvAtlasCache = new WeakMap();
    for (const pipeline of Object.values(this._pipelines)) {
      this._gpu.destroy?.(pipeline);
    }
    if (this._probeBuffer) {
      this._gpu.destroy?.(this._probeBuffer);
      this._probeBuffer = null;
    }
    this._pipelines = Object.create(null);
  }
}
