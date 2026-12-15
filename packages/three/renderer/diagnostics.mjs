// Renderer diagnostics, direct telemetry, deformation probes, and stats assembly.

import { CASIMIR_GPU_USAGE } from '../../gpu/index.mjs';
import {
  DIAGNOSTICS_HISTORY_LIMIT,
  DIAGNOSTICS_VERSION,
  layer2Bits,
  DIRECT_EDGE_STATS_OFFSET,
  DIRECT_MATERIAL_ALBEDO_BINS,
  DIRECT_MATERIAL_ALBEDO_OFFSET,
  DIRECT_MATERIAL_COLOR_BINS,
  DIRECT_MATERIAL_COLOR_OFFSET,
  DIRECT_MATERIAL_NDV_BINS,
  DIRECT_MATERIAL_NDV_OFFSET,
  DIRECT_MATERIAL_ROUGHNESS_BINS,
  DIRECT_MATERIAL_ROUGHNESS_OFFSET,
  DIRECT_MATERIAL_STATS_COUNT,
  DIRECT_MATERIAL_STATS_OFFSET,
  DIRECT_MATERIAL_STATS_STRIDE_WORDS,
  DIRECT_NDV_HISTOGRAM_BINS,
  DIRECT_NDV_HISTOGRAM_OFFSET,
  DIRECT_NDV_STATS_OFFSET,
  DIRECT_PAIR_COUNT,
  DIRECT_PAIR_HALF_WORDS,
  DIRECT_PAIR_NORMAL_DIAG_OFFSET,
  DIRECT_PAIR_NORMAL_DOT_OFFSET,
  DIRECT_PAIR_OFFSET,
  DIRECT_PAIR_WORDS,
  DIRECT_STATS_BINS,
  DIRECT_STATS_BYTE_LENGTH,
  DIRECT_STATS_INSTANCE_BINS,
  DIRECT_STATS_MAGIC,
} from './constants.mjs';

const physicsDiagnosticErrors = [];
let lastGpuDiagnosticErrors = [];
let diagnosticsSnapshot = Object.freeze({
  version: DIAGNOSTICS_VERSION,
  errorSeq: 0,
  lastError: null,
  recentErrors: Object.freeze([]),
});
let rendererTelemetrySnapshot = Object.freeze({});

function publishRendererTelemetry(snapshot) {
  rendererTelemetrySnapshot = Object.freeze({
    framesExecuted: Number(snapshot?.framesExecuted || 0),
    errorSeq: Number(snapshot?.errorSeq || 0),
    skinnedMeshCount: Number(snapshot?.skinnedMeshCount || 0),
    deformedMeshCount: Number(snapshot?.deformedMeshCount || 0),
    deformedVertexSlotCount:
      Number(snapshot?.deformedVertexSlotCount || 0),
    deformedBlasCount: Number(snapshot?.deformedBlasCount || 0),
    staticDeformedVertexOffsetSrv:
      Number(snapshot?.staticDeformedVertexOffsetSrv || 0),
    dynamicDeformedVertexOffsetSrv:
      Number(snapshot?.dynamicDeformedVertexOffsetSrv || 0),
    dynamicTlasMaskInvalidCount:
      Number(snapshot?.dynamicTlasMaskInvalidCount || 0),
  });
  if (!Object.prototype.hasOwnProperty.call(
    globalThis, '__casimirRendererTelemetry')) {
    Object.defineProperty(globalThis, '__casimirRendererTelemetry', {
      configurable: false,
      enumerable: true,
      get() {
        return rendererTelemetrySnapshot;
      },
    });
  }
}

export function publishDiagnosticsSnapshot(errorSeq, errors) {
  lastGpuDiagnosticErrors = Array.isArray(errors) ? errors : [];
  const combinedErrors = lastGpuDiagnosticErrors.concat(physicsDiagnosticErrors);
  const recentErrors = Object.freeze(
    combinedErrors.slice(-DIAGNOSTICS_HISTORY_LIMIT).map((error) =>
      Object.freeze({
        seq: Number(error.seq || 0),
        code: String(error.code || 'E_UNKNOWN'),
        category: String(error.category || 'internal'),
        phase: String(error.phase || ''),
        context: String(error.context || ''),
        message: String(error.message || ''),
        timestampMs: Number(error.timestampMs || 0),
      })),
  );
  const physicsErrorSeq = Number(
    globalThis.__casimirPhysicsDiagnostics?.errorSeq || 0,
  );
  diagnosticsSnapshot = Object.freeze({
    version: DIAGNOSTICS_VERSION,
    errorSeq: Math.max(Number(errorSeq || 0), physicsErrorSeq),
    lastError: recentErrors.at(-1) || null,
    recentErrors,
  });
  if (!Object.prototype.hasOwnProperty.call(
    globalThis, '__casimirDiagnostics')) {
    Object.defineProperty(globalThis, '__casimirDiagnostics', {
      configurable: false,
      enumerable: true,
      get() {
        return diagnosticsSnapshot;
      },
    });
  }
}

if (typeof globalThis.addEventListener === 'function') {
  globalThis.addEventListener('casimir-physics-error', (event) => {
    const detail = event?.detail;
    if (!detail || typeof detail !== 'object') return;
    physicsDiagnosticErrors.push(Object.freeze({
      seq: Number(detail.seq || 0),
      code: String(detail.code || 'E_PHYSICS'),
      category: String(detail.category || 'physics'),
      phase: String(detail.phase || 'physics'),
      context: String(detail.context || ''),
      message: String(detail.message || 'physics operation failed'),
      timestampMs: Number(detail.timestampMs || 0),
    }));
    publishDiagnosticsSnapshot(
      diagnosticsSnapshot.errorSeq,
      lastGpuDiagnosticErrors,
    );
  });
}

export function warnDegraded(operation, error) {
  console.warn(
    `[Casimir/fallback] ${operation}: ${error?.message || error}`,
    { operation, error },
  );
}

export function requestDirectDiagnostics(renderer, includeStatic = false) {
    if (!renderer.isNative ||
        (renderer._debugView !== 'direct' && renderer._debugView !== 'final')) {
      return 0;
    }
    renderer._directStaticScope = includeStatic === true;
    const requestId = (renderer._directDiagnosticsRequestId + 1) >>> 0;
    renderer._directDiagnosticsRequestId = requestId;
    if (!renderer._directStatsBuffer) {
      const byteLength = DIRECT_STATS_BYTE_LENGTH;
      const initial = new Uint32Array(byteLength / 4);
      initial[0] = DIRECT_STATS_MAGIC;
      initial[15] = 0xffffffff;
      initial[17] = 0xffffffff;
      initial[19] = 0xffffffff;
      initial[DIRECT_NDV_STATS_OFFSET / 4 + 3] = 0xffffffff;
      for (let material = 0;
           material < DIRECT_MATERIAL_STATS_COUNT;
           material++) {
        initial[
          DIRECT_MATERIAL_STATS_OFFSET / 4 +
          material * DIRECT_MATERIAL_STATS_STRIDE_WORDS + 7
        ] = 0xffffffff;
      }
      renderer._directStatsBuffer = renderer._gpu.createBuffer({
        size: byteLength,
        usage: CASIMIR_GPU_USAGE.STORAGE |
          CASIMIR_GPU_USAGE.COPY_SRC |
          CASIMIR_GPU_USAGE.COPY_DST,
        data: initial,
      });
      renderer._directStatsSrv =
        renderer._gpu.getDescriptorIndex(renderer._directStatsBuffer, 'srv');
      renderer._directStatsUav =
        renderer._gpu.getDescriptorIndex(renderer._directStatsBuffer, 'uav');
    } else {
      const initial = new Uint32Array(DIRECT_STATS_BYTE_LENGTH / 4);
      initial[0] = DIRECT_STATS_MAGIC;
      initial[15] = 0xffffffff;
      initial[17] = 0xffffffff;
      initial[19] = 0xffffffff;
      initial[DIRECT_NDV_STATS_OFFSET / 4 + 3] = 0xffffffff;
      for (let material = 0;
           material < DIRECT_MATERIAL_STATS_COUNT;
           material++) {
        initial[
          DIRECT_MATERIAL_STATS_OFFSET / 4 +
          material * DIRECT_MATERIAL_STATS_STRIDE_WORDS + 7
        ] = 0xffffffff;
      }
      renderer._gpu.writeBuffer(renderer._directStatsBuffer, 0, initial);
    }
    renderer._directDiagnosticsPending = true;
    return requestId;
  }

