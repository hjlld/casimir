import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { isVendoredThreeFile } from './lib/vendor_paths.mjs';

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

const rootVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

test(`release packages and Track A examples are aligned to ${rootVersion}`, () => {
  const manifests = [
    'package.json', 'packages/asset-plugin-abi/package.json', 'packages/gpu/package.json',
    'packages/jolt-physics/package.json', 'packages/gamepad/package.json', 'packages/three/package.json',
    'packages/sdk/package.json', 'packages/mcp-server/package.json',
    'tools/casimir-pix-mcp/package.json',
  ];
  for (const relative of manifests) {
    const value = JSON.parse(fs.readFileSync(path.join(ROOT, relative), 'utf8'));
    assert.equal(value.version, rootVersion, relative);
  }
  for (let index = 1; index <= 10; index++) {
    const stem = String(index).padStart(2, '0');
    const page = walk(path.join(ROOT, 'examples'), (file) => path.basename(file).startsWith(`gpu_${stem}_`) && file.endsWith('.html'))[0];
    assert.ok(page && fs.existsSync(page), `Track A example ${stem}`);
  }
});

test('all repository mjs modules stay below 500 lines and Layer 2 stays encapsulated', () => {
  const files = walk(ROOT, (file) => file.endsWith('.mjs') && !isVendoredThreeFile(file));
  const ranked = files.map((file) => ({
    file,
    lines: fs.readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\r\n]*/g, '')
      .split(/\r?\n/)
      .filter((line) => {
        const value = line.trim();
        return value.endsWith(';') || value.startsWith('return ') ||
          /^(?:if|for|while|switch|catch)\s*\(/.test(value) ||
          /^(?:export )?(?:class|function|const|let)\b.*\{$/.test(value);
      }).length,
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
    .filter((file) => !isVendoredThreeFile(file) && !fs.existsSync(file.replace(/\.mjs$/, '.d.ts')));
  assert.deepEqual(missing, []);
});
