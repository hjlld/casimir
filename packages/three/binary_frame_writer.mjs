import { CASIMIR_GPU_FRAME_OP } from '../gpu/index.mjs';

const HEADER_BYTES = 8;
const CREATE_BLAS_BYTES = 40;
const UPDATE_BLAS_BYTES = 36;
const READBACK_BUFFER_BYTES = 16;
const UPDATE_TLAS_BASE_BYTES = 12;
const TLAS_INSTANCE_BYTES = 64;
const BEGIN_RENDER_PASS_BYTES = 132;
const DISPATCH_COMPUTE_BYTES = 340;
const DISPATCH_MESH_BYTES = 276;
const EXECUTE_INDIRECT_BYTES = 288;
const COMPOSITE_CANVAS_BYTES = 16;
const RUN_DENOISER_BYTES = 340;
const TIMESTAMP_MARKER_BYTES = 40;
const TRANSIENT_TEXTURE_BYTES = 8;
const SET_VIEWPORT_SCISSOR_BYTES = 40;
const DRAW_INDEXED_CUSTOM_BYTES = 324;

function handleOf(value) {
  if (typeof value === 'number') return value >>> 0;
  return Number(value?.handle ?? 0) >>> 0;
}

function clampU32(value) {
  return Math.max(0, Math.trunc(Number(value) || 0)) >>> 0;
}

export class BinaryFrameCommandWriter {
  constructor(initialBytes = 4096) {
    this._capacity = Math.max(256, Math.trunc(initialBytes));
    this._buffer = new ArrayBuffer(this._capacity);
    this._view = new DataView(this._buffer);
    this._length = 0;
  }

  get byteLength() {
    return this._length;
  }

  reset() {
    this._length = 0;
    return this;
  }

  _ensure(bytes) {
    const required = this._length + bytes;
    if (required <= this._capacity) return;
    let capacity = this._capacity;
    while (capacity < required) capacity *= 2;
    const replacement = new ArrayBuffer(capacity);
    new Uint8Array(replacement).set(new Uint8Array(this._buffer, 0, this._length));
    this._buffer = replacement;
    this._view = new DataView(replacement);
    this._capacity = capacity;
  }

  _begin(op, payloadBytes) {
    const totalBytes = HEADER_BYTES + payloadBytes;
    this._ensure(totalBytes);
    const offset = this._length;
    this._view.setUint32(offset, op, true);
    this._view.setUint32(offset + 4, totalBytes, true);
    this._length += HEADER_BYTES;
    return offset + HEADER_BYTES;
  }

  _finish(op, payloadOffset, payloadBytes) {
    const expected = payloadOffset + payloadBytes;
    if (expected !== this._length) {
      throw new Error(`Casimir binary frame payload mismatch for opcode ${op}`);
    }
  }

  writeU32(value) {
    this._ensure(4);
    this._view.setUint32(this._length, clampU32(value), true);
    this._length += 4;
    return this;
  }

  writeI32(value) {
    this._ensure(4);
    this._view.setInt32(this._length, Math.trunc(Number(value) || 0), true);
    this._length += 4;
    return this;
  }

  writeF32(value) {
    this._ensure(4);
    this._view.setFloat32(this._length, Number(value) || 0, true);
    this._length += 4;
    return this;
  }

  _constants(values) {
    const source = values ?? [];
    const words = new Uint32Array(64);
    if (source instanceof Uint32Array) {
      words.set(source.subarray(0, Math.min(64, source.length)));
    } else if (source instanceof Float32Array) {
      const view = new DataView(source.buffer, source.byteOffset, source.byteLength);
      for (let index = 0; index < Math.min(64, source.length); index++) {
        words[index] = view.getUint32(index * 4, true);
      }
    } else if (ArrayBuffer.isView(source)) {
      const byteView = new DataView(source.buffer, source.byteOffset, source.byteLength);
      for (let index = 0; index < Math.min(64, Math.floor(source.byteLength / 4)); index++) {
        words[index] = byteView.getUint32(index * 4, true);
      }
    } else if (source instanceof ArrayBuffer) {
      const byteView = new DataView(source);
      for (let index = 0; index < Math.min(64, Math.floor(source.byteLength / 4)); index++) {
        words[index] = byteView.getUint32(index * 4, true);
      }
    } else if (Array.isArray(source)) {
      for (let index = 0; index < Math.min(64, source.length); index++) {
        words[index] = clampU32(source[index]);
      }
    }
    return words;
  }

