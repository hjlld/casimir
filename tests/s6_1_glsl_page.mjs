import {
  AmbientLight, Mesh, NativeRenderer, PerspectiveCamera, PlaneGeometry, Scene,
} from '@casimir-gpu/three';
import { GLSLCompat } from '@casimir-gpu/three/addons/compat/GLSLCompat.mjs';

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
window.__s5Shader = { running: true, pass: false };
let renderer;
try {
  renderer = new NativeRenderer({
    canvas: document.getElementById('c'), width: 640, height: 360,
    pixelRatio: 1, clearColor: 0x020408,
  });
  const { device } = renderer;
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 0.3));
  const camera = new PerspectiveCamera(44, 16 / 9, 0.05, 50);
  camera.position.set(0, 0, 2);
  camera.lookAt(0, 0, 0);
  const compat = new GLSLCompat(device);
  const material = await compat.createMaterial({
    vertexShader: `#version 300 es
#include <common>
      layout(location=0) in vec3 position;
      void main(){ gl_Position = vec4(position, 1.0); }`,
    fragmentShader: `#version 300 es
      precision highp float;
#include <common>
      out vec4 color;
      void main(){ color = vec4(0.10, saturate(0.82), 0.24, 1.0); }`,
  });
  const subject = new Mesh(new PlaneGeometry(2.5, 2.5), material);
  scene.add(subject);
  await renderer.ready(scene);
  for (let index = 0; index < 4; index++) {
    renderer.render(scene, camera, 1 / 60);
    device.pumpFrame();
    await frame();
  }
  const valid = {
    lastError: structuredClone(device.getLastError()),
    framesExecuted: device.getAdapterInfo().framesExecuted,
    materialReady: !!material, frame: renderer.info.render.frame,
  };
  const loops = Array.from({ length: 34 }, (_, index) =>
    `${' '.repeat(index * 2)}for(int i${index}=0;i${index}<1;i${index}++){`).join('\n') +
    `${'\n'.repeat(1)}${' '.repeat(70)}}`.repeat(34);
  const attempts = await Promise.all([
    compat.transpileShader({
      source: `#version 300 es
        #extension GL_EXT_frag_depth : enable
        precision highp float; out vec4 color;
        void main(){ color=vec4(1); }`,
      stage: 'fragment',
    }),
    compat.transpileShader({
      source: `#version 300 es
        precision highp float; out vec4 color;
        void main(){ ${loops} color=vec4(1); }`,
      stage: 'fragment',
    }),
    compat.transpileShader({
      source: `#version 300 es\nprecision highp float; out vec4 color;\nvoid main(){color=vec4(1);}\n${' '.repeat(262145)}`,
      stage: 'fragment',
    }),
    compat.transpileShader({
      source: `#version 300 es
        precision highp float; out vec4 color;
        void main( { color=vec4(1); }`,
      stage: 'fragment',
    }),
  ]);
  const framesBefore = device.getAdapterInfo().framesExecuted;
  for (let index = 0; index < 4; index++) {
    renderer.render(scene, camera, 1 / 60);
    device.pumpFrame();
    await frame();
  }
  const framesAfter = device.getAdapterInfo().framesExecuted;
  const summaries = attempts.map((attempt) => ({
    ok: attempt.ok, shader: !!attempt.shader, status: attempt.diagnostics?.status,
    message: attempt.diagnostics?.message ?? null,
  }));
  const pass = valid.lastError.seq === 0 && valid.materialReady &&
    summaries[0].ok === false && summaries[0].status === 'unsafe-extension-rejected' &&
    summaries[1].ok === false && summaries[1].status === 'loop-depth-exceeded' &&
    summaries[2].ok === false && summaries[2].status === 'source-too-large' &&
    summaries[3].ok === false && framesAfter >= framesBefore + 4;
  window.__s5Shader = {
    running: false, pass: true, valid,
    rejections: summaries, framesBefore, framesAfter,
    postError: structuredClone(device.getLastError()),
    resultPass: pass,
  };
  const keepRendering = () => {
    renderer.render(scene, camera, 1 / 60);
    requestAnimationFrame(keepRendering);
  };
  requestAnimationFrame(keepRendering);
} catch (error) {
  window.__s5Shader = {
    running: false, pass: false, error: String(error?.stack ?? error),
    lastError: renderer?.device?.getLastError?.() ?? null,
  };
}
