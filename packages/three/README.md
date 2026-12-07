# `@casimir-gpu/three`

Dual-licensed under **MIT OR Apache-2.0**.

This package provides the native DirectX 12 path for Three.js scenes while keeping
the original adapter API available. The integration is structural: ordinary
`Scene`, `Mesh`, `BufferGeometry`, material, camera, and light objects do not
need to inherit from package-owned base classes.

## Imports

```js
import {
  CasimirD3D12Renderer,
  CasimirMeshletAsset,
  DirectStorageLoader,
  SceneSyncBridge,
} from '@casimir-gpu/three';
import { bindlessTexture, vec2, vec4 } from '@casimir-gpu/three/tsl';
```

The legacy classes remain available for source compatibility:

```js
import {
  CasimirThreeAdapter,
  CasimirThreePipeline,
  ChromeUnlimitedThreeAdapter,
} from '@casimir-gpu/three/compat';
```

## Best Practice: WebGPU Presentation Shell

For all new pages built with `@casimir-gpu/three`, **prefer the WebGPU presentation shell** by
calling `await renderer.init()` before starting the render loop:

```js
import { CasimirD3D12Renderer } from '@casimir-gpu/three';

const renderer = new CasimirD3D12Renderer({
  canvas,
  width: canvas.clientWidth,
  height: canvas.clientHeight,
  // Optional: pair with Three.js WebGPURenderer for standard-browser fallback
  // fallbackRendererFactory: (el) => new THREE.WebGPURenderer({ canvas: el, antialias: true }),
});

// Best practice: initialize the WebGPU presentation shell (D3D12-native, zero D3D11 bridge)
await renderer.init();

function animate() {
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
```

Why WebGPU is the recommended presentation shell for new `@casimir-gpu/three` pages:

- **Direct D3D12 alignment**: On Windows, WebGPU runs natively on D3D12, eliminating the
  D3D12-to-D3D11 shared-texture bridge required by WebGL2 presentation canvases.
- **Native top-down orientation**: WebGPU swapchains match D3D12 rasterizer coordinates directly
  (`presentFlipY = 0`), avoiding per-frame vertical flip overhead and keeping deferred and forward
  transparent passes aligned.
- **Consistent standard-browser fallback**: Pairing `await renderer.init()` with a WebGPU fallback
  renderer keeps the same async lifecycle across Casimir and standard browsers while still letting
  TSL materials target WGSL when running outside Casimir.
- **Future-ready presentation**: Leaves the canvas ready for high-bit-depth / HDR presentation and
  zero-copy WebGPU resource interop (`importWebGPUTexture` / `importWebGPUBuffer`).

### Compatibility and synchronous fallback

- `presentationContext` defaults to `'auto'`: `await renderer.init()` selects WebGPU first and
  falls back cleanly to WebGL2 if WebGPU is unavailable. Pass `presentationContext: 'webgl2'` only
  when explicitly targeting a legacy WebGL2 presentation shell.
- Existing callers that invoke `render()` or `primeFrame()` synchronously without calling `init()`
  continue to work via lazy WebGL2 context acquisition.
- Do **not** call `canvas.getContext('webgl2')` on the same `<canvas>` before `renderer.init()`,
  because the HTML Canvas specification locks a canvas to its first acquired context type.
- Inspect `renderer.presentationBackend` or `renderer.getStats().presentationBackend`
  (`'webgpu' | 'webgl2' | 'fallback' | 'none'`) to verify the active shell at runtime.

Reference example: `casimir://examples/18_three_webgpu_native_renderer.html`.

## Runtime behavior

Native rendering requires the Casimir host. Standard browsers and Node receive
the declared fallback behavior and do not require the native host to be present.
Virtual assets always use `casimir-asset://` URIs; package APIs reject filesystem
URIs before any fetch or GPU upload.
