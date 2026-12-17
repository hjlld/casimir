import { makeHardwareRecorder, makeResource, normalizeTextureFormat, unwrap } from './helpers.mjs';

function textureResource(raw, handle, descriptor) {
  const resource = makeResource(raw, 'texture', handle);
  const metadata = {
    width: Math.max(0, Math.trunc(Number(descriptor.width) || 0)),
    height: Math.max(0, Math.trunc(Number(descriptor.height) || 0)),
    depthOrArrayLayers: Math.max(1, Math.trunc(
      Number(descriptor.depthOrArrayLayers ?? descriptor.arrayLayers ?? 1) || 1,
    )),
    mipLevelCount: Math.max(1, Math.trunc(
      Number(descriptor.mipLevelCount ?? descriptor.mipLevels ?? 1) || 1,
    )),
    format: descriptor.format,
  };
  for (const [key, value] of Object.entries(metadata)) {
    Object.defineProperty(resource, key, {
      get: () => value,
      enumerable: true,
      configurable: false,
    });
  }
  return Object.freeze(resource);
}

/**
 * Installs buffer, texture, pipeline, acceleration-structure, and resource helpers.
 * @param {Record<string, number | string | boolean | null>} device - Device facade.
 * @param {Record<string, number | string | boolean | null>} context - Native GPU and canvas context.
 */
