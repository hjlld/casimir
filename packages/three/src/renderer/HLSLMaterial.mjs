import { BufferUsage } from '@casimir-gpu/gpu';
import { Material, Texture } from '../materials.mjs';
import { StorageBuffer } from './StorageBuffer.mjs';
import { macroPrelude, packUniforms, waitShaderDiagnostic } from './UniformPacker.mjs';

function sourcePair(options) {
  if (options.vertexSource !== undefined || options.fragmentSource !== undefined) {
    return { vertex: String(options.vertexSource || ''), fragment: String(options.fragmentSource || '') };
  }
  const source = String(options.hlslSource || '');
  if (!source) throw new TypeError('HLSLMaterial requires vertexSource/fragmentSource or hlslSource');
  return { vertex: source, fragment: source };
}
export class HLSLMaterial extends Material {
  constructor(options = {}) {
    super(options);
    this.isHLSLMaterial = true; this.type = 'HLSLMaterial';
    const pair = sourcePair(options);
    this.vertexSource = pair.vertex; this.fragmentSource = pair.fragment;
    this.hlslSource = options.hlslSource ?? null;
    this.vertexEntry = options.vertexEntry ?? 'VSMain'; this.fragmentEntry = options.fragmentEntry ?? 'PSMain';
    this.cbufferName = options.cbufferName ?? null; this.defines = { ...(options.defines || {}) };
    this.uniforms = { ...(options.uniforms || {}) };
    this.inputStreams = options.inputStreams ?? [
      { semanticName: 'POSITION', semanticIndex: 0, format: 6, inputSlot: 0, alignedByteOffset: 0, stride: 12, stepRate: 0 },
      { semanticName: 'NORMAL', semanticIndex: 0, format: 6, inputSlot: 1, alignedByteOffset: 0, stride: 12, stepRate: 0 },
      { semanticName: 'TEXCOORD', semanticIndex: 0, format: 34, inputSlot: 2, alignedByteOffset: 0, stride: 8, stepRate: 0 },
    ];
    this._compiled = null; this._pipeline = null; this._uniformBuffer = null; this._device = null;
  }
  setUniform(name, value) { this.uniforms[name] = value; this.needsUpdate = true; return this; }
  getUniform(name) { return this.uniforms[name]; }
  async compile(device, cache = null) {
    if (!device?.isNative) throw new Error('HLSLMaterial.compile requires a native GPU device');
    if (this._compiled?.device === device && !this.needsUpdate) return this._compiled;
    this.disposeGPU();
    const prelude = macroPrelude(this.defines);
    const vertexShader = device.createShaderModule({ source: prelude + this.vertexSource, stage: 'vertex', entryPoint: this.vertexEntry, target: 'vs_6_6' });
    await waitShaderDiagnostic(device, vertexShader, 'HLSLMaterial vertex');
    const fragmentShader = device.createShaderModule({ source: prelude + this.fragmentSource, stage: 'fragment', entryPoint: this.fragmentEntry, target: 'ps_6_6' });
    await waitShaderDiagnostic(device, fragmentShader, 'HLSLMaterial fragment');
    const vertexReflection = device.getShaderReflection(vertexShader);
    const fragmentReflection = device.getShaderReflection(fragmentShader);
    const reflection = vertexReflection?.cbuffers?.length ? vertexReflection : fragmentReflection;
    let uniformBuffer = null, uniformBytes = new Uint8Array(0);
    if (reflection?.cbuffers?.length) {
      const packed = packUniforms(reflection, this.uniforms, device, cache, this.cbufferName);
      uniformBytes = packed.bytes;
      uniformBuffer = device.createBuffer({ sizeBytes: packed.bytes.byteLength, usage: BufferUsage.STORAGE | BufferUsage.COPY_DST, label: `${this.name || 'HLSLMaterial'} uniforms` });
      if (!uniformBuffer?.handle || !device.writeBuffer(uniformBuffer, 0, packed.bytes)) throw new Error('HLSLMaterial uniform buffer upload failed');
    }
    const pipeline = device.createGraphicsPipeline({
      vertexShader, fragmentShader, inputStreams: this.inputStreams,
      cullMode: this.side === 0 ? 2 : this.side === 1 ? 1 : 0,
      depthTest: this.depthTest ? 1 : 0, depthWrite: this.depthWrite ? 1 : 0,
      blendMode: this.blending, colorFormat: 0, depthFormat: this.depthTest ? 8 : 0xFFFFFFFF,
    });
    if (!pipeline?.handle) throw new Error(`HLSLMaterial pipeline creation failed: ${device.getLastError?.().message || ''}`);
    this._device = device; this._uniformBuffer = uniformBuffer; this._pipeline = pipeline; this.needsUpdate = false;
    this._compiled = { device, vertexShader, fragmentShader, vertexReflection, fragmentReflection, pipeline, uniformBuffer, uniformBytes };
    return this._compiled;
  }
  bind(cbvHandles = []) { return { pipeline: this._pipeline, cbvHandles: this._uniformBuffer ? [this._uniformBuffer] : cbvHandles }; }
  disposeGPU() {
    for (const resource of [this._pipeline, this._uniformBuffer, this._compiled?.fragmentShader, this._compiled?.vertexShader]) {
      if (resource) this._device?.destroy(resource);
    }
    this._pipeline = this._uniformBuffer = null; this._compiled = null;
  }
  dispose() { this.disposeGPU(); super.dispose(); }
}
