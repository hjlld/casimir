import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const root = path.resolve(import.meta.dirname, '..');
const tsc = path.join(root, 'node_modules/typescript/bin/tsc');
const packageDirectories = {
  gpu: 'gpu',
  'jolt-physics': 'jolt-physics',
  gamepad: 'gamepad',
  three: 'three',
  sdk: 'sdk',
  mcp: 'mcp-server',
};

const consumer = `
import * as gpu from '@casimir-gpu/gpu';
import { BinaryCommandEncoder } from '@casimir-gpu/gpu/binary-command-encoder';
import { CBufferPacker } from '@casimir-gpu/gpu/cbuffer-packer.mjs';
import * as physics from '@casimir-gpu/jolt-physics';
import * as gamepad from '@casimir-gpu/gamepad';
import * as three from '@casimir-gpu/three';
import {
  Fn, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, hlslFn, texture as tslTexture, uniform, uv,
} from '@casimir-gpu/three/tsl';
import { DXRShadowPass, type DXRShadowPassOptions } from '@casimir-gpu/three/addons/passes/DXRShadowPass';
import { DXRShadowPass as ExplicitShadowPass } from '@casimir-gpu/three/addons/passes/DXRShadowPass.mjs';
import { OfflineExporter } from '@casimir-gpu/three/addons/exporters/OfflineExporter.mjs';
import type { GraphicsSettings, Client } from '@casimir-gpu/sdk';
import type { McpTool, McpToolResult } from '@casimir-gpu/mcp';

type IsAny<T> = 0 extends (1 & T) ? true : false;
type IsUnknown<T> = unknown extends T ? true : false;
type Adapter = ReturnType<gpu.NativeGpuDevice['getAdapterInfo']>;
type Renderer = InstanceType<typeof three.NativeRenderer>;
type World = ReturnType<typeof physics.getPhysicsCapabilities>;
type GamepadCaps = ReturnType<typeof gamepad.getGamepadCapabilities>;

const adapterIsNotAny: IsAny<Adapter> = false;
const adapterIsNotUnknown: IsUnknown<Adapter> = false;
const rendererIsNotAny: IsAny<Renderer> = false;
const rendererIsNotUnknown: IsUnknown<Renderer> = false;
const worldIsNotAny: IsAny<World> = false;
const worldIsNotUnknown: IsUnknown<World> = false;
const gamepadIsNotAny: IsAny<GamepadCaps> = false;
const gamepadIsNotUnknown: IsUnknown<GamepadCaps> = false;
const nodeMaterial = new MeshStandardNodeMaterial();
nodeMaterial.colorNode = tslTexture(new three.DataTexture(new Uint8Array(4), 1, 1));
nodeMaterial.roughnessNode = uniform(0.5);
const physicalNodeMaterial = new MeshPhysicalNodeMaterial();
physicalNodeMaterial.colorNode = hlslFn('float3 wave( float2 p ) { return float3( p, 0.0 ); }')({ p: uv() });
void Fn; void nodeMaterial; void physicalNodeMaterial;
const settings: GraphicsSettings = {
  preset: 'high', upscaler: 'dlss', renderScale: 1, sharpness: 0.3,
  denoiser: 'auto', reflex: 'off', frameGen: 'off', ao: 'gtao',
  aoQuality: 'high', aoIntensity: 1, gi: 'off', giQuality: 'low',
  giIntensity: 1, reflections: 'ssr', reflQuality: 'medium',
  reflIntensity: 1, temporal: 'auto', tonemap: false, exposure: 1,
  contrast: 1, saturation: 1, highlightGuardLow: 0.6, highlightGuardHigh: 1.55,
  autoTune: false, pathTracing: false, dlssRr: 'off', dxrReflections: false,
  dxrShadows: false, restirGi: false, rtao: false, volumetric: false,
  extraBloom: false, superResolution: false, dlssRrEnabled: false,
};
const shadowOptions: DXRShadowPassOptions = { enabled: true, mode: 'rtpso' };
void BinaryCommandEncoder; void CBufferPacker; void DXRShadowPass;
void ExplicitShadowPass; void OfflineExporter; void shadowOptions;
declare const client: Client;
declare const tool: McpTool;
declare const result: McpToolResult;
void client; void tool; void result; void settings;
void adapterIsNotAny; void adapterIsNotUnknown; void rendererIsNotAny;
void rendererIsNotUnknown; void worldIsNotAny; void worldIsNotUnknown;
void gamepadIsNotAny; void gamepadIsNotUnknown;
`;

