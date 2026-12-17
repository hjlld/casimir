import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jsdoc2md from 'jsdoc-to-markdown';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outArg = args.indexOf('--out');
const defaultOut = 'F:/Code/casimir-website/src/content/docs/docs';
const outputRoot = path.resolve(root, outArg >= 0 ? args[outArg + 1] : defaultOut);
const configure = path.join(root, '.jsdoc.json');

const pages = [
  ['gpu/device', '@casimir-gpu/gpu device', 'Native device creation and resource ownership.', ['packages/gpu/index.mjs', 'packages/gpu/src/**/*.mjs']],
  ['gpu/binary-command-encoder', 'Binary command encoder', 'Render, compute, transfer, timing, and ray-tracing commands.', ['packages/gpu/binary-command-encoder.mjs']],
  ['gpu/cbuffer-packer', 'CBufferPacker', 'Packed constants driven by HLSL reflection data.', ['packages/gpu/cbuffer-packer.mjs']],
  ['gpu/constants-and-types', 'GPU constants and types', 'Portable resource usages, formats, and pipeline enumerations.', ['packages/gpu/src/constants.mjs']],
  ['jolt-physics/world-and-factory', 'Jolt world and factory', 'Native physics worlds, bodies, constraints, and queries.', ['packages/jolt-physics/index.mjs']],
  ['jolt-physics/handles-and-enums', 'Physics handles and enums', 'Physics handle types and simulation enumerations.', ['packages/jolt-physics/index.mjs']],
  ['three-core/native-renderer', 'Native renderer', 'Three-compatible native renderer and frame execution.', ['packages/three/src/NativeRenderer.mjs', 'packages/three/src/renderer/**/*.mjs']],
  ['three-core/render-graph', 'Render graph', 'Explicit pass composition, resources, fences, and inspection.', ['packages/three/src/renderer/RenderGraph.mjs', 'packages/three/src/renderer/RenderGraphInspector.mjs']],
  ['three-core/materials-and-shaders', 'Materials and shaders', 'HLSL materials, shader modules, and pipeline state.', ['packages/three/src/materials.mjs', 'packages/three/src/materials/**/*.mjs', 'packages/three/src/shaders/**/*.mjs']],
  ['three-core/compute-and-buffers', 'Compute and buffers', 'Compute passes, storage buffers, and dispatch helpers.', ['packages/three/src/renderer/ComputePass.mjs', 'packages/three/src/renderer/StorageBuffer.mjs', 'packages/three/src/renderer/UniformPacker.mjs']],
  ['three-core/meshlets', 'Meshlets', 'Cluster meshes, meshlet assets, and cluster culling.', ['packages/three/src/meshlet/**/*.mjs']],
  ['three-core/ray-tracing', 'Ray tracing', 'Acceleration structures, tracing passes, and GPU ray queries.', ['packages/three/src/raytracing/**/*.mjs', 'packages/three/src/AccelerationStructureManager.mjs', 'packages/three/src/RayTracingPass.mjs', 'packages/three/src/GpuRaycaster.mjs']],
  ['three-core/video-textures', 'Video textures', 'Zero-copy hardware video textures and frame updates.', ['packages/three/src/textures/**/*.mjs']],
  ['three-core/scene-and-cameras', 'Scene and cameras', 'Scene graph nodes, cameras, and transforms.', ['packages/three/src/scene/**/*.mjs', 'packages/three/src/scene.mjs']],
  ['three-core/lights-and-objects', 'Lights and objects', 'Lights, meshes, materials, and renderable objects.', ['packages/three/src/scene.mjs', 'packages/three/src/materials.mjs']],
  ['three-core/geometries', 'Geometries', 'CPU geometry authoring and attribute layout.', ['packages/three/src/geometry/**/*.mjs', 'packages/three/src/geometry.mjs']],
  ['three-core/math', 'Math', 'Vectors, matrices, quaternions, colors, and bounds.', ['packages/three/src/math/**/*.mjs', 'packages/three/src/math.mjs']],
  ['three-core/animation-and-loaders', 'Animation and loaders', 'Animation tracks, clips, and asset loaders.', ['packages/three/src/animation.mjs', 'packages/three/src/loaders.mjs']],
  ['three-addons/rt-and-gi-passes', 'Ray tracing and global illumination passes', 'Shadows, reflections, ambient occlusion, ReSTIR, and denoising.', ['packages/three/addons/passes/DXRShadowPass.mjs', 'packages/three/addons/passes/DXRReflectionPass.mjs', 'packages/three/addons/passes/RTAOPass.mjs', 'packages/three/addons/passes/RTPassBase.mjs', 'packages/three/addons/passes/ReSTIRDIPass.mjs', 'packages/three/addons/passes/ReSTIRGIPass.mjs', 'packages/three/addons/passes/ATrousDenoisePass.mjs']],
  ['three-addons/pathtracing-and-denoise', 'Path tracing and denoise', 'Progressive path tracing and temporal filtering.', ['packages/three/addons/**/{PathTracing*,TransientTexturePool,ATrous*}.mjs']],
  ['three-addons/vendor-upscalers-and-reflex', 'Upscalers and Reflex', 'DLSS, FSR, MetalFX, Reflex, and upscaler passes.', ['packages/three/addons/**/{DLSS,FSR3,MetalFX,Reflex,Upscaler*}*.mjs']],
  ['three-addons/post-processing-and-aa', 'Post processing and antialiasing', 'Temporal, spatial, HDR, and camera post effects.', ['packages/three/addons/**/{TAA,FXAA,AutoExposure,Bloom,DepthOfField,MotionBlur,ToneMapping,HLSLPost}*.mjs']],
  ['three-addons/asset-loaders', 'Asset loaders', 'DirectStorage, KTX2, and glTF asset loading.', ['packages/three/addons/**/{DirectAssetLoader,KTX2Loader,GLTFLoader}*.mjs']],
  ['three-addons/physics-and-controls', 'Physics and controls', 'Physics integration and interactive camera controls.', ['packages/three/addons/**/{PhysicsWorld,OrbitControls}*.mjs']],
  ['three-addons/offline-exporter-and-lipsync', 'Offline export and lipsync', 'Recorded video export and WAV viseme generation.', ['packages/three/addons/**/{OfflineExporter,OfflineExportUi,buildViseme,sampleViseme}*.mjs']],
  ['three-addons/director-stage', 'Director stage', 'Shot direction and staged scene helpers.', ['packages/three/addons/**/DirectorStage*.mjs']],
  ['three-addons/glsl-compat', 'GLSL compatibility', 'Shader compatibility and security helpers.', ['packages/three/addons/**/{GLSLCompat,expandGLSLChunks,normalizeShaderSecurityOptions}*.mjs']],
  ['sdk-and-mcp/sdk-client-and-settings', 'SDK client and settings', 'Runtime detection, health, graphics settings, and capability mounts.', ['packages/sdk/**/*.mjs']],
  ['sdk-and-mcp/mcp-server-tools', 'MCP server tools', 'Native automation, CDP, capture, and Director tools.', ['packages/mcp-server/**/*.mjs']],
];

