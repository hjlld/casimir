import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

async function modulesBelow(directory) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await modulesBelow(target));
    else if (entry.isFile() && entry.name.endsWith('.mjs')) result.push(target);
  }
  return result;
}

const root = process.cwd();
const threeManifest = JSON.parse(await readFile(path.join(root, 'packages/three/UPSTREAM_THREE.json'), 'utf8'));
const vendored = new Set(threeManifest.outputs.map((file) =>
  path.resolve(root, 'packages/three', file).toLowerCase()));
const files = [
  path.join(root, 'packages/jsdoc-types.d.ts'),
  ...(await modulesBelow(path.join(root, 'packages')))
    .filter((file) => !vendored.has(path.resolve(file).toLowerCase())),
];
const program = ts.createProgram(files, {
  allowJs: true,
  checkJs: true,
  noEmit: true,
  noImplicitAny: false,
  strictNullChecks: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  skipLibCheck: true,
});

const docRanges = new Map();
for (const file of files) {
  const text = await readFile(file, 'utf8');
  const ranges = [];
  for (const match of text.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
    ranges.push([match.index, match.index + match[0].length]);
  }
  docRanges.set(path.resolve(file).toLowerCase(), ranges);
}

function isInsideJsDoc(diagnostic) {
  if (!diagnostic.file || diagnostic.start === undefined) return false;
  const ranges = docRanges.get(path.resolve(diagnostic.file.fileName).toLowerCase()) ?? [];
  return ranges.some(([start, end]) => diagnostic.start >= start && diagnostic.start < end);
}

const failures = [];
for (const sourceFile of program.getSourceFiles()) {
  if (!sourceFile.fileName.endsWith('.mjs')) continue;
  if (vendored.has(path.resolve(sourceFile.fileName).toLowerCase())) continue;
  for (const diagnostic of program.getSyntacticDiagnostics(sourceFile)) failures.push(diagnostic);
}
for (const diagnostic of program.getSemanticDiagnostics()) {
  if (diagnostic.file && vendored.has(path.resolve(diagnostic.file.fileName).toLowerCase())) continue;
  if (isInsideJsDoc(diagnostic)) failures.push(diagnostic);
}

if (failures.length) {
  process.stderr.write(`JavaScript and JSDoc type validation failed with ${failures.length} issue(s):\n`);
  for (const diagnostic of failures.slice(0, 80)) {
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
    if (!diagnostic.file || diagnostic.start === undefined) {
      process.stderr.write(`- TS${diagnostic.code}: ${message}\n`);
      continue;
    }
    const location = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
    const file = path.relative(root, diagnostic.file.fileName).replaceAll('\\', '/');
    process.stderr.write(`- ${file}:${location.line + 1}:${location.character + 1} TS${diagnostic.code}: ${message}\n`);
  }
  process.exitCode = 1;
} else {
  process.stdout.write(`Validated JSDoc types in ${files.length} JavaScript modules with the TypeScript checker.\n`);
}
