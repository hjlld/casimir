import { PathTracingPass } from '@casimir-gpu/three/addons/passes/PathTracingPass.mjs';
import { DLSS } from '@casimir-gpu/three/addons/vendor/DLSS.mjs';
import {
  BoxGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry,
} from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

const state = await startSample({
  defaultSphere: false,
  async prepare({ renderer, state, scene }) {
    const matte = (color) => new MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 });
    const floor = new Mesh(new PlaneGeometry(8, 8), matte(0xd8d0bf));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.08;
    scene.add(floor);
    const left = new Mesh(new BoxGeometry(0.18, 4, 7), matte(0xb33f47));
    left.position.set(-3.2, 0.86, -1.2);
    scene.add(left);
    const right = new Mesh(new BoxGeometry(0.18, 4, 7), matte(0x3b8d62));
    right.position.set(3.2, 0.86, -1.2);
    scene.add(right);
    const back = new Mesh(new BoxGeometry(6.4, 4, 0.18), matte(0xc9c2b4));
    back.position.set(0, 0.86, -3.2);
    scene.add(back);
    const chrome = new Mesh(new SphereGeometry(0.58, 36, 24), new MeshStandardMaterial({
      color: 0xf2f5f7, roughness: 0.06, metalness: 1,
    }));
    chrome.position.set(-0.85, -0.48, 0);
    scene.add(chrome);
    const glossy = new Mesh(new SphereGeometry(0.52, 36, 24), new MeshStandardMaterial({
      color: 0xe8a158, roughness: 0.18, metalness: 0.15,
    }));
    glossy.position.set(0.85, -0.54, -0.25);
    scene.add(glossy);
    const path = new PathTracingPass({
      id: 'PathTracing', maxBounces: 4, samplesPerFrame: 1, takeover: true,
    });
    renderer.renderGraph.insertPassBefore('CompositePass', path);
    const rr = new DLSS({ id: 'DLSS', mode: 'balanced', rayReconstruction: true });
    rr.attach?.(renderer);
    state.passes = { path, rr };
    state.sceneSubjects = { chrome, glossy };
  },
});
