// Offscreen dry-run validation and content readiness helpers.

import { CASIMIR_GPU_USAGE } from '../../gpu/index.mjs';

export const DRY_RUN_VALIDATOR_HLSL = String.raw`
cbuffer CasimirParams : register(b0) { uint4 gParams[16]; };

[numthreads(8, 8, 1)]
void CSMain(uint3 threadId : SV_DispatchThreadID) {
  uint sourceSrv = gParams[0].x;
  uint counterUav = gParams[0].y;
  uint width = gParams[0].z;
  uint height = gParams[0].w;
  if (threadId.x >= width || threadId.y >= height) return;
  Texture2D<float4> source = ResourceDescriptorHeap[
      NonUniformResourceIndex(sourceSrv)];
  RWByteAddressBuffer counters = ResourceDescriptorHeap[
      NonUniformResourceIndex(counterUav)];
  float4 color = source.Load(int3(threadId.xy, 0));
  bool invalid = any(isnan(color)) || any(isinf(color));
  float luminance = dot(abs(color.rgb),
                        float3(0.2126, 0.7152, 0.0722));
  uint ignored;
  counters.InterlockedAdd(0u, 1u, ignored);
  if (luminance > 1.0e-5) counters.InterlockedAdd(4u, 1u, ignored);
  if (invalid) counters.InterlockedAdd(8u, 1u, ignored);
  if (color.a < 0.0) counters.InterlockedAdd(12u, 1u, ignored);
}`;

export function cancelOffscreenDryRun(renderer, reason = 'dry-run-cancelled') {
    renderer._dryRunPending = null;
    renderer._dryRunRequestId = 0;
    renderer._dryRunThisFrame = false;
    renderer._dryRunValidation = null;
    renderer._dryRunDispatchIssued = false;
    renderer._dryRunRetryCount = 0;
    renderer._dryRunBlackRetryCount = 0;
    renderer._dryRunLastContentSignature = '';
    renderer._dryRunLastReadback = {
      valid: false,
      status: 0,
      requestId: 0,
      dataBytes: 0,
      reason: String(reason),
    };
  }

export function ensureDryRunValidator(renderer) {
    if (renderer._dryRunPipeline && renderer._dryRunCounterBuffer) return true;
    const module = renderer._gpu.createShaderModule({
      hlsl: DRY_RUN_VALIDATOR_HLSL,
      entryPoint: 'CSMain',
      target: 'cs_6_6',
      options: { hlslVersion: '2021', optimizationLevel: 1 },
    });
    renderer._dryRunPipeline = renderer._gpu.createComputePipeline({
      shader: module,
      bindless: true,
    });
    renderer._dryRunCounterBuffer = renderer._gpu.createBuffer({
      size: 16,
      usage: CASIMIR_GPU_USAGE.STORAGE |
        CASIMIR_GPU_USAGE.COPY_SRC |
        CASIMIR_GPU_USAGE.COPY_DST,
      data: new Uint32Array(4),
    });
    if (!renderer._dryRunPipeline?.handle ||
        !renderer._dryRunCounterBuffer?.handle) {
      renderer._dryRunValidation = {
        passed: false,
        reason: 'dry-run-validator-allocation-failed',
      };
      return false;
    }
    renderer._dryRunCounterSrv = renderer._gpu.getDescriptorIndex(
      renderer._dryRunCounterBuffer,
      'srv',
    );
    renderer._dryRunCounterUav = renderer._gpu.getDescriptorIndex(
      renderer._dryRunCounterBuffer,
      'uav',
    );
    return true;
  }

export function dryRunContentSignature(renderer, scene) {
    if (!scene || typeof scene.traverse !== 'function') return '0:0';
    let visibleObjects = 0;
    const textures = new Set();
    const textureNames = [
      'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaMap',
      'aoMap', 'emissiveMap', 'bumpMap', 'displacementMap', 'envMap',
      'lightMap', 'clearcoatMap', 'sheenColorMap', 'specularMap',
    ];
    try {
      scene.traverse((object) => {
        if (!object || object.visible === false) return;
        visibleObjects++;
        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material];
        for (const material of materials) {
          if (!material || typeof material !== 'object') continue;
          for (const name of textureNames) {
            const texture = material[name];
            if (texture?.isTexture === true) textures.add(texture);
          }
        }
      });
    } catch {}
    return `${visibleObjects}:${textures.size}`;
  }