export function installResourceBindings(device, context) {
  Object.assign(device, {
        /**
         * Creates a native buffer resource.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name createBuffer
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {BufferResource} Created or resolved instance.
         */
    createBuffer(desc = {}) {
      const h = context.raw ? context.raw.createBuffer({
        ...desc,
        size: desc.size ?? desc.sizeBytes ?? 0,
      }) : 0;
      return makeResource(context.raw, 'buffer', h);
    },

        /**
         * Uploads bytes to a native buffer.
         * @param {BufferResource} buffer - GPU buffer.
         * @param {number} offsetBytes - Byte offset.
         * @param {ArrayBuffer|ArrayBufferView} data - Source binary data.
         * @function
         * @name writeBuffer
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {boolean} Whether the condition holds.
         */
    writeBuffer(buffer, offsetBytes, data) {
      if (!context.raw) return false;
      return !!context.raw.writeBuffer(unwrap(buffer), offsetBytes || 0, data);
    },

        /**
         * Transfers an authorized asset into a buffer.
         * @param {string} assetUri - Authorized asset URI.
         * @param {BufferResource} dstBuffer - Destination GPU buffer.
         * @param {Record<string, number | string | boolean | null>} options - Optional settings.
         * @function
         * @name loadAssetToBuffer
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {boolean} Whether the condition holds.
         */
    loadAssetToBuffer(assetUri, dstBuffer, options = {}) {
      if (!context.raw || typeof context.raw.loadAssetToBuffer !== 'function') return false;
      return !!context.raw.loadAssetToBuffer(
        String(assetUri || ''),
        unwrap(dstBuffer),
        {
          bufferOffset: options.bufferOffset || 0,
          fileOffset: options.fileOffset || 0,
          byteSize: options.byteSize || 0,
          compression: options.compression || 'none',
          uncompressedSize: options.uncompressedSize || 0,
        },
      );
    },

        /**
         * Transfers an authorized asset into a texture.
         * @param {string} assetUri - Authorized asset URI.
         * @param {TextureResource} dstTexture - Destination GPU texture.
         * @param {Record<string, number | string | boolean | null>} options - Optional settings.
         * @function
         * @name loadAssetToTexture
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {boolean} Whether the condition holds.
         */
    loadAssetToTexture(assetUri, dstTexture, options = {}) {
      if (!context.raw || typeof context.raw.loadAssetToTexture !== 'function') return false;
      return !!context.raw.loadAssetToTexture(
        String(assetUri || ''),
        unwrap(dstTexture),
        {
          mipLevel: options.mipLevel || 0,
          arrayLayer: options.arrayLayer || 0,
          originX: options.originX || 0,
          originY: options.originY || 0,
          width: options.width || 0,
          height: options.height || 0,
          bytesPerRow: options.bytesPerRow || 0,
          fileOffset: options.fileOffset || 0,
          byteSize: options.byteSize || 0,
          compression: options.compression || 'none',
          uncompressedSize: options.uncompressedSize || 0,
        },
      );
    },

        /**
         * Creates a timeline fence.
         * @param {number} initialValue - Initial timeline value.
         * @function
         * @name createFence
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {FenceResource} Created or resolved instance.
         */
    createFence(initialValue = 0) {
      const h = context.raw && typeof context.raw.createFence === 'function'
        ? context.raw.createFence(initialValue) : 0;
      return makeResource(context.raw, 'fence', h);
    },

        /**
         * Creates a hardware video recorder.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name createHardwareRecorder
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {RecorderResource} Created or resolved instance.
         */
    createHardwareRecorder(desc = {}) {
      const h = context.raw && typeof context.raw.createHardwareRecorder === 'function'
        ? context.raw.createHardwareRecorder(desc) : 0;
      return makeHardwareRecorder(context.raw, h);
    },

        /**
         * Adds an authorized audio track to a recorder.
         * @param {RecorderResource} recorder - Hardware recorder.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name addRecorderAudioTrack
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {boolean} Whether the condition holds.
         */
    addRecorderAudioTrack(recorder, desc = {}) {
      if (recorder && typeof recorder.addAudioTrack === 'function') {
        return recorder.addAudioTrack(desc);
      }
      if (!context.raw || typeof context.raw.addRecorderAudioTrack !== 'function') return false;
      return !!context.raw.addRecorderAudioTrack(unwrap(recorder), {
        assetUri: String(desc.assetUri ?? ''),
        startSec: Number(desc.startSec ?? 0),
        volume: Number(desc.volume ?? 1),
        loop: desc.loop === true,
      });
    },

        /**
         * Submits a color texture to a hardware recorder.
         * @param {RecorderResource} recorder - Hardware recorder.
         * @param {TextureResource|Handle} texture - GPU texture.
         * @param {number} frameIndex - Target frame index.
         * @function
         * @name recordTexture
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {boolean} Whether the condition holds.
         */
    recordTexture(recorder, texture, frameIndex = 0) {
      if (!context.raw || typeof context.raw.recordTexture !== 'function') return false;
      return !!context.raw.recordTexture(
        unwrap(recorder), unwrap(texture), frameIndex || 0,
      );
    },

        /**
         * Finalizes a hardware recorder.
         * @param {RecorderResource} recorder - Hardware recorder.
         * @function
         * @name finishHardwareRecorder
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {boolean} Whether the condition holds.
         */
    finishHardwareRecorder(recorder) {
      if (!context.raw || typeof context.raw.finishHardwareRecorder !== 'function') return false;
      return !!context.raw.finishHardwareRecorder(unwrap(recorder));
    },

        /**
         * Returns recorder encoding and capability statistics.
         * @param {RecorderResource} recorder - Hardware recorder.
         * @function
         * @name getRecorderStats
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {Record<string, number | string | boolean | null>} Returns the native state record described by this binding.
         */
    getRecorderStats(recorder) {
      if (!context.raw || typeof context.raw.getRecorderStats !== 'function') {
        return {
          backend: 'unavailable',
          zeroCopyInput: false,
          cpuPixelReadback: false,
          encodedFrames: 0,
          droppedFrames: 0,
          avgEncodeMs: 0,
          codec: '',
          hdr10Bit: false,
        };
      }
      return context.raw.getRecorderStats(unwrap(recorder));
    },

        /**
         * Creates a hardware-decoded video texture.
         * @param {string} assetUri - Authorized asset URI.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name createVideoTexture
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {TextureResource} Created or resolved instance.
         */
    createVideoTexture(assetUri, desc = {}) {
      const descriptor = {
        width: desc.width || 0,
        height: desc.height || 0,
        frameIndex: desc.frameIndex || 0,
      };
      if (desc.loop !== undefined) descriptor.loop = desc.loop === true;
      if (desc.autoplay !== undefined) {
        descriptor.autoplay = desc.autoplay === true;
      }
      if (desc.muted !== undefined) descriptor.muted = desc.muted === true;
      if (desc.colorMetadata !== undefined) {
        descriptor.colorMetadata = desc.colorMetadata;
      }
      const h = context.raw && typeof context.raw.createVideoTexture === 'function'
        ? context.raw.createVideoTexture(String(assetUri || ''), descriptor)
        : 0;
      return {
        ...makeResource(context.raw, 'texture', h),
        width: desc.width || 0,
        height: desc.height || 0,
        colorMetadata: desc.colorMetadata,
      };
    },

        /**
         * Creates a ray-tracing pipeline from shader and output descriptors.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name createRayTracingPipeline
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {PipelineResource} Created or resolved instance.
         */
    createRayTracingPipeline(desc = {}) {
      const create = context.raw?.createRayTracingPipeline ?? context.raw?.createRtPipeline;
      const normalized = {
        ...desc,
        rayGenShader: unwrap(desc.rayGenShader),
        missShader: unwrap(desc.missShader),
        closestHitShader: unwrap(desc.closestHitShader),
        anyHitShader: unwrap(desc.anyHitShader),
      };
      const h = typeof create === 'function' ? create.call(context.raw, normalized) : 0;
      return makeResource(context.raw, 'pipeline', h);
    },

        /**
         * Alias for createRayTracingPipeline.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name createRtPipeline
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {PipelineResource} Created or resolved instance.
         */
    createRtPipeline(desc = {}) {
      return device.createRayTracingPipeline(desc);
    },

        /**
         * Refits an updatable bottom-level acceleration structure.
         * @param {BlasResource} blas - Bottom-level acceleration structure.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name updateBLAS
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {boolean} Whether the condition holds.
         */
    updateBLAS(blas, desc = {}) {
      const encoder = device.createCommandEncoder({ binary: true });
      encoder.updateBLAS(blas, desc);
      return encoder.submit(true);
    },

        /**
         * Creates a native texture resource.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name createTexture
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {TextureResource} Created or resolved instance.
         */
    createTexture(desc = {}) {
      const normalized = desc.format === undefined
        ? desc
        : { ...desc, format: normalizeTextureFormat(desc.format) };
      const h = context.raw ? context.raw.createTexture(normalized) : 0;
      return textureResource(context.raw, h, normalized);
    },

        /**
         * Creates a pooled transient texture.
         * @param {Record<string, number | string | boolean | null>} desc - Descriptor values.
         * @function
         * @name createTransientTexture
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {TextureResource} Created or resolved instance.
         */
    createTransientTexture(desc = {}) {
      const normalized = desc.format === undefined
        ? desc
        : { ...desc, format: normalizeTextureFormat(desc.format) };
      const h = context.raw && typeof context.raw.createTransientTexture === 'function'
        ? context.raw.createTransientTexture(normalized) : 0;
      return textureResource(context.raw, h, normalized);
    },

        /**
         * Transcodes and uploads compressed texture data.
         * @param {ArrayBuffer|ArrayBufferView} data - Source binary data.
         * @function
         * @name transcodeAndUploadCompressedTexture
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {TextureResource} Created or resolved instance.
         */
    transcodeAndUploadCompressedTexture(data) {
      const h = context.raw &&
        typeof context.raw.transcodeAndUploadCompressedTexture === 'function'
        ? context.raw.transcodeAndUploadCompressedTexture(data)
        : 0;
      return makeResource(context.raw, 'texture', h);
    },

        /**
         * Decodes and uploads compressed image data.
         * @param {Record<string, number | string | boolean | null>} descriptor - Texture descriptor.
         * @function
         * @name decodeAndUploadCompressedTexture
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {TextureResource} Created or resolved instance.
         */
    decodeAndUploadCompressedTexture(descriptor = {}) {
      const h = context.raw &&
        typeof context.raw.decodeAndUploadCompressedTexture === 'function'
        ? context.raw.decodeAndUploadCompressedTexture(descriptor)
        : 0;
      return makeResource(context.raw, 'texture', h);
    },

        /**
         * Returns asynchronous compressed-texture upload state.
         * @param {TextureResource|Handle} texture - GPU texture.
         * @function
         * @name getCompressedTextureState
         * @memberof NativeGpuDevice#
         * @instance
         * @returns {Record<string, number | string | boolean | null>} Returns the native state record described by this binding.
         */
    getCompressedTextureState(texture) {
      if (!context.raw ||
          typeof context.raw.getCompressedTextureState !== 'function') {
        return {
          valid: false,
          ready: false,
          failed: true,
          error: 'native compressed transcoder unavailable',
        };
      }
      return context.raw.getCompressedTextureState(unwrap(texture));
    },

  });
}
