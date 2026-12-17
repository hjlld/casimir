import { ATrousDenoisePass } from '@casimir-gpu/three/addons/passes/ATrousDenoisePass.mjs';
import { ReSTIRDIPass } from '@casimir-gpu/three/addons/passes/ReSTIRDIPass.mjs';
import { ReSTIRGIPass } from '@casimir-gpu/three/addons/passes/ReSTIRGIPass.mjs';
import {
  BoxGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight, SphereGeometry,
} from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

const state = await startSample({
  defaultSphere: false,
  async prepare({ renderer, state, scene }) {
    const atriumMaterial = (color) => new MeshStandardMaterial({ color, roughness: 0.82 });
    const floor = new Mesh(new PlaneGeometry(11, 11), atriumMaterial(0xc8c1b4));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.05;
    scene.add(floor);
    const leftWall = new Mesh(new BoxGeometry(0.2, 4.2, 8), atriumMaterial(0xc94f5c));
    leftWall.position.set(-3.4, 0.6, -1.5);
    scene.add(leftWall);
    const rightWall = new Mesh(new BoxGeometry(0.2, 4.2, 8), atriumMaterial(0x3c9c77));
    rightWall.position.set(3.4, 0.6, -1.5);
    scene.add(rightWall);
    const backWall = new Mesh(new BoxGeometry(6.8, 4.2, 0.2), atriumMaterial(0x607fb5));
    backWall.position.set(0, 0.6, -3.5);
    scene.add(backWall);
    const statue = new Mesh(new SphereGeometry(0.58, 32, 22), new MeshStandardMaterial({
      color: 0xe1d4bd, roughness: 0.48, metalness: 0.25,
    }));
    statue.position.set(0, -0.25, -0.4);
    scene.add(statue);
    const palette = [0xff6b6b, 0xffb45e, 0xffe66d, 0x67e8a5, 0x59c7ff, 0x8d7cff, 0xff79cb, 0x8de7ff];
    for (let index = 0; index < 16; index++) {
      const angle = index / 16 * Math.PI * 2;
      const light = new PointLight(palette[index % palette.length], 4.5, 8, 1.7);
      light.position.set(Math.cos(angle) * 2.8, 0.35 + (index % 4) * 0.7, -0.4 + Math.sin(angle) * 2.4);
      scene.add(light);
    }
    const di = new ReSTIRDIPass({ id: 'ReSTIRDI', temporalBlend: 0.85 });
    const gi = new ReSTIRGIPass({ id: 'ReSTIRGI', temporalBlend: 0.85, maxDistance: 8 });
    const denoise = new ATrousDenoisePass({
      id: 'ATrousDenoise', restirDiPass: di, restirGiPass: gi, iterations: 4,
    });
    for (const pass of [di, gi, denoise]) renderer.renderGraph.insertPassBefore('CompositePass', pass);
    state.passes = { di, gi, denoise };
    state.lightCount = 16;
    state.statue = statue;
  },
});
state.update = () => { state.statue.rotation.y += 0.0015; };
