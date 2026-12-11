# @casimir-gpu/adapters

`@casimir-gpu/adapters` connects popular Web 3D engines to Casimir's managed
native rendering pipeline. The adapters preserve each engine's normal scene,
camera, and material workflow while mirroring supported data into Casimir.

The package includes Babylon.js and PlayCanvas integrations plus reusable
ray-traced shadow pass utilities. Three.js integration is available from
`@casimir-gpu/three/compat`.

Dual-licensed under MIT OR Apache-2.0.

## Features

- Babylon.js scene and camera synchronization.
- PlayCanvas mesh-instance, material, and camera synchronization.
- Hybrid ray-traced lighting and path-traced rendering controls.
- Ray-traced shadow pass helpers with matrix utilities.
- Automatic capability detection.
- Safe no-op behavior when Casimir is not present.

## Install

```sh
npm install @casimir-gpu/adapters@alpha
```

## Quick Start

```js
import {
  CasimirBabylonPipeline,
} from '@casimir-gpu/adapters/babylon';

const pipeline = new CasimirBabylonPipeline(engine, scene, camera);

pipeline.enableHybridGI({
  ao: true,
  bounceGI: true,
  reflections: true,
});

engine.runRenderLoop(() => {
  scene.render();
  pipeline.update();
});
```

## PlayCanvas

```js
import {
  CasimirPlayCanvasPipeline,
} from '@casimir-gpu/adapters/playcanvas';

const pipeline = new CasimirPlayCanvasPipeline(app, cameraEntity);
pipeline.enableRayTracedShadows({ softness: 0.4 });
```

The pipeline synchronizes supported scene data before each frame. Call its
disable or teardown method when switching back to the engine's standard
renderer.

## Ray-Traced Shadow Helpers

```js
import {
  NativeRayTracedShadowPass,
} from '@casimir-gpu/adapters/rt_shadow_pass';

const shadowPass = new NativeRayTracedShadowPass();
```

The pass and matrix helpers are also exported from the package root.

## Browser and Runtime Compatibility

In Casimir, adapters can enable native D3D12 and DXR features. In a standard
browser, adapters expose safe fallback behavior and do not require the desktop
runtime. Check `pipeline.isNative` before showing native-only controls.

Website and Documentation: https://casimir.graphics