export function requestDirectPairDetails(renderer, pairs = []) {
    if (!renderer.isNative ||
        (renderer._debugView !== 'direct' && renderer._debugView !== 'final') ||
        !Array.isArray(pairs) || pairs.length === 0) {
      return 0;
    }
    const detailPairLimit = Math.min(20, pairs.length);
    const coordinates = new Uint32Array(1 + DIRECT_PAIR_COUNT * 4);
    coordinates[0] = detailPairLimit;
    for (let index = 0; index < coordinates[0]; index++) {
      coordinates[1 + index * 2] = Number(pairs[index].bright?.x) || 0;
      coordinates[2 + index * 2] = Number(pairs[index].bright?.y) || 0;
      coordinates[1 + DIRECT_PAIR_COUNT * 2 + index * 2] =
        Number(pairs[index].dark?.x) || 0;
      coordinates[2 + DIRECT_PAIR_COUNT * 2 + index * 2] =
        Number(pairs[index].dark?.y) || 0;
    }
    if (!renderer._directPairCoordBuffer) {
      renderer._directPairCoordBuffer = renderer._gpu.createBuffer({
        size: (1 + DIRECT_PAIR_COUNT * 4) * 4,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
        data: coordinates,
      });
      renderer._directPairCoordSrv =
        renderer._gpu.getDescriptorIndex(renderer._directPairCoordBuffer, 'srv');
    } else {
      renderer._gpu.writeBuffer(renderer._directPairCoordBuffer, 0, coordinates);
    }
    renderer._directDiagnosticsRequestId =
      (renderer._directDiagnosticsRequestId + 1) >>> 0;
    renderer._directPairDetailRequestId = renderer._directDiagnosticsRequestId;
    renderer._directPairCount = coordinates[0];
    renderer._directPairFramesRemaining = 4;
    const initial = new Uint32Array(DIRECT_STATS_BYTE_LENGTH / 4);
    initial[0] = DIRECT_STATS_MAGIC;
    initial[15] = 0xffffffff;
    initial[17] = 0xffffffff;
    initial[19] = 0xffffffff;
    initial[DIRECT_NDV_STATS_OFFSET / 4 + 3] = 0xffffffff;
    for (let material = 0;
         material < DIRECT_MATERIAL_STATS_COUNT;
         material++) {
      initial[
        DIRECT_MATERIAL_STATS_OFFSET / 4 +
        material * DIRECT_MATERIAL_STATS_STRIDE_WORDS + 7
      ] = 0xffffffff;
    }
    renderer._gpu.writeBuffer(renderer._directStatsBuffer, 0, initial);
    renderer._directDiagnosticsPending = true;
    return renderer._directDiagnosticsRequestId;
  }

export function requestDeformationMotionDiagnostics(renderer) {
    if (!renderer.isNative) return 0;
    if (!renderer._motionDiagnosticsBuffer) {
      renderer._motionDiagnosticsBuffer = renderer._gpu.createBuffer({
        size: 16,
        usage: CASIMIR_GPU_USAGE.STORAGE |
          CASIMIR_GPU_USAGE.COPY_SRC |
          CASIMIR_GPU_USAGE.COPY_DST,
        data: new Uint32Array(4),
      });
      renderer._motionDiagnosticsUav = renderer._gpu.getDescriptorIndex(
        renderer._motionDiagnosticsBuffer,
        'uav',
      );
    }
    renderer._motionDiagnosticsRequestId =
      (renderer._motionDiagnosticsRequestId + 1) >>> 0;
    renderer._motionDiagnosticsCapturePending = true;
    return renderer._motionDiagnosticsRequestId;
  }

export function getDeformationMotionDiagnostics(renderer) {
    const readback = renderer._gpu?.getBufferReadback?.();
    if (!readback?.valid || readback.status !== 1 ||
        readback.requestId !== renderer._motionDiagnosticsRequestId ||
        readback.dataBytes < 16) {
      return readback ?? null;
    }
    const words = new Uint32Array(
      readback.data.buffer,
      readback.data.byteOffset,
      4,
    );
    const floats = new Float32Array(
      readback.data.buffer,
      readback.data.byteOffset,
      4,
    );
    const result = {
      status: readback.status,
      requestId: readback.requestId,
      checkedVertexCount: words[0],
      nonzeroVertexCount: words[1],
      nonFiniteVertexCount: words[2],
      nonzeroDeformedVertexCount: words[3],
    };
    return result;
  }

