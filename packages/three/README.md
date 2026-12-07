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

## Runtime behavior

Native rendering requires the Casimir host. Standard browsers and Node receive
the declared fallback behavior and do not require the native host to be present.
Virtual assets always use `casimir-asset://` URIs; package APIs reject filesystem
URIs before any fetch or GPU upload.
