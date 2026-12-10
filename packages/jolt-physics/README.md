# `@casimir-gpu/jolt-physics`

Tier 1 atomic native physics package for Casimir. It wraps
`globalThis.casimir.physics` without depending on Three.js or another renderer.

```js
import {
  CASIMIR_PHYSICS_SHAPE,
  requestCasimirPhysics,
} from '@casimir-gpu/jolt-physics';

const physics = requestCasimirPhysics();
const world = physics.createWorld({ maxBodies: 256 });
const body = world.createBody({
  shapeType: CASIMIR_PHYSICS_SHAPE.BOX,
  motionType: 'dynamic',
  halfExtents: [0.5, 0.5, 0.5],
  position: [0, 2, 0],
  rotation: [0, 0, 0, 1],
});

world.step(1 / 60);
body.destroy();
world.destroy();
```

In a standard browser `requestCasimirPhysics()` still returns a valid object.
Worlds and handles become no-ops, allowing renderer-independent applications to
share one code path without errors.

Batch ray casts and contact-event drains write into caller-provided or reusable
TypedArrays. No per-object native getter is needed in a frame loop.

Worlds created with `maxBodies: 1024` preallocate their public body-id and
transform snapshot buffers at that capacity. The Three.js adapter does the same
and performs a single `readActiveTransforms()` copy per frame for 1,000+ body
stress scenes.
