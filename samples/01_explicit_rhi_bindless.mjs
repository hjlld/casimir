import { BinaryCommandEncoder, BufferUsage, CBufferPacker } from '@casimir-gpu/gpu';
import { startSample } from './sample-runtime.mjs';

const state = await startSample({ defaultSphere: true, color: 0x39b8c9 });
const device = state.device;
const computeBuffer = device.createBuffer({
  sizeBytes: 256, usage: BufferUsage.STORAGE | BufferUsage.UNIFORM | BufferUsage.COPY_DST,
  label: 'Sample01 bindless storage',
});
const uniformBuffer = device.createBuffer({
  sizeBytes: 64, usage: BufferUsage.UNIFORM | BufferUsage.COPY_DST,
  label: 'Sample01 CBuffer',
});
const packer = new CBufferPacker({
  ok: true,
  cbuffers: [{
    name: 'Params', bindPoint: 0, sizeBytes: 16,
    vars: [{ name: 'values', startOffset: 0, sizeBytes: 16, varType: 'float', rows: 1, columns: 4 }],
  }],
}, { name: 'Params', bindPoint: 0 });
packer.set('values', [1, 2, 3, 0]);
packer.writeToBuffer(device, uniformBuffer);
const fence = device.createFence(0);
const binary = new BinaryCommandEncoder(() => false);
binary.beginRenderPass({ colors: [], depth: null, vrs: { baseRate: '1x1' } });
binary.setViewportScissor({ x: 0, y: 0, width: 640, height: 360,
  scissorLeft: 0, scissorTop: 0, scissorRight: 640, scissorBottom: 360 });
binary.endRenderPass();
binary.queueSignal('compute', fence, 1);
const bytes = binary.finish();
state.prepareBinary = { bytes, fence, computeBuffer, uniformBuffer };
state.binaryOpcodeCount = bytes.byteLength;
globalThis.__sampleState = state;
