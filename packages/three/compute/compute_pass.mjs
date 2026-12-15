function positiveInteger(value) {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) && number > 0 ? number : 1;
}

function normalizeWorkgroups(value) {
  const groups = Array.isArray(value) ? value : [value, 1, 1];
  return [
    positiveInteger(groups[0]),
    positiveInteger(groups[1]),
    positiveInteger(groups[2]),
  ];
}

function copyConstants(constants) {
  if (constants == null) return null;
  if (constants instanceof ArrayBuffer) return constants.slice(0);
  if (ArrayBuffer.isView(constants)) {
    if (typeof constants.slice === 'function') return constants.slice();
    return new Uint8Array(
      constants.buffer.slice(
        constants.byteOffset,
        constants.byteOffset + constants.byteLength,
      ),
    );
  }
  return Array.from(constants);
}

function destroyResource(gpu, resource) {
  if (!resource) return;
  try {
    if (typeof gpu?.destroy === 'function') gpu.destroy(resource);
    else resource.destroy?.();
  } catch {}
}

function compileError(stage, diagnostic) {
  const message = String(
    diagnostic?.message ||
    diagnostic?.error ||
    diagnostic?.errors?.[0] ||
    '',
  );
  const suffix = message ? `: ${message}` : '';
  const error = new Error(`CasimirComputePass ${stage} failed${suffix}`);
  error.name = 'CasimirComputeShaderError';
  error.stage = stage;
  error.diagnostic = diagnostic ?? null;
  return error;
}

function failedDiagnostic(diagnostic) {
  if (!diagnostic || typeof diagnostic !== 'object') return false;
  return diagnostic.ok === false ||
    diagnostic.success === false ||
    Number(diagnostic.errorCount) > 0;
}

function normalizeQueueOperation(value, fallbackQueue) {
  if (!value) return null;
  const descriptor = typeof value === 'object'
    ? value
    : { queue: fallbackQueue, fence: value };
  if (!descriptor.fence) {
    throw new TypeError('compute queue fence operations require a fence');
  }
  return {
    queue: descriptor.queue === 'direct' ? 'direct' : fallbackQueue,
    fence: descriptor.fence,
    value: Math.max(0, Math.trunc(Number(descriptor.value) || 0)),
  };
}

function queueOperations(value, fallbackQueue) {
  if (!value) return [];
  return (Array.isArray(value) ? value : [value])
    .map((item) => normalizeQueueOperation(item, fallbackQueue))
    .filter(Boolean);
}

