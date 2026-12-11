# @casimir-gpu/jolt-physics

`@casimir-gpu/jolt-physics` provides deterministic rigid-body simulation for
Casimir applications without coupling physics code to a renderer. The package
uses native Jolt acceleration when Casimir is available and keeps the same API
in ordinary browsers.

It is suitable for interactive scenes, character controllers, raycast-driven
gameplay, and frame-stepped animation exports.

Dual-licensed under MIT OR Apache-2.0.

## Features

- Dynamic, static, and kinematic bodies.
- Box, sphere, capsule, convex hull, and static mesh shapes.
- Constraints, joints, contact events, and character controllers.
- Batched raycasts and shape casts.
- Reusable TypedArray buffers for low-allocation frame loops.
- Deterministic stepping with an explicit fixed timestep.
- Safe no-op worlds and handles outside Casimir.

## Install

```sh
npm install @casimir-gpu/jolt-physics@alpha
```

## Quick Start

```js
import { requestCasimirPhysics } from '@casimir-gpu/jolt-physics';

const physics = requestCasimirPhysics();
const world = physics.createWorld({ maxBodies: 256 });

const body = world.createBody({
  shapeType: 'box',
  motionType: 'dynamic',
  halfExtents: [0.5, 0.5, 0.5],
  position: [0, 2, 0],
  rotation: [0, 0, 0, 1],
});

function animate() {
  world.step(1 / 60);

  const ids = new Uint32Array([body.id]);
  const transforms = new Float32Array(7);
  world.readActiveTransforms(ids, transforms);

  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);

// Call body.destroy() and world.destroy() during scene teardown.
```

## Deterministic Simulation

Use a fixed timestep, such as `1 / 60`, for gameplay and offline export. Keep
physics simulation separate from render timing so identical inputs produce
repeatable results.

For large scenes, allocate ray buffers and transform snapshots once, then reuse
them each frame. Batch APIs avoid one synchronous call per body or ray.

## Browser and Runtime Compatibility

In Casimir, physics work can execute through the native Jolt integration. In a
standard browser without Casimir, `requestCasimirPhysics()` returns a valid
fallback physics object. Worlds and handles remain safe no-op objects, so
applications can share one import and lifecycle path across environments.

Check `physics.isNative` or `world.isNative` when the user interface should
show whether accelerated physics is active.

Website and Documentation: https://casimir.graphics
