import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outputRoot = path.resolve(root, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'F:/Code/casimir-website/src/content/docs/docs');

function addonPages() {
  const groups = [
    ['rt-and-gi-passes', 'Ray tracing and global illumination passes', ['passes/DXRShadowPass', 'passes/DXRReflectionPass', 'passes/RTAOPass', 'passes/RTPassBase', 'passes/ReSTIRDIPass', 'passes/ReSTIRGIPass', 'passes/ATrousDenoisePass']],
    ['pathtracing-and-denoise', 'Path tracing and denoise', ['passes/PathTracingPass', 'passes/TransientTexturePool']],
    ['vendor-upscalers-and-reflex', 'Upscalers and Reflex', ['vendor/DLSS', 'vendor/FSR3', 'vendor/MetalFX', 'vendor/Reflex', 'vendor/UpscalerPass', 'vendor/errors']],
    ['post-processing-and-aa', 'Post processing and antialiasing', ['passes/TAA', 'passes/FXAA', 'passes/AutoExposure', 'passes/Bloom', 'passes/DepthOfField', 'passes/MotionBlur', 'passes/ToneMapping', 'passes/HLSLPost', 'passes/PostPassBase']],
    ['asset-loaders', 'Asset loaders', ['loaders/DirectAssetLoader', 'loaders/KTX2Loader', 'loaders/GLTFLoader', 'loaders/gltf-parser', 'loaders/gltf-utils']],
    ['physics-and-controls', 'Physics and controls', ['physics/PhysicsWorld', 'physics/shape-extraction', 'controls/OrbitControls']],
    ['offline-exporter-and-lipsync', 'Offline export and lipsync', ['exporters/OfflineExporter', 'exporters/OfflineExportUi', 'exporters/OfflineExportValidation']],
    ['director-stage', 'Director stage', ['director/DirectorStage', 'director/DirectorCamera', 'director/DirectorCharacter', 'director/DirectorAssets', 'director/DirectorTelemetry']],
    ['glsl-compat', 'GLSL compatibility', ['compat/GLSLCompat', 'compat/ShaderChunkExpander', 'compat/Sha256']],
  ];
  return groups.map(([slug, title, files]) => [
    `three-addons/${slug}`, title, '@casimir-gpu/three/addons', /./,
    files.map((file) => `addons/${file}.d.ts`),
  ]);
}

