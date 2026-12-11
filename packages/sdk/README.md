# @casimir-gpu/sdk

`@casimir-gpu/sdk` is the high-level configuration and scene API for Casimir.
It provides one browser-safe client for graphics settings, enhancement levels,
scene submission, asset mounts, and capability discovery.

Use this package when you need Casimir's managed rendering features without
working directly with low-level GPU resources.

Dual-licensed under MIT OR Apache-2.0.

## Features

- Native capability and rendering statistics APIs.
- Unified `getRuntimeHealth()` snapshots for native state, DXR passes, renderer
  errors, physics errors, and console errors.
- Enhancement levels from passthrough rendering to hybrid ray tracing and path
  tracing.
- Combined feature masks for ambient occlusion, global illumination,
  reflections, temporal processing, upscaling, and frame generation.
- Scene meshes, materials, lights, instances, and camera submission.
- Authorized virtual-mount asset access.
- Debug views and split comparison controls.
- Browser-safe fallback behavior outside Casimir.

## Install

```sh
npm install @casimir-gpu/sdk@alpha
```

## Quick Start

```js
import {
  casimir,
  CASIMIR_LEVEL,
  CASIMIR_FEAT,
} from '@casimir-gpu/sdk';

const capabilities = casimir.getCapabilities();
const health = casimir.getRuntimeHealth();

if (casimir.isNative) {
  casimir.setEnhanceLevel(
    CASIMIR_LEVEL.L2_HYBRID_DXR,
    CASIMIR_FEAT.DXR_AO |
      CASIMIR_FEAT.DXR_GI |
      CASIMIR_FEAT.DXR_REFL |
      CASIMIR_FEAT.TEMPORAL,
  );
}

console.log(capabilities);
console.log(health);
```

## Enhancement Levels

The SDK exposes four levels:

- `L0_PASSTHROUGH` leaves the page rendering path unchanged.
- `L1_TRUE_DEPTH` adds depth-aware post-processing effects.
- `L2_HYBRID_DXR` combines native ray-traced effects with standard page
  rendering.
- `TRACK2_PATHTRACE` enables the managed path-traced scene path.

Select features separately with `CASIMIR_FEAT`. A feature should be enabled
only when both physical hardware support and runtime API support are present.

## Browser and Runtime Compatibility

In the Casimir desktop runtime, the SDK can configure native D3D12 and DXR
rendering. In a standard browser, the same client remains safe to import and
calls return fallback values. Detect the environment with `casimir.isNative`
before presenting native-only controls.

Asset access accepts `casimir-asset://` URIs after the desktop runtime grants a
mount. Raw filesystem paths are not accepted by the SDK.

Website and Documentation: https://casimir.graphics
