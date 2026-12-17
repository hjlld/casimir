import {
  BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry,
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
    const character = new Group();
    character.position.set(-0.8, -0.55, 0);
    scene.add(character);
    characterHandle = physics.createCharacter(character, {
      radius: 0.28, halfHeight: 0.52, mass: 75, maxSlopeAngleDeg: 45,
    });
    state.physics = physics;
    state.dynamicBody = dynamic;
    state.raycast = physics.raycast([0.65, 2, 0.1], [0, -1, 0], 8);
  },
});
state.update = ({ time }) => {
  physics.updateCharacter(characterHandle, 1 / 60, [Math.sin(time * 0.002) * 0.6, 0, 0]);
  physics.step(1 / 60, 1);
};