const pageSpecs = [
  ['gpu/binary-command-encoder', 'Binary command encoder', '@casimir-gpu/gpu/binary-command-encoder', /^BinaryCommandEncoder$/],
  ['gpu/cbuffer-packer', 'CBufferPacker', '@casimir-gpu/gpu/cbuffer-packer', /^(CBufferPacker|CBufferPackerOptions)$/],
  ['gpu/constants-and-types', 'GPU constants and types', '@casimir-gpu/gpu', /^(BufferUsage|TextureUsage|RasterFlags|BlasFlags|FrameOpcode|CompositeMode|DenoiserBackend|ShadingRate|ShadingRateCombiner|VertexFormat|DepthFunc|CullMode|BlendMode|GpuTextureFormat|Backend|TextureFormat|CompositeModeName|DenoiserBackendName|ResourceKind|Handle|NumericArray)$/],
  ['gpu/device', 'Native GPU device', '@casimir-gpu/gpu', /./],
  ['jolt-physics/world-and-factory', 'Jolt world and factory', '@casimir-gpu/jolt-physics', /^(isNativePhysicsSupported|requestPhysics|getPhysicsCapabilities|JoltPhysics|JoltWorld|WorldOptions|PhysicsCapabilities)$/],
  ['jolt-physics/handles-and-enums', 'Physics handles and enums', '@casimir-gpu/jolt-physics', /./],
  ['three-core/native-renderer', 'Native renderer', '@casimir-gpu/three', /^(NativeRenderer|NativeRendererOptions|GpuResourceCache|BuiltinPipelines)$/],
  ['three-core/render-graph', 'Render graph', '@casimir-gpu/three', /^(RenderGraph|RenderGraphPass|RenderGraphContext|RenderGraphPassInspection|RenderGraphTransientInspection|RenderGraphInspection|RenderGraphDiagnosticSnapshot|ComputePass|ComputePassOptions|StorageBuffer|StorageBufferOptions)$/],
  ['three-core/materials-and-shaders', 'Materials and shaders', '@casimir-gpu/three', /^(Material|ShaderMaterial|MeshBasicMaterial|MeshStandardMaterial|MeshPhysicalMaterial|HLSLMaterial|HLSLMaterialOptions|Texture|TextureOptions|Source|CubeTexture|DataTexture|CompressedTexture|RenderTarget|RenderTargetOptions|Cache|Loader|LoadingManager|FileLoader|ImageBitmapLoader)$/],
  ['three-core/meshlets', 'Meshlets', '@casimir-gpu/three', /^Meshlet/],
  ['three-core/ray-tracing', 'Ray tracing', '@casimir-gpu/three', /^(GpuRaycaster|RayTracingPass|RayTracingPassOptions|AccelerationStructureManager|AccelerationStructure.*)$/],
  ['three-core/video-textures', 'Video textures', '@casimir-gpu/three', /^(HardwareVideoTexture|HardwareVideoTextureOptions|StepVideoTextureOptions)$/],
  ['three-core/scene-and-cameras', 'Scene and cameras', '@casimir-gpu/three', /^(Object3D|Scene|Group|Camera|PerspectiveCamera|OrthographicCamera|Layers|Color|Fog|FogExp2)$/],
  ['three-core/lights-and-objects', 'Lights and objects', '@casimir-gpu/three', /^(Light|AmbientLight|DirectionalLight|HemisphereLight|PointLight|SpotLight|Mesh|InstancedMesh|Line|Points|Sprite|Bone|Skeleton)$/],
  ['three-core/geometries', 'Geometries', '@casimir-gpu/three', /^(BufferGeometry|BufferAttribute|BufferGeometryOptions|BoxGeometry|SphereGeometry|PlaneGeometry|CylinderGeometry|ConeGeometry|TorusGeometry|InstancedBufferGeometry)$/],
  ['three-core/math', 'Math', '@casimir-gpu/three', /^(Vector2|Vector3|Vector4|Matrix3|Matrix4|Quaternion|Euler|Box2|Box3|Sphere|Plane|Ray|Frustum|MathUtils|Color)$/],
  ['three-core/animation-and-loaders', 'Animation and loaders', '@casimir-gpu/three', /^(Animation|Keyframe|.*Track|AnimationAction|AnimationMixer|Clock|Loader|LoadingManager|FileLoader|ImageBitmapLoader)$/],
  ['three-core/compute-and-buffers', 'Compute and buffers', '@casimir-gpu/three', /./],
  ...addonPages(),
  ['sdk-and-mcp/sdk-client-and-settings', 'SDK client and settings', '@casimir-gpu/sdk', /./],
  ['sdk-and-mcp/mcp-server-tools', 'MCP server tools', '@casimir-gpu/mcp', /./],
];

async function walk(relative) {
  const result = [];
  for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
    const child = path.posix.join(relative, entry.name);
    if (entry.isDirectory()) result.push(...(await walk(child)));
    else result.push(child);
  }
  return result;
}

function globRegex(pattern) {
  let source = pattern.replaceAll('\\', '/').replace(/[.+^${}()|[\]\\]/g, '\\$&');
  source = source.replaceAll('**/', '(?:.*/)?').replaceAll('*', '[^/]*');
  return new RegExp(`^${source}$`);
}

const allDts = (await walk('packages')).filter((file) => file.endsWith('.d.ts')).sort();
const program = ts.createProgram(allDts.map((file) => path.join(root, file)), {
  strict: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext, skipLibCheck: true,
});
const checker = program.getTypeChecker();
const claimed = new Set();

function docOf(node, sourceFile) {
  const ranges = ts.getLeadingCommentRanges(sourceFile.text, node.getFullStart()) ?? [];
  const comment = ranges.map((range) => sourceFile.text.slice(range.pos, range.end))
    .find((value) => value.startsWith('/**')) ?? '';
  return comment.replace(/^\/\*\*|\*\/$/g, '').split(/\r?\n/).map((line) => line.replace(/^\s*\* ?/, '').trim())
    .filter((line) => line && !line.startsWith('@')).join(' ').replace(/\s+/g, ' ').trim();
}

function cell(value) {
  return String(value).replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
}

function typeText(node, sourceFile) {
  if (node.type) return node.type.getText(sourceFile).replace(/\s+/g, ' ').trim();
  return checker.typeToString(checker.getTypeAtLocation(node), node, ts.TypeFormatFlags.NoTruncation).replace(/\s+/g, ' ');
}

function parameterText(parameter) {
  return `${parameter.name.getText()}${parameter.questionToken ? '?' : ''}${parameter.type ? `: ${parameter.type.getText().replace(/\s+/g, ' ')}` : ''}`;
}

function signature(name, node) {
  return `${name}(${(node.parameters ?? []).map(parameterText).join(', ')}): ${typeText(node, node.getSourceFile())}`;
}