export function getDirectDiagnostics(renderer) {
    const readback = renderer._gpu?.getBufferReadback?.();
    if (!readback?.valid || readback.status !== 1 ||
        readback.requestId !== renderer._directDiagnosticsRequestId ||
        readback.dataBytes < DIRECT_STATS_BYTE_LENGTH) {
      return readback ?? null;
    }
    const words = new Uint32Array(
      readback.data.buffer,
      readback.data.byteOffset,
      DIRECT_STATS_BYTE_LENGTH / 4,
    );
    const floats = new Float32Array(
      readback.data.buffer,
      readback.data.byteOffset,
      DIRECT_STATS_BYTE_LENGTH / 4,
    );
    if (words[0] !== DIRECT_STATS_MAGIC) return null;
    const dynamicPixels = words[1];
    if (dynamicPixels === 0) {
      return {
        status: readback.status,
        requestId: readback.requestId,
        dynamicPixels: 0,
        nearBlackPixels: 0,
        nearBlackRatio: null,
      };
    }
    const histogram = words.subarray(
      49,
      49 + DIRECT_STATS_BINS,
    );
    const percentile = (ratio) => {
      const target = Math.max(1, Math.ceil(dynamicPixels * ratio));
      let cumulative = 0;
      for (let index = 0; index < histogram.length; index++) {
        cumulative += histogram[index];
        if (cumulative >= target) {
          return index === histogram.length - 1
            ? 8
            : (index + 0.5) / 128;
        }
      }
      return 8;
    };
    let weighted = 0;
    for (let index = 0; index < histogram.length; index++) {
      weighted += (index + 0.5) / 128 * histogram[index];
    }
    const nearBlackPixels = words[2];
    const isDetailCapture =
      renderer._directPairDetailRequestId === renderer._directDiagnosticsRequestId;
    const measuredHardEdgePairCount = words[DIRECT_PAIR_OFFSET / 4];
    const edgeStatsWord = DIRECT_EDGE_STATS_OFFSET / 4;
    const edgeStats = {
      total: words[edgeStatsWord],
      albedo: words[edgeStatsWord + 1],
      localLighting: words[edgeStatsWord + 2],
      restir: words[edgeStatsWord + 3],
      contact: words[edgeStatsWord + 4],
      other: words[edgeStatsWord + 5],
    };
    const ndvStatsWord = DIRECT_NDV_STATS_OFFSET / 4;
    const ndvHistogram = words.subarray(
      DIRECT_NDV_HISTOGRAM_OFFSET / 4,
      DIRECT_NDV_HISTOGRAM_OFFSET / 4 + DIRECT_NDV_HISTOGRAM_BINS,
    );
    const ndvSamples = words[ndvStatsWord + 5];
    const ndvPercentile = (ratio) => {
      if (ndvSamples === 0) return null;
      const target = Math.max(1, Math.ceil(ndvSamples * ratio));
      let cumulative = 0;
      for (let index = 0; index < ndvHistogram.length; index++) {
        cumulative += ndvHistogram[index];
        if (cumulative >= target) {
          return (index + 0.5) / 128 - 1;
        }
      }
      return 1;
    };
    const ndvStats = {
      samples: ndvSamples,
      lessThan002: words[ndvStatsWord],
      lessThan0: words[ndvStatsWord + 1],
      lessThanNeg05: words[ndvStatsWord + 2],
      min: ndvSamples > 0 ? words[ndvStatsWord + 3] / 1e6 - 1 : null,
      max: ndvSamples > 0 ? words[ndvStatsWord + 4] / 1e6 - 1 : null,
      p10: ndvPercentile(0.10),
      median: ndvPercentile(0.50),
      p90: ndvPercentile(0.90),
    };
    const materialDiagnostics = [];
    const materialRoughness = [];
    for (let material = 0;
         material < DIRECT_MATERIAL_STATS_COUNT;
         material++) {
      const statsWord =
        DIRECT_MATERIAL_STATS_OFFSET / 4 +
        material * DIRECT_MATERIAL_STATS_STRIDE_WORDS;
      const samples = words[statsWord];
      const histogramOffset =
        DIRECT_MATERIAL_ROUGHNESS_OFFSET / 4 +
        material * DIRECT_MATERIAL_ROUGHNESS_BINS;
      const materialHistogram = words.subarray(
        histogramOffset,
        histogramOffset + DIRECT_MATERIAL_ROUGHNESS_BINS,
      );
      const roughnessPercentile = (ratio) => {
        if (samples === 0) return null;
        const target = Math.max(1, Math.ceil(samples * ratio));
        let cumulative = 0;
        for (let index = 0; index < materialHistogram.length; index++) {
          cumulative += materialHistogram[index];
          if (cumulative >= target) {
            return (index + 0.5) / DIRECT_MATERIAL_ROUGHNESS_BINS;
          }
        }
        return 1;
      };
      let minimum = null;
      let maximum = null;
      for (let index = 0; index < materialHistogram.length; index++) {
        if (materialHistogram[index] === 0) continue;
        if (minimum === null) minimum = index / DIRECT_MATERIAL_ROUGHNESS_BINS;
        maximum = (index + 1) / DIRECT_MATERIAL_ROUGHNESS_BINS;
      }
      const roughness = {
        materialIndex: material,
        samples,
        min: minimum,
        p10: roughnessPercentile(0.10),
        median: roughnessPercentile(0.50),
        p90: roughnessPercentile(0.90),
        max: maximum,
      };
      const ndvHistogramOffset =
        DIRECT_MATERIAL_NDV_OFFSET / 4 +
        material * DIRECT_MATERIAL_NDV_BINS;
      const ndvHistogram = words.subarray(
        ndvHistogramOffset,
        ndvHistogramOffset + DIRECT_MATERIAL_NDV_BINS,
      );
      const ndvPercentile = (ratio) => {
        if (samples === 0) return null;
        const target = Math.max(1, Math.ceil(samples * ratio));
        let cumulative = 0;
        for (let index = 0; index < ndvHistogram.length; index++) {
          cumulative += ndvHistogram[index];
          if (cumulative >= target) {
            return (index + 0.5) / DIRECT_MATERIAL_NDV_BINS * 2 - 1;
          }
        }
        return 1;
      };
      const ndvMinimumWord = words[statsWord + 7];
      const ndvMaximumWord = words[statsWord + 8];
      const albedoHistogramOffset =
        DIRECT_MATERIAL_ALBEDO_OFFSET / 4 +
        material * DIRECT_MATERIAL_ALBEDO_BINS;
      const albedoHistogram = words.subarray(
        albedoHistogramOffset,
        albedoHistogramOffset + DIRECT_MATERIAL_ALBEDO_BINS,
      );
      const albedoPercentile = (ratio) => {
        if (samples === 0) return null;
        const target = Math.max(1, Math.ceil(samples * ratio));
        let cumulative = 0;
        for (let index = 0; index < albedoHistogram.length; index++) {
          cumulative += albedoHistogram[index];
          if (cumulative >= target) {
            return (index + 0.5) / DIRECT_MATERIAL_ALBEDO_BINS;
          }
        }
        return 1;
      };
      const colorHistogramOffset =
        DIRECT_MATERIAL_COLOR_OFFSET / 4 +
        material * DIRECT_MATERIAL_COLOR_BINS;
      const colorHistogram = words.subarray(
        colorHistogramOffset,
        colorHistogramOffset + DIRECT_MATERIAL_COLOR_BINS,
      );
      const colorPercentile = (ratio) => {
        if (samples === 0) return null;
        const target = Math.max(1, Math.ceil(samples * ratio));
        let cumulative = 0;
        for (let index = 0; index < colorHistogram.length; index++) {
          cumulative += colorHistogram[index];
          if (cumulative >= target) {
            return (index + 0.5) / DIRECT_MATERIAL_COLOR_BINS;
          }
        }
        return 1;
      };
      materialDiagnostics.push({
        materialIndex: material,
        samples,
        lessThan002: words[statsWord + 1],
        lessThan0: words[statsWord + 2],
        lessThanNeg05: words[statsWord + 3],
        frontFacePixels: words[statsWord + 4],
        backFacePixels: words[statsWord + 5],
        nearBlackPixels: words[statsWord + 6],
        hardEdgePixels: words[statsWord + 10],
        directBin0Pixels: words[statsWord + 9],
        hardEdgeFactors: {
          albedo: words[statsWord + 11],
          localLighting: words[statsWord + 12],
          restir: words[statsWord + 13],
          contact: words[statsWord + 14],
          other: words[statsWord + 15],
        },
        ndv: {
          min: samples > 0 ? ndvMinimumWord / 1e6 - 1 : null,
          p10: ndvPercentile(0.10),
          median: ndvPercentile(0.50),
          p90: ndvPercentile(0.90),
          max: samples > 0 ? ndvMaximumWord / 1e6 - 1 : null,
        },
        albedoLuminance: {
          p10: albedoPercentile(0.10),
          median: albedoPercentile(0.50),
          p90: albedoPercentile(0.90),
        },
        colorLuminance: {
          p10: colorPercentile(0.10),
          median: colorPercentile(0.50),
          p90: colorPercentile(0.90),
        },
        roughness,
      });
      materialRoughness.push(roughness);
    }
    if (!isDetailCapture) {
      renderer._directLastHardEdgePairCount = measuredHardEdgePairCount;
    }
    const hardEdgePairCount = isDetailCapture
      ? renderer._directPairCount
      : measuredHardEdgePairCount;
    const pairBaseWord = (DIRECT_PAIR_OFFSET + 4) / 4;
    const pairs = [];
    const decodePairSide = (offset) => {
      if (words[offset + 39] !== 1) return null;
      return {
        x: words[offset],
        y: words[offset + 1],
        depth: floats[offset + 2],
        metallic: floats[offset + 3],
        albedo: [
          floats[offset + 4],
          floats[offset + 5],
          floats[offset + 6],
        ],
        roughness: floats[offset + 7],
        normal: [floats[offset + 8], floats[offset + 9]],
        ao: floats[offset + 10],
        visibilityMask: words[offset + 11],
        localLightIndices: Array.from(words.subarray(offset + 12, offset + 16)),
        localLightScores: Array.from(floats.subarray(offset + 16, offset + 20)),
        hitInstanceIds: Array.from(words.subarray(offset + 20, offset + 24))
          .filter((value) => value > 0)
          .map((value) => value - 1),
        hitDistances: Array.from(floats.subarray(offset + 24, offset + 28)),
        unshadowedLocalLuminance: floats[offset + 28],
        localDirectLuminance: floats[offset + 29],
        giAlpha: floats[offset + 30],
        directContact: floats[offset + 31],
        restirDirectLuminance: floats[offset + 32],
        directTotalLuminance: floats[offset + 33],
        worldPosition: [
          floats[offset + 34],
          floats[offset + 35],
          floats[offset + 36],
        ],
        mainDirectLuminance: floats[offset + 37],
        clusterLightCount: words[offset + 38],
        clusterIndex: words[offset + 40],
        fallbackActive: floats[offset + 42] > 0.5,
        fallbackSlots: floats[offset + 43],
        localLights: Array.from({ length: 4 }, (_, slot) => {
          const lightOffset = offset + 44 + slot * 10;
          return {
            position: [
              floats[lightOffset],
              floats[lightOffset + 1],
              floats[lightOffset + 2],
            ],
            toLight: [
              floats[lightOffset + 3],
              floats[lightOffset + 4],
              floats[lightOffset + 5],
            ],
            nDotLRaw: floats[lightOffset + 6],
            attenuation: floats[lightOffset + 7],
            visible: floats[lightOffset + 8] > 0.5,
            type: words[lightOffset + 9],
          };
        }),
      };
    };
    for (let index = 0;
         index < Math.min(DIRECT_PAIR_COUNT, hardEdgePairCount);
         index++) {
      const offset = pairBaseWord + index * DIRECT_PAIR_WORDS;
      const brightDetails = decodePairSide(offset);
      const darkDetails = decodePairSide(offset + DIRECT_PAIR_HALF_WORDS);
      const attachNormalDiag = (details, sideOffset) => {
        if (!details) return;
        const normalOffset =
          DIRECT_PAIR_NORMAL_DIAG_OFFSET / 4 + index * 40 + sideOffset;
        details.normalRaw = [
          floats[normalOffset],
          floats[normalOffset + 1],
          floats[normalOffset + 2],
        ];
        details.ndvRaw = floats[normalOffset + 3];
        details.normalBent = [
          floats[normalOffset + 4],
          floats[normalOffset + 5],
          floats[normalOffset + 6],
        ];
        details.geometricNdv = floats[normalOffset + 7];
        details.geometricNormal = [
          floats[normalOffset + 8],
          floats[normalOffset + 9],
          floats[normalOffset + 10],
        ];
        details.geometricHit =
          words[normalOffset + 11] !== 0;
        details.normalTextureSample = [
          floats[normalOffset + 12],
          floats[normalOffset + 13],
          floats[normalOffset + 14],
          floats[normalOffset + 15],
        ];
        details.geometricTangent = [
          floats[normalOffset + 16],
          floats[normalOffset + 17],
          floats[normalOffset + 18],
        ];
        details.geometricTangentSign = floats[normalOffset + 19];
      };
      attachNormalDiag(brightDetails, 0);
      attachNormalDiag(darkDetails, 20);
      pairs.push({
        bright: { x: words[offset], y: words[offset + 1] },
        dark: {
          x: words[offset + DIRECT_PAIR_HALF_WORDS],
          y: words[offset + DIRECT_PAIR_HALF_WORDS + 1],
        },
        normalDot: floats[DIRECT_PAIR_NORMAL_DOT_OFFSET / 4 + index],
        brightDetails,
        darkDetails,
      });
    }
    const result = {
      status: readback.status,
      requestId: readback.requestId,
      scope: renderer._directStaticScope ? 'static' : 'dynamic',
      dynamicPixels,
      min: words[3] / 1000000,
      max: words[4] / 1000000,
      p10: percentile(0.10),
      p25: percentile(0.25),
      median: percentile(0.50),
      mean: weighted / dynamicPixels,
      histogramTotal: histogram.reduce((sum, value) => sum + value, 0),
      weightedLuminanceRaw: weighted,
      p90: percentile(0.90),
      bin0Pixels: histogram[0],
      bin0Ratio: histogram[0] / dynamicPixels,
      nearBlackPixels,
      nearBlackRatio: nearBlackPixels / dynamicPixels,
      raySamples: words[5],
      mergedMask01Hits: words[6],
      mergedMaskFFHits: words[7],
      staticMask01Hits: words[8],
      staticMaskFFHits: words[9],
      inwardSamples: words[10],
      inwardMergedMask01Hits: words[11],
      inwardMergedMaskFFHits: words[12],
      inwardStaticMask01Hits: words[13],
      inwardStaticMaskFFHits: words[14],
      worldBounds: {
        min: [
          words[15] / 4096 - 64,
          words[17] / 4096 - 64,
          words[19] / 4096 - 64,
        ],
        max: [
          words[16] / 4096 - 64,
          words[18] / 4096 - 64,
          words[20] / 4096 - 64,
        ],
      },
      lightingNearBlackPixels: words[24],
      compositeNearBlackLightingVisible: words[25],
      lightingDynamicPixels: words[26],
      lightingMainZeroPixels: words[27],
      lightingLocalZeroPixels: words[28],
      lightingMainAndLocalZeroPixels: words[29],
      lightingNoPositiveCandidatePixels: words[30],
      lightingNoClusterPixels: words[31],
      lightingVisibilityMaskHistogram:
        Array.from(words.subarray(32, 48)),
      lightingAdditionalVisibleRecoveryPixels: words[48],
      shadowHitInstanceHistogram:
        Array.from(words.subarray(1073, 1073 + DIRECT_STATS_INSTANCE_BINS)),
      hardEdgePairCount: isDetailCapture
        ? renderer._directLastHardEdgePairCount
        : hardEdgePairCount,
      hardEdgePixelCount: measuredHardEdgePairCount,
      edgeStats,
      ndvStats,
      materialDiagnostics,
      materialRoughness,
      pairs,
    };
    return result;
  }

