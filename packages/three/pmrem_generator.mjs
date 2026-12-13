import {
  CASIMIR_GPU_USAGE,
  CASIMIR_TEXTURE_USAGE,
} from '../gpu/index.mjs';
import {
  PMREM_HLSL,
  createPmremDispatchPlan,
} from './passes/pmrem_compute_pass.mjs';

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
      CASIMIR_TEXTURE_USAGE.STORAGE,
  });
  texture.width = extent;
  texture.height = extent;
  texture.isCube = true;
  return texture;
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
    this._owned = new Set();
    this._pipelines = Object.create(null);
    this._probeRequestId = 1;
    this._deferredJobs = [];
    this._disposed = false;
    this._stats = {
      generations: 0,
      cacheHits: 0,
      equirectangularToCube: 0,
      cubemapPrefilters: 0,
      irradianceConvolutions: 0,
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
        this._pipelines.ggx &&
        this._pipelines.irradiance &&
        this._pipelines.probe) {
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
    this._pipelines.ggx = create('PMREM_GGX_PREFILTER_CS');
    this._pipelines.irradiance = create('PMREM_IRRADIANCE_CS');
    this._pipelines.probe = create('PMREM_PROBE_CS');
    return !!(
      this._pipelines.equirect?.handle &&
      this._pipelines.ggx?.handle &&
      this._pipelines.irradiance?.handle
      && this._pipelines.probe?.handle
    );
  }

  prepare() {
    return !this._disposed && this._ensurePipelines();
  }

  advanceDeferredPrepass() {
    if (this._disposed || this._deferredJobs.length === 0) return;
    const ready = [];
    this._deferredJobs = this._deferredJobs.filter((job) => {
      if (this.renderer._frameIndex <= job.createdFrame) return true;
      ready.push(job);
      return false;
    });
    for (const job of ready) {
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
          sourceMip: Math.max(0, PMREM_TABLE_MIP_COUNT - 2),
          flags: job.flags,
        },
      )) {
        this._stats.irradianceConvolutions++;
        if (job.facade?.__casimirPmrem) {
          job.facade.__casimirPmrem.probeReady = true;
        }
      } else {
        this._stats.failures++;
      }
      this._stats.cubemapPrefilters++;
    }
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
    return this.renderer.enqueuePrepassOps([{
      op: 'dispatchCompute',
      pipeline,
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

  fromScene(scene, _sigma = 0, _near = 0.1, _far = 100, options = {}) {
    const source = scene?.environment ?? scene?.background;
    if (source?.isCubeTexture === true) {
      return this.fromCubemap(source, options);
    }
    if (source?.isTexture === true) {
      return this.fromEquirectangular(source, options);
    }
    return null;
  }

  requestProbe(texture, options = {}) {
    const pmrem = texture?.__casimirPmrem;
    const source = options.sourceTexture
      ? this._sourceEquirectangular(options.sourceTexture)
      : pmrem?.probeSource;
    if (!source?.srv || !this._ensurePipelines()) return null;
    const buffer = this._gpu.createBuffer({
      size: 16,
      usage:
        CASIMIR_GPU_USAGE.STORAGE |
        CASIMIR_GPU_USAGE.COPY_SRC |
        CASIMIR_GPU_USAGE.COPY_DST,
      data: new Uint32Array([0, 0, 0xffffffff, 0]),
    });
    if (!buffer?.handle) return null;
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
    const submitted = this.renderer.enqueuePrepassOps([
      {
        op: 'dispatchCompute',
        pipeline: this._pipelines.probe,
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
    this._gpu.destroy?.(request.buffer);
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
      if (sourceKind === 'equirectangular') {
        base = createCubeTexture(this._gpu, faceSize);
        if (!base?.handle) throw new Error('pmrem-base-allocation-failed');
        base.uav = Number(this._gpu.getDescriptorIndex(base, 'uav')) >>> 0;
        base.srv = Number(this._gpu.getDescriptorIndex(base, 'srv')) >>> 0;
        owned.push(base);
        const dispatched = this._dispatch(
          this._pipelines.equirect,
          source,
          base,
          { faceSize },
        );
        if (!dispatched) {
          throw new Error('pmrem-equirectangular-dispatch-failed');
        }
        this._stats.equirectangularToCube++;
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
    for (const pipeline of Object.values(this._pipelines)) {
      this._gpu.destroy?.(pipeline);
    }
    this._pipelines = Object.create(null);
  }
}
