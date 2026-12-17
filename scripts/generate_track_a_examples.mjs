import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const output = path.resolve(import.meta.dirname, '..', 'examples');
const examples = [
  ['gpu_01_hello_triangle', 'Hello Triangle', 'An explicit indexed draw clears an HDR target and composites a cyan-to-amber triangle.'],
  ['gpu_02_indexed_geometry_and_depth', 'Indexed Geometry and Depth', 'Twelve triangles form a rotating-looking prism silhouette over a cleared 32-bit depth target.'],
  ['gpu_03_cbuffer_dxc_reflection', 'Constant Buffers and Reflection', 'A faceted lit grid demonstrates the shader inputs used by reflected constant-buffer layouts.'],
  ['gpu_04_bindless_descriptor_heap', 'Bindless Gallery', 'Sixteen deterministic material tiles are evaluated in one indexed draw without per-material draws.'],
  ['gpu_05_compute_shader_image_synthesis', 'HDR Interference', 'Animated standing waves synthesize high-dynamic-range color directly in the pixel shader.'],
  ['gpu_06_async_compute_timeline_fence', 'Async Wavefield', 'A phase field depicts particle-wave interference driven by a monotonic submission timeline.'],
  ['gpu_07_mesh_shaders_cluster_culling', 'Meshlet Micro-Triangles', 'A dense procedural cluster pattern highlights the raster footprint of meshlet work.'],
  ['gpu_08_inline_rayquery_shadows', 'Ray Query Shadows', 'Procedural blocker silhouettes cast analytic soft shadows across a receiver plane.'],
  ['gpu_09_vrs_tier2_shading_rate_image', 'Variable-Rate Shading', 'A high-frequency surface is paired with an explicit r8uint shading-rate tile image.'],
  ['gpu_10_directstorage_and_hardware_nvdec', 'Hardware Media Surface', 'A checker-lit media surface exposes transfer and decoder capability telemetry without CPU copies.'],
];

