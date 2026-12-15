import { CASIMIR_GPU_USAGE } from '../../gpu/index.mjs';
import { attributeComponent } from './geometry_packer.mjs';

function finite(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function attributeRevision(attribute) {
  if (!attribute) return '0:0:0:0';
  return [
    Number(attribute.version) || 0,
    Number(attribute.count) || 0,
    Number(attribute.itemSize) || 0,
    Number(attribute.array?.length) || 0,
  ].join(':');
}

function geometryRevisionKey(geometry) {
  const attributes = geometry?.attributes ?? {};
  return [
    attributeRevision(attributes.position),
    attributeRevision(attributes.normal),
    attributeRevision(attributes.uv),
    attributeRevision(attributes.color),
    attributeRevision(attributes.tangent),
    attributeRevision(geometry?.index),
  ].join('|');
}

function matrixElements(value) {
  return value?.elements?.length >= 16 ? value.elements : value;
}

function multiplyColumnMajorInto(
  output,
  outputOffset,
  left,
  leftOffset,
  right,
  rightOffset,
) {
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let value = 0;
      for (let k = 0; k < 4; k++) {
        value += left[leftOffset + k * 4 + row] *
          right[rightOffset + column * 4 + k];
      }
      output[outputOffset + column * 4 + row] = value;
    }
  }
}

function matrixEqual(left, right) {
  if (!left || !right || left.length !== right.length) return false;
  for (let index = 0; index < left.length; index++) {
    if (Math.abs(left[index] - right[index]) > 1e-7) return false;
  }
  return true;
}

function encodeBatchColor(colorData, instanceIndex) {
  const offset = instanceIndex * 4;
  if (!colorData || offset + 3 >= colorData.length) return 0xffffffff;
  const component = (index) => Math.round(
    Math.max(0, Math.min(1, finite(colorData[offset + index], 1))) * 255,
  );
  return (
    component(0) |
    (component(1) << 8) |
    (component(2) << 16) |
    (component(3) << 24)
  ) >>> 0;
}

function encodeInstanceColor(instanceColor, instanceIndex) {
  if (!instanceColor?.array ||
      typeof instanceColor.array.length !== 'number') {
    return 0xffffffff;
  }
  const itemSize = Math.max(
    1,
    Math.trunc(Number(instanceColor.itemSize) || 3),
  );
  const component = (index, fallback) => {
    if (index >= itemSize) return fallback;
    const value = attributeComponent(
      instanceColor,
      instanceIndex,
      index,
      fallback,
    );
    return Math.round(
      Math.max(0, Math.min(1, finite(value, fallback))) * 255,
    );
  };
  return (
    component(0, 1) |
    (component(1, 1) << 8) |
    (component(2, 1) << 16) |
    (component(3, 1) << 24)
  ) >>> 0;
}

function rangedAttribute(attribute, start, count) {
  if (!attribute?.array || count <= 0) return null;
  return {
    array: attribute.array,
    itemSize: Math.max(1, Math.trunc(Number(attribute.itemSize) || 1)),
    normalized: attribute.normalized === true,
    count,
    version: Number(attribute.version) || 0,
    getX(index) { return attribute.getX(start + index); },
    getY(index) { return attribute.getY(start + index); },
    getZ(index) { return attribute.getZ(start + index); },
    getW(index) {
      return typeof attribute.getW === 'function'
        ? attribute.getW(start + index)
        : attribute.array[(start + index) * attribute.itemSize + 3];
    },
  };
}