function resolveBinding(binding, gpu) {
  if (binding == null) return binding;
  if (binding.isCasimirStorageBuffer === true ||
      binding.isCasimirVideoTexture === true ||
      typeof binding.ensureGpu === 'function') {
    const resource = binding.ensureGpu(gpu);
    if (!resource) {
      throw new Error('CasimirComputePass binding is not available on native GPU');
    }
    return resource;
  }
  return binding;
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

/**
 * Reusable native compute pass for fixed-slot or SM 6.6 Bindless dispatches.
 * Meshlet geometry culling stays on the native AS/MS path.
 */
export class CasimirComputePass {
  constructor(options = {}) {
    this.hlsl = String(options.hlsl || '');
    this.dxil = options.dxil ?? null;
    this.entryPoint = String(options.entryPoint || 'CSMain');
    this.target = String(options.target || 'cs_6_6');
    this.bindless = options.bindless !== false;
    this.workgroups = normalizeWorkgroups(options.workgroups || [1, 1, 1]);
    this.constants = copyConstants(options.constants);
    this.srvs = Array.from(options.srvs || []);
    this.uavs = Array.from(options.uavs || []);
    this.indirectArgs = options.indirectArgs ?? null;
    this.asyncQueue = options.asyncQueue === true;
    this.name = String(options.name || '');
    this.shader = null;
    this.pipeline = null;
    this.gpu = null;
    this._disposed = false;
  }

  setWorkgroups(x, y = 1, z = 1) {
    this.workgroups = normalizeWorkgroups([x, y, z]);
    return this;
  }

  setConstants(constants) {
    this.constants = copyConstants(constants);
    return this;
  }

  setBindings({ srvs, uavs } = {}) {
    if (srvs !== undefined) this.srvs = Array.from(srvs || []);
    if (uavs !== undefined) this.uavs = Array.from(uavs || []);
    return this;
  }

  ensurePipeline(gpu = this.gpu) {
    if (this._disposed) {
      throw new Error('CasimirComputePass has been disposed');
    }
    if (!gpu || gpu.isNative !== true) return null;
    if (this.pipeline && this.gpu === gpu) return this.pipeline;
    if (this.pipeline || this.shader) this.disposeResources();
    this.gpu = gpu;
    const shaderDescriptor = {
      hlsl: this.hlsl,
      entryPoint: this.entryPoint,
      target: this.target,
      name: this.name,
    };
    if (this.dxil != null) shaderDescriptor.dxil = this.dxil;
    const shader = gpu.createShaderModule(shaderDescriptor);
    const diagnostic = gpu.getLastShaderDiag?.();
    if (failedDiagnostic(diagnostic) || !shader?.handle) {
      destroyResource(gpu, shader);
      throw compileError('shader compilation', diagnostic);
    }
    this.shader = shader;
    const pipeline = gpu.createComputePipeline({
      shader,
      bindless: this.bindless,
    });
    if (!pipeline?.handle) {
      destroyResource(gpu, pipeline);
      this.shader = null;
      destroyResource(gpu, shader);
      throw compileError('pipeline creation', gpu.getLastShaderDiag?.());
    }
    this.pipeline = pipeline;
    return pipeline;
  }

  record(encoder, gpu = this.gpu, overrides = {}) {
    const pipeline = this.ensurePipeline(gpu);
    if (!pipeline || !encoder) return null;
    const groups = hasOwn(overrides, 'workgroups')
      ? normalizeWorkgroups(overrides.workgroups)
      : this.workgroups;
    const constants = hasOwn(overrides, 'constants')
      ? overrides.constants
      : this.constants;
    const srvs = (hasOwn(overrides, 'srvs') ? overrides.srvs : this.srvs)
      .map((binding) => resolveBinding(binding, gpu));
    const uavs = (hasOwn(overrides, 'uavs') ? overrides.uavs : this.uavs)
      .map((binding) => resolveBinding(binding, gpu));
    const descriptor = {
      pipeline,
      workgroups: groups,
      constants,
      srvs,
      uavs,
    };
    const indirect = hasOwn(overrides, 'indirectArgs')
      ? overrides.indirectArgs
      : this.indirectArgs;
    const asynchronous = hasOwn(overrides, 'asyncQueue')
      ? overrides.asyncQueue === true
      : this.asyncQueue;
    if (indirect != null) {
      if (asynchronous) {
        throw new Error('Indirect compute cannot be recorded on the async queue');
      }
      const indirectDescriptor = indirect?.argsBuffer
        ? { ...indirect }
        : { argsBuffer: indirect };
      const argsBuffer = resolveBinding(indirectDescriptor.argsBuffer, gpu);
      const indirectCommand = {
        ...indirectDescriptor,
        kind: 'compute',
        pipeline,
        argsBuffer,
        maxCommandCount: Math.max(
          1,
          Math.trunc(Number(indirectDescriptor.maxCommandCount) || 1),
        ),
        constants: hasOwn(indirectDescriptor, 'constants')
          ? indirectDescriptor.constants
          : constants,
      };
      if (indirectDescriptor.countBuffer != null) {
        indirectCommand.countBuffer = resolveBinding(
          indirectDescriptor.countBuffer,
          gpu,
        );
      }
      const result = encoder.executeIndirect(indirectCommand);
      return result === undefined ? encoder : result;
    }
    let result;
    if (asynchronous) {
      result = encoder.dispatchAsyncCompute(descriptor);
      const signals = queueOperations(overrides.queueSignal, 'async');
      const waits = queueOperations(overrides.queueWait, 'direct');
      for (const operation of signals) {
        encoder.queueSignal(operation.queue, operation.fence, operation.value);
      }
      for (const operation of waits) {
        encoder.queueWait(operation.queue, operation.fence, operation.value);
      }
    } else {
      result = encoder.dispatchCompute(descriptor);
    }
    return result === undefined ? encoder : result;
  }

  dispatch(gpu = this.gpu, overrides = {}) {
    if (!gpu || gpu.isNative !== true) return false;
    const encoder = gpu.createCommandEncoder?.();
    if (!encoder) return false;
    this.record(encoder, gpu, overrides);
    return encoder.submit?.(true) === true;
  }

  disposeResources() {
    const gpu = this.gpu;
    const pipeline = this.pipeline;
    const shader = this.shader;
    this.pipeline = null;
    this.shader = null;
    destroyResource(gpu, pipeline);
    destroyResource(gpu, shader);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.disposeResources();
    this.gpu = null;
  }
}