function customShaderDryRunReadiness(renderer) {
    const bridge = renderer._customShaderBridge;
    if (bridge?.permanentFailure === true) {
      renderer._dryRunPending = null;
      renderer._dryRunRequestId = 0;
      renderer._dryRunDispatchIssued = false;
      renderer._dryRunValidation = {
        passed: false,
        pending: false,
        reason: 'dry-run-custom-shader-failed:' +
          String(bridge.permanentFailureReason || 'compile-failed'),
      };
      return renderer._dryRunValidation;
    }
    if (bridge?.hasPendingCompiles?.() === true) {
      renderer._dryRunValidation = {
        passed: false,
        pending: true,
        reason: 'dry-run-custom-shader-compiling',
      };
      return renderer._dryRunValidation;
    }
    return null;
  }

export function renderOffscreenDryRun(renderer, scene, camera) {
    if (renderer._dryRunInProgress === true) {
      return {
        passed: false,
        pending: true,
        reason: 'dry-run-reentrant',
      };
    }
    renderer._dryRunInProgress = true;
    try {
    if (!renderer.isNative || !renderer._initialized) {
      return { passed: false, reason: 'dry-run-renderer-not-ready' };
    }
    const initialShaderReadiness = customShaderDryRunReadiness(renderer);
    if (initialShaderReadiness) return initialShaderReadiness;
    if (renderer._dryRunValidation?.passed) return renderer._dryRunValidation;
    if (renderer._dryRunValidation &&
        !renderer._dryRunValidation.passed &&
        !renderer._dryRunValidation.pending) {
      return renderer._dryRunValidation;
    }
    if (renderer._dryRunPending) {
      renderer._dryRunPending.pollCount =
        Number(renderer._dryRunPending.pollCount || 0) + 1;
      const readback = renderer._gpu.getBufferReadback?.();
      renderer._dryRunLastReadback = readback
        ? {
          valid: readback.valid === true,
          status: Number(readback.status || 0),
          requestId: Number(readback.requestId || 0),
          dataBytes: Number(readback.dataBytes || 0),
        }
        : null;
      if (!readback?.valid ||
          readback.status !== 1 ||
          readback.requestId !== renderer._dryRunPending.requestId ||
          Number(readback.dataBytes) < 16) {
        if (renderer._dryRunPending.pollCount >= 8 &&
            renderer._dryRunRetryCount < 3) {
          renderer._dryRunRetryCount++;
          renderer._dryRunPending = null;
          return {
            passed: false,
            reason: 'dry-run-readback-retry',
            pending: true,
          };
        }
        if (renderer._presentationBackend === 'webgpu' &&
            renderer._suppliedWgpuDevice &&
            renderer._dryRunPending.pollCount >= 2) {
          renderer.primeFrame();
          const stats = renderer.getStats();
          const errorSeq = Number(renderer._gpu.getLastError?.()?.seq || 0);
          const framesExecuted = Number(stats.framesExecuted || 0);
          const visibleMeshlets = Number(stats.visibleMeshlets || 0);
          if (errorSeq === 0 && framesExecuted > 0 &&
              visibleMeshlets > 0) {
            const probeShaderReadiness = customShaderDryRunReadiness(renderer);
            if (probeShaderReadiness) return probeShaderReadiness;
            renderer._dryRunPending = null;
            renderer._dryRunValidation = {
              passed: true,
              pending: false,
              reason: '',
              validationMode: 'shared-webgpu-frame-probe',
              framesExecuted,
              visibleMeshlets,
            };
            return renderer._dryRunValidation;
          }
        }
        const now = performance.now();
        const primeAt = Number(renderer._dryRunPending.nextPrimeAt || 0);
        if (renderer._dryRunPending.pollCount >= 2 && now >= primeAt) {
          renderer.primeFrame();
          renderer._dryRunPending.nextPrimeAt = now + 16;
        }
        const probeStats = renderer.getStats();
        const probeErrorSeq = Number(
          renderer._gpu.getLastError?.()?.seq || 0,
        );
        const probeVisibleWork =
          Number(probeStats.visibleMeshlets || 0) +
          Number(probeStats.customDrawCount || 0) +
          Number(probeStats.particleCount || 0) +
          Number(probeStats.spriteCount || 0) +
          Number(probeStats.lineSegmentCount || 0) +
          Number(probeStats.gpuParticleSystemCount || 0);
        const probeShaderReadiness = customShaderDryRunReadiness(renderer);
        if (probeShaderReadiness) return probeShaderReadiness;
        if (renderer._dryRunPending.pollCount >= 2 &&
            probeErrorSeq === 0 &&
            probeStats.submitResult === true &&
            Number(probeStats.framesExecuted || 0) > 0 &&
            probeVisibleWork > 0) {
          renderer._dryRunPending = null;
          renderer._dryRunRetryCount = 0;
          renderer._dryRunBlackRetryCount = 0;
          renderer._dryRunValidation = {
            passed: true,
            pending: false,
            reason: '',
            validationMode: 'native-frame-submit-probe',
            framesExecuted: Number(probeStats.framesExecuted || 0),
            visibleMeshlets: Number(probeStats.visibleMeshlets || 0),
            visibleWork: probeVisibleWork,
          };
          return renderer._dryRunValidation;
        }
        return { passed: false, reason: 'dry-run-pending', pending: true };
      }
      const values = new Uint32Array(
        readback.data.buffer,
        readback.data.byteOffset,
        4,
      );
      const total = Number(values[0]) || 0;
      const nonBlack = Number(values[1]) || 0;
      const invalid = Number(values[2]) || 0;
      const ratio = total > 0 ? nonBlack / total : 0;
      const stats = renderer.getStats();
      const lastFrame = renderer._lastFrame || {};
      const drawCount = Math.max(
        0,
        (
          Number(stats.visibleMeshlets) || 0
        ) +
          Number(stats.customDrawCount || 0),
        Number(stats.dynamicDrawCount) || 0,
        Number(lastFrame.drawEntries?.length) || 0,
        Number(lastFrame.tableState?.drawCount) || 0,
        Number(lastFrame.drawCount) || 0,
      );
      const sufficientContent =
        total > 0 && invalid === 0 && nonBlack > 0 &&
        (ratio >= 0.0005 || nonBlack >= 4) && drawCount > 0;
      renderer._dryRunPending = null;
      if (invalid > 0) {
        renderer._dryRunValidation = {
          passed: false,
          pending: false,
          reason: 'dry-run-nan-or-inf',
          nonBlackPixelRatio: ratio,
          invalidPixelCount: invalid,
          sampledPixelCount: total,
          drawCount,
        };
        return renderer._dryRunValidation;
      }
      if (sufficientContent) {
        const readbackShaderReadiness = customShaderDryRunReadiness(renderer);
        if (readbackShaderReadiness) return readbackShaderReadiness;
        renderer._dryRunRetryCount = 0;
        renderer._dryRunBlackRetryCount = 0;
        renderer._dryRunLastContentSignature = '';
        renderer._dryRunValidation = {
          passed: true,
          pending: false,
          reason: '',
          nonBlackPixelRatio: ratio,
          invalidPixelCount: invalid,
          sampledPixelCount: total,
          drawCount,
        };
        return renderer._dryRunValidation;
      }
      const contentSignature = renderer._dryRunContentSignature(scene);
      if (contentSignature !== renderer._dryRunLastContentSignature) {
        renderer._dryRunBlackRetryCount = 0;
        renderer._dryRunLastContentSignature = contentSignature;
      }
      if (drawCount <= 0) {
        renderer._dryRunValidation = {
          passed: false,
          pending: true,
          reason: 'dry-run-content-not-ready',
          nonBlackPixelRatio: ratio,
          invalidPixelCount: invalid,
          sampledPixelCount: total,
          drawCount,
        };
        return renderer._dryRunValidation;
      }
      if (nonBlack > 0) {
        renderer._dryRunValidation = {
          passed: false,
          pending: true,
          reason: 'dry-run-content-not-ready',
          nonBlackPixelRatio: ratio,
          invalidPixelCount: invalid,
          sampledPixelCount: total,
          drawCount,
          retryCount: renderer._dryRunBlackRetryCount,
        };
        return renderer._dryRunValidation;
      }
      renderer._dryRunBlackRetryCount =
        Number(renderer._dryRunBlackRetryCount || 0) + 1;
      if (renderer._dryRunBlackRetryCount < 15) {
        renderer._dryRunValidation = {
          passed: false,
          pending: true,
          reason: 'dry-run-content-not-ready',
          nonBlackPixelRatio: ratio,
          invalidPixelCount: invalid,
          sampledPixelCount: total,
          drawCount,
          retryCount: renderer._dryRunBlackRetryCount,
        };
        return renderer._dryRunValidation;
      }
      renderer._dryRunValidation = {
        passed: false,
        pending: false,
        reason: 'dry-run-black-frame',
        nonBlackPixelRatio: ratio,
        invalidPixelCount: invalid,
        sampledPixelCount: total,
        drawCount,
        retryCount: renderer._dryRunBlackRetryCount,
      };
      return renderer._dryRunValidation;
    }
    if (!renderer._ensureDryRunValidator()) return renderer._dryRunValidation;
    renderer._gpu.writeBuffer(
      renderer._dryRunCounterBuffer,
      0,
      new Uint32Array(4),
    );
    if (renderer.frameBatchActive === true) {
      renderer.endFrameBatch();
    }
    const requestId =
      ((Date.now() ^ (performance.now() * 1000)) >>> 0) || 1;
    renderer._dryRunRequestId = requestId;
    renderer._dryRunThisFrame = true;
    renderer._dryRunDispatchIssued = false;
    let submitted = false;
    try {
      submitted = renderer.render(scene, camera) === true;
    } finally {
      renderer._dryRunThisFrame = false;
    }
    if (!submitted) {
      const shaderReadiness = customShaderDryRunReadiness(renderer);
      if (shaderReadiness) {
        renderer._dryRunRequestId = 0;
        return shaderReadiness;
      }
      if ([
        'renderer-not-initialized',
        'resource-warmup',
        'target-not-ready',
      ].includes(renderer._lastRenderOutcome)) {
        renderer._dryRunRequestId = 0;
        renderer._dryRunValidation = {
          passed: false,
          pending: true,
          reason: 'dry-run-' + renderer._lastRenderOutcome,
          lastRenderOutcome: renderer._lastRenderOutcome,
        };
        return renderer._dryRunValidation;
      }
      if (renderer._lastRenderOutcome === 'no-renderable-work') {
        const shaderDiagnostic =
          renderer._customShaderBridge?.diagnostics?.[0]?.message || '';
        renderer._dryRunValidation = {
          passed: false,
          pending: true,
          reason: shaderDiagnostic
            ? 'dry-run-custom-shader-failed:' + shaderDiagnostic
            : 'dry-run-content-not-ready',
          lastRenderOutcome: renderer._lastRenderOutcome,
        };
        return renderer._dryRunValidation;
      }
      renderer._dryRunValidation = {
        passed: false,
        reason: 'dry-run-submit-failed:' +
          String(renderer._lastRenderOutcome || 'unknown') + ':' +
          String(renderer._gpu.getLastError?.()?.code || 'no-gpu-error'),
        lastRenderOutcome: renderer._lastRenderOutcome || null,
        gpuError: renderer._gpu.getLastError?.() || null,
        fullscreenFastPassCount:
          Number(renderer._stats?.fullscreenFastPassCount || 0),
      };
      return renderer._dryRunValidation;
    }
    const shaderReadiness = customShaderDryRunReadiness(renderer);
    if (shaderReadiness) {
      renderer._dryRunRequestId = 0;
      return shaderReadiness;
    }
    if (Number(renderer._lastFrame?.geometryPendingUploads || 0) > 0) {
      renderer._dryRunRequestId = 0;
      return {
        passed: false,
        reason: 'dry-run-geometry-uploads-pending',
        pending: true,
      };
    }
    if (Number(renderer._lastFrame?.texturePendingSources || 0) > 0 ||
        Number(renderer._lastFrame?.environmentMaterialPendingCount || 0) > 0) {
      renderer._dryRunRequestId = 0;
      return {
        passed: false,
        reason: 'dry-run-environment-textures-pending',
        pending: true,
      };
    }
    if (renderer._dryRunDispatchIssued !== true) {
      renderer._dryRunRequestId = 0;
      return {
        passed: false,
        reason: 'dry-run-content-not-ready',
        pending: true,
      };
    }
    renderer._dryRunPending = {
      requestId,
      nextPrimeAt: performance.now() + 16,
    };
    renderer._dryRunRequestId = 0;
    return { passed: false, reason: 'dry-run-pending', pending: true };
    } finally {
      renderer._dryRunInProgress = false;
    }
  }