function properties(members, sourceFile) {
  const rows = members.filter((member) => ts.isPropertySignature(member) || ts.isPropertyDeclaration(member))
    .map((member) => `| \`${cell(member.name.getText(sourceFile))}\` | \`${cell(typeText(member, sourceFile))}\` | ${cell(docOf(member, sourceFile) || 'Declared property.')} |`);
  return rows.length ? ['| Property | Type | Description |', '| --- | --- | --- |', ...rows] : [];
}

function nativeDeviceCategory(name) {
  if (/Shader|Pipeline|compileShader/i.test(name)) return 'Shaders and pipelines';
  if (/BLAS|TLAS|Ray|Restir|Denoiser|Reflection/i.test(name)) return 'Ray tracing';
  if (/Asset|Compressed|Transcode|Video|Recorder/i.test(name)) return 'DirectStorage and video';
  if (/Adapter|Error|Timing|Memory|ResetGeneration|Diagnostic/i.test(name)) return 'Diagnostics';
  if (/Canvas|CommandEncoder|Submit|Pump|SubmitCommands|TargetCanvasSize|destroy|createFence|BindCanvas/i.test(name)) return 'Command submission and fences';
  return 'Resources';
}

function operations(name, members, sourceFile) {
  const lines = [];
  let category = null;
  const categoryOrder = ['Resources', 'Shaders and pipelines', 'Command submission and fences', 'Ray tracing', 'DirectStorage and video', 'Diagnostics'];
  const nativeMembers = name === 'NativeGpuDevice'
    ? [...members].sort((left, right) => categoryOrder.indexOf(nativeDeviceCategory(left.name.getText(sourceFile))) - categoryOrder.indexOf(nativeDeviceCategory(right.name.getText(sourceFile))))
    : members;
  for (const member of nativeMembers.filter((item) => ts.isConstructorDeclaration(item) || ts.isMethodSignature(item) || ts.isMethodDeclaration(item))) {
    const operation = ts.isConstructorDeclaration(member) ? `new ${name}(${(member.parameters ?? []).map(parameterText).join(', ')})` : signature(member.name.getText(sourceFile), member);
    const isConstructor = ts.isConstructorDeclaration(member);
    if (name === 'NativeGpuDevice' && !isConstructor) {
      const nextCategory = nativeDeviceCategory(member.name.getText(sourceFile));
      if (nextCategory !== category) {
        category = nextCategory;
        lines.push(`##### ${category}`, '');
      }
    }
    const returns = isConstructor ? '' : ` Returns \`${cell(typeText(member, sourceFile))}\`.`;
    lines.push(`#### \`${operation}\``, '', docOf(member, sourceFile) || (isConstructor ? `Creates a ${name}.` : `Performs this operation on ${name}.`), returns, '');
    const parameters = (member.parameters ?? []).map((parameter) => `| \`${cell(parameter.name.getText())}\` | \`${cell(parameter.type?.getText(sourceFile) ?? 'number')}\` | ${parameter.questionToken || parameter.initializer ? 'No' : 'Yes'} |`);
    if (parameters.length) lines.push('| Parameter | Type | Required |', '| --- | --- | --- |', ...parameters, '');
  }
  return lines;
}

function renderSymbol({ node, sourceFile, name, kind }) {
  const lines = [`### ${name}`, '', docOf(node, sourceFile) || `Public ${kind} exported by the package.`, ''];
  if (kind === 'class') {
    lines.push('```ts', `class ${name}`, '```', '');
    const fields = properties(node.members ?? [], sourceFile);
    if (fields.length) lines.push('#### Properties', '', ...fields, '');
    lines.push(...operations(name, node.members ?? [], sourceFile));
  } else if (kind === 'interface') {
    lines.push('```ts', `interface ${name}`, '```', '', ...properties(node.members ?? [], sourceFile), '');
    lines.push(...operations(name, node.members ?? [], sourceFile));
  } else if (kind === 'type') {
    lines.push('```ts', `type ${name} = ${typeText(node, sourceFile)}`, '```', '');
  } else if (kind === 'function') {
    lines.push('```ts', `function ${signature(name, node)}`, '```', '');
  } else if (kind === 'enum') {
    lines.push('```ts', node.getText(sourceFile), '```', '');
  } else {
    lines.push('```ts', `const ${name}: ${typeText(node, sourceFile)}`, '```', '');
  }
  return lines;
}

