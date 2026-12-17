import {
  BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry,
} from '@casimir-gpu/three';
import { PhysicsWorld } from '@casimir-gpu/three/addons/physics/PhysicsWorld.mjs';
import { startSample } from './sample-runtime.mjs';

let physics;
let characterHandle;
const state = await startSample({
  async prepare({ scene, device: _device, state }) {
    physics = new PhysicsWorld({ gravity: [0, -9.81, 0], fixedTimeStep: 1 / 60, maxThreads: 0 });
    const ground = new Mesh(new PlaneGeometry(10, 10), new MeshStandardMaterial({ color: 0x384855 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.1;
    scene.add(ground);
    physics.addBody(ground, { motionType: 'static', shape: 'box', halfExtents: [5, 0.1, 5] });
    const dynamic = new Mesh(new BoxGeometry(0.65, 0.65, 0.65), new MeshStandardMaterial({
      color: 0xee8a3c, roughness: 0.4, metalness: 0.1,
    }));
    dynamic.position.set(0.65, 1.25, 0);
    scene.add(dynamic);
    physics.addBody(dynamic, { motionType: 'dynamic', shape: 'box', halfExtents: [0.325, 0.325, 0.325], mass: 2 });
    const crateColors = [0xf08b5c, 0xedc35b, 0x70c7b2, 0x7899e6, 0xc78dd6];
    for (let index = 0; index < crateColors.length; index++) {
      const column = index % 3, row = Math.floor(index / 3);
      const crate = new Mesh(new BoxGeometry(0.46, 0.46, 0.46), new MeshStandardMaterial({
        color: crateColors[index], roughness: 0.55, metalness: 0.08,
      }));
      crate.position.set(1.45 + column * 0.5, -0.82 + row * 0.5, -0.45);
      crate.rotation.y = index * 0.13;
      scene.add(crate);
      physics.addBody(crate, {
        motionType: 'dynamic', shape: 'box', halfExtents: [0.23, 0.23, 0.23], mass: 0.8,
      });
    }
    const ramp = new Mesh(new BoxGeometry(2.7, 0.16, 1.2), new MeshStandardMaterial({
      color: 0x6e7f92, roughness: 0.68, metalness: 0.18,
    }));
    ramp.position.set(-2, 0.05, -0.35);
    ramp.rotation.z = -0.24;
    scene.add(ramp);
    physics.addBody(ramp, { motionType: 'static', shape: 'box', halfExtents: [1.35, 0.08, 0.6] });
    const anchor = new Mesh(new SphereGeometry(0.13, 18, 12), new MeshStandardMaterial({
      color: 0xdbe6ef, roughness: 0.3, metalness: 0.72,
    }));
    anchor.position.set(-2.15, 2.05, -0.85);
    scene.add(anchor);
    const anchorBody = physics.addBody(anchor, {
      motionType: 'static', shape: 'sphere', radius: 0.13,
    });
    const bob = new Mesh(new SphereGeometry(0.24, 24, 16), new MeshStandardMaterial({
      color: 0xf1787a, roughness: 0.26, metalness: 0.55,
    }));
    bob.position.set(-1.63, 1.28, -0.85);
    scene.add(bob);
    const bobBody = physics.addBody(bob, {
      motionType: 'dynamic', shape: 'sphere', radius: 0.24, mass: 0.8, restitution: 0.2,
    });
    const pendulum = physics.addConstraint({
      type: 'distance', bodyA: anchorBody, bodyB: bobBody,
      pointA: [-2.15, 2.05, -0.85], pointB: [-1.63, 1.28, -0.85],
    });
    const character = new Group();
    character.position.set(-0.8, -0.55, 0);
    const torso = new Mesh(new BoxGeometry(0.56, 0.72, 0.34), new MeshStandardMaterial({
      color: 0x49a9cf, roughness: 0.4, metalness: 0.2,
    }));
    torso.position.y = 0.08;
    character.add(torso);
    const head = new Mesh(new SphereGeometry(0.23, 24, 16), new MeshStandardMaterial({
      color: 0xf0c6a0, roughness: 0.62,
    }));
    head.position.y = 0.58;
    character.add(head);
    scene.add(character);
    characterHandle = physics.createCharacter(character, {
      radius: 0.28, halfHeight: 0.52, mass: 75, maxSlopeAngleDeg: 45,
    });
    state.physics = physics;
    state.dynamicBody = dynamic;
    state.character = character;
    state.pendulum = pendulum;
    state.raycast = physics.raycast([0.65, 2, 0.1], [0, -1, 0], 8);
  },
});
state.update = ({ time }) => {
  physics.updateCharacter(characterHandle, 1 / 60, [Math.sin(time * 0.002) * 0.6, 0, 0]);
  physics.step(1 / 60, 1);
  state.raycast = physics.raycast([0.65, 2, 0.1], [0, -1, 0], 8);
};
