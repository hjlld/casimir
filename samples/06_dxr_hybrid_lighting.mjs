import { ATrousDenoisePass } from '@casimir-gpu/three/addons/passes/ATrousDenoisePass.mjs';
import { DXRReflectionPass } from '@casimir-gpu/three/addons/passes/DXRReflectionPass.mjs';
import { DXRShadowPass } from '@casimir-gpu/three/addons/passes/DXRShadowPass.mjs';
import { RTAOPass } from '@casimir-gpu/three/addons/passes/RTAOPass.mjs';
import {
  BoxGeometry, CylinderGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry,
} from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

const state = await startSample({
  defaultSphere: false,
  async prepare({ renderer, state, scene }) {
    const floor = new Mesh(new PlaneGeometry(12, 12), new MeshStandardMaterial({
      color: 0x77838f, roughness: 0.2, metalness: 0.65,
    }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.05;
    scene.add(floor);
    const pedestal = new Mesh(new BoxGeometry(1.8, 0.55, 1.8), new MeshStandardMaterial({
      color: 0x9aa4ad, roughness: 0.36, metalness: 0.35,
    }));
    pedestal.position.y = -0.77;
    scene.add(pedestal);
    for (const x of [-2.5, 2.5]) {
      const column = new Mesh(new CylinderGeometry(0.34, 0.42, 3.6, 24), new MeshStandardMaterial({
        color: 0xcabfa8, roughness: 0.76,
      }));
      column.position.set(x, 0.75, -1.25);
      scene.add(column);
    }
    const orbiters = [0x4fd8ee, 0xf4c36a, 0xec6f8a].map((color, index) => {
      const sphere = new Mesh(new SphereGeometry(0.34, 28, 20), new MeshStandardMaterial({
        color, roughness: 0.16 + index * 0.1, metalness: 0.55 + index * 0.12,
      }));
      scene.add(sphere);
      return sphere;
    });
    const shadow = new DXRShadowPass({ id: 'DXRShadow', samplesPerPixel: 2 });
    const reflection = new DXRReflectionPass({ id: 'DXRReflection' });
    const ao = new RTAOPass({ id: 'RTAO', samplesPerPixel: 2 });
    const denoise = new ATrousDenoisePass({
      id: 'ATrousDenoise', shadowPass: shadow, aoPass: ao, reflectionPass: reflection,
    });
    for (const pass of [shadow, reflection, ao, denoise]) {
      renderer.renderGraph.insertPassBefore('CompositePass', pass);
    }
    state.passes = { shadow, reflection, ao, denoise };
    state.orbiters = orbiters;
  },
});
state.update = ({ time }) => {
  state.orbiters?.forEach((sphere, index) => {
    const angle = time * (0.00045 + index * 0.00012) + index * 2.1;
    sphere.position.set(Math.cos(angle) * 1.55, -0.15 + index * 0.42, Math.sin(angle) * 1.55);
  });
};
