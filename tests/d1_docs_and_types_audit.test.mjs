import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const root = path.resolve(import.meta.dirname, '..');
const website = 'F:/Code/casimir-website';
const packages = ['gpu', 'jolt-physics', 'three', 'sdk', 'mcp-server'];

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
  let fenced = false;
  return text.split(/\r?\n/).filter((line) => {
    if (/^\s*```/.test(line)) {
      fenced = !fenced;
      return false;
    }
    return !fenced;
  });
}

test('D1 JavaScript JSDoc uses block tags and concrete type annotations', async () => {
  const modules = await walk(path.join(root, 'packages'), (file) => file.endsWith('.mjs'));
  for (const file of modules) {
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
    const text = await readFile(file, 'utf8');
    const sf = sourceFile(file, text);
    const withoutComments = text.replace(/\/\*\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(withoutComments, /\b(any|unknown)\b/, `${path.relative(root, file)} contains an untyped declaration`);
    const relative = path.relative(root, file).replaceAll('\\', '/');
    const allowedProtocolJson = relative === 'packages/mcp-server/index.d.ts';
    function inspectTypes(node) {
      if (node.kind === ts.SyntaxKind.AnyKeyword || node.kind === ts.SyntaxKind.UnknownKeyword || node.kind === ts.SyntaxKind.ObjectKeyword) {
        assert.fail(`${relative} contains a broad ${ts.SyntaxKind[node.kind]} type`);
      }
      if (ts.isTypeReferenceNode(node) && node.typeName.getText(sf) === 'JsonValue') {
        let parent = node.parent;
        let insideJsonAlias = false;
        while (parent) {
          if (ts.isTypeAliasDeclaration(parent) && ['JsonValue', 'JsonObject'].includes(parent.name.text)) insideJsonAlias = true;
          parent = parent.parent;
        }
        assert.ok(allowedProtocolJson || (relative === 'packages/three/index.d.ts' && insideJsonAlias), `${relative} uses JsonValue outside the exact recursive JSON boundary`);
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
  const banned = /setting or value used by|Defines the fields required|Names the .* values used|using the supplied configuration|Performs .* for this|Provides .* through the Casimir SDK|Public Casimir SDK declaration|Fields exposed by|Returns the result produced by the operation|Input value consumed by this operation|Configuration consumed by this operation|Computed value\.|Constants or factory values exported as|the value selected by| value used by /;
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, banned, `${path.relative(root, file)} contains template-generated documentation`);
  }
});

test('D1 public copy and Starlight Markdown exclude migration artifacts', async () => {
  const sdkCopy = ['README.md', 'llms.txt', 'skills/casimir/SKILL.md'].map((file) => path.join(root, file));
  const siteCopy = await walk(path.join(website, 'src/content/docs'), (file) => /\.(md|mdx)$/.test(file));
  for (const file of [...sdkCopy, ...siteCopy]) {
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, /\b(OpenSDK\s*v2|v2|casimir-opensdk-v2)\b/i, `${file} mentions a retired release name`);
    assert.doesNotMatch(text, /\bS[1-7]\s+coverage\b|sample probe contract|\bjsdoc-to-markdown\b/i, `${file} exposes development material`);
    assert.doesNotMatch(text, /[\u3400-\u9fff]/u, `${file} contains CJK text`);
    assert.doesNotMatch(text, /github\.com|discord\.gg|twitter\.com|x\.com/i, `${file} contains a forbidden external link`);
    if (siteCopy.includes(file)) {
      const visible = noFenceLines(text);
      assert.equal(visible.filter((line) => /^#\s+/.test(line)).length, 0, `${file} contains a body H1`);
      assert.doesNotMatch(visible.join('\n'), /<\/?(?:dl|dt|dd|a name=)\b|^\s*@(param|returns|type|throws|memberof)\b|new exports\./m, `${file} leaks generated Markdown debris`);
      assert.doesNotMatch(visible.join('\n').replace(/`[^`]*`/g, ''), /<\/?(?:object|void|string|boolean)>/i, `${file} leaks an HTML generic`);
    }
  }
});

test('D1 source comments and generators use the 0.2.0 product name', async () => {
  const sources = [
    ...await walk(path.join(root, 'packages'), (file) => /\.(mjs|d\.ts|md|json|cpp)$/.test(file)),
    ...await walk(path.join(root, 'scripts'), (file) => file.endsWith('.mjs')),
  ];
  for (const file of sources) {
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