function globParts(pattern) {
  const clean = pattern.replaceAll('\\', '/');
  const brace = clean.match(/^(.*)\/\{([^}]+)\}(.*)$/);
  return [brace ? clean.replace(`{${brace[2]}}`, brace[2].split(',')[0]) : clean];
}

async function allFiles(relative = '.') {
  const directory = path.join(root, relative);
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const child = path.posix.join(relative, entry.name);
    if (entry.isDirectory()) return allFiles(child);
    return entry.isFile() ? [child.replace(/^\.\//, '')] : [];
  }));
  return nested.flat();
}

function regexGlob(glob) {
  const choices = [];
  let source = glob.replace(/\{([^}]+)\}/g, (_, values) => {
    choices.push(values.split(',').map((value) => value.replace(/[.+^${}()|[\]\\]/g, '\\$&')));
    return `§G${choices.length - 1}§`;
  });
  source = source.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  source = source
    .replaceAll('**/', '§DS§')
    .replaceAll('**', '.*')
    .replaceAll('*', '[^/]*')
    .replaceAll('§DS§', '(?:.*/)?')
    .replace(/§G(\d+)§/g, (_, index) => `(?:${choices[Number(index)].join('|')})`);
  return new RegExp(`^${source}$`);
}

function frontmatter(title, description, order) {
  return `---\ntitle: ${JSON.stringify(title)}\ndescription: ${JSON.stringify(description)}\nsidebar:\n  order: ${order}\n  label: ${JSON.stringify(title)}\n---\n\n`;
}

