import {
  AmbientLight, BoxGeometry, DirectionalLight, Mesh, MeshStandardMaterial,
  NativeRenderer, PerspectiveCamera, Scene, Vector3,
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
  const anchor = new Mesh(new BoxGeometry(0.25, 0.25, 0.25), new MeshStandardMaterial());
  anchor.position.set(0, 2, 0);
  const anchorEntry = physics.addBody(anchor, { motionType: 'static' });
  const joint = physics.addConstraint({ type: 'point', bodyA: cubeEntry,
    bodyB: anchorEntry, pointA: position, pointB: [0, 2, 0], enableLimits: true,
    limitMin: 0, limitMax: 0.2 });
  for (let i = 0; i < 12; i++) physics.step(1 / 60);
  const hit = physics.raycast([0, 4, 0], [0, -1, 0], 10);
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
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 1.2));
  const light = new DirectionalLight(0xffffff, 4); light.position.set(2, 5, 4);
  scene.add(light, floor, cube, anchor, sphere);
  const renderer = new NativeRenderer({ canvas: document.getElementById('c'),
    width: 640, height: 480, clearColor: 0x102030 });
  camera.aspect = 640 / 480; camera.position.set(2.5, 2.2, 5);
  camera.lookAt({ x: 0, y: 0.4, z: 0, isVector3: true });
  await renderer.ready(scene);
  for (let i = 0; i < 4; i++) {
    renderer.render(scene, camera, 1 / 60);
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  const gpuError = renderer.device.getLastError();
  const result = { running: false, native: physics.isNative,
    grounded: position[1] > -0.75 && position[1] < 0.5, position,
    contacts: contacts.length, added: contacts.some((entry) => entry.type === 'added'),
    normal: contacts.find((entry) => entry.type === 'added')?.normal || null,
    character: characterState,
    constraint: Number(joint?.id ?? joint ?? 0) > 0,
    raycast: hit ? { distance: hit.distance, point: hit.point, normal: hit.normal } : null,
    renderedFrames: renderer.info.render.frame, gpuError,
    controls: { distanceBefore: before, distanceAfter: camera.position.distanceTo(controls.target),
      radial, finite: camera.position.toArray().every(Number.isFinite) } };
  result.pass = result.native && result.grounded && result.added &&
    result.constraint && !!hit && result.renderedFrames >= 4 && gpuError.seq === 0 &&
    result.controls.finite && result.controls.distanceAfter > result.controls.distanceBefore;
  window.__s5Shader = result;
  const keepAlive = () => {
    renderer.render(scene, camera, 1 / 60);
    renderer.device.pumpFrame();
    requestAnimationFrame(keepAlive);
  };
  requestAnimationFrame(keepAlive);
} catch (error) {
  try { physics?.dispose(); } catch {}
  window.__s5Shader = { running: false, pass: false, error: String(error?.stack || error) };
}
