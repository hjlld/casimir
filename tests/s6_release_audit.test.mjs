import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function walk(directory, predicate, output = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full, predicate, output);
    else if (predicate(full)) output.push(full);
  }
  return output;
}

test('release packages and samples are aligned to 0.2.0', () => {
  const manifests = [
    'package.json', 'packages/asset-plugin-abi/package.json', 'packages/gpu/package.json',
    'packages/jolt-physics/package.json', 'packages/three/package.json',
    'packages/sdk/package.json', 'packages/mcp-server/package.json',
    'tools/casimir-pix-mcp/package.json',
  ];
  for (const relative of manifests) {
    const value = JSON.parse(fs.readFileSync(path.join(ROOT, relative), 'utf8'));
    assert.equal(value.version, '0.2.0', relative);
  }
  for (let index = 1; index <= 12; index++) {
    const stem = String(index).padStart(2, '0');
    const page = walk(path.join(ROOT, 'samples'), (file) => path.basename(file).startsWith(`${stem}_`) && file.endsWith('.html'))[0];
    const module = page && page.replace(/\.html$/, '.mjs');
    assert.ok(page && fs.existsSync(module), `sample ${stem}`);
  }
});

test('all repository mjs modules stay below 500 lines and Layer 2 stays encapsulated', () => {
  const files = walk(ROOT, (file) => file.endsWith('.mjs'));
  const ranked = files.map((file) => ({
    file,
    lines: fs.readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\r\n]*/g, '')
      .split(/\r?\n/)
      .filter((line) => line.trim()).length,
  })).sort((left, right) => right.lines - left.lines);
  assert.ok(ranked[0].lines < 500, `${ranked[0].file}: ${ranked[0].lines}`);
  const layerTwo = files.filter((file) => file.startsWith(path.join(ROOT, 'packages', 'three')));
  for (const file of layerTwo) {
    const source = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /window\.casimir|chromeUnlimited/, file);
  }
});

test('public addon mjs files have adjacent declarations', () => {
  const addons = path.join(ROOT, 'packages', 'three', 'addons');
  const missing = walk(addons, (file) => file.endsWith('.mjs'))
    .filter((file) => !fs.existsSync(file.replace(/\.mjs$/, '.d.ts')));
  assert.deepEqual(missing, []);
});
