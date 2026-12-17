import test from 'node:test';
import assert from 'node:assert/strict';
import { AccelerationStructureManager } from '../packages/three/src/raytracing/AccelerationStructureManager.mjs';
import {
  BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Scene,
} from '../packages/three/index.mjs';
import { DXRShadowPass } from '../packages/three/addons/passes/DXRShadowPass.mjs';
import { DXRReflectionPass } from '../packages/three/addons/passes/DXRReflectionPass.mjs';
import { RTAOPass } from '../packages/three/addons/passes/RTAOPass.mjs';
import { ReSTIRDIPass } from '../packages/three/addons/passes/ReSTIRDIPass.mjs';
import { ReSTIRGIPass } from '../packages/three/addons/passes/ReSTIRGIPass.mjs';
import { ATrousDenoisePass } from '../packages/three/addons/passes/ATrousDenoisePass.mjs';
import { PathTracingPass } from '../packages/three/addons/passes/PathTracingPass.mjs';

function device() {
  let handle = 1;
  return {
    blas: [], tlas: [],
    createBuffer() { return { handle: handle++ }; },
    writeBuffer() { return true; },
    createBLAS(desc) { this.blas.push(desc); return { handle: handle++ }; },
    createTLAS(desc) { this.tlas.push(desc.instances); return { handle: handle++ }; },
    getDescriptorIndex() { return 7; },
    destroy() { return true; },
  };
}

const cache = {
  getGeometry() {
    return {
      attributes: new Map([['position', {
        resource: { handle: 50 }, stride: 12, offset: 0, count: 3,
        attribute: { version: 0, gpuBuffer: { version: 0 } },
      }]]),
      index: { resource: { handle: 51 }, offset: 0, count: 3, format: 'uint16' },
    };
  },
};

function triangle() {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(
    [0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  return geometry;
}

test('alpha cutout and castShadow derive non-opaque BLAS and TLAS flags', () => {
  const gpu = device();
  const manager = new AccelerationStructureManager(gpu, cache);
  const scene = new Scene();
  const material = new MeshBasicMaterial();
  material.alphaTest = 0.5;
  const mesh = new Mesh(triangle(), material);
  mesh.castShadow = false;
  scene.add(mesh);
  const record = manager.ensure(scene);
  assert.equal(gpu.blas[0].opaque, false);
  assert.equal(gpu.blas[0].geometryFlags, 1);
  assert.equal(record.instances[0].flags, 0x01);
  assert.equal(record.instances[0].mask, 0xfd);
  assert.equal((record.instances[0].mask & 0x01) !== 0, true);
  assert.equal((record.instances[0].mask & 0x02) !== 0, false);
  manager.dispose();
});

test('all seven passes expose independent lifecycle and on-demand G-buffer needs', () => {
  const passes = [
    new DXRShadowPass(), new DXRReflectionPass(), new RTAOPass(),
    new ReSTIRDIPass(), new ReSTIRGIPass(), new ATrousDenoisePass(),
    new PathTracingPass(),
  ];
  for (const pass of passes) {
    assert.equal(typeof pass.compile, 'function');
    assert.equal(typeof pass.record, 'function');
    assert.equal(typeof pass.dispose, 'function');
    assert.equal(pass.needsGBuffer, true);
    pass.enabled = false;
    assert.equal(pass.enabled, false);
  }
  assert.equal(new DXRShadowPass().mode, 'rtpso');
  assert.equal(new ATrousDenoisePass({ iterations: 9 }).iterations, 4);
});
