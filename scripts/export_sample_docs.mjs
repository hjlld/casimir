import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const outputRoot = path.resolve(root, outAt >= 0
  ? args[outAt + 1] : 'F:/Code/casimir-website/src/content/docs/docs');
const examples = path.join(outputRoot, 'examples');

const samples = [
  ['explicit-rhi-bindless', 'Explicit RHI and bindless resources'],
  ['three-pbr-hlsl-material', 'PBR and HLSL materials'],
  ['compute-particles-indirect', 'Compute particles and indirect drawing'],
  ['meshlet-virtual-geometry', 'Meshlet virtual geometry'],
  ['directstorage-ktx2-gltf', 'DirectStorage, KTX2, glTF, and GPU raycasts'],
  ['dxr-hybrid-lighting', 'DirectX Raytracing hybrid lighting'],
  ['restir-di-gi', 'ReSTIR direct and global illumination'],
  ['reference-pathtracing-rr', 'Path tracing and neural reconstruction'],
  ['upscalers-hdr-post-vrs', 'Upscalers, HDR post, and variable-rate shading'],
  ['hardware-video-texture', 'Hardware video textures'],
  ['jolt-physics-character', 'Jolt physics and character movement'],
  ['director-offline-av-export', 'Director and offline audio-video export'],
];

function yaml(value) {
  return JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function frontmatter(title, description, order) {
  return `---\ntitle: ${yaml(title)}\ndescription: ${yaml(description)}\nsidebar:\n  order: ${order}\n  label: ${yaml(title)}\n---\n\n`;
}

async function writePage(name, content) {
  const target = path.join(examples, `${name}.md`);
  await writeFile(target, `${content.trimEnd()}\n`, 'utf8');
}

await mkdir(examples, { recursive: true });
const sampleFiles = await Promise.all(samples.map(async ([slug], index) => {
  const number = String(index + 1).padStart(2, '0');
  const prefix = `${number}_${slug.replaceAll('-', '_')}`;
  const moduleText = await readFile(path.join(root, 'samples', `${prefix}.mjs`), 'utf8');
  const html = await readFile(path.join(root, 'samples', `${prefix}.html`), 'utf8');
  return { slug, prefix, moduleText, html };
}));

const overviewRows = samples.map(([slug, title], index) => {
  const number = String(index + 1).padStart(2, '0');
  return `| ${number} | [${title}](./${number}-${slug}.md) | [Source module](./${number}-${slug}.md#source-module) |`;
}).join('\n');
await writePage('index', `${frontmatter('Examples', 'Twelve OpenSDK v2 developer showcase examples.', 0)}
# Examples Gallery

Each page embeds the exact checked-in module and HTML document. The source blocks are exported directly from the repository so examples cannot drift from their documentation.

| No. | Example | Source |
| --- | --- | --- |
${overviewRows}

These are Windows Direct3D 12 examples. macOS Metal and Linux Vulkan support are coming soon.`);

for (const [index, sample] of sampleFiles.entries()) {
  const number = String(index + 1).padStart(2, '0');
  const title = samples[index][1];
  const mjs = sample.moduleText.replaceAll('```', '`\u200b``');
  const html = sample.html.replaceAll('```', '`\u200b``');
  await writePage(`${number}-${sample.slug}`, `${frontmatter(`${number} — ${title}`, `Source and architecture notes for the ${title} example.`, index + 1)}
# ${title}

This showcase lives in \`samples/${sample.prefix}.mjs\`. It uses the native Windows rendering path and reports state through the shared sample probe contract.

## Source module

\`\`\`mjs
${mjs.trimEnd()}
\`\`\`

## HTML host

\`\`\`html
${html.trimEnd()}
\`\`\`
`);
}

process.stdout.write(`Exported ${sampleFiles.length + 1} example pages to ${examples}\n`);
