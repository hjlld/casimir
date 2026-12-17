import { TextureUsage } from '@casimir-gpu/gpu';
import { ComputePass } from '../../src/renderer/ComputePass.mjs';
import { waitNextFrame } from '../../src/renderer/UniformPacker.mjs';

export const POST_PRELUDE = `
#define InputTexture ResolvedInputTexture
#define OutputTexture ResolvedOutputTexture
#define ScreenSize ResolvedScreenSize
#define PostPixel(p) min((p), ResolvedScreenSize - 1u)
#define PostLoad(p) ResolvedInputTexture.Load(int3(clamp((p), int2(0, 0), int2(ResolvedScreenSize) - 1), 0))
float Luma(float3 c) { return dot(c, float3(0.2126, 0.7152, 0.0722)); }
float4 PackTone(float3 c) { return float4(max(c, 0.0), 1.0); }
`;

export function constantFloat(value) {
  const bytes = new Float32Array([Number(value) || 0]);
  return new Uint32Array(bytes.buffer)[0];
}

export class PostPassBase {
  constructor(options = {}, type = 'PostPassBase', source = '') {
    this.type = type; this.id = options.id || type; this.name = options.name || this.id;
    this.renderer = null; this.device = null; this.enabled = options.enabled !== false;
    this.needsGBuffer = options.needsGBuffer === true; this.dependencies = options.dependencies || ['TransparentForwardPass'];
    this.hlslSource = source || options.hlslSource || PostPassBase.minimalSource();
    this.entryPoint = options.entryPoint || 'CSMain';
    this._compute = new ComputePass({ hlslSource: this.hlslSource, entryPoint: this.entryPoint, bindless: true });
    this._registered = false; this._output = null; this._width = 0; this._height = 0;
    this._disposed = false;
  }
  static minimalSource() {
    return `${POST_PRELUDE}
[numthreads(8, 8, 1)] void CSMain(uint3 id : SV_DispatchThreadID) {
  if (any(id.xy >= ScreenSize)) return;
  OutputTexture[id.xy] = InputTexture.Load(int3(id.xy, 0));
}`;
  }
  attach(renderer, options = {}) {
    if (!renderer?.renderGraph || !renderer.device) throw new TypeError('attach requires a NativeRenderer');
    this.renderer = renderer; this.device = renderer.device;
    if (!this._registered) {
      const declaration = { id: this.id, name: this.name, pass: this, dependencies: this.dependencies };
      try { renderer.renderGraph.insertPassBefore(options.before || 'CompositePass', declaration); }
      catch (error) {
        if (!String(error?.message).includes('Unknown RenderGraph pass')) throw error;
        renderer.renderGraph.addPass(declaration);
      }
      this._registered = true;
    }
    return this;
  }
  async compile(device, renderer = null) {
    this.device = device; this.renderer = renderer || this.renderer;
    await this._compute.compile(device);
    await waitNextFrame(device);
  }
  _ensureOutput(width, height) {
    if (this._output && this._width === width && this._height === height) return this._output;
    if (this._output?.handle) this.device.destroy(this._output);
    this._output = this.device.createTexture({ width, height, format: 'rgba16float',
      usage: TextureUsage.STORAGE | TextureUsage.SAMPLED, bindless: true, label: `${this.name} output` });
    if (!this._output?.handle) throw new Error(`${this.name} failed to allocate its output`);
    this._width = width; this._height = height; return this._output;
  }
  _baseConstants(input, output, width, height) {
    const constants = new Uint32Array(64);
    constants[0] = this.device.getDescriptorIndex(input, 'srv');
    constants[1] = this.device.getDescriptorIndex(output, 'uav');
    constants[2] = width; constants[3] = height;
    return constants;
  }
  pack() { return new Uint32Array(64); }
  beforeDispatch() { return true; }
  afterDispatch() {}
  record(encoder, context) {
    if (!this.enabled) return;
    if (!this.device) this.device = context.device || context.renderer?.device;
    if (context.renderer && this.renderer !== context.renderer) this.attach(context.renderer);
    if (!this._compute._compiled) throw new Error(`${this.name} must be compiled before recording`);
    const state = context.renderState; if (!state?.colorTarget) return;
    const input = state.colorTarget; const viewport = context.viewport || context.renderer?.viewport || {};
    const width = input.width || viewport.width || context.renderer?.viewport?.width;
    const height = input.height || viewport.height || context.renderer?.viewport?.height;
    if (!width || !height) return;
    const output = this._ensureOutput(width, height);
    if (this.beforeDispatch(context, input, output) === false) return;
    const constants = this._baseConstants(input, output, width, height);
    this.pack(constants, context, input, output, width, height);
    this._compute.record(encoder, { workgroups: [Math.ceil(width / 8), Math.ceil(height / 8), 1],
      constants: this.constants ? this.constants(constants, context) : constants });
    state.colorTarget = output;
    this.afterDispatch(context, input, output);
    this.frame++;
  }
  setEnabled(enabled) {
    this.enabled = enabled !== false;
    if (!this.enabled) this.onDisabled?.();
    return this;
  }
  dispose() {
    if (this._disposed) return; this._disposed = true;
    this.onDisabled?.(); this._compute.dispose();
    if (this._output?.handle) this.device?.destroy(this._output);
    this._output = null;
    if (this._registered) { try { this.renderer?.renderGraph?.removePass(this.id); } catch {} }
  }
}
PostPassBase.prototype.frame = 0;
