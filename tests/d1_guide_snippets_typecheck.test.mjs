import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const root = path.resolve(import.meta.dirname, '..');
const websiteDocs = 'F:/Code/casimir-website/src/content/docs/docs';

async function markdownBelow(relative, accept) {
  const files = [];
  for (const entry of await readdir(relative, { withFileTypes: true })) {
    const child = path.join(relative, entry.name);
    if (entry.isDirectory()) files.push(...await markdownBelow(child, accept));
    else if (accept(child)) files.push(child);
  }
  return files;
}

function blocksFrom(markdown, importsOnly = false) {
  const sections = importsOnly ? markdown.split(/^## /m).filter((section) => section.startsWith('Import')) : [markdown];
  const blocks = [];
  for (const section of sections) {
    for (const match of section.matchAll(/```(ts|js)\r?\n([\s\S]*?)```/g)) {
      blocks.push({ language: match[1], source: match[2] });
    }
  }
  return blocks;
}

const ambient = `
import type { BinaryCommandEncoder, BufferResource, CBufferPacker, CommandEncoderLike, NativeGpuDevice, ShaderReflection } from '@casimir-gpu/gpu';
import type { RenderGraphPass } from '@casimir-gpu/three';
import type {
  ATrousDenoisePass, Camera, NativeRenderer, PathTracingPass, PerspectiveCamera,
  ReSTIRDIPass, Scene,
} from '@casimir-gpu/three';

declare global {
  const renderer: NativeRenderer;
  const scene: Scene;
  const camera: PerspectiveCamera;
  const device: NativeGpuDevice;
  const encoder: BinaryCommandEncoder;
  const reflection: ShaderReflection;
  const packer: CBufferPacker;
  const cbuffer: BufferResource;
  const particles: BufferResource;
  const outputParticles: BufferResource;
  const frameParams: BufferResource;
  const worldViewProjection: Float32Array;
  const exposure: number;
  const capacity: number;
  const baseVertex: string;
  const surfacePixel: string;
  const canvas: HTMLCanvasElement;
  const width: number;
  const height: number;
  const mesh: { rotation: { y: number } };
  const pathTracing: Pick<PathTracingPass, 'reset'>;
  const directReservoirs: Pick<ReSTIRDIPass, 'reset'>;
  const reflectionDenoiser: Pick<ATrousDenoisePass, 'reset'>;
  const updateProgress: (completed: number, total: number) => void;
  const recordShadowMap: (device: NativeGpuDevice, encoder: BinaryCommandEncoder | CommandEncoderLike) => void;
  const shadow: RenderGraphPass;
}
`;

test('D1.2 all guide and API import snippets compile with strict TypeScript', async () => {
  const getting = path.join(websiteDocs, 'getting-started');
  const guides = path.join(websiteDocs, 'guides');
  const api = path.join(websiteDocs, 'api');
  async function sourceBlocks(directory, importsOnly) {
    const files = await markdownBelow(directory, (file) => file.endsWith('.md'));
    return (await Promise.all(files.map(async (file) => (
      blocksFrom(await readFile(file, 'utf8'), importsOnly).map((block) => ({ file, ...block }))
    )))).flat();
  }
  const sources = [
    ...await sourceBlocks(getting, false),
    ...await sourceBlocks(guides, false),
    ...await sourceBlocks(api, true),
  ];
  assert.ok(sources.length >= 30, `the guide compiler gate discovered only ${sources.length} published snippets`);
  const virtual = new Map();
  virtual.set(path.join(root, 'tests', '__d1_guide_ambient.ts'), ambient);
  for (const [index, block] of sources.entries()) {
    virtual.set(path.join(root, 'tests', `__d1_guide_${index}.${block.language}`), block.source);
  }
  const options = {
    strict: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext, allowJs: true, checkJs: true,
    noEmit: true, skipLibCheck: true, baseUrl: root,
    paths: { three: ['node_modules/@casimir-gpu/three/index.d.ts'] },
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
  };
  const host = ts.createCompilerHost(options);
  const hostReadFile = host.readFile.bind(host);
  const fileExists = host.fileExists.bind(host);
  const getSourceFile = host.getSourceFile.bind(host);
  host.fileExists = (file) => virtual.has(path.resolve(file)) || fileExists(file);
  host.readFile = (file) => virtual.get(path.resolve(file)) ?? hostReadFile(file);
  host.getSourceFile = (file, language, onError, shouldCreate) => {
    const source = virtual.get(path.resolve(file));
    return source === undefined
      ? getSourceFile(file, language, onError, shouldCreate)
      : ts.createSourceFile(file, source, language, true);
  };
  const program = ts.createProgram([...virtual.keys()], options, host);
  const failures = ts.getPreEmitDiagnostics(program).filter((diagnostic) => {
    if (!diagnostic.file || !diagnostic.start) return true;
    return !diagnostic.file.fileName.endsWith('__d1_guide_ambient.ts');
  }).map((diagnostic) => {
    const location = diagnostic.file && diagnostic.start !== undefined
      ? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start) : null;
    const file = diagnostic.file ? path.basename(diagnostic.file.fileName) : '<program>';
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
    return `${file}${location ? `:${location.line + 1}:${location.character + 1}` : ''} TS${diagnostic.code}: ${message}`;
  });
  assert.deepEqual(failures, [], `Guide snippets have ${failures.length} TypeScript diagnostic(s):\n${failures.slice(0, 80).join('\n')}`);
});
