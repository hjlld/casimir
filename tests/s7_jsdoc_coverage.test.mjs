import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import { isVendoredThreeFile } from './lib/vendor_paths.mjs';

const root = path.resolve(import.meta.dirname, '..');
const packageRoots = [
  'packages/gpu',
  'packages/jolt-physics',
  'packages/gamepad',
  'packages/three/src',
  'packages/three/addons',
  'packages/sdk',
  'packages/mcp-server',
];

async function filesBelow(relative, suffix = '.mjs') {
  const entries = await readdir(path.join(root, relative), { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const target = path.posix.join(relative, entry.name);
    return entry.isDirectory() ? filesBelow(target, suffix) : target.endsWith(suffix) ? [target] : [];
  }));
  return nested.flat();
}

function jsdocBefore(source, node) {
  const ranges = ts.getLeadingCommentRanges(source.text, node.getFullStart()) ?? [];
  const range = ranges.filter((item) => item.kind === ts.SyntaxKind.MultiLineCommentTrivia).at(-1);
  if (!range || !source.text.startsWith('/**', range.pos)) return '';
  return source.text.slice(range.pos + 3, range.end - 2);
}

function description(doc) {
  return doc.split(/\r?\n/)
    .map((line) => line.replace(/^\s*\*\s?/, '').trim())
    .find((line) => line && !line.startsWith('@')) ?? '';
}

function tagType(doc, tag) {
  const match = doc.match(new RegExp(`@${tag}\\s*\\{([^}]+)\\}`));
  return match?.[1]?.trim() ?? '';
}

function parameterNames(fn) {
  return fn.parameters.map((parameter) => {
    if (ts.isIdentifier(parameter.name)) return parameter.name.text;
    const objectPattern = parameter.name.kind === ts.SyntaxKind.ObjectBindingPattern;
    const property = objectPattern && (parameter.name.properties ?? []).find((item) => (
      ts.isPropertyAssignment(item) && ts.isIdentifier(item.name)
    ));
    return objectPattern && property
      ? property.name.text : null;
  }).filter(Boolean);
}

function documentedParameters(doc, names) {
  return names.every((name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`@param\\s*\\{[^}]+\\}\\s*(?:\\[[^\\]]*${escaped}[^\\]]*\\]|${escaped})(?:\\s|$)`).test(doc);
  });
}

function containsReturn(fn) {
  let found = false;
  const visit = (node) => {
    if (ts.isFunctionLike(node) && node !== fn) return;
    if (ts.isReturnStatement(node) && node.expression) found = true;
    if (!found) ts.forEachChild(node, visit);
  };
  if (fn.body) visit(fn.body);
  return found;
}

function auditFunction(doc, fn, name, kind, issues) {
  if (description(doc).length < 12) issues.push(`${name}: missing meaningful ${kind} JSDoc`);
  if (!documentedParameters(doc, parameterNames(fn))) {
    issues.push(`${name}: missing parameter type or name in @param tags`);
  }
  const modifiers = ts.getModifiers(fn) ?? [];
  const asyncCall = kind !== 'constructor' && (
    modifiers.some((item) => item.kind === ts.SyntaxKind.AsyncKeyword) || containsReturn(fn)
  );
  if (asyncCall && !tagType(doc, 'returns?')) {
    issues.push(`${name}: missing @returns {Type}`);
  }
}

function privateMember(node) {
  const modifiers = ts.getModifiers(node) ?? [];
  return modifiers.some((item) => (
    item.kind === ts.SyntaxKind.PrivateKeyword || item.kind === ts.SyntaxKind.ProtectedKeyword
  ));
}

function auditClass(source, node, issues) {
  const className = node.name?.text ?? '<anonymous>';
  const doc = jsdocBefore(source, node);
  if (description(doc).length < 12) issues.push(`${className}: missing meaningful class JSDoc`);
  for (const member of node.members) {
    if (privateMember(member)) continue;
    if (ts.isConstructorDeclaration(member)) {
      auditFunction(jsdocBefore(source, member), member, `${className}.constructor`, 'constructor', issues);
      continue;
    }
    if (ts.isMethodDeclaration(member) && member.name && ts.isIdentifier(member.name) &&
        !member.name.text.startsWith('_')) {
      const name = `${className}.${member.name.text}`;
      auditFunction(jsdocBefore(source, member), member, name, 'method', issues);
      continue;
    }
    if (ts.isGetAccessorDeclaration(member) && member.name &&
        ts.isIdentifier(member.name) && !member.name.text.startsWith('_')) {
      const name = `${className}.${member.name.text}`;
      const memberDoc = jsdocBefore(source, member);
      if (description(memberDoc).length < 12 || !tagType(memberDoc, 'type')) {
        issues.push(`${name}: missing accessor description or @type`);
      }
      continue;
    }
    if (ts.isSetAccessorDeclaration(member) && member.name &&
        ts.isIdentifier(member.name) && !member.name.text.startsWith('_')) {
      const name = `${className}.${member.name.text}`;
      auditFunction(jsdocBefore(source, member), member, name, 'setter', issues);
    }
  }
}

