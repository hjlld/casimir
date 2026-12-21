import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameGeneration } from '@casimir-gpu/three/addons/vendor/FrameGeneration.mjs';

test('FrameGeneration defers presentation detection until WebGPU has presented or is available', () => {
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { gpu: {} }, configurable: true, writable: true });
  try {
    const device = { isNative: true, getAdapterInfo() { return { features: { fsr3FrameGen: true } }; } };
    let stats = { framesObserved: 0, isWebGPU: 0, fallbackReason: 'ok' };
    const client = { telemetry: { getStats() { return stats; } } };
    assert.equal(FrameGeneration.isPresentationSupported(device, client), true);
    const controller = new FrameGeneration({ mode: 'fsr31', client });
    stats = { framesObserved: 1, isWebGPU: 0 };
    assert.equal(FrameGeneration.isPresentationSupported(device, client), false);
    stats = { frameGenVisualAcquireCount: 1, frameGenGeneratedFrameCount: 0, frameGenStatsHresult: 0 };
    assert.equal(controller.getStats().fsr3FgEvaluated, false);
    stats = { frameGenVisualAcquireCount: 1, frameGenGeneratedFrameCount: 2, frameGenStatsHresult: 0 };
    assert.equal(controller.getStats().fsr3FgEvaluated, true);
  } finally {
    if (previousNavigator) Object.defineProperty(globalThis, 'navigator', previousNavigator);
    else delete globalThis.navigator;
  }
});