export function getDirectDiagnosticState(renderer) {
    return {
      pending: renderer._directDiagnosticsPending,
      requestId: renderer._directDiagnosticsRequestId,
      pairDetailRequestId: renderer._directPairDetailRequestId,
      pairCount: renderer._directPairCount,
      pairFramesRemaining: renderer._directPairFramesRemaining,
      pairCoordSrv: renderer._directPairCoordSrv,
    };
  }

export function requestCubeCaptureDiagnostics(renderer) {
    if (!renderer.isNative || !renderer._dynamicCubeCapture) return 0;
    const sequence =
      ((renderer._cubeCaptureProbeRequestId & 0x7fffffff) + 1) & 0x7fffffff;
    const requestId = (0x80000000 | sequence) >>> 0;
    renderer._cubeCaptureProbeRequestId = requestId;
    renderer._cubeCaptureProbePendingRequestId = requestId;
    return requestId;
  }

export function getCubeCaptureDiagnostics(renderer) {
    const raw = renderer._gpu?.getBufferReadback?.();
    if (!raw?.valid ||
        Number(raw.requestId || 0) !== renderer._cubeCaptureProbeRequestId) {
      return {
        requestId: renderer._cubeCaptureProbeRequestId,
        status: -1,
        pendingRequestId: renderer._cubeCaptureProbePendingRequestId,
        pipelineHandle: Number(renderer._cubeCaptureProbePipeline?.handle || 0),
        bufferHandle: Number(renderer._cubeCaptureProbeBuffer?.handle || 0),
        uav: renderer._cubeCaptureProbeUav,
        lastReadback: raw ? {
          valid: raw.valid,
          requestId: Number(raw.requestId || 0),
          status: Number(raw.status || 0),
          dataBytes: Number(raw.dataBytes || 0),
        } : null,
      };
    }
    if (Number(raw.status || 0) !== 1 || !raw.data?.byteLength) {
      return {
        requestId: Number(raw.requestId || 0),
        status: Number(raw.status || 0),
      };
    }
    const data = raw.data instanceof Uint8Array
      ? raw.data
      : Uint8Array.from(raw.data);
    const requiredBytes = (64 + 8) * 16;
    if (data.byteLength < requiredBytes) {
      return {
        requestId: Number(raw.requestId || 0),
        status: 2,
        dataBytes: data.byteLength,
        requiredBytes,
      };
    }
    const view = new DataView(
      data.buffer,
      data.byteOffset,
      data.byteLength,
    );
    const samples = [];
    for (let index = 0; index < 64; index++) {
      const offset = index * 16;
      const r = view.getFloat32(offset, true);
      const g = view.getFloat32(offset + 4, true);
      const b = view.getFloat32(offset + 8, true);
      samples.push({
        rgb: [r, g, b],
        luma: r * 0.2126 + g * 0.7152 + b * 0.0722,
      });
    }
    const colorSamples = [];
    for (let index = 0; index < 8; index++) {
      const offset = (64 + index) * 16;
      const r = view.getFloat32(offset, true);
      const g = view.getFloat32(offset + 4, true);
      const b = view.getFloat32(offset + 8, true);
      colorSamples.push({
        rgb: [r, g, b],
        luma: r * 0.2126 + g * 0.7152 + b * 0.0722,
      });
    }
    const mean = (values, key) => values.reduce(
      (sum, sample) => sum + Number(sample[key] || 0),
      0,
    ) / Math.max(1, values.length);
    return {
      requestId: Number(raw.requestId || 0),
      status: 1,
      environment: {
        meanLuma: mean(samples, 'luma'),
        nonBlackCount: samples.filter(
          (sample) => sample.luma > 0.002,
        ).length,
        maxLuma: samples.reduce(
          (maximum, sample) => Math.max(maximum, sample.luma),
          0,
        ),
        samples,
      },
      color: {
        meanLuma: mean(colorSamples, 'luma'),
        nonBlackCount: colorSamples.filter(
          (sample) => sample.luma > 0.002,
        ).length,
        samples: colorSamples,
      },
    };
  }

