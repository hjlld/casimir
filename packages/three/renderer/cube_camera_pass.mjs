// Dynamic CubeCamera resource allocation, binding, and prepass recording.

import {
  CASIMIR_GPU_USAGE,
  CASIMIR_TEXTURE_USAGE,
} from '../../gpu/index.mjs';
import {
  CUBE_FACE_COUNT,
  CUBE_FACE_MASK_ALL,
  extractReversedZFrustumPlanes,
  maxWorldScale,
  transformColumnMajorPoint,
} from './constants.mjs';

export function recordCubeCaptureProbe(renderer, encoder, binary) {
    const probe = renderer._cubeCaptureProbeOp;
    if (!probe) return;
    const readback = {
      buffer: renderer._cubeCaptureProbeBuffer,
      offsetBytes: 0,
      dataBytes: probe.dataBytes,
      requestId: probe.requestId,
    };
    if (binary) {
      renderer._writer.dispatchCompute(probe);
      renderer._writer.readbackBuffer(readback);
    } else {
      encoder.dispatchCompute(probe);
      encoder.readbackBuffer(
        renderer._cubeCaptureProbeBuffer,
        readback,
      );
    }
    renderer._cubeCaptureProbeOp = null;
  }

export function ensureDynamicCubeCaptureResources(renderer, size) {
    size = Math.max(1, Math.trunc(Number(size) || 256));
    const current = renderer._dynamicCubeCapture;
    if (current?.size === size) return current;
    if (current) {
      for (const resource of [
        current.color,
        current.depth,
        current.environment,
        current.mipTable,
        ...(current.mipCubes ?? []),
        current.visiblePairs,
        ...(current.faceVisiblePairs ?? []).map((entry) => entry?.buffer),
      ]) {
        if (resource) renderer._gpu.destroy(resource);
      }
    }
    const color = renderer._gpu.createTexture({
      width: size,
      height: size,
      format: 'rgba16float',
      mipLevels: 1,
      arrayLayers: 1,
      usage:
        CASIMIR_TEXTURE_USAGE.SAMPLED |
        CASIMIR_TEXTURE_USAGE.STORAGE |
        CASIMIR_TEXTURE_USAGE.RENDER_ATTACHMENT,
    });
    const depth = renderer._gpu.createTexture({
      width: size,
      height: size,
      format: 'depth32float',
      mipLevels: 1,
      arrayLayers: 1,
      usage:
        CASIMIR_TEXTURE_USAGE.DEPTH_STENCIL |
        CASIMIR_TEXTURE_USAGE.SAMPLED,
    });
    const environment = renderer._gpu.createTexture({
      width: size,
      height: size,
      format: 'rgba16float',
      mipLevels: 9,
      arrayLayers: 6,
      isCube: true,
      usage:
        CASIMIR_TEXTURE_USAGE.SAMPLED |
        CASIMIR_TEXTURE_USAGE.STORAGE,
    });
    const mipCubes = [];
    for (let mip = 1; mip < 9; mip++) {
      const extent = Math.max(1, size >> mip);
      const mipTexture = renderer._gpu.createTexture({
        width: extent,
        height: extent,
        format: 'rgba16float',
        mipLevels: 1,
        arrayLayers: 6,
        isCube: true,
        usage:
          CASIMIR_TEXTURE_USAGE.SAMPLED |
          CASIMIR_TEXTURE_USAGE.STORAGE,
      });
      if (!mipTexture?.handle) break;
      mipTexture.width = extent;
      mipTexture.height = extent;
      mipTexture.isCube = true;
      mipCubes.push(mipTexture);
    }
    if (!color?.handle || !depth?.handle || !environment?.handle ||
        mipCubes.length !== 8) {
      for (const resource of [color, depth, environment, ...mipCubes]) {
        if (resource) renderer._gpu.destroy(resource);
      }
      return null;
    }
    environment.width = size;
    environment.height = size;
    environment.isCube = true;
    const environmentSrv =
      Number(renderer._gpu.getDescriptorIndex(environment, 'srv')) >>> 0;
    const mipSrv = [
      environmentSrv,
      ...mipCubes.map(
        (texture) => Number(renderer._gpu.getDescriptorIndex(texture, 'srv')) >>> 0,
      ),
    ];
    const mipUav = mipCubes.map(
      (texture) => Number(renderer._gpu.getDescriptorIndex(texture, 'uav')) >>> 0,
    );
    const mipTable = renderer._gpu.createBuffer({
      size: mipSrv.length * 4,
      usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
      data: new Uint32Array(mipSrv),
    });
    if (!mipTable?.handle) {
      for (const resource of [color, depth, environment, ...mipCubes]) {
        if (resource) renderer._gpu.destroy(resource);
      }
      return null;
    }
    const capture = {
      size,
      color,
      depth,
      environment,
      mipCubes,
      mipSrv,
      mipUav,
      mipTable,
      mipTableSrv:
        Number(renderer._gpu.getDescriptorIndex(mipTable, 'srv')) >>> 0,
      colorSrv: Number(renderer._gpu.getDescriptorIndex(color, 'srv')) >>> 0,
      colorUav: Number(renderer._gpu.getDescriptorIndex(color, 'uav')) >>> 0,
      environmentSrv,
      environmentUav:
        Number(renderer._gpu.getDescriptorIndex(environment, 'uav')) >>> 0,
      visiblePairs: null,
      visiblePairsSrv: 0,
      visiblePairCount: -1,
      faceVisiblePairs: [],
      lastFaceMaskCounts: [0, 0, 0, 0, 0, 0],
      version: 0,
    };
    renderer._dynamicCubeCapture = capture;
    return capture;
  }