function batchedSliceGeometry(geometry, range) {
  const vertexStart = Math.max(0, Math.trunc(Number(range?.vertexStart) || 0));
  const vertexCount = Math.max(0, Math.trunc(Number(range?.vertexCount) || 0));
  if (!geometry?.attributes?.position || vertexCount <= 0) return null;
  const attributes = {};
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const sliced = rangedAttribute(attribute, vertexStart, vertexCount);
    if (sliced) attributes[name] = sliced;
  }
  let index = null;
  if (geometry.index?.array) {
    const indexStart = Math.max(0, Math.trunc(Number(range?.indexStart) || 0));
    const indexCount = Math.max(
      0,
      Math.trunc(Number(range?.indexCount) || 0),
    );
    const adjusted = new Uint32Array(indexCount);
    for (let entry = 0; entry < indexCount; entry++) {
      adjusted[entry] = Math.max(
        0,
        Number(geometry.index.array[indexStart + entry] || 0) - vertexStart,
      );
    }
    index = {
      array: adjusted,
      count: adjusted.length,
      itemSize: 1,
      version: 0,
    };
  }
  const slice = {
    attributes,
    index,
    groups: [],
    userData: { casimirBatchedSlice: true },
  };
  return slice;
}

function batchGeometryAt(object, state, geometryId) {
  if (typeof object.getGeometryAt === 'function') {
    return object.getGeometryAt(geometryId);
  }
  const range = typeof object.getGeometryRangeAt === 'function'
    ? object.getGeometryRangeAt(geometryId, {})
    : object._geometryInfo?.[geometryId] ??
      object._reservedRanges?.[geometryId];
  if (!range) return null;
  const revision = geometryRevisionKey(object.geometry);
  const key = [
    geometryId,
    range.vertexStart,
    range.vertexCount,
    range.indexStart,
    range.indexCount,
    revision,
  ].join(':');
  let geometry = state.geometrySlices.get(key);
  if (!geometry) {
    geometry = batchedSliceGeometry(object.geometry, range);
    if (geometry) state.geometrySlices.set(key, geometry);
  }
  return geometry;
}

function createCacheState() {
  return {
    geometryRevision: '',
    instanceCount: -1,
    geometrySlices: new Map(),
    entries: [],
    matrixVersion: -1,
    colorVersion: -1,
    matrixDataLength: 0,
    colorDataLength: 0,
    matrixBuffer: null,
    matrixSrv: 0,
    colorBuffer: null,
    colorSrv: 0,
    objectWorldBuffer: null,
    objectWorldSrv: 0,
    objectWorld: new Float32Array(16),
    lastDispatchObjectWorld: new Float32Array(16),
    lastDispatchMatrixVersion: -1,
    lastDispatchColorVersion: -1,
    updateInputReady: false,
    unchangedInputFrames: 0,
    metaBuffer: null,
    metaSrv: 0,
    metaCapacity: 0,
  };
}

/**
 * Collect one Three.js BatchedMesh. Unchanged native batch inputs reuse the
 * cached entries and GPU descriptors; only dirty matrix, colour, visibility,
 * or geometry revisions take the rebuild/upload paths.
 */