test('S7 source JSDoc covers public API with English, typed documentation', async () => {
  const files = (await Promise.all(packageRoots.map((item) => filesBelow(item)))).flat().sort();
  const publicSymbols = new Set();
  for (const file of (await Promise.all([...new Set([...packageRoots, 'packages/three'])].map((item) => filesBelow(item, '.d.ts')))).flat()) {
    const source = ts.createSourceFile(file, await readFile(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true);
    for (const statement of source.statements) {
      if (!statement.modifiers?.some((item) => item.kind === ts.SyntaxKind.ExportKeyword)) continue;
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name)) publicSymbols.add(declaration.name.text);
        }
      } else if (statement.name && ts.isIdentifier(statement.name)) {
        publicSymbols.add(statement.name.text);
      }
    }
  }
  const issues = [];
  let classCount = 0;
  let functionCount = 0;
  let constantCount = 0;
  const byFile = [];

  for (const file of files) {
    if (isVendoredThreeFile(path.join(root, file))) continue;
    const text = await readFile(path.join(root, file), 'utf8');
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const issueStart = issues.length;
    for (const statement of source.statements) {
      if ((ts.isClassDeclaration(statement) || ts.isFunctionDeclaration(statement)) &&
          statement.modifiers?.some((item) => item.kind === ts.SyntaxKind.ExportKeyword)) {
        if (!statement.name || !publicSymbols.has(statement.name.text)) continue;
        if (ts.isClassDeclaration(statement)) {
          classCount += 1;
          auditClass(source, statement, issues);
        } else if (statement.name) {
          functionCount += 1;
          auditFunction(jsdocBefore(source, statement), statement,
            `${file}:${statement.name.text}`, 'function', issues);
        }
      }
      if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) continue;
      if (ts.isVariableStatement(statement) &&
          statement.modifiers?.some((item) => item.kind === ts.SyntaxKind.ExportKeyword)) {
        for (const declaration of statement.declarationList.declarations) {
          if (!ts.isIdentifier(declaration.name) || !publicSymbols.has(declaration.name.text)) continue;
          if (declaration.initializer && (ts.isFunctionExpression(declaration.initializer) ||
              ts.isArrowFunction(declaration.initializer)) && ts.isIdentifier(declaration.name)) {
            functionCount += 1;
            auditFunction(jsdocBefore(source, statement), declaration.initializer,
              `${file}:${declaration.name.text}`, 'function', issues);
          } else {
            constantCount += 1;
            const name = declaration.name.getText(source);
            const doc = jsdocBefore(source, statement);
            if (description(doc).length < 12 || (!tagType(doc, 'type') && !tagType(doc, 'enum'))) {
              issues.push(`${file}:${name}: missing constant description or @type`);
            }
          }
        }
      }
    }
    if (issues.length > issueStart) byFile.push([file, issues.length - issueStart]);
  }

  assert.equal(classCount > 0, true, 'audit must discover public classes');
  assert.equal(functionCount > 0, true, 'audit must discover public functions');
  assert.equal(constantCount > 0, true, 'audit must discover exported constants');
  const detail = byFile.sort((a, b) => b[1] - a[1]).slice(0, 12)
    .map(([file, count]) => `${count} ${file}`).join('; ');
  assert.deepEqual(issues, [], `S7 JSDoc coverage has ${issues.length} issue(s): ${detail}\n${issues.slice(0, 30).join('\n')}`);
});

test('S7 JSDoc is English-only and free of forbidden public links', async () => {
  const files = (await Promise.all(packageRoots.map(filesBelow))).flat().sort();
  for (const file of files) {
    const text = await readFile(path.join(root, file), 'utf8');
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const visit = (node) => {
      if (node.pos >= 0) {
        for (const range of ts.getLeadingCommentRanges(text, node.getFullStart()) ?? []) {
          const comment = text.slice(range.pos, range.end);
          if (!comment.startsWith('/**')) continue;
          assert.equal(/[\u3400-\u9fff]/u.test(comment), false, `${file} contains CJK JSDoc`);
          assert.equal(/github\.com|windows-only/i.test(comment), false,
            `${file} contains forbidden JSDoc text`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
});

test('S7 JavaScript modules stay below 500 effective source lines', async () => {
  const roots = ['packages', 'tools', 'examples', 'scripts', 'tests'];
  const files = (await Promise.all(roots.map((relative) => filesBelow(relative)))).flat();
  const baselineExempt = new Set(['packages/three/src/math.mjs', 'packages/three/src/renderer/NativeRenderer.mjs']);
  const violations = [];
  for (const file of files) {
    if (isVendoredThreeFile(path.join(root, file))) continue;
    if (baselineExempt.has(file)) continue;
    const source = await readFile(path.join(root, file), 'utf8');
    const effective = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\r\n]*/g, '');
    const lines = effective.split(/\r?\n/).filter((line) => line.trim()).length;
    if (lines >= 500) violations.push(`${file}: ${lines} effective lines`);
  }
  assert.deepEqual(violations, []);
});