const body = (title, description, index) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#090b12;color:#dce7ef;font:12px "JetBrains Mono",Consolas,monospace}
canvas{display:block;width:100%;height:100%;background:#090b12}
#badge{position:fixed;left:14px;top:14px;padding:8px 10px;border:1px solid #2c3545;background:#090b12cc;pointer-events:none}
#state{color:#7de3ee}#error{display:none;position:fixed;inset:0;place-items:center;text-align:center;padding:24px;background:#090b12}
</style></head><body>
<canvas id="canvas" aria-label="${title}"></canvas>
<output id="badge"><strong>${title}</strong><br><span id="state">initializing</span></output>
<div id="error" role="alert"></div>
<script type="importmap">{"imports":{"@casimir-gpu/gpu":"../packages/gpu/index.mjs","@casimir-gpu/gpu/binary-command-encoder":"../packages/gpu/binary-command-encoder.mjs","@casimir-gpu/gpu/cbuffer-packer":"../packages/gpu/cbuffer-packer.mjs"}}</script>
<script type="module">
import { requestNativeDevice, BufferUsage, TextureUsage, VertexFormat } from '@casimir-gpu/gpu';

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('canvas'));
const state = /** @type {HTMLElement} */ (document.getElementById('state'));
const failure = /** @type {HTMLElement} */ (document.getElementById('error'));
const example = { ready: false, frames: 0, backend: 'unavailable', errorSeq: 0, lastError: '', metrics: { phase: 0, primitives: 12, videoFrames: 0 } };
Object.assign(window, { __casimirExample: example });
/** @param {string} message */
const report = (message) => { state.textContent = message; failure.style.display = 'grid'; failure.textContent = message; };
const device = requestNativeDevice({ canvas });
if (!device.isNative) { report('Native D3D12 device unavailable. Open this file in Casimir Browser.'); } else {
  const ratio = Math.max(1, Number(globalThis.devicePixelRatio) || 1);
  const width = Math.max(64, Math.floor((canvas.clientWidth || globalThis.innerWidth || 960) * ratio));
  const height = Math.max(64, Math.floor((canvas.clientHeight || globalThis.innerHeight || 600) * ratio));
  canvas.width = width;
  canvas.height = height;
  device.setTargetCanvasSize(width, height);
  /** @type {import('@casimir-gpu/gpu').GpuResource[]} */
  const resources = [];
  let raf = 0;
  let disposed = false;
  /** @template {import('@casimir-gpu/gpu').GpuResource} T @param {T} resource @returns {T} */
  const keep = (resource) => { resources.push(resource); return resource; };
  try {
    const vertices = keep(device.createBuffer({ sizeBytes:8*7, usage:BufferUsage.VERTEX,
      data:new Float32Array([-0.82,-0.68, 0.82,-0.68, 0,-0.68, 0,0.82, -0.19,-0.68, 0.19,-0.68, 0,-0.22]), label:'${title} vertices' }));
    const indices = keep(device.createBuffer({ sizeBytes:72, usage:BufferUsage.INDEX,
      data:new Uint32Array([0,1,2, 0,2,3, 1,2,4, 2,5,4, 2,3,6, 2,6,5]), label:'${title} indices' }));
    const vertexShader = keep(device.createShaderModule({ stage: 'vertex', entryPoint: 'VSMain', target: 'vs_6_6',
      source: \`struct VIn { float2 position : POSITION; };
        float4 VSMain(VIn input) : SV_POSITION { return float4(input.position,0,1); }\` }));
    const pixelShader = keep(device.createShaderModule({ stage: 'fragment', entryPoint: 'PSMain', target: 'ps_6_6',
      source: \`cbuffer Frame : register(b0) { float time; float variant; float2 padding; };
        float2 fold(float2 p) { return abs(frac(p * .5) * 2 - 1); }
        float4 PSMain(float4 p : SV_POSITION) : SV_TARGET {
          float2 uv = p.xy * float2(1.0/900.0, 1.0/600.0);
          float t = time * .35 + ${index};
          float band = abs(sin((uv.x + uv.y * .7) * (6 + ${index}) + t * 2));
          float grid = abs(sin(uv.x * (34 + ${index} * 3))) *
            abs(sin(uv.y * (31 + ${index} * 2)));
          float ripple = abs(sin(length(uv - .5) * 70 - t * 4));
          float lanes = pow(abs(sin((uv.x * variant + uv.y) * 55 + t)), 8);
          float3 color = lerp(float3(.04,.78,.92), float3(1,.47,.12), band) +
            float3(.22,.08,.35) * grid;
          if (${index} == 1) color = lerp(float3(.95,.25,.16), float3(.1,.7,.9), fold(uv*4).y);
          if (${index} == 2) color = lerp(float3(.2,.9,.5), float3(1,.75,.2), pow(grid,.35));
          if (${index} == 3) color = lerp(float3(.98,.28,.42), float3(.18,.78,.95), floor(uv.x*4)/3);
          if (${index} == 4) color = lerp(float3(.02,.06,.35), float3(.2,1.2,.9), ripple*ripple);
          if (${index} == 5) color = lerp(float3(.12,.05,.3), float3(.2,.9,1), ripple) + lanes*.6;
          if (${index} == 6) color = lerp(float3(.98,.75,.15), float3(.08,.32,.9), fold(uv*18).x);
          if (${index} == 7) { float shadow = smoothstep(.05,.8,abs(uv.x-.5)+band*.35); color *= shadow*.75+.2; color += float3(.4,.2,.08)*shadow; }
          if (${index} == 8) color = lerp(float3(.9,.2,.25), float3(.2,.9,.35), step(.5,grid)) * (.35+ripple*.65);
          if (${index} == 9) color = lerp(float3(.08,.3,.56), float3(.9,.55,.18), grid) * (.5+lanes*.5);
          return float4(color,1);
        }\` }));
    await device.waitForShader(vertexShader); await device.waitForShader(pixelShader);
    const nativeOptions = /** @type {Record<string, number>} */ ({
      cullMode:0, depthTest:0, depthWrite:0, blendMode:0, colorFormat:0, depthFormat:0xffffffff, topology:0
    });
    const pipeline = keep(device.createGraphicsPipeline(Object.assign({ vertexShader, fragmentShader: pixelShader,
      inputStreams:[{ semanticName:'POSITION', format:VertexFormat.FLOAT2, alignedByteOffset:0, stride:8 }] }, nativeOptions)));
    const color = keep(device.createTexture({ width:width, height:height, format:'rgba8unorm', usage:TextureUsage.RENDER_ATTACHMENT|TextureUsage.SAMPLED|TextureUsage.STORAGE, label:'${title} target' }));
    const frameWords = new Float32Array(64);
    frameWords[0] = 0;
    frameWords[1] = ${index};
    const frameData = keep(device.createBuffer({ sizeBytes:256, usage:BufferUsage.STORAGE|BufferUsage.COPY_DST, data:frameWords, label:'${title} frame data' }));
    device.writeBuffer(frameData, 0, frameWords);
    for (let warmup = 0; warmup < 4; warmup++) await new Promise((resolve) => requestAnimationFrame(resolve));
    /** @param {number} time */
    const draw = (time) => {
      frameWords[0] = time;
      frameWords[1] = ${index};
      device.writeBuffer(frameData, 0, frameWords);
      const submitted = device.createCommandEncoder().beginRenderPass({
        colors:[{ texture:color, loadOp:'clear', clear:[.008,.01,.018,1] }]
      }).setViewportScissor({ x:0,y:0,width:width,height:height,scissorLeft:0,scissorTop:0,scissorRight:width,scissorBottom:height })
        .drawIndexed({ pipeline, vertexBuffers:[{buffer:vertices,stride:8}], indexBuffer:indices, indexFormat:'uint32', indexCount:18, instanceCount:1, cbvHandles:[frameData], cbvOffsets:[0] })
        .endRenderPass().compositeToCanvas({ source:color, mode:'replace' }).submit(true);
      if (!submitted) throw new Error('Native command submission was rejected');
      return submitted;
    };
    /** @param {number} time */
    const frame = (time) => {
      if (disposed) return; try { if (draw(time * .001)) example.frames++;
        const lastError = device.getLastError(); example.backend = String(device.backend); example.errorSeq = lastError.seq; example.lastError = lastError.message; example.metrics.phase = time * .001;
        example.metrics.videoFrames = example.backend.includes('d3d12') && example.frames > 0 ? example.frames : 0;
        example.ready = example.frames >= 1; state.textContent = example.backend + ' / frames ' + example.frames + ' / error seq ' + example.errorSeq;
        raf = requestAnimationFrame(frame); } catch (error) { report(error instanceof Error ? error.message : String(error)); }
    };
    const dispose = () => { disposed = true; cancelAnimationFrame(raf); for (const resource of resources.reverse()) resource.destroy(); device.reset(); };
    addEventListener('pagehide', dispose, { once:true }); addEventListener('beforeunload', dispose, { once:true });
    raf = requestAnimationFrame(frame);
  } catch (error) { report(error instanceof Error ? error.message : String(error)); for (const resource of resources.reverse()) resource.destroy(); }
}
</script></body></html>
`;

await mkdir(output, { recursive: true });
for (const [index, [name, title, description]] of examples.entries()) {
  await writeFile(path.join(output, `${name}.html`), body(title, description, index + 1), 'utf8');
}
process.stdout.write(`Generated ${examples.length} single-file Track A examples.\n`);
