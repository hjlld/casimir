import {
  BoxGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3,
} from '@casimir-gpu/three';
import PhysicsWorld from '@casimir-gpu/three/addons/physics/PhysicsWorld';
import OrbitControls from '@casimir-gpu/three/addons/controls/OrbitControls';

window.__s5Shader = { running: true };
let physics = null;
try {
  physics = new PhysicsWorld();
  const floor = new Mesh(new BoxGeometry(10, 0.2, 10), new MeshStandardMaterial());
  floor.position.set(0, -0.5, 0);
  const floorEntry = physics.addBody(floor, { motionType: 'static', friction: 0.8 });
  const cube = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  cube.position.set(0, 2, 0);
  const cubeEntry = physics.addBody(cube, { motionType: 'dynamic', mass: 1,
    friction: 0.8, restitution: 0 });
  const contacts = [];
  physics.onContact((event) => contacts.push({ type: event.typeName,
    normal: event.normal ? [event.normal.x ?? event.normal[0], event.normal.y ?? event.normal[1],
      event.normal.z ?? event.normal[2]] : null }));
  for (let i = 0; i < 180; i++) physics.step(1 / 60);
  cube.updateMatrixWorld(true);
  const position = [cube.position.x, cube.position.y, cube.position.z];
  const sphere = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  sphere.position.set(3, 0.5, 0);
  const character = physics.createCharacter(sphere, { radius: 0.4, height: 1.8 });
  let characterState = null;
  for (let i = 0; i < 90; i++) characterState = physics.updateCharacter(character, 1 / 60, [0, -1, 0]);
  const camera = new PerspectiveCamera();
  camera.position.set(0, 1, 5);
  const controls = new OrbitControls(camera);
  controls.enableDamping = true; controls.rotate(10, 0);
  const before = camera.position.distanceTo(controls.target);
  controls.dolly(1.2); controls.update(1 / 60);
  const radial = [sphere.position.x, sphere.position.y, sphere.position.z];
  const result = { running: false, native: physics.isNative,
    grounded: position[1] > -0.75 && position[1] < 0.5, position,
    contacts: contacts.length, added: contacts.some((entry) => entry.type === 'added'),
    normal: contacts.find((entry) => entry.type === 'added')?.normal || null,
    character: characterState,
    controls: { distanceBefore: before, distanceAfter: camera.position.distanceTo(controls.target),
      radial, finite: camera.position.toArray().every(Number.isFinite) } };
  result.pass = result.native && result.grounded && result.added &&
    result.controls.finite && result.controls.distanceAfter > result.controls.distanceBefore;
  controls.dispose(); physics.dispose();
  window.__s5Shader = result;
} catch (error) {
  try { physics?.dispose(); } catch {}
  window.__s5Shader = { running: false, pass: false, error: String(error?.stack || error) };
}