  createBlas(descriptor = {}) {
    const offset = this._begin(
      CASIMIR_GPU_FRAME_OP.CREATE_BLAS,
      CREATE_BLAS_BYTES,
    );
    this.writeU32(handleOf(descriptor.handle));
    this.writeU32(
      handleOf(descriptor.vertexBuffer ?? descriptor.vertexBufferHandle),
    );
    this.writeU32(descriptor.vertexCount);
    this.writeU32(descriptor.vertexStride ?? 12);
    this.writeU32(
      handleOf(descriptor.indexBuffer ?? descriptor.indexBufferHandle),
    );
    this.writeU32(descriptor.indexCount);
    const fastBuild = descriptor.preferFastBuild ? 1 : 0;
    this.writeU32((descriptor.flags || 0) | fastBuild |
      (descriptor.allowUpdate ? 2 : 0));
    this.writeU32(descriptor.vertexByteOffset);
    this.writeU32(descriptor.indexByteOffset);
    const geometryFlags = descriptor.geometryFlags ??
      (descriptor.opaque === false ? 1 : 0);
    this.writeU32(geometryFlags);
    this._finish(
      CASIMIR_GPU_FRAME_OP.CREATE_BLAS,
      offset,
      CREATE_BLAS_BYTES,
    );
    return this;
  }

  updateBlas(descriptor = {}) {
    const offset = this._begin(
      CASIMIR_GPU_FRAME_OP.UPDATE_BLAS,
      UPDATE_BLAS_BYTES,
    );
    this.writeU32(handleOf(descriptor.handle));
    this.writeU32(
      handleOf(descriptor.vertexBuffer ?? descriptor.vertexBufferHandle),
    );
    this.writeU32(descriptor.vertexCount);
    this.writeU32(descriptor.vertexStride ?? 12);
    this.writeU32(
      handleOf(descriptor.indexBuffer ?? descriptor.indexBufferHandle),
    );
    this.writeU32(descriptor.indexCount);
    this.writeU32(descriptor.vertexByteOffset);
    this.writeU32(descriptor.indexByteOffset);
    this.writeU32(descriptor.geometryFlags);
    this._finish(
      CASIMIR_GPU_FRAME_OP.UPDATE_BLAS,
      offset,
      UPDATE_BLAS_BYTES,
    );
    return this;
  }

