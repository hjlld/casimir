import {
  BufferGeometry, ComputePass, Mesh, MeshBasicMaterial, StorageBuffer,
  Uint32BufferAttribute,
} from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

const PARTICLE_COUNT = 512;
const state = await startSample({
  defaultSphere: false,
  async prepare({ scene, renderer, device, state: sample }) {
    const particles = new StorageBuffer(PARTICLE_COUNT * 16, {
      device, stride: 16, label: 'Particle positions',
    });
    const initial = new Float32Array(PARTICLE_COUNT * 4);
    for (let index = 0; index < PARTICLE_COUNT; index++) {
      const ring = index % 4;
      initial.set([
        Math.cos(index * 0.17) * (0.7 + ring * 0.35),
        (ring - 1.5) * 0.42,
        Math.sin(index * 0.17) * (0.7 + ring * 0.35),
        1,
      ], index * 4);
    }
    particles.write(initial);
    const simulation = new ComputePass({
      id: 'ParticleSimulation',
      name: 'ParticleSimulation',
      workgroups: [Math.ceil(PARTICLE_COUNT / 64), 1, 1],
      bindless: true,
      pushConstants: new Uint32Array([PARTICLE_COUNT, particles.uavIndex, 0, 0]),
      hlslSource: `cbuffer Params : register(b0) { uint4 gParams[16]; };
        [numthreads(64, 1, 1)]
        void CSMain(uint3 id : SV_DispatchThreadID) {
          uint count = gParams[0].x;
          if (id.x >= count) return;
          float time = asfloat(gParams[0].y);
          RWStructuredBuffer<float4> particles = ResourceDescriptorHeap[gParams[0].z];
          float4 p = particles[id.x];
          float ring = fmod((float)(id.x % 4u), 4.0);
          float angle = time * (0.45 + ring * 0.12) + (float)id.x * 0.137;
          float radius = 0.62 + ring * 0.38 + 0.10 * sin(time * 1.7 + (float)id.x * 0.05);
          float height = (ring - 1.5) * 0.42 + 0.16 * sin(angle * 2.0 + ring);
          p.xyz = float3(cos(angle) * radius, height, sin(angle) * radius);
          p.w = 1.0;
          particles[id.x] = p;
        }`,
    });
    await simulation.compile(device);
    const indices = new Uint32Array(PARTICLE_COUNT - 2);
    for (let index = 0; index < indices.length; index++) indices[index] = index;
    const geometry = new BufferGeometry()
      .setAttribute('position', particles.asBufferAttribute(3, 0, 16))
      .setIndex(new Uint32BufferAttribute(indices, 1));
    const swarm = new Mesh(geometry, new MeshBasicMaterial({ color: 0x4fd8ee }));
    swarm.name = 'ParticleSwarm';
    scene.add(swarm);
    renderer.renderGraph.insertPassBefore('OpaqueForwardPass', {
      id: 'ParticleSimulation', name: 'ParticleSimulation', kind: 'Compute', pass: simulation,
    });
    const floatBits = new Float32Array(1);
    const bits = new Uint32Array(floatBits.buffer);
    let dispatches = 0;
    sample.particles = particles;
    sample.simulation = simulation;
    sample.particleCount = PARTICLE_COUNT;
    sample.particleGeometry = geometry;
    sample.update = ({ time }) => {
      floatBits[0] = time / 1000;
      simulation.pushConstants[1] = bits[0];
      dispatches++;
      sample.particleDispatches = dispatches;
    };
  },
});
