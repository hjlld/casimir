import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const root = path.resolve(import.meta.dirname, '..');
const exampleRoot = path.join(root, 'examples');

test('D2 Track A examples are ten inline, dependency-free HTML programs that type-check', async () => {
  const files = (await readdir(exampleRoot)).filter((file) => /^gpu_\d\d_.*\.html$/.test(file)).sort();
  assert.equal(files.length, 10, 'Track A must contain exactly ten single-HTML examples');
  const virtual = new Map();
  for (const [index, file] of files.entries()) {
    const html = await readFile(path.join(exampleRoot, file), 'utf8');
    assert.match(html, /^<!doctype html>/i, `${file} lacks a document type`);
    assert.match(html, /<script type="importmap">/, `${file} lacks an import map`);
    assert.doesNotMatch(html, /startSample|from\s+["'][^"']+\.mjs["']/, `${file} uses helper-module sugar`);
    const modules = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
    assert.equal(modules.length, 1, `${file} must contain one inline module`);
    const required = index === 4 ? [ 'createComputePipeline', 'dispatchCompute' ]
      : index === 5 ? [ 'dispatchAsyncCompute', 'queueSignal', 'queueWait' ]
        : index === 6 ? [ 'createMeshPipeline', 'dispatchMesh' ]
          : index === 7 ? [ 'createBLAS', 'createTLAS', 'updateTLAS', 'RayQuery' ]
            : index === 8 ? [ 'TextureUsage.SHADING_RATE', 'ShadingRate.RATE_2X2', 'ShadingRate.RATE_4X4' ]
              : index === 9 ? [ 'loadAssetToBuffer', 'createVideoTexture', 'stepVideoTexture' ] : [];
    for (const symbol of required) assert.ok(html.includes(symbol), `${file} must demonstrate ${symbol}`);
    virtual.set(path.join(root, 'tests', `__d2_gpu_example_${index}.js`), modules[0][1]);
  }
  const options = {
    strict: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext, allowJs: true, checkJs: true,
    noEmit: true, skipLibCheck: true, baseUrl: root,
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
  const failures = ts.getPreEmitDiagnostics(program).map((diagnostic) => {
    const location = diagnostic.file && diagnostic.start !== undefined
      ? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start) : null;
    const file = diagnostic.file ? path.basename(diagnostic.file.fileName) : '<program>';
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
    return `${file}${location ? `:${location.line + 1}:${location.character + 1}` : ''} TS${diagnostic.code}: ${message}`;
  });
  assert.deepEqual(failures, [], `Inline GPU examples have TypeScript errors:\n${failures.slice(0, 80).join('\n')}`);
});