function pagePath(relative) {
  return path.join(outputRoot, 'api', `${relative}.md`);
}

async function writePage(relative, content) {
  const target = pagePath(relative);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, `${content.trimEnd()}\n`, 'utf8');
  return relative;
}

const repositoryFiles = await allFiles();
const written = [];
const overview = `# OpenSDK v2 API Reference\n\nThese pages are generated from source JSDoc by the repository's jsdoc-to-markdown exporter. The generator never emits repository links or source line references.\n\n| Layer | Package | Runtime role |\n| --- | --- | --- |\n| 1 | @casimir-gpu/gpu | Native devices, resources, command encoding, and synchronization |\n| 1 | @casimir-gpu/jolt-physics | Native rigid bodies, constraints, characters, and queries |\n| 2 | @casimir-gpu/three | Three-compatible renderer and explicit RenderGraph |\n| 2 | @casimir-gpu/three/addons | Ray tracing, global illumination, post, video, physics, and export |\n| 3 | @casimir-gpu/sdk and @casimir-gpu/mcp | Runtime facade and automation tools |\n\nWindows is the first target with Direct3D 12 and Shader Model 6.6 capable hardware. macOS Metal on Apple Silicon and Linux Vulkan are coming soon.\n\nGenerated pages are deterministic. Missing source documentation is reported by the S7 coverage test rather than synthesized into placeholder descriptions.`;
written.push(await writePage('index', `${frontmatter('API Reference', 'Casimir OpenSDK v2 package and layer overview.', 0)}${overview}`));

let order = 1;
for (const [relative, title, description, patterns] of pages) {
  order += 1;
  const matchers = patterns.flatMap(globParts).map(regexGlob);
  const files = repositoryFiles.filter((file) => matchers.some((match) => match.test(file)));
  let rendered = '';
  if (files.length > 0) {
    const templateData = await jsdoc2md.getTemplateData({ files, configure });
    for (const entry of templateData) {
      if (entry.kind === 'class' && entry.memberof === entry.longname) {
        delete entry.memberof;
        entry.scope = 'global';
      }
    }
    rendered = await jsdoc2md.render({
      data: templateData,
      'no-cache': true,
      'no-source': true,
      'module-index-format': 'none',
    });
    rendered = rendered.replace(/[ \t]+$/gm, '');
  }
  const body = rendered.trim()
    ? rendered
    : 'No source JSDoc entries are available for this section yet. Run the S7 coverage audit for the exact remaining symbols.';
  const sources = files.length
    ? `## Source modules\n\n${files.map((file) => `- \`${file}\``).join('\n')}`
    : '';
  written.push(await writePage(relative, `${frontmatter(title, description, order)}\n${body}\n\n${sources}`));
}

await writeFile(path.join(outputRoot, 'api', '.s7-api-export.json'),
  `${JSON.stringify({ pages: written.length, generatedBy: 'scripts/export_api_docs.mjs' }, null, 2)}\n`, 'utf8');
process.stdout.write(`Exported ${written.length} API pages to ${path.join(outputRoot, 'api')}\n`);