export function buildRendererStats(renderer) {
    if (!renderer.isNative) {
      return {
        isNative: false,
        presentationBackend: renderer._presentationBackend,
        renderMode: renderer._renderMode,
        scenePassTier: renderer._scenePassTier,
        adaptiveProfile: renderer._adaptiveProfile,
        fpsWatchdog: renderer.getFpsWatchdogState(),
        flickerAnomalyCount: renderer._flickerAnomalyCount,
        dryRun: renderer._dryRunValidation,
        dryRunPending: renderer._dryRunPending
          ? { requestId: renderer._dryRunPending.requestId }
          : null,
        dryRunLastReadback: renderer._dryRunLastReadback,
        debugView: renderer._debugView,
        resolvedGiMode: renderer.getResolvedGiMode(),
        framesExecuted: renderer._fallback?.framesExecuted || 0,
        lastFramePassCount: Number(renderer._stats?.lastFramePassCount || 0),
        lastFramePrimary3dPassIndex: Number(
          renderer._stats?.lastFramePrimary3dPassIndex ?? -1),
        layer2AnchoredPassCount: Number(
          renderer._stats?.layer2AnchoredPassCount || 0),
        activeUpscaler:
          renderer._stats?.lastFrameActiveUpscaler || 'off',
        atrousActive: renderer._stats?.lastFrameAtrousActive === true,
        errorSeq: 0,
        binaryFastPath: false,
        passTimings: null,
        nativeFps: 0,
        asMeshletPipelineActive: false,
        asMeshletFrames: 0,
        skinnedMeshCount: 0,
        morphMeshCount: 0,
        deformedMeshCount: 0,
        deformedVertexSlotCount: 0,
        deformedBlasCount: 0,
        staticDeformedVertexOffsetSrv: 0,
        dynamicDeformedVertexOffsetSrv: 0,
        morphActiveMeshCount: 0,
        morphInfluenceUploads: 0,
        morphIdleSkips: 0,
        skinningDispatches: 0,
        deformationPassCount: 0,
        deformationConsumerViewCount: 0,
        batchedMeshCount: 0,
        batchedMeshGpuInstanceCount: 0,
        batchMeshUpdateDispatchCount: 0,
        blasRefits: 0,
        dynamicDrawCount: 0,
        tlasInstanceCount: 0,
        staticTlasInstanceCount: 0,
        dynamicTlasMask02Count: 0,
        dynamicTlasMaskInvalidCount: 0,
        staticTlasMaskFFCount: 0,
        dynamicReceiverFlagCount: 0,
        mergedTlasHandle: 0,
        staticTlasHandle: 0,
        renderInstanceCount: 0,
        instancedInstanceCount: 0,
        materialGroupInstanceCount: 0,
        transparentInstanceCount: 0,
        alphaCutoutInstanceCount: 0,
        textureUploads: 0,
        textureCacheHits: 0,
        texturePendingSources: 0,
        compressedUploads: 0,
        cTranscodedUploads: 0,
        particleCount: 0,
        alphaParticleCount: 0,
        additiveParticleCount: 0,
        spriteCount: 0,
        lineSegmentCount: 0,
        bloomEnabled: renderer._bloom.enabled,
        enhanceTier: renderer._enhanceTier,
        layer2: { ...renderer._layer2 },
        layer2Flags: layer2Bits(renderer._layer2),
        bloomPassMs: 0,
        textureInPlaceUpdates: 0,
        ownedAutoTextureCount: 0,
        vertexColorEnabled: false,
        unlitInstanceCount: 0,
        physicalMaterialCount: 0,
        uvTransformMaterialCount: 0,
        envMapActive: false,
        bgMapActive: false,
        pmremFallbackReason: renderer._pmremFallbackReason || '',
        pmremError: renderer._pmremError ?? null,
        environmentSynthesized: renderer._pmremEnvironmentSynthesized === true,
        pmremStats: renderer._pmremGenerator?.stats ?? null,
        pendingPrepassCount: renderer._pendingPrepassOps?.length ?? 0,
        lastRecordedPrepassCount: renderer._lastRecordedPrepassCount ?? 0,
        prepassEnqueueCount: renderer._prepassEnqueueCount ?? 0,
        prepassRecordHistory: [...(renderer._prepassRecordHistory ?? [])],
        renderTargetState: {
          active: renderer._renderTarget != null,
          fallbackReason: renderer._renderTargetFallbackReason || '',
          viewport: [...renderer._viewport],
          scissor: [...renderer._scissor],
          scissorTest: renderer._scissorTest,
        },
        cubeCameraFallbackReason: renderer._cubeCameraFallbackReason || '',
        nativeRenderTargetCopyCount:
          Number(renderer._stats.nativeRenderTargetCopyCount || 0),
        renderTargetReadbackCompleted:
          Number(renderer._stats.renderTargetReadbackCompleted || 0),
      renderTargetReadbackSubmitted:
        Number(renderer._stats.renderTargetReadbackSubmitted || 0),
        cubeCameraFacesSubmitted:
          Number(renderer._stats.cubeCameraFacesSubmitted || 0),
        cubeCameraUpdateInterceptCount:
          Number(renderer._cubeCameraUpdateInterceptCount || 0),
        cubeCameraFaceInterceptCount:
          Number(renderer._cubeCameraFaceInterceptCount || 0),
        cubeCameraRequestCount:
          Number(renderer._cubeCameraRequestCount || 0),
        cubeCameraPrepassCount:
          Number(renderer._cubeCameraPrepassCount || 0),
        cubeCameraPrepassInvocationCount:
          Number(renderer._cubeCameraPrepassInvocationCount || 0),
        cubeCameraDxrBypassCount:
          Number(renderer._stats.cubeCameraDxrBypassCount || 0),
        cubeFaceMaskTestedPairCount:
          Number(renderer._stats.cubeFaceMaskTestedPairCount || 0),
        cubeFaceMaskVisiblePairCount:
          Number(renderer._stats.cubeFaceMaskVisiblePairCount || 0),
        cubeFaceMaskCulledPairCount:
          Number(renderer._stats.cubeFaceMaskCulledPairCount || 0),
        cubeFaceMaskEmptyFaceCount:
          Number(renderer._stats.cubeFaceMaskEmptyFaceCount || 0),
        cubeFaceMaskLastCounts: [
          ...(renderer._dynamicCubeCapture?.lastFaceMaskCounts ??
            [0, 0, 0, 0, 0, 0]),
        ],
        clusteredLightDispatchCount:
          Number(renderer._stats.clusteredLightDispatchCount || 0),
        clusteredLightFastPathSkipCount:
          Number(renderer._stats.clusteredLightFastPathSkipCount || 0),
        lightCount: Number(renderer._stats.lightCount || 0),
        cubeCameraDrawEntryCount:
          Number(renderer._lastFrame?.drawEntries?.length || 0),
        batchedMeshCount: Number(renderer._stats.batchedMeshCount || 0),
        batchedMeshGpuInstanceCount:
          Number(renderer._stats.batchedMeshGpuInstanceCount || 0),
        batchMeshUpdateDispatchCount:
          Number(renderer._stats.batchMeshUpdateDispatchCount || 0),
        frameUniformSlotCount: renderer._frameUniformSlots?.length || 0,
        offscreenFrameBufferCount:
          renderer._offscreenFrameBuffers?.length || 0,
      legacyLightsCompensated: false,
        gpuParticleSystemCount: 0,
        gpuParticleCount: 0,
        gpuParticleSimMs: 0,
        gpuParticleCpuBytesUploadedPerFrame: 0,
        width: renderer._width,
        height: renderer._height,
        outputWidth: renderer._outputWidth || 0,
        outputHeight: renderer._outputHeight || 0,
        targetWidth: renderer._targetWidth || renderer._width,
        targetHeight: renderer._targetHeight || renderer._height,
        pixelRatio: renderer._pixelRatio,
        shaderCache: {
          dxilHits: 0,
          dxilMisses: 0,
          psoHits: 0,
          psoMisses: 0,
          shaderCacheDir: '',
        },
      };
    }
    const lastDiag = renderer._gpu.getLastShaderDiag();
    const lastError = renderer._gpu.getLastError();
    const adapter = renderer._gpu.getAdapterInfo();
    const passTimings =
      typeof renderer._gpu.getPassTimings === 'function'
        ? renderer._gpu.getPassTimings()
        : null;
    const bloomPassMs = Number(
      (passTimings?.passes ?? []).find(
        (pass) => String(pass?.name || '').startsWith('Bloom'),
      )?.gpuMs || 0,
    );
    const gpuParticleSimMs = Number(
      (passTimings?.passes ?? []).find(
        (pass) => String(pass?.name || '').includes('GPU_ParticleSim'),
      )?.gpuMs || 0,
    );
    let motionMean = 0;
    if (renderer._dlssProjectionMatrix &&
        renderer._dlssPreviousProjectionForFrame &&
        renderer._dlssViewMatrix &&
        renderer._dlssPreviousViewForFrame) {
      let sum = 0;
      for (let index = 0; index < 16; index++) {
        sum += Math.abs(
          Number(renderer._dlssProjectionMatrix[index] || 0) -
          Number(renderer._dlssPreviousProjectionForFrame[index] || 0),
        );
        sum += Math.abs(
          Number(renderer._dlssViewMatrix[index] || 0) -
          Number(renderer._dlssPreviousViewForFrame[index] || 0),
        );
      }
      motionMean = sum / 32;
    }
    const result = {
      isNative: true,
      presentationBackend: renderer._presentationBackend,
      renderMode: renderer._renderMode,
      scenePassTier: renderer._scenePassTier,
        adaptiveProfile: renderer._adaptiveProfile,
        fpsWatchdog: renderer.getFpsWatchdogState(),
      flickerAnomalyCount: renderer._flickerAnomalyCount,
      dryRun: renderer._dryRunValidation,
      dryRunPending: renderer._dryRunPending
        ? { requestId: renderer._dryRunPending.requestId }
        : null,
      dryRunLastReadback: renderer._dryRunLastReadback,
      frameBreakdownMs: { ...renderer._frameBreakdownMs },
      syncPhaseMs: renderer._stats.syncPhaseMs,
      debugView: renderer._debugView,
      resolvedGiMode: renderer.getResolvedGiMode(),
      framesExecuted: renderer._stats.framesExecuted,
      lastFramePassCount: Number(renderer._stats.lastFramePassCount || 0),
      lastFramePrimary3dPassIndex: Number(
        renderer._stats.lastFramePrimary3dPassIndex ?? -1),
      layer2AnchoredPassCount: Number(
        renderer._stats.layer2AnchoredPassCount || 0),
      renderTargetReadbackSubmitted: Number(
        renderer._stats.renderTargetReadbackSubmitted || 0),
      renderTargetReadbackQueued: Number(
        renderer._stats.renderTargetReadbackQueued || 0),
      readRenderTargetPixelsCalls: Number(
        renderer._stats.readRenderTargetPixelsCalls || 0),
      stencilPathActive: renderer._stencilPathActive === true,
      gpuResetGeneration: renderer._readGpuResetGeneration(),
      gpuResetDetectedCount: renderer._gpuResetDetectedCount,
      gpuResetRecoveryCount: renderer._gpuResetRecoveryCount,
      errorSeq: renderer._stats.errorSeq,
      binaryFastPath: renderer._stats.binaryFastPath,
      submitResult: renderer._stats.submitResult,
      lastFrameDescriptorsCopied: Number(
        passTimings?.lastFrameDescriptorsCopied || 0,
      ),
      executeSetupUs: Number(passTimings?.executeSetupUs || 0),
      executeCommandsUs: Number(passTimings?.executeCommandsUs || 0),
      executeFinalizeUs: Number(passTimings?.executeFinalizeUs || 0),
      visibleMeshlets: renderer._stats.visibleMeshlets,
      asMeshletPipelineActive:
        renderer._stats.asMeshletPipelineActive === true,
      asMeshletFrames: Number(renderer._stats.asMeshletFrames || 0),
      customDrawCount: Number(renderer._stats.customDrawCount || 0),
      transpilerBackend:
        renderer._customShaderBridge?.lastTranspilerBackend || 'none',
      customShaderDiagnostics: [
        ...(renderer._customShaderBridge?.diagnostics || []),
      ],
      customObjectCount: Number(
        renderer._customShaderBridge?.stats?.customObjectCount || 0,
      ),
      lastFrameCustomObjects: Number(
        renderer._customShaderBridge?.stats?.lastFrameCustomObjects || 0,
      ),
      customInstancedBatchCount: Number(
        renderer._customShaderBridge?.stats?.customInstancedBatchCount || 0,
      ),
      lastFrameCustomDrawCalls: Number(
        renderer._customShaderBridge?.stats?.lastFrameCustomDrawCalls || 0,
      ),
      customUniformRingWrites: Number(
        renderer._customShaderBridge?.stats?.customUniformRingWrites || 0,
      ),
      lastFrameUniformRingUploads: Number(
        renderer._customShaderBridge?.stats?.lastFrameUniformRingUploads || 0,
      ),
      customSyncMs: Number(
        renderer._customShaderBridge?.stats?.customSyncMs || 0,
      ),
      skinnedMeshCount: renderer._stats.skinnedMeshCount,
      morphMeshCount: renderer._stats.morphMeshCount,
      deformedMeshCount: renderer._stats.deformedMeshCount,
      deformedVertexSlotCount: renderer._stats.deformedVertexSlotCount,
      deformedBlasCount: renderer._stats.deformedBlasCount,
      staticDeformedVertexOffsetSrv:
        renderer._stats.staticDeformedVertexOffsetSrv,
      dynamicDeformedVertexOffsetSrv:
        renderer._stats.dynamicDeformedVertexOffsetSrv,
      morphActiveMeshCount: renderer._stats.morphActiveMeshCount,
      morphInfluenceUploads: renderer._stats.morphInfluenceUploads,
      morphIdleSkips: renderer._stats.morphIdleSkips,
      materialBindings: renderer._stats.materialBindings || [],
      gbufferFeatureFlags: renderer._stats.gbufferFeatureFlags || [],
      skinningDispatches: renderer._stats.skinningDispatches,
      deformationPassCount: renderer._stats.deformationPassCount,
      deformationConsumerViewCount:
        renderer._stats.deformationConsumerViewCount,
      blasRefits: renderer._stats.blasRefits,
      blasUpdateEnabledGeometryCount:
        renderer._stats.blasUpdateEnabledGeometryCount || 0,
      dynamicDrawCount: renderer._stats.dynamicDrawCount || 0,
      tlasInstanceCount: renderer._stats.tlasInstanceCount || 0,
      staticTlasInstanceCount: renderer._stats.staticTlasInstanceCount || 0,
      dynamicTlasMask02Count: renderer._stats.dynamicTlasMask02Count || 0,
      dynamicTlasMaskInvalidCount:
        renderer._stats.dynamicTlasMaskInvalidCount || 0,
      staticTlasMaskFFCount: renderer._stats.staticTlasMaskFFCount || 0,
      dynamicReceiverFlagCount: renderer._stats.dynamicReceiverFlagCount || 0,
      mergedTlasHandle: renderer._stats.mergedTlasHandle || 0,
      staticTlasHandle: renderer._stats.staticTlasHandle || 0,
      renderInstanceCount: renderer._stats.renderInstanceCount || 0,
      instancedInstanceCount: renderer._stats.instancedInstanceCount || 0,
      materialGroupInstanceCount:
        renderer._stats.materialGroupInstanceCount || 0,
      transparentInstanceCount:
        renderer._stats.transparentInstanceCount || 0,
      alphaCutoutInstanceCount:
        renderer._stats.alphaCutoutInstanceCount || 0,
      textureUploads: renderer._stats.textureUploads || 0,
      textureCacheHits: renderer._stats.textureCacheHits || 0,
      texturePendingSources: renderer._stats.texturePendingSources || 0,
      compressedUploads:
        renderer._bridge?._textureUploader?.stats?.compressedUploads ||
        renderer._stats.compressedUploads || 0,
      cTranscodedUploads:
        renderer._bridge?._textureUploader?.stats?.cTranscodedUploads ||
        renderer._stats.cTranscodedUploads || 0,
      textureUploadStats: {
        ...(renderer._bridge?._textureUploader?.stats ||
          renderer._stats.textureUploadStats || {}),
      },
      presentShellMs: renderer._presentShellMs || 0,
      particleCount: renderer._stats.particleCount || 0,
      alphaParticleCount: renderer._stats.alphaParticleCount || 0,
      additiveParticleCount: renderer._stats.additiveParticleCount || 0,
      spriteCount: renderer._stats.spriteCount || 0,
      lineSegmentCount: renderer._stats.lineSegmentCount || 0,
      lineDepthCount: renderer._stats.lineDepthCount || 0,
      lineNoDepthCount: renderer._stats.lineNoDepthCount || 0,
      bloomEnabled: renderer._bloom.enabled,
      enhanceTier: renderer._enhanceTier,
      layer2: { ...renderer._layer2 },
      layer2Flags: layer2Bits(renderer._layer2),
      bloomPassMs,
      textureInPlaceUpdates: renderer._stats.textureInPlaceUpdates || 0,
      ownedAutoTextureCount: renderer._stats.ownedAutoTextureCount || 0,
      vertexColorEnabled: renderer._stats.vertexColorEnabled === true,
      unlitInstanceCount: renderer._stats.unlitInstanceCount || 0,
      physicalMaterialCount:
        renderer._stats.physicalMaterialCount || 0,
      uvTransformMaterialCount:
        renderer._stats.uvTransformMaterialCount || 0,
      envMapActive: renderer._stats.envMapActive === true,
      bgMapActive: renderer._stats.bgMapActive === true,
      pmremFallbackReason: renderer._pmremFallbackReason || '',
      pmremError: renderer._pmremError ?? null,
      environmentSynthesized: renderer._pmremEnvironmentSynthesized === true,
      pmremStats: renderer._pmremGenerator?.stats ?? null,
      pendingPrepassCount: renderer._pendingPrepassOps?.length ?? 0,
      lastRecordedPrepassCount: renderer._lastRecordedPrepassCount ?? 0,
      prepassEnqueueCount: renderer._prepassEnqueueCount ?? 0,
      prepassRecordHistory: [...(renderer._prepassRecordHistory ?? [])],
      renderTargetState: {
        active: renderer._renderTarget != null,
        fallbackReason: renderer._renderTargetFallbackReason || '',
        viewport: [...renderer._viewport],
        scissor: [...renderer._scissor],
        scissorTest: renderer._scissorTest,
      },
      cubeCameraFallbackReason: renderer._cubeCameraFallbackReason || '',
        nativeRenderTargetCopyCount:
          Number(renderer._stats.nativeRenderTargetCopyCount || 0),
        renderTargetReadbackCompleted:
          Number(renderer._stats.renderTargetReadbackCompleted || 0),
        cubeCameraFacesSubmitted:
          Number(renderer._stats.cubeCameraFacesSubmitted || 0),
        cubeCameraUpdateInterceptCount:
          Number(renderer._cubeCameraUpdateInterceptCount || 0),
        cubeCameraFaceInterceptCount:
          Number(renderer._cubeCameraFaceInterceptCount || 0),
        cubeCameraRequestCount:
          Number(renderer._cubeCameraRequestCount || 0),
        cubeCameraPrepassCount:
          Number(renderer._cubeCameraPrepassCount || 0),
        cubeCameraDxrBypassCount:
          Number(renderer._stats.cubeCameraDxrBypassCount || 0),
        cubeFaceMaskTestedPairCount:
          Number(renderer._stats.cubeFaceMaskTestedPairCount || 0),
        cubeFaceMaskVisiblePairCount:
          Number(renderer._stats.cubeFaceMaskVisiblePairCount || 0),
        cubeFaceMaskCulledPairCount:
          Number(renderer._stats.cubeFaceMaskCulledPairCount || 0),
        cubeFaceMaskEmptyFaceCount:
          Number(renderer._stats.cubeFaceMaskEmptyFaceCount || 0),
        cubeFaceMaskLastCounts: [
          ...(renderer._dynamicCubeCapture?.lastFaceMaskCounts ??
            [0, 0, 0, 0, 0, 0]),
        ],
        clusteredLightDispatchCount:
          Number(renderer._stats.clusteredLightDispatchCount || 0),
        clusteredLightFastPathSkipCount:
          Number(renderer._stats.clusteredLightFastPathSkipCount || 0),
        lightCount: Number(renderer._stats.lightCount || 0),
        batchedMeshCount: Number(renderer._stats.batchedMeshCount || 0),
        batchedMeshGpuInstanceCount:
          Number(renderer._stats.batchedMeshGpuInstanceCount || 0),
        batchMeshUpdateDispatchCount:
          Number(renderer._stats.batchMeshUpdateDispatchCount || 0),
        frameUniformSlotCount: renderer._frameUniformSlots?.length || 0,
        offscreenFrameBufferCount:
          Number(renderer._offscreenFrameBuffers?.length || 0),
      legacyLightsCompensated:
        renderer._stats.legacyLightsCompensated === true,
      gpuParticleSystemCount:
        renderer._stats.gpuParticleSystemCount || 0,
      gpuParticleCount: renderer._stats.gpuParticleCount || 0,
      gpuParticleSimMs,
      gpuParticleCpuBytesUploadedPerFrame:
        renderer._stats.gpuParticleCpuBytesUploadedPerFrame || 0,
      passTimings,
      nativeFps: Number(passTimings?.nativeFps || 0),
      width: renderer._targetWidth || renderer._width,
      height: renderer._targetHeight || renderer._height,
      outputWidth: renderer._outputWidth,
      outputHeight: renderer._outputHeight,
      targetWidth: renderer._targetWidth,
      targetHeight: renderer._targetHeight,
      pixelRatio: renderer._pixelRatio,
      adapter,
      shaderCache: {
        dxilHits: Number(adapter?.dxilCacheHits || 0),
        dxilMisses: Number(adapter?.dxilCacheMisses || 0),
        psoHits: Number(adapter?.psoCacheHits || 0),
        psoMisses: Number(adapter?.psoCacheMisses || 0),
        shaderCacheDir: String(adapter?.shaderCacheDir || ''),
      },
      shaderDiag: {
        ok: lastDiag?.ok === true,
        warningCount: lastDiag?.warningCount || 0,
        message: lastDiag?.message || '',
      },
      lastError: lastError
        ? {
          seq: Number(lastError.seq || 0),
          code: String(lastError.code || ''),
          category: String(lastError.category || ''),
          phase: String(lastError.phase || ''),
          context: String(lastError.context || ''),
          message: String(lastError.message || ''),
        }
        : null,
      warmupError: renderer._warmupError,
      pipelineError: renderer._pipelineError,
      shaderDiagnostics: [...renderer._compileDiagnostics.entries()].map(
        ([name, value]) => ({ name, ...value }),
      ),
      compileModuleHandles: Object.fromEntries(
        Object.entries(renderer._compileModules ?? {}).map(
          ([name, module]) => [name, Number(module?.handle || 0)],
        ),
      ),
      pipelineHandles: {
        cull: Number(renderer._cullPipeline?.handle || 0),
        instanceCullAs: Number(
          renderer._instanceCullAsPipeline?.handle || 0,
        ),
        gbufferAs: Number(renderer._gbufferAsPipeline?.handle || 0),
        gbufferAsDouble: Number(
          renderer._gbufferAsPipelineDouble?.handle || 0,
        ),
        transparentAs: Number(
          renderer._transparentAsPipeline?.handle || 0,
        ),
        decalAs: Number(renderer._decalAsPipeline?.handle || 0),
        wireframeAs: Number(renderer._wireframeAsPipeline?.handle || 0),
        overlayNoDepthAs: Number(
          renderer._overlayNoDepthAsPipeline?.handle || 0,
        ),
        skinning: Number(renderer._skinningPipeline?.handle || 0),
        directStats: Number(renderer._directStatsPipeline?.handle || 0),
        lighting: Number(renderer._lightingPipeline?.handle || 0),
        lightCluster: Number(renderer._lightClusterPipeline?.handle || 0),
        dlssGuide: Number(renderer._dlssGuidePipeline?.handle || 0),
        atrous: Number(renderer._atrousPipeline?.handle || 0),
        composite: Number(renderer._compositePipeline?.handle || 0),
        postOutput: Number(renderer._postOutputPipeline?.handle || 0),
        particleAlpha: Number(renderer._particleAlphaPipeline?.handle || 0),
        particleAdditive: Number(renderer._particleAdditivePipeline?.handle || 0),
        line: Number(renderer._linePipeline?.handle || 0),
        volumetric: Number(renderer._volumetricPipeline?.handle || 0),
        bloom: Number(renderer._bloomPipeline?.handle || 0),
        gpuParticleSim: Number(renderer._gpuParticleSimPipeline?.handle || 0),
        volumetricSmooth: Number(
          renderer._volumetricSmoothPipeline?.handle || 0,
        ),
        cubeSky: Number(renderer._cubeSkyPipeline?.handle || 0),
        cubeForward: Number(renderer._cubeForwardPipeline?.handle || 0),
        cubeFaceCopy: Number(renderer._cubeFaceCopyPipeline?.handle || 0),
        cubeFaceMip: Number(renderer._cubeFaceMipPipeline?.handle || 0),
      },
      volumetricEnabled: renderer._enableVolumetric,
      postProcessingEnabled: renderer._enablePostProcessing,
      surfaceDecalsEnabled: renderer._enableSurfaceDecals,
      dlssRrEnabled: renderer._dlssRrAvailable,
      requestedUpscaler: renderer._upscaler,
      upscalerQuality:
        renderer._resolvedUpscalerQuality ?? renderer._upscalerQuality,
      requestedUpscalerQuality: renderer._upscalerQuality,
      warmupState: renderer.getWarmupState(),
      activeUpscaler: renderer._stats.lastFrameActiveUpscaler || 'off',
      denoiser: renderer._denoiserMode,
      atrousActive: renderer._stats.lastFrameAtrousActive === true,
      requestedRenderScale: renderer._requestedRenderScale,
      upscalerSharpness: renderer._upscalerSharpness,
      dlssRrEvaluated: Boolean(
        renderer._host.getCapabilities?.().dlssRrEvaluated,
      ),
      dlssRrLastError: String(
        renderer._host.getCapabilities?.().dlssRrLastError || '',
      ),
      renderWidth: Number(renderer._stats.lastFramePrimaryRenderWidth || 0) ||
        renderer._renderWidth || renderer._targetWidth || renderer._width,
      renderHeight: Number(renderer._stats.lastFramePrimaryRenderHeight || 0) ||
        renderer._renderHeight || renderer._targetHeight || renderer._height,
      outputWidth: renderer._outputWidth || renderer._width,
      outputHeight: renderer._outputHeight || renderer._height,
      requestedFrameGen: renderer._frameGenerationRequested,
      activeFrameGen: renderer._activeFrameGeneration,
      dlssFgSupported:
        renderer._host?.getCapabilities?.().dlssFrameGeneration === true,
      fsr3FgSupported:
        renderer._host?.getCapabilities?.().fsr31FrameGen === true,
      motionMean,
    };
    publishRendererTelemetry(result);
    return result;
  }
