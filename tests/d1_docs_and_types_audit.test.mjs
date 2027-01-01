import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import { isVendoredThreeFile } from './lib/vendor_paths.mjs';

const root = path.resolve(import.meta.dirname, '..');
const website = 'F:/Code/casimir-website';
const packages = ['gpu', 'jolt-physics', 'gamepad', 'three', 'sdk', 'mcp-server'];

async function walk(directory, accept = () => true) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await walk(target, accept));
    else if (accept(target)) result.push(target);
  }
  return result;
}

function sourceFile(file, text) {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
}

function leadingDoc(file, node) {
  const ranges = ts.getLeadingCommentRanges(file.text, node.getFullStart()) ?? [];
  return ranges.map((range) => file.text.slice(range.pos, range.end)).find((text) => text.startsWith('/**')) ?? '';
}

function exportedNodes(file) {
  const result = [];
  for (const statement of file.statements) {
    if (!statement.modifiers?.some((item) => item.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        result.push({ node: statement, name: declaration.name.getText(file), members: [] });
      }
    } else {
      result.push({ node: statement, name: statement.name?.getText(file) ?? '', members: statement.members ?? [] });
    }
  }
  return result;
}

function noFenceLines(text) {
  const visible = text.replace(/```[\s\S]*?```/g, '').replace(/```[\s\S]*$/g, '');
  return visible.split(/\r?\n/);
}

test('D1 JavaScript JSDoc uses block tags and concrete type annotations', async () => {
  const modules = await walk(path.join(root, 'packages'), (file) => file.endsWith('.mjs'));
  for (const file of modules) {
    if (isVendoredThreeFile(file)) continue;
    const text = await readFile(file, 'utf8');
    for (const match of text.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
      const comment = match[0];
      for (const line of comment.split(/\r?\n/).map((item) => item.replace(/^\s*\/?\*+\s?/, ''))) {
        assert.ok(!/\S.*@(param|returns?|type|throws|typedef|template|memberof)\b/.test(line) || /^\s*@/.test(line), `${path.relative(root, file)} has an inline JSDoc tag`);
      }
      assert.doesNotMatch(comment, /@[a-z-]+\s*\{(?:object|Object|\*|any|Array|Function)\}/, `${path.relative(root, file)} has a vague JSDoc type`);
    }
  }
});

test('D1 declaration exports and members carry hover documentation', async () => {
  const files = (await walk(path.join(root, 'packages'), (file) => file.endsWith('.d.ts'))).sort();
  for (const file of files) {
    if (isVendoredThreeFile(file)) continue;
    const text = await readFile(file, 'utf8');
    const sf = sourceFile(file, text);
    const withoutComments = text.replace(/\/\*\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(withoutComments, /\bany\b/, `${path.relative(root, file)} contains an untyped declaration`);
    const relative = path.relative(root, file).replaceAll('\\', '/');
    const allowedProtocolJson = relative === 'packages/mcp-server/index.d.ts';
    function inspectTypes(node) {
      if (node.kind === ts.SyntaxKind.AnyKeyword || node.kind === ts.SyntaxKind.ObjectKeyword) {
        assert.fail(`${relative} contains a broad ${ts.SyntaxKind[node.kind]} type`);
      }
      if (ts.isTypeReferenceNode(node) && node.typeName.getText(sf) === 'JsonValue') {
        let parent = node.parent;
        let insideJsonAlias = false;
        while (parent) {
          if (ts.isTypeAliasDeclaration(parent) && ['JsonValue', 'JsonObject'].includes(parent.name.text)) insideJsonAlias = true;
          parent = parent.parent;
        }
        assert.ok(allowedProtocolJson || (relative === 'packages/three/native.d.ts' && insideJsonAlias),
          `${relative} uses JsonValue outside the exact recursive JSON boundary`);
      }
      ts.forEachChild(node, inspectTypes);
    }
    inspectTypes(sf);
    for (const { node, name, members } of exportedNodes(sf)) {
      const documentation = leadingDoc(sf, node).replace(/(\n\s*\*?\s*)/g, ' ').trim();
      assert.ok(documentation.length >= 15, `${path.relative(root, file)}: ${name || 'export'} lacks a hover description`);
      for (const member of members) {
        const memberName = member.name?.getText(sf) ?? 'member';
        assert.ok(leadingDoc(sf, member).length >= 15, `${path.relative(root, file)}: ${name}.${memberName} lacks a hover description`);
      }
    }
  }
});

test('D1 source documentation excludes generated low-signal phrases', async () => {
  const files = await walk(path.join(root, 'packages'), (file) => /\.(d\.ts|mjs)$/.test(file));
  const banned = /setting or value used by|Defines the fields required|Names the .* values used|using the supplied configuration|Performs .* for this|Provides .* through the Casimir SDK|Public Casimir SDK declaration|Fields exposed by|Returns the result produced by the operation|Input value consumed by this operation|Configuration consumed by this operation|Computed value\.|Constants or factory values exported as|the value selected by| value used by |Value supplied for `[^`]+`|Value passed as `[^`]+`|Current value of `[^`]+`|Current boolean state of `[^`]+`|supplied to the call\.|Returns the numeric result in the unit documented by the member\.|Reports whether the condition or operation succeeded\.|represented by this NativeGpuDevice|Performs the operation declared by this signature|Creates an instance configured by the supplied values|Record carrying the values associated with this declaration|Configuration values for this operation/;
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, banned, `${path.relative(root, file)} contains template-generated documentation`);
  }
});

test('D1.2 source documentation has no template placeholders or catch-all records', async () => {
  const files = await walk(path.join(root, 'packages'), (file) => /\.(d\.ts|mjs)$/.test(file));
  const banned = [
    /\bvas color\b/i, /\bvas depth\b/i, /back buffer async/i,
    /Creates a empty/i, /Sets the from /i, /Copies the supplied values into/i,
    /Controls whether .+ uses /i, /Invokes the .+ operation on /i,
    /Tests whether .+ holds for /i, /Numeric .+ parameter retained by /i,
    /Text identifying .+ for /i, /Structured .+ value retained by /i,
    /Ordered .+ values consumed by /i, /Selection for .+ accepted by /i,
    /Describes .+ data exchanged with/i, /Reports .+ values returned by/i,
    /Numeric value stored by the owning declaration/i,
    /Boolean option for the owning declaration/i,
    /Boolean state for the owning declaration/i,
    /Text associated with the owning declaration/i,
    /Record\.colou?rs?[^\n]*Numeric value stored/i,
    /(?:depth|stencil|vrs|workgroups|exposure|adaptationSpeed|keyValue|encodedFrames|droppedFrames|itemSize)[^\n]*Numeric value stored/i,
    /(?:isComputePass|isAutoExposurePass|isStorageBuffer|zeroCopyInput|cpuPixelReadback|hdr10Bit)[^\n]*Boolean (?:option|state) for the owning declaration/i,
    /Options controlling this operation/i, /Records the record command through/i,
    /Resolves with the .+ result/i, /Returns the .+ value produced by the member/i,
    /Input accepted by this operation/i, /Selected input accepted by this operation/i,
    /Numeric input accepted by this operation/i,
  ];
  let fakeRecords = 0;
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    const relative = path.relative(root, file).replaceAll('\\', '/');
    for (const pattern of banned) assert.doesNotMatch(text, pattern, `${relative} contains template documentation`);
    if (file.endsWith('.mjs')) fakeRecords += text.split('Record<string, number | string | boolean | null>').length - 1;
  }
  assert.equal(fakeRecords, 0, 'JavaScript JSDoc must not use the scalar catch-all record');
});

test('D1.2 website docs use clean identifiers and sequential headings', async () => {
  const files = await walk(path.join(website, 'src/content/docs'), (file) => /\.(md|mdx)$/.test(file));
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, /s5-video/, `${path.relative(website, file)} exposes a development slice name`);
    let previous = 1;
    let fenced = false;
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*```/.test(line)) { fenced = !fenced; continue; }
      if (fenced) continue;
      const heading = line.match(/^(#{1,6})\s+/);
      if (!heading) continue;
      const level = heading[1].length;
      assert.ok(level <= previous + 1, `${path.relative(website, file)} skips from H${previous} to H${level}`);
      previous = level;
    }
  }
});

