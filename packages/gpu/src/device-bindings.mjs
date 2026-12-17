import { BinaryCommandEncoder } from '@casimir-gpu/gpu/binary-command-encoder';
import { createLegacyCommandEncoder } from './legacy-encoder.mjs';
import { makeResource, normalizeStencilCompare, normalizeStencilOp, unwrap } from './helpers.mjs';
import { BlasFlags } from './constants.mjs';

/**
 * Installs device diagnostics, encoding, submission, and synchronization helpers.
 * @param {Record<string, number | string | boolean | null>} device - Device facade.
 * @param {Record<string, number | string | boolean | null>} context - Native GPU and canvas context.
 */
export function installDeviceBindings(device, context) {
  Object.assign(device, {
        /**
         * Returns native GPU memory statistics.
         * @function
         * @name getMemoryStats
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {Record<string, number | string | boolean | null>} Returns the native state record described by this binding.
         */
    getMemoryStats() {
      if (context.raw && typeof context.raw.getMemoryStats === 'function') return context.raw.getMemoryStats();
      return {
        valid: false,
        transientHeapBytes: 0,
        transientSavedBytes: 0,
        textureCommittedBytes: 0,
        videoMemoryBudgetBytes: 0,
        videoMemoryUsageBytes: 0,
      };
    },

        /**
         * Returns native GPU pass timing data.
         * @function
         * @name getPassTimings
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {Record<string, number | string | boolean | null>|Array} Returns the native state record described by this binding.
         */
    getPassTimings() {
      if (!context.raw || typeof context.raw.getPassTimings !== 'function') return null;
      return context.raw.getPassTimings();
    },

        /**
         * Sets the physical size of the target canvas.
         * @param {number} width - Width in pixels.
         * @param {number} height - Height in pixels.
         * @function
         * @name setTargetCanvasSize
         * @memberof NativeGpuDevice#
         * @instance
         */
    setTargetCanvasSize(width, height) {
      if (!context.raw || typeof context.raw.setTargetCanvasSize !== 'function') return false;
      return !!context.raw.setTargetCanvasSize(
        Math.max(0, Math.trunc(Number(width) || 0)),
        Math.max(0, Math.trunc(Number(height) || 0)),
      );
    },

        /**
         * Uploads pixel data to a texture subresource.
         * @param {TextureResource|Handle} texture - GPU texture.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @param {ArrayBuffer|ArrayBufferView} data - Source binary data.
         * @function
         * @name writeTexture
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {boolean} Whether the condition holds.
         */
    writeTexture(texture, desc = {}, data) {
      if (!context.raw) return false;
      const rawWrite = context.raw.writeTexture;
      if (typeof rawWrite !== 'function') return false;
      return !!rawWrite(
        unwrap(texture),
        {
          mipLevel: desc.mipLevel || 0,
          arrayLayer: desc.arrayLayer || 0,
          originX: desc.originX || 0,
          originY: desc.originY || 0,
          width: desc.width || 0,
          height: desc.height || 0,
          bytesPerRow: desc.bytesPerRow || 0,
        },
        data,
      );
    },

        /**
         * Wraps an external WebGPU texture for native use.
         * @param {Record<string, number | string | boolean | null>} gpuTexture - Imported GPU texture.
         * @function
         * @name importWebGPUTexture
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {TextureResource} Created or resolved instance.
         */
    importWebGPUTexture(gpuTexture) {
      if (!context.raw || !gpuTexture) return makeResource(context.raw, 'texture', 0);
      const h = typeof context.raw.importWebGPUTexture === 'function'
        ? context.raw.importWebGPUTexture(gpuTexture)
        : 0;
      return makeResource(context.raw, 'texture', h);
    },

        /**
         * Wraps an external WebGPU buffer for native use.
         * @param {Record<string, number | string | boolean | null>} gpuBuffer - Imported GPU buffer.
         * @function
         * @name importWebGPUBuffer
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {BufferResource} Created or resolved instance.
         */
    importWebGPUBuffer(gpuBuffer) {
      if (!context.raw || !gpuBuffer) return makeResource(context.raw, 'buffer', 0);
      const h = typeof context.raw.importWebGPUBuffer === 'function'
        ? context.raw.importWebGPUBuffer(gpuBuffer)
        : 0;
      return makeResource(context.raw, 'buffer', h);
    },

        /**
         * Wraps an external GPU resource by label or type.
         * @param {string} label - Human-readable diagnostic label.
         * @param {boolean} isBuffer - Whether the imported resource is a buffer.
         * @function
         * @name importWebGpuResource
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {Resource} Created or resolved instance.
         */
    importWebGpuResource(label, isBuffer = false) {
      if (!context.raw || typeof context.raw.importWebGpuResource !== 'function') {
        return makeResource(context.raw, isBuffer ? 'buffer' : 'texture', 0);
      }
      const h = context.raw.importWebGpuResource(String(label || ''), !!isBuffer);
      return makeResource(context.raw, isBuffer ? 'buffer' : 'texture', h);
    },

        /**
         * Compiles a shader module from the supplied descriptor.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name createShaderModule
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {ShaderResource} Created or resolved instance.
         */
    createShaderModule(desc = {}) {
      const h = context.raw ? context.raw.createShaderModule(desc) : 0;
      context.state.lastCreatedShader = Number(h) >>> 0;
      return makeResource(context.raw, 'shader', h);
    },

        /**
         * Imports a shared Direct3D 11 texture.
         * @function
         * @name importD3D11SharedTexture
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {TextureResource} Created or resolved instance.
         */
    importD3D11SharedTexture() {
      if (!context.raw || typeof context.raw.importD3D11SharedTexture !== 'function') {
        return makeResource(context.raw, 'texture', 0);
      }
      return makeResource(context.raw, 'texture', context.raw.importD3D11SharedTexture());
    },

        /**
         * Creates a graphics pipeline state object.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name createGraphicsPipeline
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {PipelineResource} Created or resolved instance.
         */
    createGraphicsPipeline(desc = {}) {
      if (!context.raw || typeof context.raw.createGraphicsPipeline !== 'function') {
        return makeResource(context.raw, 'pipeline', 0);
      }
      const h = context.raw.createGraphicsPipeline({
        ...desc,
        vertexShader: unwrap(desc.vertexShader),
        fragmentShader: unwrap(desc.fragmentShader),
        inputStreams: Array.isArray(desc.inputStreams)
          ? desc.inputStreams.map((stream) => ({
              semanticName: String(stream?.semanticName || ''),
              semanticIndex: Number(stream?.semanticIndex) || 0,
              format: Number(stream?.format) || 0,
              inputSlot: Number(stream?.inputSlot) || 0,
              alignedByteOffset: Number(stream?.alignedByteOffset) || 0,
              stride: Number(stream?.stride) || 0,
              stepRate: Number(stream?.stepRate) || 0,
            }))
          : [],
      });
      return makeResource(context.raw, 'pipeline', h);
    },

        /**
         * Creates a bottom-level acceleration structure.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name createBLAS
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {BlasResource} Created or resolved instance.
         */
    createBLAS(desc = {}) {
      const flags = (desc.flags || 0) |
        (desc.allowUpdate ? BlasFlags.ALLOW_UPDATE : 0);
      const h = context.raw
        ? context.raw.createBLAS({
            vertexBuffer: unwrap(desc.vertexBuffer),
            vertexCount: desc.vertexCount || 0,
            vertexStride: desc.vertexStride || 12,
            vertexByteOffset: desc.vertexByteOffset || 0,
            indexBuffer: unwrap(desc.indexBuffer),
            indexByteOffset: desc.indexByteOffset || 0,
            indexCount: desc.indexCount || 0,
            flags,
            opaque: desc.opaque !== false,
            geometryFlags: desc.geometryFlags,
          })
        : 0;
      return makeResource(context.raw, 'blas', h);
    },

        /**
         * Creates a top-level acceleration structure.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name createTLAS
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {TlasResource} Created or resolved instance.
         */
    createTLAS(desc = {}) {
      const instances = (desc.instances || []).map((inst) => ({
        blas: unwrap(inst.blas),
        instanceId: inst.instanceId ?? 0,
        mask: inst.mask ?? 0xFF,
        flags: inst.flags ?? 0,
        transform: inst.transform ? Array.from(inst.transform) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
      }));
      const h = context.raw ? context.raw.createTLAS({ instances }) : 0;
      return makeResource(context.raw, 'tlas', h);
    },

        /**
         * Updates top-level acceleration-structure instances.
         * @param {TlasResource} tlas - Top-level acceleration structure.
         * @param {Record<string, number | string | boolean | null>[]} instances - Top-level instance records.
         * @function
         * @name updateTLAS
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {boolean} Whether the condition holds.
         */
    updateTLAS(tlas, instances = []) {
      if (!context.raw) return false;
      const mapped = instances.map((inst) => ({
        blas: unwrap(inst.blas),
        instanceId: inst.instanceId ?? 0,
        mask: inst.mask ?? 0xFF,
        flags: inst.flags ?? 0,
        transform: inst.transform ? Array.from(inst.transform) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
      }));
      return !!context.raw.updateTLAS(unwrap(tlas), mapped);
    },

        /**
         * Collects a completed buffer readback.
         * @function
         * @name getBufferReadback
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {ArrayBuffer|Record<string, number | string | boolean | null>} Returns the ArrayBuffer|Record<string, number | string | boolean | null> result.
         */
    getBufferReadback() {
      if (!context.raw || typeof context.raw.getBufferReadback !== 'function') {
        return null;
      }
      const result = context.raw.getBufferReadback();
      if (!result || !result.valid) return result ?? null;
      return {
        ...result,
        data: Uint8Array.from(result.data ?? []),
      };
    },

        /**
         * Reads a buffer range asynchronously.
         * @param {BufferResource} buffer - GPU buffer.
         * @param {number} offsetBytes - Byte offset.
         * @param {number} sizeBytes - Size in bytes.
         * @param {Record<string, number | string | boolean | null>} options - Optional settings.
         * @memberof NativeGpuDevice @method
         * @returns {Promise<ArrayBufferView>} Promise for the asynchronous result.
         */
    async readbackBufferAsync(buffer, offsetBytes = 0, sizeBytes = 0, options = {}) {
      const nativeBuffer = unwrap(buffer);
      const nativeOffset = Math.max(0, Math.trunc(Number(offsetBytes) || 0));
      const nativeSize = Math.max(0, Math.trunc(Number(sizeBytes) || 0));
      const maxAttempts = Math.max(1, Math.trunc(Number(options.maxAttempts) || 180));
      const intervalMs = Math.max(0, Number(options.intervalMs) || 16);
      const requestId = Number(options.requestId) || ((Math.random() * 0xFFFFFFFF) >>> 0) || 1;
      if (!context.raw || !nativeBuffer || !nativeSize ||
          typeof context.raw.submitBinaryCommands !== 'function') {
        throw new Error('Buffer readback requires an initialized native GPU device');
      }
      const encoder = new BinaryCommandEncoder(
        (bytes, active) => context.raw.submitBinaryCommands(bytes, active));
      encoder.readbackBuffer(nativeBuffer, { offsetBytes: nativeOffset, dataBytes: nativeSize, requestId });
      if (!encoder.submit(true)) throw new Error('Native GPU rejected the readback command');
      device.pumpFrame();
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const result = context.raw.getBufferReadback();
        if (result && Number(result.requestId) === requestId) {
          if (Number(result.status) === 2) throw new Error('Native GPU readback failed');
          if (Number(result.status) === 1) {
            const data = result.data instanceof Uint8Array
              ? result.data.slice(0, nativeSize)
              : Uint8Array.from(result.data || []).slice(0, nativeSize);
            if (data.byteLength !== nativeSize) throw new Error('Native GPU returned a short readback');
            return data;
          }
        }
        device.pumpFrame();
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
      throw new Error(`Buffer readback request ${requestId} timed out`);
    },

        /**
         * Creates a compute pipeline state object.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name createComputePipeline
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {PipelineResource} Created or resolved instance.
         */
    createComputePipeline(desc = {}) {
      const h = context.raw ? context.raw.createComputePipeline({
        shader: unwrap(desc.shader),
        bindless: desc.bindless ? 1 : 0,
      }) : 0;
      return makeResource(context.raw, 'pipeline', h);
    },

        /**
         * Creates a mesh-shader pipeline state object.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name createMeshPipeline
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {PipelineResource} Created or resolved instance.
         */
    createMeshPipeline(desc = {}) {
      const h = context.raw ? context.raw.createMeshPipeline({
        asShader: unwrap(desc.asShader),
        meshShader: unwrap(desc.meshShader),
        pixelShader: unwrap(desc.pixelShader),
        colorFormats: desc.colorFormats || ['bgra8unorm'],
        depthFormat: desc.depthFormat || 'invalid',
        blendMode: desc.blendMode || 'replace',
        cullMode: desc.cullMode || 'none',
        depthWrite: !!desc.depthWrite,
        depthCompare: desc.depthCompare || 'less',
        rasterFlags: desc.rasterFlags || 0,
        depthBias: Math.trunc(Number(desc.depthBias) || 0),
        slopeScaledDepthBias: Number(desc.slopeScaledDepthBias) || 0,
        depthBiasClamp: Number(desc.depthBiasClamp) || 0,
        colorWrite: desc.colorWrite !== false,
        disableColorWrite: desc.disableColorWrite === true,
        stencilEnable: !!(desc.stencilEnable ?? desc.stencilWrite),
        stencilWrite: desc.stencilWrite === true,
        stencilReadMask: Number(desc.stencilReadMask ?? 0xFF) & 0xFF,
        stencilWriteMask: Number(desc.stencilWriteMask ?? 0xFF) & 0xFF,
        stencilRef: Number(desc.stencilRef ?? 0) & 0xFF,
        stencilFunc: normalizeStencilCompare(
          desc.stencilFunc ?? desc.depthCompare, 'always'),
        stencilFailOp: normalizeStencilOp(
          desc.stencilFailOp ?? desc.stencilFail, 'keep'),
        stencilDepthFailOp: normalizeStencilOp(
          desc.stencilDepthFailOp ?? desc.stencilZFail, 'keep'),
        stencilPassOp: normalizeStencilOp(
          desc.stencilPassOp ?? desc.stencilZPass, 'keep'),
      }) : 0;
      return makeResource(context.raw, 'pipeline', h);
    },

        /**
         * Destroys a native resource.
         * @param {number} resource - GPU resource.
         * @function
         * @name destroy
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {boolean} Whether the condition holds.
         */
    destroy(resource) {
      if (!resource) return false;
      if (typeof resource === 'object' && typeof resource.destroy === 'function') {
        return resource.destroy();
      }
      return context.raw ? !!context.raw.destroy(unwrap(resource)) : false;
    },


        /**
         * Creates an encoder for native GPU commands.
         * @param {Record<string, number | string | boolean | null>} options - Optional settings.
         * @function
         * @name createCommandEncoder
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {BinaryCommandEncoder} Created or resolved instance.
         */
    createCommandEncoder(options = {}) {
      if (options.binary !== false) {
        return new BinaryCommandEncoder((bytes, active) =>
          context.raw?.submitBinaryCommands ? device.submitBinaryCommands(bytes, active) : false);
      }
      return createLegacyCommandEncoder(device, context);
    },

        /**
         * Submits object-form command records.
         * @param {Array|ArrayBufferView} commands - Recorded commands.
         * @param {boolean} active - Active submission flag.
         * @function
         * @name submitCommands
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {boolean} Whether the condition holds.
         */
    submitCommands(commands, active = true) {
      if (!context.raw || typeof context.raw.submitCommands !== 'function') return false;
      const normalized = (commands || []).map((command) => {
        if (!command || typeof command !== 'object') return command;
        const out = { ...command };
        if (Array.isArray(out.workgroups)) {
          out.x = Math.max(1, out.workgroups[0] | 0);
          out.y = Math.max(1, out.workgroups[1] | 0);
          out.z = Math.max(1, out.workgroups[2] | 0);
          delete out.workgroups;
        }
        const handleFields = [
          'pipeline', 'handle', 'source', 'colorIn', 'depth', 'mvec',
          'diffAlbedo', 'specAlbedo', 'normalRough', 'colorOut', 'tlas',
          'lightsBuffer', 'output', 'argsBuffer', 'countBuffer',
          'vertexBuffer', 'indexBuffer', 'buffer',
        ];
        for (const key of handleFields) {
          if (out[key] != null) out[key] = unwrap(out[key]);
        }
        if (Array.isArray(out.srvs)) out.srvs = out.srvs.map(unwrap);
        if (Array.isArray(out.uavs)) out.uavs = out.uavs.map(unwrap);
        return out;
      });
      const accepted = !!context.raw.submitCommands(normalized, !!active);
      if (accepted) device.pumpFrame();
      return accepted;
    },

        /**
         * Submits a binary command stream.
         * @param {Array|ArrayBufferView} commands - Recorded commands.
         * @param {boolean} active - Active submission flag.
         * @function
         * @name submitBinaryCommands
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {boolean} Whether the condition holds.
         */
    submitBinaryCommands(commands, active = true) {
      if (!context.raw || typeof context.raw.submitBinaryCommands !== 'function') return false;
      const isArrayBuffer =
        typeof ArrayBuffer !== 'undefined' && commands instanceof ArrayBuffer;
      const isView =
        typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(commands);
      if (!isArrayBuffer && !isView) return false;
      const deferred = active === 'defer';
      const accepted = !!context.raw.submitBinaryCommands(commands, active !== false);
      if (accepted && !deferred) device.pumpFrame();
      return accepted;
    },
  });
}
