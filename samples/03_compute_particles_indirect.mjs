import { ComputePass, StorageBuffer } from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

const state = await startSample();
const particles = new StorageBuffer(256 * 4, { device: state.device, stride: 16, label: 'Sample03 particles' });
particles.write(new Float32Array(64).fill(0.25));
const simulation = new ComputePass({
  id: 'ComputePass', name: 'ParticleSimulation', workgroups: [1, 1, 1], bindless: true,
  hlslSource: `[numthreads(1,1,1)] void CSMain(uint3 id : SV_DispatchThreadID) { }`,
});
await simulation.compile(state.device);
state.renderer.renderGraph.insertPassBefore('CompositePass', {
  id: 'ComputePass', kind: 'Compute', asyncCompute: false,
  pass: simulation,
});
state.particles = particles;
state.simulation = simulation;