export function bindDynamicCubeCameraTexture(renderer, update, capture) {
    const texture = update.target?.texture;
    if (!texture) return false;
    const external = {
      gpuTexture: capture.environment,
      srv: capture.environmentSrv,
      width: capture.size,
      height: capture.size,
      mipLevels: 9,
      arrayLayers: 6,
      isCube: true,
      cubeXFlip: false,
      isDynamicCubeCamera: true,
      materialMipTableSrv: capture.mipTableSrv,
      uploadReported: true,
      environment: true,
      version: `dynamic-cube:${capture.environmentSrv}:${capture.version}`,
    };
    texture.__casimirExternalEnvironment = external;
    renderer._bridge?.invalidateEnvironmentSync?.();
    return true;
  }

export function recordDynamicCubeCameraPrepass(renderer, encoder, binary, tables) {
    renderer._cubeCameraPrepassInvocationCount++;
    const update = renderer._pendingCubeCameraUpdate;
    if (!update) return 0;
    renderer._pendingCubeCameraUpdate = null;
    const frame = tables;
    const frameTables = frame ? renderer._activeTables(frame) : null;
    if (renderer._layer2.dxrReflections) {
      renderer._cubeCameraFallbackReason = 'dxr-reflections-active';
      renderer._stats.cubeCameraDxrBypassCount =
        Number(renderer._stats.cubeCameraDxrBypassCount || 0) + 1;
      return 0;
    }
    if (!renderer._cubeForwardPipeline?.handle ||
        !renderer._cubeSkyPipeline?.handle ||
        !renderer._cubeFaceCopyPipeline?.handle ||
        !renderer._cubeFaceMipPipeline?.handle) {
      renderer._cubeCameraFallbackReason = 'native-cube-camera-pipeline-unavailable';
      return 0;
    }
    const sourcePairs = tables?.drawEntries?.length
      ? tables.drawEntries
      : renderer._bridge?._combinedGeometry?.drawEntries?.length
        ? renderer._bridge._combinedGeometry.drawEntries
        : renderer._bridge?._lastFrame?.drawEntries ?? null;
    if (!sourcePairs?.length) {
      renderer._cubeCameraFallbackReason = 'native-cube-camera-draw-table-empty';
      return 0;
    }
    if (!frameTables) {
      renderer._cubeCameraFallbackReason = 'native-cube-camera-frame-tables';
      return 0;
    }
    const size = Math.max(
      1,
      Math.trunc(
        Number(update.target?.width) ||
        Number(update.target?.texture?.image?.width) ||
        256,
      ),
    );
    const capture = renderer._ensureDynamicCubeCaptureResources(size);
    if (!capture) {
      renderer._cubeCameraFallbackReason = 'native-cube-camera-allocation-failed';
      return 0;
    }
    const pairs = update.scene?._casimirCubeDrawEntries ?? sourcePairs;
    if (!pairs?.length) {
      renderer._cubeCameraFallbackReason = 'native-cube-camera-empty-scene';
      return 0;
    }
    const frameSlots = renderer._offscreenFrameBuffers?.slice(1, 7) ?? [];
    if (frameSlots.length !== 6) {
      renderer._cubeCameraFallbackReason = 'native-cube-camera-frame-slots';
      return 0;
    }
    const pairCount = Math.max(0, Math.trunc(pairs.length / 2));
    const tableDrawCount = Math.max(
      0,
      Math.trunc(Number(frameTables.drawCount) || 0),
    );
    const drawCount = tableDrawCount > 0
      ? Math.min(pairCount, tableDrawCount)
      : pairCount;
    capture.lastDrawStats = {
      sourcePairCount: Math.max(0, sourcePairs.length / 2),
      scenePairCount: pairCount,
      drawCount,
      tableDrawCount,
      visiblePairCount: 0,
    };
    capture.lastCullSamples = [];
    const faceStates = [];
    const facePlanes = [];
    const cubeCamera = update.cubeCamera;
    cubeCamera?.updateMatrixWorld?.(true);
    const cubeWorldMatrix =
      cubeCamera?.matrixWorld?.elements ?? cubeCamera?.matrixWorld;
    const hasCubeWorldMatrix =
      cubeWorldMatrix && typeof cubeWorldMatrix.length === 'number' &&
      cubeWorldMatrix.length >= 16;
    const worldColumn = (offset, fallback) => {
      if (!hasCubeWorldMatrix) return fallback;
      const x = Number(cubeWorldMatrix[offset]) || 0;
      const y = Number(cubeWorldMatrix[offset + 1]) || 0;
      const z = Number(cubeWorldMatrix[offset + 2]) || 0;
      const length = Math.hypot(x, y, z);
      return length > 1e-8
        ? [x / length, y / length, z / length]
        : fallback;
    };
    const cubeRightAxis = worldColumn(0, [1, 0, 0]);
    const cubeUpAxis = worldColumn(4, [0, 1, 0]);
    const cubeBackAxis = worldColumn(8, [0, 0, 1]);
    const cubePosition = hasCubeWorldMatrix
      ? [
          Number(cubeWorldMatrix[12]) || 0,
          Number(cubeWorldMatrix[13]) || 0,
          Number(cubeWorldMatrix[14]) || 0,
        ]
      : [0, 0, 0];
    const transformCubeDirection = (direction) => {
      const x =
        cubeRightAxis[0] * direction[0] +
        cubeUpAxis[0] * direction[1] +
        cubeBackAxis[0] * direction[2];
      const y =
        cubeRightAxis[1] * direction[0] +
        cubeUpAxis[1] * direction[1] +
        cubeBackAxis[1] * direction[2];
      const z =
        cubeRightAxis[2] * direction[0] +
        cubeUpAxis[2] * direction[1] +
        cubeBackAxis[2] * direction[2];
      const length = Math.hypot(x, y, z);
      return length > 1e-8
        ? [x / length, y / length, z / length]
        : direction;
    };
    const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const faceBases = [
      { right: [0, 0, -1], up: [0, 1, 0], back: [-1, 0, 0] },
      { right: [0, 0, 1], up: [0, 1, 0], back: [1, 0, 0] },
      { right: [1, 0, 0], up: [0, 0, -1], back: [0, -1, 0] },
      { right: [1, 0, 0], up: [0, 0, 1], back: [0, 1, 0] },
      { right: [1, 0, 0], up: [0, 1, 0], back: [0, 0, -1] },
      { right: [-1, 0, 0], up: [0, 1, 0], back: [0, 0, 1] },
    ];
    const faceDirections = [];
    const near = Math.max(
      1e-3,
      Number(update.faces[0]?.near) || 0.1,
    );
    const far = Math.max(
      near + 1,
      Number(update.faces[0]?.far) || 1000,
    );
    for (let face = 0; face < CUBE_FACE_COUNT; face++) {
      const base = faceBases[face];
      const right = transformCubeDirection(base.right);
      const up = transformCubeDirection(base.up);
      const back = transformCubeDirection(base.back);
      const viewMatrix = new Float32Array([
        right[0], up[0], back[0], 0,
        right[1], up[1], back[1], 0,
        right[2], up[2], back[2], 0,
        -dot3(right, cubePosition),
        -dot3(up, cubePosition),
        -dot3(back, cubePosition),
        1,
      ]);
      const camera = {
        isPerspectiveCamera: true,
        position: {
          x: cubePosition[0],
          y: cubePosition[1],
          z: cubePosition[2],
        },
        matrixWorldInverse: viewMatrix,
        fov: 90,
        aspect: 1,
        zoom: 1,
        near,
        far,
      };
      const cameraState = renderer._bridge.buildCameraState(
        camera,
        capture.size,
        capture.size,
      );
      cameraState.prevViewProj = cameraState.unjitteredViewProj;
      cameraState.prevUnjitteredViewProj =
        cameraState.unjitteredViewProj;
      cameraState.prevStandardGlProjMatrix =
        cameraState.standardGlProjMatrix;
      faceStates.push(cameraState);
      facePlanes.push(
        extractReversedZFrustumPlanes(
          cameraState.unjitteredViewProj,
        ),
      );
      faceDirections.push([-back[0], -back[1], -back[2]]);
    }

    const faceLists = capture.faceVisiblePairs;
    for (let face = 0; face < CUBE_FACE_COUNT; face++) {
      if (!faceLists[face]) {
        faceLists[face] = {
          pairs: [],
          buffer: null,
          srv: 0,
          capacity: 0,
          scratch: null,
          snapshot: null,
        };
      }
      faceLists[face].pairs.length = 0;
    }
    const meshletBounds =
      frameTables.meshletBounds ??
      renderer._bridge?._combinedGeometry?.meshletBounds;
    const frameEntries = tables.entries?.length
      ? tables.entries
      : frame.meshletAsset?.sceneTables?.instances ??
        renderer._lastFrame?.meshletAsset?.sceneTables?.instances ??
        [];
    for (let drawIndex = 0; drawIndex < drawCount; drawIndex++) {
      const pairOffset = drawIndex * 2;
      const instanceIndex = Number(pairs[pairOffset]) >>> 0;
      const meshletIndex = Number(pairs[pairOffset + 1]) >>> 0;
      const entry = frameEntries[instanceIndex];
      let object = entry?.object;
      let hidden = false;
      while (object) {
        if (update.hiddenObjects?.has(object)) {
          hidden = true;
          break;
        }
        object = object.parent;
      }
      if (!entry || hidden ||
          entry.material?.envMap === update.targetTexture) {
        continue;
      }
      const boundOffset = meshletIndex * 4;
      const hasBound = meshletBounds?.length >= boundOffset + 4;
      const centerLocal = hasBound
        ? [
            meshletBounds[boundOffset],
            meshletBounds[boundOffset + 1],
            meshletBounds[boundOffset + 2],
          ]
        : [0, 0, 0];
      const centerWorld = entry?.world
        ? transformColumnMajorPoint(
        entry.world,
        centerLocal[0],
        centerLocal[1],
        centerLocal[2],
      )
        : centerLocal;
      const radius = hasBound && entry?.world
        ? Math.max(0, meshletBounds[boundOffset + 3]) *
          maxWorldScale(entry.world)
        : Number.POSITIVE_INFINITY;
      let faceMask = CUBE_FACE_MASK_ALL;
      const cubePosition = faceStates[0]?.cameraPos ?? [0, 0, 0];
      const dx = centerWorld[0] - cubePosition[0];
      const dy = centerWorld[1] - cubePosition[1];
      const dz = centerWorld[2] - cubePosition[2];
      const distance = Math.hypot(dx, dy, dz);
      if (distance > Math.max(radius, 1.0e-4)) {
        const invDistance = 1 / distance;
        const angularRadius = Math.asin(Math.min(
          1,
          radius * invDistance,
        ));
        const cosineLimit = Math.cos(
          Math.PI * 0.25 + angularRadius,
        );
        const direction = [
          dx * invDistance,
          dy * invDistance,
          dz * invDistance,
        ];
        let bestFace = 0;
        let bestDot = -Infinity;
        faceMask = 0;
        for (let face = 0; face < CUBE_FACE_COUNT; face++) {
          const axis = faceDirections[face];
          const dotDirection =
            direction[0] * axis[0] +
            direction[1] * axis[1] +
            direction[2] * axis[2];
          if (dotDirection > bestDot) {
            bestDot = dotDirection;
            bestFace = face;
          }
          if (dotDirection >= cosineLimit) {
            faceMask |= 1 << face;
          }
        }
        if (faceMask === 0) faceMask = 1 << bestFace;
      }
      if (capture.lastCullSamples.length < 8) {
        capture.lastCullSamples.push({
          drawIndex,
          instanceIndex,
          meshletIndex,
          centerWorld,
          radius,
          faceMask,
        });
      }
      for (let face = 0; face < CUBE_FACE_COUNT; face++) {
        if ((faceMask & (1 << face)) === 0) continue;
        faceLists[face].pairs.push(instanceIndex, meshletIndex);
      }
    }

    const initialVisiblePairCount = faceLists.reduce(
      (sum, table) => sum + table.pairs.length / 2,
      0,
    );
    if (initialVisiblePairCount === 0 && pairCount > 0) {
      // A six-face CubeCamera surrounds its scene, so a global all-face cull
      // miss is a projection-contract failure rather than a valid result.
      // Fall back to the conservative complete face set instead of producing
      // an empty reflection environment.
      for (const table of faceLists) {
        table.pairs.length = 0;
        table.pairs.push(...pairs);
      }
    }

    let testedPairCount = 0;
    let visiblePairCount = 0;
    let emptyFaceCount = 0;
    for (let face = 0; face < CUBE_FACE_COUNT; face++) {
      const table = faceLists[face];
      const pairCount = table.pairs.length / 2;
      testedPairCount += drawCount;
      visiblePairCount += pairCount;
      if (pairCount === 0) emptyFaceCount++;
      const requiredBytes =
        16 + table.pairs.length * Uint32Array.BYTES_PER_ELEMENT;
      if (!table.buffer || table.capacity < requiredBytes) {
        if (table.buffer) renderer._gpu.destroy(table.buffer);
        table.capacity = Math.max(
          16,
          1 << Math.ceil(Math.log2(Math.max(16, requiredBytes))),
        );
        table.buffer = renderer._gpu.createBuffer({
          size: table.capacity,
          usage:
            CASIMIR_GPU_USAGE.STORAGE |
            CASIMIR_GPU_USAGE.COPY_DST,
          data: new Uint8Array(table.capacity),
        });
        table.scratch = new Uint8Array(table.capacity);
        table.srv = table.buffer?.handle
          ? Number(renderer._gpu.getDescriptorIndex(
            table.buffer,
            'srv',
          )) >>> 0
          : 0;
        table.snapshot = null;
      }
      if (!table.srv) {
        renderer._cubeCameraFallbackReason =
          'native-cube-face-mask-table-unavailable';
        return 0;
      }
      const pairsChanged = !table.snapshot ||
        table.snapshot.length !== table.pairs.length ||
        table.pairs.some(
          (value, index) => table.snapshot[index] !== value,
        );
      if (pairsChanged && table.pairs.length > 0) {
        new Uint32Array(
          table.scratch.buffer,
          table.scratch.byteOffset + 16,
          table.pairs.length,
        ).set(table.pairs);
        renderer._gpu.writeBuffer(
          table.buffer,
          0,
          table.scratch.subarray(0, requiredBytes),
        );
        table.snapshot = Uint32Array.from(table.pairs);
      }
      capture.lastFaceMaskCounts[face] = pairCount;
    }
    renderer._stats.cubeFaceMaskTestedPairCount =
      Number(renderer._stats.cubeFaceMaskTestedPairCount || 0) +
      testedPairCount;
    renderer._stats.cubeFaceMaskVisiblePairCount =
      Number(renderer._stats.cubeFaceMaskVisiblePairCount || 0) +
      visiblePairCount;
    renderer._stats.cubeFaceMaskCulledPairCount =
      Number(renderer._stats.cubeFaceMaskCulledPairCount || 0) +
      testedPairCount - visiblePairCount;
    renderer._stats.cubeFaceMaskEmptyFaceCount =
      Number(renderer._stats.cubeFaceMaskEmptyFaceCount || 0) +
      emptyFaceCount;
    capture.lastDrawStats.visiblePairCount = visiblePairCount;
    for (let face = 0; face < 6; face++) {
      const cameraState = faceStates[face];
      const frameSource =
        update.frame && typeof update.frame === 'object'
          ? update.frame
          : frame;
      const encoded = renderer._buildFrameUniform(
        { ...frameSource, cameraState },
        frameTables,
        null,
        {
          targetWidth: capture.size,
          targetHeight: capture.size,
          outputWidth: capture.size,
          outputHeight: capture.size,
        },
      );
      const encodedView = new DataView(encoded.data);
      capture.lastFrameUniform = {
        lightCount: encodedView.getUint32(240, true),
        materialSrv: encodedView.getUint32(292, true),
        lightSrv: encodedView.getUint32(304, true),
        backgroundColor: [
          encodedView.getFloat32(1040, true),
          encodedView.getFloat32(1044, true),
          encodedView.getFloat32(1048, true),
        ],
        environmentFlags: encodedView.getUint32(1052, true),
        envMapSrv: encodedView.getUint32(1112, true),
        bgMapSrv: encodedView.getUint32(1116, true),
        envIntensity: encodedView.getFloat32(1120, true),
        bgIntensity: encodedView.getFloat32(1124, true),
        pmremTableSrv: encodedView.getUint32(1144, true),
      };
      renderer._gpu.writeBuffer(frameSlots[face], 0, encoded.data);
      const frameSrv = Number(
        renderer._gpu.getDescriptorIndex(frameSlots[face], 'srv'),
      ) >>> 0;
      const descriptor = {
        colors: [{
          texture: capture.color,
          loadOp: 'clear',
          clear: [0, 0, 0, 1],
        }],
        depth: {
          texture: capture.depth,
          loadOp: 'clear',
          clear: 0,
        },
      };
      if (binary) renderer._writer.beginRenderPass(descriptor);
      else encoder.beginRenderPass(descriptor);
      const sky = {
        pipeline: renderer._cubeSkyPipeline,
        workgroups: [1, 1, 1],
        constants: new Uint32Array([frameSrv, 0, 0, 0]),
      };
      const geometry = {
        pipeline: renderer._cubeForwardPipeline,
        workgroups: [
          Math.max(1, Math.ceil(faceLists[face].pairs.length / 2)),
          1,
          1,
        ],
        constants: new Uint32Array([
          frameSrv,
          faceLists[face].srv,
          faceLists[face].pairs.length / 2,
          0,
        ]),
      };
      if (binary) {
        renderer._writer.dispatchMesh(sky);
        if (faceLists[face].pairs.length > 0) {
          renderer._writer.dispatchMesh(geometry);
        }
        renderer._writer.endRenderPass();
      } else {
        encoder.dispatchMesh(sky);
        if (faceLists[face].pairs.length > 0) {
          encoder.dispatchMesh(geometry);
        }
        encoder.endRenderPass();
      }
      const copy = {
        pipeline: renderer._cubeFaceCopyPipeline,
        uavs: [capture.environment],
        workgroups: [
          Math.ceil(capture.size / 8),
          Math.ceil(capture.size / 8),
          1,
        ],
        constants: new Uint32Array([
          capture.colorSrv,
          capture.environmentUav,
          capture.size,
          capture.size,
          capture.size,
          capture.size,
          0,
          0,
          face,
        ]),
      };
      if (binary) renderer._writer.dispatchCompute(copy);
      else encoder.dispatchCompute(copy);
    }
    for (let mip = 1; mip < 9; mip++) {
      const destination = capture.mipCubes[mip - 1];
      const extent = Math.max(1, capture.size >> mip);
      const descriptor = {
        pipeline: renderer._cubeFaceMipPipeline,
        uavs: [destination],
        workgroups: [
          Math.ceil(extent / 8),
          Math.ceil(extent / 8),
          CUBE_FACE_COUNT,
        ],
        constants: new Uint32Array([
          capture.mipSrv[mip - 1],
          capture.mipUav[mip - 1],
          extent,
          0,
        ]),
      };
      if (binary) renderer._writer.dispatchCompute(descriptor);
      else encoder.dispatchCompute(descriptor);
    }
    const probeRequestId = renderer._cubeCaptureProbePendingRequestId;
    if (probeRequestId > 0) {
      const probeBytes = (64 + 8) * 16;
      if (!renderer._cubeCaptureProbeBuffer) {
        renderer._cubeCaptureProbeBuffer = renderer._gpu.createBuffer({
          size: probeBytes,
          usage:
            CASIMIR_GPU_USAGE.STORAGE |
            CASIMIR_GPU_USAGE.COPY_SRC |
            CASIMIR_GPU_USAGE.COPY_DST,
          data: new Uint8Array(probeBytes),
        });
        renderer._cubeCaptureProbeUav = renderer._cubeCaptureProbeBuffer?.handle
          ? Number(renderer._gpu.getDescriptorIndex(
            renderer._cubeCaptureProbeBuffer,
            'uav',
          )) >>> 0
          : 0;
      }
      if (renderer._cubeCaptureProbeUav &&
          renderer._cubeCaptureProbePipeline?.handle) {
        renderer._cubeCaptureProbeOp = {
          requestId: probeRequestId,
          dataBytes: probeBytes,
          pipeline: renderer._cubeCaptureProbePipeline,
          uavs: [renderer._cubeCaptureProbeBuffer],
          workgroups: [1, 1, 1],
          constants: new Uint32Array([
            capture.colorSrv,
            capture.environmentSrv,
            renderer._cubeCaptureProbeUav,
            capture.size,
          ]),
        };
      }
      renderer._cubeCaptureProbePendingRequestId = 0;
    }
    capture.version++;
    renderer._bindDynamicCubeCameraTexture(update, capture);
    renderer._cubeCameraFallbackReason = '';
    renderer._cubeCameraPrepassCount++;
    renderer._stats.cubeCameraFacesSubmitted =
      Number(renderer._stats.cubeCameraFacesSubmitted || 0) + 6;
    return 6;
  }