test('D1 public copy and Starlight Markdown exclude migration artifacts', async () => {
  const sdkCopy = ['README.md', 'llms.txt', 'skills/casimir/SKILL.md'].map((file) => path.join(root, file));
  const siteCopy = await walk(path.join(website, 'src/content/docs'), (file) => /\.(md|mdx)$/.test(file));
  for (const file of [...sdkCopy, ...siteCopy]) {
    const text = await readFile(file, 'utf8');
    const visible = siteCopy.includes(file) ? noFenceLines(text).join('\n') : text;
    const retiredName = siteCopy.includes(file) ?
      /\b(?:OpenSDK\s+v2|Casimir(?:\s+SDK)?\s+v2|casimir-opensdk-v2)\b|\b(?:sdk|casimir|release|migrat(?:e|ed|ing|ion)|upgrad(?:e|ed|ing))\b.{0,32}\bv2\b|\bv2\b.{0,32}\b(?:sdk|casimir|release|migration)\b/i :
      /\b(?:OpenSDK\s*v2|v2|casimir-opensdk-v2)\b/i;
    assert.doesNotMatch(visible, retiredName, `${file} mentions a retired release name`);
    assert.doesNotMatch(text, /\bS[1-7]\s+coverage\b|sample probe contract|\bjsdoc-to-markdown\b/i, `${file} exposes development material`);
    assert.doesNotMatch(text, /[\u3400-\u9fff]/u, `${file} contains CJK text`);
    assert.doesNotMatch(
      text,
      /discord\.gg|twitter\.com|x\.com|github\.com(?!\/hjlld\/casimir\b)/i,
      `${file} contains a forbidden external link`,
    );
    if (siteCopy.includes(file)) {
      assert.equal(visible.split('\n').filter((line) => /^#\s+/.test(line)).length, 0, `${file} contains a body H1`);
      assert.doesNotMatch(visible, /<\/?(?:dl|dt|dd|a name=)\b|^\s*@(param|returns|type|throws|memberof)\b|new exports\./m, `${file} leaks generated Markdown debris`);
      assert.doesNotMatch(visible.replace(/`[^`]*`/g, ''), /<\/?(?:object|void|string|boolean)>/i, `${file} leaks an HTML generic`);
    }
  }
});

test('D1 source comments and generators use the 0.2.0 product name', async () => {
  const sources = [
    ...await walk(path.join(root, 'packages'), (file) => /\.(mjs|d\.ts|md|json|cpp)$/.test(file)),
    ...await walk(path.join(root, 'scripts'), (file) => file.endsWith('.mjs')),
  ];
  for (const file of sources) {
    if (isVendoredThreeFile(file)) continue;
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, /\b(OpenSDK\s*v2|v2|casimir-opensdk-v2)\b/i, `${path.relative(root, file)} retains the retired release name`);
  }
});

test('D1 Starlight content has no tracked dotfiles or duplicate API pages', async () => {
  const content = path.join(website, 'src/content/docs');
  const files = await walk(content);
  assert.deepEqual(files.filter((file) => path.basename(file).startsWith('.')), []);
  const bodies = new Map();
  const apiPages = files.filter((file) => file.endsWith('.md') && file.includes(`${path.sep}api${path.sep}`));
  for (const file of apiPages) {
    const body = (await readFile(file, 'utf8')).replace(/^---[\s\S]*?---\s*/, '').trim();
    assert.ok(body.length > 100, `${file} is empty`);
    assert.ok(!bodies.has(body), `${file} duplicates ${bodies.get(body)}`);
    bodies.set(body, file);
  }
});
