import { packUniforms, waitShaderDiagnostic } from './UniformPacker.mjs';

function groups(value = [1, 1, 1]) {
  const source = Number.isFinite(value) ? [value, 1, 1] : value;
  return [0, 1, 2].map((i) => Math.max(1, Math.trunc(Number(source[i]) || 1)));
}
export class ComputePass {
  constructor(options = {}) {
    if (!options.hlslSource) throw new TypeError('ComputePass requires hlslSource');
    this.isComputePass = true; this.type = 'ComputePass';
    this.name = options.name || options.id || 'ComputePass';
    this.hlslSource = String(options.hlslSource); this.entryPoint = options.entryPoint || 'CSMain';
    this.uniforms = { ...(options.uniforms || {}) }; this.pushConstants = options.pushConstants ?? options.constants ?? null;
    this.workgroups = groups(options.workgroups || [1, 1, 1]); this.asyncCompute = options.asyncCompute === true;
    this.bindless = options.bindless !== false; this.defines = { ...(options.defines || {}) };
    this.cbufferName = options.cbufferName ?? null;
    this._compiled = null; this._device = null;
  }
  setUniform(name, value) { this.uniforms[name] = value; return this; }
  async compile(device, cache = null) {
    if (!device?.isNative) throw new Error('ComputePass.compile requires a native GPU device');
    if (this._compiled?.device === device) return this._compiled;
    const prelude = Object.entries(this.defines).map(([k, v]) => `#define ${k} ${v}\n`).join('');
    const shader = device.createShaderModule({ source: prelude + this.hlslSource, stage: 'compute', entryPoint: this.entryPoint, target: 'cs_6_6' });
    await waitShaderDiagnostic(device, shader, 'ComputePass');
    const reflection = device.getShaderReflection(shader);
    const packed = reflection?.cbuffers?.length ? packUniforms(reflection, this.uniforms, device, cache, this.cbufferName) : null;
    const pipeline = device.createComputePipeline({ shader, bindless: this.bindless });
    if (!pipeline?.handle) throw new Error('ComputePass pipeline creation failed');
    this._device = device;
    this._compiled = { device, shader, pipeline, reflection, packed };
    return this._compiled;
  }
  constants(overrides = {}) {
    const value = overrides.pushConstants ?? overrides.constants ?? this.pushConstants;
    if (value !== undefined) return value;
    const packed = this._compiled?.packed;
    if (!packed) return null;
    return packed.cbuffer.vars.map((variable) => {
      const v = packed.uniforms[variable.name];
      return typeof v === 'boolean' ? Number(v) : Number(v) || 0;
    });
  }
  record(encoder, overrides = {}) {
    if (!this._compiled) throw new Error('ComputePass must be compiled before recording');
    const descriptor = { pipeline: this._compiled.pipeline, workgroups: groups(overrides.workgroups ?? this.workgroups), constants: this.constants(overrides) };
    const asynchronous = overrides.asyncCompute ?? this.asyncCompute;
    return asynchronous ? encoder.dispatchAsyncCompute(descriptor) : encoder.dispatchCompute(descriptor);
  }
  dispatch(rendererOrEncoder, workgroups = this.workgroups, overrides = {}) {
    const device = rendererOrEncoder?.device ?? this._device;
    const encoder = rendererOrEncoder?.createCommandEncoder ? rendererOrEncoder.createCommandEncoder() : rendererOrEncoder;
    if (!encoder?.dispatchCompute) return false;
    this.record(encoder, { ...overrides, workgroups });
    return typeof encoder.submit === 'function' ? encoder.submit(true) === true : true;
  }
  dispose() {
    this._device?.destroy(this._compiled?.pipeline); this._device?.destroy(this._compiled?.shader);
    this._compiled = null; this._device = null;
  }
}
