import { Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry } from '@casimir-gpu/three';
import { DirectorStage } from '@casimir-gpu/three/addons/director/DirectorStage.mjs';
import { GLSLCompat } from '@casimir-gpu/three/addons/compat/GLSLCompat.mjs';
import { OfflineExporter } from '@casimir-gpu/three/addons/exporters/OfflineExporter.mjs';
import { startSample } from './sample-runtime.mjs';

function wavFixture(sampleRate = 24000, seconds = 1.25) {
  const samples = Math.floor(sampleRate * seconds);
  const bytes = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(bytes);
  const text = (offset, value) => [...value].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + samples * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data');
  view.setUint32(40, samples * 2, true);
  for (let index = 0; index < samples; index++) {
    const gate = index > samples * 0.25 && index < samples * 0.75 ? 1 : 0;
    const carrier = Math.sin(index * 2 * Math.PI * 180 / sampleRate);
    view.setInt16(44 + index * 2, Math.round(carrier * gate * 16000), true);
  }
  return new Uint8Array(bytes);
}

const state = await startSample({
  defaultSphere: false,
  async prepare({ renderer, device, scene, camera, state }) {
    const stage = new DirectorStage({ renderer, scene, camera });
    globalThis.__casimirDirectorStage = stage;
    stage.spawnEntity({ id: 'speaker', asset: 'character', position: [0, -0.8, 0], color: 0x4bb7cf });
    const floor = new Mesh(new PlaneGeometry(8, 8), new MeshStandardMaterial({ color: 0x273947, roughness: 0.62 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.25;
    scene.add(floor);
    stage.physicsWorld.addBody(floor, { motionType: 'static', shape: 'box', halfExtents: [4, 0.08, 4] });
    await stage.addAudioLipsync({ entityId: 'speaker', wav: wavFixture(), startSec: 0, loop: true });
    stage.setAnimPose('speaker', { pose: 'talk', amount: 0.8 });
    stage.setCameraShot({ name: 'medium', subject: [0, 0, 0] });
    const compat = new GLSLCompat(device);
    const material = await compat.createMaterial({
      vertexShader: `#version 300 es
#include <common>
        layout(location=0) in vec3 position; void main(){ gl_Position=vec4(position,1.0); }`,
      fragmentShader: `#version 300 es
        precision highp float;
#include <common>
        out vec4 color;
        void main(){ color=vec4(saturate(0.2),0.8,0.45,1.0); }`,
    });
    const prop = new Mesh(new SphereGeometry(0.23, 16, 12), material ?? new MeshStandardMaterial({ color: 0x4fd18b }));
    prop.position.set(0.75, -0.4, 0.4);
    scene.add(prop);
    stage.physicsWorld.addBody(prop, {
      motionType: 'dynamic', shape: 'sphere', radius: 0.23, mass: 1.2, restitution: 0.35,
    });
    state.stage = stage;
    state.dynamicProp = prop;
    state.glslMaterial = material;
    state.renderVideo = async (options = {}) => {
      const exporter = new OfflineExporter(renderer, scene, camera, {
        physicsWorld: stage.physicsWorld,
        onStep: (frame) => stage.step(frame.dt ?? 1 / frame.fps),
        width: options.width ?? 640, height: options.height ?? 360,
        fps: options.fps ?? 24,
        codec: options.codec ?? 'h264', outputUri: options.outputUri ?? 'casimir-asset://sample12/sample12.mp4',
      });
      try { return await exporter.renderRange(options); } finally { await exporter.dispose?.(); }
    };
  },
});
state.update = ({ time }) => state.stage?.step(1 / 60, time / 1000);