function recordsForFile(relative, selector) {
  const sourceFile = program.getSourceFile(path.join(root, relative));
  if (!sourceFile) return [];
  const result = [];
  for (const node of sourceFile.statements) {
    if (!node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        const name = declaration.name.getText(sourceFile);
        const key = `${relative}:${name}`;
        if (selector.test(name) && !claimed.has(key)) {
          claimed.add(key);
          result.push({ node: declaration, sourceFile, name, kind: 'const' });
        }
      }
      continue;
    }
    const name = node.name?.getText(sourceFile);
    const kind = ts.isClassDeclaration(node) ? 'class' : ts.isInterfaceDeclaration(node) ? 'interface'
      : ts.isTypeAliasDeclaration(node) ? 'type' : ts.isFunctionDeclaration(node) ? 'function'
        : ts.isEnumDeclaration(node) ? 'enum' : '';
    const key = `${relative}:${name}`;
    if (!kind || !name || !selector.test(name) || claimed.has(key)) continue;
    if (!checker.getSymbolAtLocation(node.name)) continue;
    claimed.add(key);
    result.push({ node, sourceFile, name, kind });
  }
  return result;
}

function frontmatter(title, description, order) {
  return `---\ntitle: ${JSON.stringify(title)}\ndescription: ${JSON.stringify(description)}\nsidebar:\n  order: ${order}\n  label: ${JSON.stringify(title)}\n---\n\n`;
}

const outputApi = path.join(outputRoot, 'api');
await mkdir(outputApi, { recursive: true });
for (const entry of await readdir(outputApi)) {
  if (entry.endsWith('.md') || entry.startsWith('.')) await rm(path.join(outputApi, entry), { recursive: true, force: true });
}
const overview = `---\ntitle: "API Reference"\ndescription: "Package entry points and compiler-checked Casimir SDK 0.2.0 declarations."\nsidebar:\n  order: 0\n  label: "API Reference"\n---\n\n## Packages\n\nCasimir SDK 0.2.0 exposes native GPU resources, Jolt physics, Three-compatible scene APIs, hardware passes, and automation through explicit ES module entry points.\n\n| Package | Entry point | Responsibility |\n| --- | --- | --- |\n| GPU | \`@casimir-gpu/gpu\` | D3D12 resources, encoding, synchronization, ray tracing, and video |\n| Physics | \`@casimir-gpu/jolt-physics\` | Native Jolt worlds, bodies, constraints, queries, and characters |\n| Three | \`@casimir-gpu/three\` | Scene graph, render graphs, materials, and addon passes |\n| SDK | \`@casimir-gpu/sdk\` | Host detection, graphics settings, mounts, and health |\n| MCP | \`@casimir-gpu/mcp\` | Local automation tool registration and dispatch |\n\nWindows uses Direct3D 12 and Shader Model 6.6. Browser-only environments can inspect capabilities before requesting native features.`;
await writeFile(path.join(outputApi, 'index.md'), `${overview}\n`, 'utf8');
const written = ['index'];
let order = 1;
for (const [relative, title, packageName, selector, explicitFiles] of pageSpecs) {
  order += 1;
  const source = explicitFiles ?? [relative.includes('jolt') ? 'jolt-physics/index.d.ts' : relative.includes('mcp-server') ? 'mcp-server/index.d.ts' : relative.startsWith('sdk') ? 'sdk/index.d.ts' : relative.startsWith('gpu') ? 'gpu/index.d.ts' : 'three/index.d.ts'];
  const matchers = source.map((pattern) => globRegex(pattern.startsWith('packages/') ? pattern : pattern.startsWith('addons/') ? `packages/three/${pattern}` : `packages/${pattern}`));
  const records = allDts.filter((file) => matchers.some((matcher) => matcher.test(file)))
    .flatMap((file) => recordsForFile(file, selector)).sort((left, right) => left.name.localeCompare(right.name, 'en'));
  const classes = records.filter((record) => record.kind === 'class');
  const types = records.filter((record) => ['interface', 'type', 'enum'].includes(record.kind));
  const functions = records.filter((record) => record.kind === 'function');
  const constants = records.filter((record) => record.kind === 'const');
  const names = [...classes, ...functions, ...constants].slice(0, 8).map((record) => record.name).join(', ');
  const lines = ['## Import', '', '```ts', `import { ${names || 'createClient'} } from '${packageName}';`, '```', ''];
  if (classes.length) lines.push('## Classes', '', ...classes.flatMap(renderSymbol));
  if (types.length) lines.push('## Interfaces and Types', '', ...types.flatMap(renderSymbol));
  if (functions.length) lines.push('## Functions', '', ...functions.flatMap(renderSymbol));
  if (constants.length) lines.push('## Constants', '', ...constants.flatMap(renderSymbol));
  if (!records.length) lines.push('No declarations are assigned to this entry point in this package build.');
  const target = path.join(outputApi, `${relative}.md`);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, `${frontmatter(title, `Casimir SDK 0.2.0 ${title.toLowerCase()} declarations and usage.`, order)}${lines.join('\n').trimEnd()}\n`, 'utf8');
  written.push(relative);
}
process.stdout.write(`Exported ${written.length} compiler-backed API pages to ${outputApi}\n`);