const threeAlias = `
import { Vector3 } from 'three';
const vector: Vector3 = new Vector3(1, 2, 3);
vector.multiplyScalar(2);
`;

async function createWorkspace() {
  const directory = await mkdtemp(path.join(tmpdir(), 'casimir-ide-'));
  const scope = path.join(directory, 'node_modules', '@casimir-gpu');
  await mkdir(scope, { recursive: true });
  for (const [name, folder] of Object.entries(packageDirectories)) {
    await symlink(path.join(root, 'packages', folder), path.join(scope, name), 'junction');
  }
  await symlink(path.join(root, 'packages/three'), path.join(directory, 'node_modules/three'), 'junction');
  await writeFile(path.join(directory, 'package.json'), '{"private":true,"type":"module"}\n');
  await writeFile(path.join(directory, 'consumer.ts'), consumer);
  await writeFile(path.join(directory, 'three-alias.ts'), threeAlias);
  return directory;
}

function config(module, moduleResolution) {
  return {
    compilerOptions: {
      strict: true,
      noEmit: true,
      target: 'ES2022',
      module,
      moduleResolution,
      baseUrl: '.',
      paths: { three: ['./node_modules/@casimir-gpu/three/index.d.ts'] },
      skipLibCheck: false,
      types: [],
    },
    include: ['consumer.ts', 'three-alias.ts'],
  };
}

async function compile(directory, name, module, moduleResolution) {
  const file = path.join(directory, `tsconfig.${name}.json`);
  await writeFile(file, `${JSON.stringify(config(module, moduleResolution), null, 2)}\n`);
  const result = spawnSync(process.execPath, [tsc, '--project', file, '--pretty', 'false'], { encoding: 'utf8' });
  assert.equal(result.status, 0, `${name} strict declaration compilation failed:\n${result.stdout}${result.stderr}`);
  return file;
}

test('IDE consumers resolve every public entry point with documented strict types', async (context) => {
  const directory = await createWorkspace();
  context.after(() => rm(directory, { recursive: true, force: true }));
  const bundler = await compile(directory, 'bundler', 'ESNext', 'Bundler');
  await compile(directory, 'nodenext', 'NodeNext', 'NodeNext');
  const parsed = ts.getParsedCommandLineOfConfigFile(bundler, {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(diagnostic) {
      throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
    },
  });
  assert.ok(parsed);
  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(path.join(directory, 'consumer.ts'));
  assert.ok(source);
  const expected = new Set([
    'NativeGpuDevice', 'BinaryCommandEncoder', 'CBufferPacker', 'JoltPhysics',
    'NativeRenderer', 'DXRShadowPassOptions', 'DXRShadowPass', 'OfflineExporter',
    'GraphicsSettings', 'Client', 'McpTool', 'McpToolResult',
  ]);
  const documented = new Map();
  function visit(node) {
    if (ts.isImportSpecifier(node) && expected.has(node.name.text)) {
      let symbol = checker.getSymbolAtLocation(node.name);
      if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
      documented.set(node.name.text, symbol ? ts.displayPartsToString(symbol.getDocumentationComment(checker)) : '');
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  for (const name of documented.keys()) {
    assert.ok(documented.get(name).trim().length >= 15, `${name} has no resolved hover documentation`);
  }
  assert.ok(expected.size <= documented.size + 3, 'consumer inspection missed imported symbols');
});