  updateTlas(descriptor = {}) {
    const instances = descriptor.instances ?? [];
    const payloadBytes =
      UPDATE_TLAS_BASE_BYTES + instances.length * TLAS_INSTANCE_BYTES;
    const offset = this._begin(CASIMIR_GPU_FRAME_OP.UPDATE_TLAS, payloadBytes);
    this.writeU32(handleOf(descriptor.tlas ?? descriptor.handle));
    this.writeU32(instances.length);
    this.writeU32(descriptor.bindlessToken || 0);
    for (const instance of instances) {
      this.writeU32(handleOf(instance.blas));
      this.writeU32(instance.instanceId ?? 0);
      this.writeU32(instance.mask ?? 0xFF);
      this.writeU32(instance.flags ?? 0);
      const transform = instance.transform ??
        [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
      for (let index = 0; index < 12; index++) {
        this.writeF32(transform[index]);
      }
    }
    this._finish(CASIMIR_GPU_FRAME_OP.UPDATE_TLAS, offset, payloadBytes);
    return this;
  }

  readbackBuffer(descriptor = {}) {
    const offset = this._begin(
      CASIMIR_GPU_FRAME_OP.READBACK_BUFFER,
      READBACK_BUFFER_BYTES,
    );
    this.writeU32(handleOf(descriptor.buffer ?? descriptor.handle));
    this.writeU32(descriptor.offsetBytes ?? 0);
    this.writeU32(descriptor.dataBytes ?? 0);
    this.writeU32(descriptor.requestId ?? 0);
    this._finish(
      CASIMIR_GPU_FRAME_OP.READBACK_BUFFER,
      offset,
      READBACK_BUFFER_BYTES,
    );
    return this;
  }

  beginRenderPass(desc) {
    const colors = (desc?.colors ?? []).slice(0, 4);
    const offset = this._begin(CASIMIR_GPU_FRAME_OP.BEGIN_RENDER_PASS, BEGIN_RENDER_PASS_BYTES);
    this.writeU32(colors.length);
    for (let index = 0; index < 4; index++) this.writeU32(handleOf(colors[index]?.texture));
    for (let index = 0; index < 4; index++) {
      this.writeU32(colors[index]?.loadOp === 'clear' ? 1 : colors[index] ? 0 : 0);
    }
    for (let index = 0; index < 4; index++) {
      const clear = colors[index]?.clear ?? [0, 0, 0, 1];
      for (let component = 0; component < 4; component++) {
        this.writeF32(clear[component] ?? (component === 3 ? 1 : 0));
      }
    }
    this.writeU32(handleOf(desc?.depth?.texture));
    this.writeU32(desc?.depth?.loadOp === 'clear' ? 1 : desc?.depth ? 0 : 0);
    this.writeF32(desc?.depth?.clear ?? 1);
    this.writeU32(0);
    this.writeU32(0);
    this.writeU32(0);
    this.writeU32(desc?.stencil?.loadOp === 'clear' ? 1 : 0);
    this.writeU32(Number(desc?.stencil?.clear ?? 0) & 0xFF);
    this._finish(CASIMIR_GPU_FRAME_OP.BEGIN_RENDER_PASS, offset, BEGIN_RENDER_PASS_BYTES);
    return this;
  }

  drawIndexedCustom(desc = {}) {
    const offset = this._begin(
      CASIMIR_GPU_FRAME_OP.DRAW_INDEXED,
      DRAW_INDEXED_CUSTOM_BYTES,
    );
    this.writeU32(handleOf(desc.pipeline));
    const vertexBuffers = Array.isArray(desc.vertexBuffers)
      ? desc.vertexBuffers : [];
    const vertexCount = Math.min(8, vertexBuffers.length);
    this.writeU32(vertexCount);
    for (let index = 0; index < 8; index++) {
      this.writeU32(index < vertexCount
        ? handleOf(vertexBuffers[index]) : 0);
    }
    for (let index = 0; index < 8; index++) {
      this.writeU32(index < vertexCount
        ? (desc.vertexBufferOffsets?.[index] || 0) : 0);
    }
    for (let index = 0; index < 8; index++) {
      this.writeU32(index < vertexCount
        ? (desc.vertexBufferStrides?.[index] || 0) : 0);
    }
    this.writeU32(handleOf(desc.indexBuffer));
    this.writeU32(desc.indexFormat || 0);
    this.writeU32(desc.indexOffsetBytes || 0);
    this.writeU32(desc.indexOrVertexCount || 0);
    this.writeU32(desc.instanceCount ?? 1);
    this.writeU32(desc.firstIndexOrVertex || 0);
    this.writeI32(desc.baseVertex || 0);
    for (let index = 0; index < 8; index++) {
      this.writeU32(handleOf(desc.cbvHandles?.[index]));
    }
    for (let index = 0; index < 8; index++) {
      this.writeU32(desc.cbvOffsets?.[index] || 0);
    }
    for (let index = 0; index < 16; index++) {
      this.writeU32(handleOf(desc.srvTextures?.[index]));
    }
    for (let index = 0; index < 16; index++) {
      this.writeU32(desc.samplerModes?.[index] || 0);
    }
    this._finish(
      CASIMIR_GPU_FRAME_OP.DRAW_INDEXED,
      offset,
      DRAW_INDEXED_CUSTOM_BYTES,
    );
    return this;
  }

  endRenderPass() {
    const offset = this._begin(CASIMIR_GPU_FRAME_OP.END_RENDER_PASS, 0);
    this._finish(CASIMIR_GPU_FRAME_OP.END_RENDER_PASS, offset, 0);
    return this;
  }

  setViewportScissor(desc = {}) {
    const offset = this._begin(
      CASIMIR_GPU_FRAME_OP.SET_VIEWPORT_SCISSOR,
      SET_VIEWPORT_SCISSOR_BYTES,
    );
    this.writeF32(desc.x);
    this.writeF32(desc.y);
    this.writeF32(desc.width);
    this.writeF32(desc.height);
    this.writeF32(desc.minDepth);
    this.writeF32(desc.maxDepth);
    this.writeI32(desc.scissorLeft);
    this.writeI32(desc.scissorTop);
    this.writeI32(desc.scissorRight);
    this.writeI32(desc.scissorBottom);
    this._finish(
      CASIMIR_GPU_FRAME_OP.SET_VIEWPORT_SCISSOR,
      offset,
      SET_VIEWPORT_SCISSOR_BYTES,
    );
    return this;
  }

  acquireTransientTexture(texture) {
    const offset = this._begin(
      CASIMIR_GPU_FRAME_OP.ACQUIRE_TRANSIENT_TEXTURE,
      TRANSIENT_TEXTURE_BYTES,
    );
    this.writeU32(handleOf(texture));
    this.writeU32(0);
    this._finish(
      CASIMIR_GPU_FRAME_OP.ACQUIRE_TRANSIENT_TEXTURE,
      offset,
      TRANSIENT_TEXTURE_BYTES,
    );
    return this;
  }

  releaseTransientTexture(texture) {
    const offset = this._begin(
      CASIMIR_GPU_FRAME_OP.RELEASE_TRANSIENT_TEXTURE,
      TRANSIENT_TEXTURE_BYTES,
    );
    this.writeU32(handleOf(texture));
    this.writeU32(0);
    this._finish(
      CASIMIR_GPU_FRAME_OP.RELEASE_TRANSIENT_TEXTURE,
      offset,
      TRANSIENT_TEXTURE_BYTES,
    );
    return this;
  }

  dispatchCompute(desc) {
    const offset = this._begin(CASIMIR_GPU_FRAME_OP.DISPATCH_COMPUTE, DISPATCH_COMPUTE_BYTES);
    const workgroups = desc?.workgroups ?? [1, 1, 1];
    const srvs = (desc?.srvs ?? []).slice(0, 8);
    const uavs = (desc?.uavs ?? []).slice(0, 8);
    const constants = this._constants(desc?.constants);
    let constantCount = 0;
    if (desc?.constants?.length !== undefined) {
      constantCount = Math.min(64, desc.constants.length);
    } else if (desc?.constants?.byteLength !== undefined) {
      constantCount = Math.min(64, Math.floor(desc.constants.byteLength / 4));
    } else if (Array.isArray(desc?.constants)) {
      constantCount = Math.min(64, desc.constants.length);
    }
    this.writeU32(handleOf(desc?.pipeline));
    for (let index = 0; index < 8; index++) this.writeU32(handleOf(srvs[index]));
    for (let index = 0; index < 8; index++) this.writeU32(handleOf(uavs[index]));
    this.writeU32(Math.max(1, workgroups[0] | 0));
    this.writeU32(Math.max(1, workgroups[1] | 0));
    this.writeU32(Math.max(1, workgroups[2] | 0));
    this.writeU32(constantCount);
    for (let index = 0; index < 64; index++) this.writeU32(constants[index]);
    this._finish(CASIMIR_GPU_FRAME_OP.DISPATCH_COMPUTE, offset, DISPATCH_COMPUTE_BYTES);
    return this;
  }

  dispatchMesh(desc) {
    const offset = this._begin(CASIMIR_GPU_FRAME_OP.DISPATCH_MESH, DISPATCH_MESH_BYTES);
    const workgroups = desc?.workgroups ?? [1, 1, 1];
    const constants = this._constants(desc?.constants);
    let constantCount = 0;
    if (desc?.constants?.length !== undefined) {
      constantCount = Math.min(64, desc.constants.length);
    } else if (desc?.constants?.byteLength !== undefined) {
      constantCount = Math.min(64, Math.floor(desc.constants.byteLength / 4));
    }
    this.writeU32(handleOf(desc?.pipeline));
    this.writeU32(Math.max(1, workgroups[0] | 0));
    this.writeU32(Math.max(1, workgroups[1] | 0));
    this.writeU32(Math.max(1, workgroups[2] | 0));
    this.writeU32(constantCount);
    for (let index = 0; index < 64; index++) this.writeU32(constants[index]);
    this._finish(CASIMIR_GPU_FRAME_OP.DISPATCH_MESH, offset, DISPATCH_MESH_BYTES);
    return this;
  }

  runDenoiserPass(desc = {}) {
    const offset = this._begin(
      CASIMIR_GPU_FRAME_OP.RUN_DENOISER,
      RUN_DENOISER_BYTES,
    );
    const backend = desc.backend === 'dlss_rr'
      ? 2
      : desc.backend === 'dlss_sr'
        ? 3
      : desc.backend === 'fsr3'
        ? 1
        : 0;
    this.writeU32(backend);
    this.writeU32(handleOf(desc.colorIn));
    this.writeU32(handleOf(desc.depth));
    this.writeU32(handleOf(desc.mvec));
    this.writeU32(handleOf(desc.diffAlbedo));
    this.writeU32(handleOf(desc.specAlbedo));
    this.writeU32(handleOf(desc.normalRough));
    this.writeU32(handleOf(desc.colorOut));
    this.writeU32(desc.resetHistory ? 1 : 0);
    this.writeF32(desc.jitterX);
    this.writeF32(desc.jitterY);
    this.writeF32(desc.frameTimeDeltaMs ?? 16.67);
    this.writeU32(handleOf(desc.specHitDist));
    this.writeU32(desc.depthInverted ? 1 : 0);
    this.writeU32(desc.dlssMode || 1);
    this.writeU32(desc.viewMatrix && desc.projMatrix ? 1 : 0);
    const writeMatrix = (values) => {
      for (let index = 0; index < 16; index++) {
        this.writeF32(values?.[index]);
      }
    };
    writeMatrix(desc.viewMatrix);
    writeMatrix(desc.projMatrix);
    writeMatrix(desc.prevViewMatrix);
    writeMatrix(desc.prevProjMatrix);
    for (let index = 0; index < 4; index++) {
      this.writeF32(desc.cameraPos?.[index]);
    }
    this.writeF32(desc.sharpness ?? 0);
    this._finish(
      CASIMIR_GPU_FRAME_OP.RUN_DENOISER,
      offset,
      RUN_DENOISER_BYTES,
    );
    return this;
  }

  timestampMarker(passId, phase, name) {
    const offset = this._begin(
      CASIMIR_GPU_FRAME_OP.TIMESTAMP_MARKER,
      TIMESTAMP_MARKER_BYTES,
    );
    this.writeU32(passId);
    this.writeU32(phase === 1 ? 1 : 0);
    const encoded = new TextEncoder().encode(String(name || ''));
    for (let index = 0; index < 32; index++) {
      const value = index < encoded.length && encoded[index] < 0x80
        ? encoded[index]
        : 0;
      this._ensure(1);
      this._view.setUint8(this._length++, value);
    }
    this._finish(
      CASIMIR_GPU_FRAME_OP.TIMESTAMP_MARKER,
      offset,
      TIMESTAMP_MARKER_BYTES,
    );
    return this;
  }

  executeIndirect(desc) {
    const offset = this._begin(CASIMIR_GPU_FRAME_OP.EXECUTE_INDIRECT, EXECUTE_INDIRECT_BYTES);
    const constants = this._constants(desc?.constants);
    let constantCount = 0;
    if (desc?.constants?.length !== undefined) {
      constantCount = Math.min(64, desc.constants.length);
    } else if (desc?.constants?.byteLength !== undefined) {
      constantCount = Math.min(64, Math.floor(desc.constants.byteLength / 4));
    }
    this.writeU32(desc?.kind === 'mesh' ? 1 : 0);
    this.writeU32(handleOf(desc?.pipeline));
    this.writeU32(handleOf(desc?.argsBuffer));
    this.writeU32(clampU32(desc?.argsOffsetBytes));
    this.writeU32(Math.max(1, clampU32(desc?.maxCommandCount || 1)));
    this.writeU32(handleOf(desc?.countBuffer));
    this.writeU32(clampU32(desc?.countOffsetBytes));
    this.writeU32(constantCount);
    for (let index = 0; index < 64; index++) this.writeU32(constants[index]);
    this._finish(CASIMIR_GPU_FRAME_OP.EXECUTE_INDIRECT, offset, EXECUTE_INDIRECT_BYTES);
    return this;
  }

  compositeToCanvas(desc) {
    const offset = this._begin(CASIMIR_GPU_FRAME_OP.COMPOSITE_CANVAS, COMPOSITE_CANVAS_BYTES);
    const mode = desc?.mode === 'alpha' ? 1 : desc?.mode === 'additive' ? 2 : 0;
    this.writeU32(handleOf(desc?.source));
    this.writeU32(mode);
    this.writeF32(desc?.opacity ?? 1);
    this.writeU32(0);
    this._finish(CASIMIR_GPU_FRAME_OP.COMPOSITE_CANVAS, offset, COMPOSITE_CANVAS_BYTES);
    return this;
  }

  toUint8Array() {
    return new Uint8Array(this._buffer, 0, this._length);
  }
}

export const BINARY_FRAME_SIZES = Object.freeze({
  CREATE_BLAS_BYTES,
  UPDATE_BLAS_BYTES,
  READBACK_BUFFER_BYTES,
  UPDATE_TLAS_BASE_BYTES,
  TLAS_INSTANCE_BYTES,
  BEGIN_RENDER_PASS_BYTES,
  DISPATCH_COMPUTE_BYTES,
  DISPATCH_MESH_BYTES,
  EXECUTE_INDIRECT_BYTES,
  COMPOSITE_CANVAS_BYTES,
  RUN_DENOISER_BYTES,
  TIMESTAMP_MARKER_BYTES,
  TRANSIENT_TEXTURE_BYTES,
  SET_VIEWPORT_SCISSOR_BYTES,
});