export function collectBatchedMeshEntries(
  owner,
  object,
  addEntry,
  updates,
  entries,
) {
  const matrixData = object._matricesTexture?.image?.data;
  const count = Math.max(
    0,
    Math.trunc(finite(object.instanceCount, object.count)),
  );
  if (!owner.gpu?.isNative ||
      !matrixData ||
      count <= 0 ||
      typeof object.customSort === 'function') {
    const fallbackState = { geometrySlices: new Map() };
    const objectWorld = matrixElements(object.matrixWorld);
    const matrixElementsBuffer = new Float32Array(16);
    const matrixTarget = {
      elements: matrixElementsBuffer,
      fromArray(source, offset = 0) {
        for (let index = 0; index < 16; index++) {
          matrixElementsBuffer[index] = source[offset + index];
        }
        return this;
      },
    };
    const world = new Float32Array(16);
    for (let instanceId = 0; instanceId < count; instanceId++) {
      if (typeof object.getVisibleAt === 'function' &&
          object.getVisibleAt(instanceId) === false) {
        continue;
      }
      const geometryId = typeof object.getGeometryIdAt === 'function'
        ? object.getGeometryIdAt(instanceId)
        : instanceId;
      const geometry = batchGeometryAt(
        object,
        fallbackState,
        geometryId,
      );
      if (!geometry ||
          object.getMatrixAt(instanceId, matrixTarget) === false) {
        continue;
      }
      multiplyColumnMajorInto(
        world,
        0,
        objectWorld,
        0,
        matrixElementsBuffer,
        0,
      );
      addEntry({
        object,
        geometry: owner._geometry(geometry, object),
        material: Array.isArray(object.material)
          ? object.material[0]
          : object.material,
        world,
        sourceInstanceIndex: instanceId,
        instanceColor: encodeInstanceColor(object.instanceColor, instanceId),
      });
    }
    return;
  }

  let state = owner._batchedMeshCache?.get(object);
  if (!state) {
    state = createCacheState();
    owner._batchedMeshCache?.set(object, state);
  }

  const geometryRevision = geometryRevisionKey(object.geometry);
  const rebuild = object._visibilityChanged === true ||
    state.instanceCount !== count ||
    state.geometryRevision !== geometryRevision ||
    state.entries.length === 0;
  if (rebuild) {
    if (state.geometryRevision !== geometryRevision) {
      state.geometrySlices.clear();
    }
    state.entries.length = 0;
    const metadata = [];
    for (let instanceId = 0; instanceId < count; instanceId++) {
      const instanceInfo = object._instanceInfo?.[instanceId];
      if (instanceInfo?.active === false) continue;
      if (typeof object.getVisibleAt === 'function') {
        let visible = false;
        try {
          visible = object.getVisibleAt(instanceId) !== false;
        } catch {
          visible = false;
        }
        if (!visible) continue;
      }
      const geometryId = typeof object.getGeometryIdAt === 'function'
        ? object.getGeometryIdAt(instanceId)
        : instanceInfo?.geometryIndex ?? instanceId;
      const geometry = batchGeometryAt(object, state, geometryId);
      if (!geometry) continue;
      const world = new Float32Array(16);
      multiplyColumnMajorInto(
        world,
        0,
        object.matrixWorld.elements,
        0,
        matrixData,
        instanceId * 16,
      );
      const entry = addEntry({
        object,
        geometry: owner._geometry(geometry, object),
        material: Array.isArray(object.material)
          ? object.material[0]
          : object.material,
        world,
        sourceInstanceIndex: instanceId,
        instanceColor: encodeBatchColor(
          object._colorsTexture?.image?.data ?? object.instanceColor?.array,
          instanceId,
        ),
      });
      if (!entry) continue;
      entry.gpuDrivenBatch = true;
      entry.batchState = state;
      entry.batchInstanceId = instanceId;
      state.entries.push(entry);
      metadata.push(entry.instanceIndex, instanceId);
    }
    state.instanceCount = count;
    state.geometryRevision = geometryRevision;
    state.updateInputReady = false;
    object._visibilityChanged = false;
    const metaBytes = new Uint8Array(
      Math.max(8, metadata.length * Uint32Array.BYTES_PER_ELEMENT),
    );
    new Uint32Array(metaBytes.buffer).set(metadata);
    if (!state.metaBuffer || state.metaCapacity < metaBytes.byteLength) {
      if (state.metaBuffer) owner.gpu.destroy(state.metaBuffer);
      state.metaCapacity = Math.max(
        64,
        1 << Math.ceil(Math.log2(Math.max(64, metaBytes.byteLength))),
      );
      state.metaBuffer = owner.gpu.createBuffer({
        size: state.metaCapacity,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: new Uint8Array(state.metaCapacity),
      });
      state.metaSrv = state.metaBuffer?.handle
        ? owner.gpu.getDescriptorIndex(state.metaBuffer, 'srv')
        : 0;
      owner._resources.push(state.metaBuffer);
    }
    if (metaBytes.byteLength > 0) {
      owner.gpu.writeBuffer(state.metaBuffer, 0, metaBytes);
    }
  } else {
    for (const entry of state.entries) {
      entry.instanceIndex = entries.length;
      entries.push(entry);
    }
  }

  const matrixVersion = Number(object._matricesTexture?.version) || 0;
  if (!state.matrixBuffer ||
      state.matrixDataLength !== matrixData.byteLength) {
    if (state.matrixBuffer) owner.gpu.destroy(state.matrixBuffer);
    state.matrixDataLength = matrixData.byteLength;
    state.matrixBuffer = owner.gpu.createBuffer({
      size: Math.max(64, matrixData.byteLength),
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
      data: matrixData,
    });
    state.matrixSrv = state.matrixBuffer?.handle
      ? owner.gpu.getDescriptorIndex(state.matrixBuffer, 'srv')
      : 0;
    state.matrixVersion = matrixVersion;
    owner._resources.push(state.matrixBuffer);
  } else if (state.matrixVersion !== matrixVersion) {
    owner.gpu.writeBuffer(state.matrixBuffer, 0, matrixData);
    state.matrixVersion = matrixVersion;
  }

  const colorData = object._colorsTexture?.image?.data ?? null;
  if (colorData) {
    const colorVersion = Number(object._colorsTexture?.version) || 0;
    if (!state.colorBuffer ||
        state.colorDataLength !== colorData.byteLength) {
      if (state.colorBuffer) owner.gpu.destroy(state.colorBuffer);
      state.colorDataLength = colorData.byteLength;
      state.colorBuffer = owner.gpu.createBuffer({
        size: Math.max(16, colorData.byteLength),
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: colorData,
      });
      state.colorSrv = state.colorBuffer?.handle
        ? owner.gpu.getDescriptorIndex(state.colorBuffer, 'srv')
        : 0;
      state.colorVersion = colorVersion;
      owner._resources.push(state.colorBuffer);
    } else if (state.colorVersion !== colorVersion) {
      owner.gpu.writeBuffer(state.colorBuffer, 0, colorData);
      state.colorVersion = colorVersion;
    }
  }

  if (!state.objectWorldBuffer) {
    state.objectWorldBuffer = owner.gpu.createBuffer({
      size: 64,
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
      data: state.objectWorld,
    });
    state.objectWorldSrv = state.objectWorldBuffer?.handle
      ? owner.gpu.getDescriptorIndex(state.objectWorldBuffer, 'srv')
      : 0;
    owner._resources.push(state.objectWorldBuffer);
  }
  const worldSource = object.matrixWorld?.elements;
  let objectWorldChanged = false;
  if (worldSource?.length >= 16) {
    for (let index = 0; index < 16; index++) {
      const value = finite(worldSource[index]);
      if (state.objectWorld[index] !== value) {
        state.objectWorld[index] = value;
        objectWorldChanged = true;
      }
    }
    if (objectWorldChanged) {
      owner.gpu.writeBuffer(
        state.objectWorldBuffer,
        0,
        state.objectWorld,
      );
    }
  }
  const colorVersion = Number(object._colorsTexture?.version) || 0;
  const dispatchInputsChanged =
    !state.updateInputReady ||
    state.lastDispatchMatrixVersion !== matrixVersion ||
    state.lastDispatchColorVersion !== colorVersion ||
    !matrixEqual(state.lastDispatchObjectWorld, state.objectWorld);
  if (dispatchInputsChanged) {
    state.lastDispatchMatrixVersion = matrixVersion;
    state.lastDispatchColorVersion = colorVersion;
    state.lastDispatchObjectWorld.set(state.objectWorld);
    state.unchangedInputFrames = 0;
    state.updateInputReady = true;
  } else {
    state.unchangedInputFrames = Math.min(
      2,
      state.unchangedInputFrames + 1,
    );
  }
  if (state.entries.length > 0 &&
      state.matrixSrv && state.metaSrv && state.objectWorldSrv) {
    updates.push({
      state,
      count: state.entries.length,
      customSort: typeof object.customSort === 'function',
      idleSkip: state.unchangedInputFrames >= 2,
    });
  }
}
