import { packUniforms, waitShaderDiagnostic } from './UniformPacker.mjs';

function groups(value = [1, 1, 1]) {
  const source = Number.isFinite(value) ? [value, 1, 1] : value;
  return [0, 1, 2].map((i) => Math.max(1, Math.trunc(Number(source[i]) || 1)));
}
/** Reusable HLSL compute pass with uniforms, push constants, and direct or asynchronous dispatch. */
export class ComputePass {
    /**
     * Creates a compute pass.
     * @param {Record<string, number | string | boolean | null>} options - HLSL source, entry point, uniforms, workgroups, defines, and queue settings.
     * @throws {TypeError} When HLSL source is missing.
     */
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
    /**
     * Sets a named uniform value.
     * @param {string} name - Uniform name.
     * @param {number | string | boolean | Record<string, number | string | boolean | null> | null} value - Uniform value.
     * @returns {this} This pass.
     */
  setUniform(name, value) { this.uniforms[name] = value; return this; }
    /**
     * Compiles the shader and pipeline and packs reflected uniforms.
     * @param {Record<string, number | string | boolean | null>} device - Native graphics device.
     * @param {Record<string, number | string | boolean | null>|null} [cache=null] - Resource cache for uniform buffers.
     * @returns {Promise<Record<string, number | string | boolean | null>>} Compiled shader, pipeline, reflection, and constants.
     * @throws {Error} When the device is nonnative or pipeline creation fails.
     */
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
    /**
     * Returns explicit or reflected push constants.
     * @param {Record<string, number | string | boolean | null>} [overrides] - Constant overrides.
     * @returns {Array|TypedArray|null} Constant values or null.
     */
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
    /**
     * Records a direct or asynchronous dispatch.
     * @param {Record<string, number | string | boolean | null>} encoder - Command encoder.
     * @param {Record<string, number | string | boolean | null>} [overrides] - Workgroups, constants, and queue settings.
     * @returns {Record<string, number | string | boolean | null>} The supplied encoder.
     * @throws {Error} When the pass is not compiled.
     */
  record(encoder, overrides = {}) {
    if (!this._compiled) throw new Error('ComputePass must be compiled before recording');
    const descriptor = { pipeline: this._compiled.pipeline, workgroups: groups(overrides.workgroups ?? this.workgroups), constants: this.constants(overrides) };
    const asynchronous = overrides.asyncCompute ?? this.asyncCompute;
    return asynchronous ? encoder.dispatchAsyncCompute(descriptor) : encoder.dispatchCompute(descriptor);
  }
    /**
     * Records and submits one compute dispatch.
     * @param {Record<string, number | string | boolean | null>} rendererOrEncoder - Renderer or command encoder.
     * @param {number[]} [workgroups] - Thread-group dimensions.
     * @param {Record<string, number | string | boolean | null>} [overrides] - Dispatch overrides.
     * @returns {boolean} Whether submission succeeded.
     */
  dispatch(rendererOrEncoder, workgroups = this.workgroups, overrides = {}) {
    const device = rendererOrEncoder?.device ?? this._device;
    const encoder = rendererOrEncoder?.createCommandEncoder ? rendererOrEncoder.createCommandEncoder() : rendererOrEncoder;
    if (!encoder?.dispatchCompute) return false;
    this.record(encoder, { ...overrides, workgroups });
    return typeof encoder.submit === 'function' ? encoder.submit(true) === true : true;
  }
  /** Releases compiled shader and pipeline resources. */
  dispose() {
    this._device?.destroy(this._compiled?.pipeline); this._device?.destroy(this._compiled?.shader);
    this._compiled = null; this._device = null;
  }
}
