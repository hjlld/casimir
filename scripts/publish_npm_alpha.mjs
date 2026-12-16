#!/usr/bin/env node
// Validate, stage, package, and optionally publish all public Casimir packages.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const OPEN_SDK = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const PACKAGES = Object.freeze([
  { folder: 'gpu', name: '@casimir-gpu/gpu' },
  { folder: 'jolt-physics', name: '@casimir-gpu/jolt-physics' },
  { folder: 'sdk', name: '@casimir-gpu/sdk' },
  { folder: 'three', name: '@casimir-gpu/three' },
  { folder: 'mcp-server', name: '@casimir-gpu/mcp' },
]);
const VERSION = '0.1.0-alpha.3';
const WEBSITE = 'https://casimir.graphics';
const REPOSITORY_URL = 'git+https://github.com/hjlld/casimir.git';
const STAGE_ROOT = path.join(OPEN_SDK, '.npm-stage');
const PUBLISH_STATE_PATH = path.join(STAGE_ROOT, '.publish-state.json');
const CLI_ARGS = process.argv.slice(2);
const PUBLISH = CLI_ARGS.includes('--publish');
const INTERACTIVE_AUTH = CLI_ARGS.includes('--interactive-auth');
const OTP_ARG = CLI_ARGS.find((arg) => arg.startsWith('--otp='));
const OTP = OTP_ARG ? OTP_ARG.slice('--otp='.length) : '';
if (OTP && !/^\d{6,8}$/.test(OTP)) {
  throw new TypeError('--otp must contain 6 to 8 digits');
}
const NPM_CLI = path.join(
  path.dirname(process.execPath),
  'node_modules',
  'npm',
  'bin',
  'npm-cli.js',
);
const TSC_CLI = path.join(
  OPEN_SDK,
  'node_modules',
  'typescript',
  'bin',
  'tsc',
);
const CJK_PATTERN =
  /[\u3400-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/g;
const INTERNAL_TERMS = Object.freeze([
  ['phase_label', /\bPhase\s+[A-Z0-9]/g],
  ['wave_label', /\bWave\s+[1-4]\b/gi],
  ['three_hijack_runtime', /\bthree_hijack_runtime\b/gi],
  ['stage_label', /\bStage\s+[A-Z]\b/gi],
  ['gate_label', /\bGate\s+[A-D]\b/gi],
  ['c_milestone', /\bC-(?:1|2|3\.5|3|4)\b/gi],
  ['b3_milestone', /\bB3-[1-3]\b/gi],
  ['batch_label', /\bBatch\s+[1-3]\b/gi],
  ['anim_milestone', /\bAnim-[1-4]\b/gi],
  ['phys_milestone', /\bPhys-[1-3]\b/gi],
  ['rule_eight', /\bRule\s*8\b/gi],
  ['workspace_name', /\bcu_x\b/gi],
  ['internal_binary', /\bcu_gpu_tap\b/gi],
  [
    'internal_r' + 'pd',
    new RegExp(`\\b${String.fromCharCode(114, 112, 100)}\\b`, 'gi'),
  ],
  ['internal_milestone', /\binternal[- ]milestone\b/gi],
]);
const CROSS_PACKAGE_REPLACEMENTS = Object.freeze([
  [
    /(?:\.\.\/)+(?:gpu)\/index\.(?:mjs|js)/g,
    '@casimir-gpu/gpu',
  ],
  [
    /(?:\.\.\/)+(?:jolt-physics)\/index\.(?:mjs|js)/g,
    '@casimir-gpu/jolt-physics',
  ],
  [
    /(?:\.\.\/)+(?:sdk)\/index\.(?:mjs|js)/g,
    '@casimir-gpu/sdk',
  ],
]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function commandText(command, args) {
  return [command, ...args]
    .map((value) => /\s/.test(String(value))
      ? JSON.stringify(value)
      : String(value))
    .join(' ');
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || OPEN_SDK,
    encoding: 'utf8',
    windowsHide: true,
    timeout: options.timeout || 300000,
    env: options.env || process.env,
    maxBuffer: options.maxBuffer || 64 * 1024 * 1024,
  });
  if (options.allowFailure) return result;
  if (result.error || result.status !== 0) {
    throw new Error(
      `${commandText(command, args)} failed with exit ${result.status}\n` +
      `ERROR\n${result.error?.stack || result.error?.message || ''}\n` +
      `STDOUT\n${result.stdout || ''}\nSTDERR\n${result.stderr || ''}`,
    );
  }
  return result;
}

function npm(args, options = {}) {
  return run(process.execPath, [NPM_CLI, ...args], options);
}

function visitFiles(directory, visitor) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      visitFiles(absolute, visitor);
    } else {
      visitor(absolute);
    }
  }
}

function auditReadmes() {
  const results = [];
  for (const pkg of PACKAGES) {
    const readmePath = path.join(
      OPEN_SDK,
      'packages',
      pkg.folder,
      'README.md',
    );
    assert(fs.existsSync(readmePath), `Missing ${readmePath}`);
    const text = fs.readFileSync(readmePath, 'utf8');
    const cjkMatches = [...text.matchAll(CJK_PATTERN)];
    const termCounts = {};
    let internalMatches = 0;
    for (const [name, pattern] of INTERNAL_TERMS) {
      const count = [...text.matchAll(pattern)].length;
      if (count > 0) termCounts[name] = count;
      internalMatches += count;
    }
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    assert.equal(
      cjkMatches.length,
      0,
      `${pkg.name} README contains ${cjkMatches.length} CJK characters`,
    );
    assert.equal(
      internalMatches,
      0,
      `${pkg.name} README contains internal terms: ${
        JSON.stringify(termCounts)
      }`,
    );
    assert(
      text.includes(WEBSITE),
      `${pkg.name} README does not contain ${WEBSITE}`,
    );
    assert(
      words >= 180,
      `${pkg.name} README is too short (${words} words)`,
    );
    results.push({
      name: pkg.name,
      folder: pkg.folder,
      cjkMatches: cjkMatches.length,
      internalTermMatches: internalMatches,
      website: true,
      words,
    });
  }
  return results;
}

function auditPackageMetadata() {
  const results = [];
  for (const pkg of PACKAGES) {
    const packagePath = path.join(
      OPEN_SDK,
      'packages',
      pkg.folder,
      'package.json',
    );
    const metadata = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
    assert.equal(metadata.name, pkg.name, `${packagePath} name`);
    assert.equal(metadata.version, VERSION, `${pkg.name} version`);
    assert.equal(metadata.homepage, WEBSITE, `${pkg.name} homepage`);
    assert.equal(metadata.license, 'MIT OR Apache-2.0', `${pkg.name} license`);
    assert.equal(metadata.publishConfig?.access, 'public', `${pkg.name} publishConfig`);
    assert.equal(metadata.repository?.url, REPOSITORY_URL);
    assert(metadata.repository?.directory, `${pkg.name} repository.directory`);
    assert(Array.isArray(metadata.files), `${pkg.name} files whitelist`);
    assert(metadata.files.includes('README.md'), `${pkg.name} files README`);
    assert(!metadata.files.some((entry) => /test-types|tsconfig\.check/.test(entry)));
    results.push({
      name: pkg.name,
      version: metadata.version,
      homepage: metadata.homepage,
      files: metadata.files,
    });
  }

  const three = JSON.parse(fs.readFileSync(
    path.join(OPEN_SDK, 'packages', 'three', 'package.json'),
    'utf8',
  ));
  const mcp = JSON.parse(fs.readFileSync(
    path.join(OPEN_SDK, 'packages', 'mcp-server', 'package.json'),
    'utf8',
  ));
  assert.equal(mcp.bin?.['casimir-mcp'], 'bin/casimir-mcp.mjs');
  assert(
    fs.existsSync(path.join(
      OPEN_SDK,
      'packages',
      'mcp-server',
      mcp.bin['casimir-mcp'],
    )),
    'MCP bin target is missing',
  );
  for (const dependency of [
    '@casimir-gpu/gpu',
    '@casimir-gpu/jolt-physics',
    '@casimir-gpu/sdk',
  ]) {
    assert.equal(three.dependencies?.[dependency], VERSION);
  }
  return results;
}

function readPublishState() {
  try {
    return JSON.parse(fs.readFileSync(PUBLISH_STATE_PATH, 'utf8'));
  } catch {
    return {};
  }
}

function writePublishState(state) {
  fs.mkdirSync(STAGE_ROOT, { recursive: true });
  fs.writeFileSync(
    PUBLISH_STATE_PATH,
    `${JSON.stringify(state, null, 2)}\n`,
    'utf8',
  );
}

function setPublishState(pkg, status) {
  const state = readPublishState();
  state[pkg.name] = {
    version: VERSION,
    status,
    updatedAt: new Date().toISOString(),
  };
  writePublishState(state);
}

function prepareStage() {
  const publishState = readPublishState();
  if (fs.existsSync(STAGE_ROOT)) {
    fs.rmSync(STAGE_ROOT, { recursive: true, force: true });
  }
  fs.mkdirSync(STAGE_ROOT, { recursive: true });
  writePublishState(publishState);
  for (const pkg of PACKAGES) {
    const source = path.join(OPEN_SDK, 'packages', pkg.folder);
    const destination = path.join(STAGE_ROOT, pkg.folder);
    fs.cpSync(source, destination, {
      recursive: true,
      filter(sourcePath) {
        const base = path.basename(sourcePath);
        return ![
          'node_modules',
          'test-types.ts',
          'tsconfig.check.json',
        ].includes(base);
      },
    });
  }
}

function rewriteStagedImports() {
  const replacements = [];
  visitFiles(STAGE_ROOT, (filePath) => {
    if (!['.mjs', '.js', '.ts'].includes(path.extname(filePath))) return;
    const original = fs.readFileSync(filePath, 'utf8');
    let rewritten = original;
    for (const [pattern, replacement] of CROSS_PACKAGE_REPLACEMENTS) {
      rewritten = rewritten.replace(pattern, replacement);
    }
    if (rewritten !== original) {
      fs.writeFileSync(filePath, rewritten, 'utf8');
      replacements.push(path.relative(STAGE_ROOT, filePath).replaceAll('\\', '/'));
    }
  });
  const sourceThree = fs.readFileSync(
    path.join(STAGE_ROOT, 'three', 'index.d.ts'),
    'utf8',
  );
  assert(!/from\s+['"]\.\.\//.test(sourceThree), 'Staged three types still have relative imports');
  return replacements;
}

function auditPackedText(pkg, cwd, files) {
  const textExtensions = new Set([
    '.cjs',
    '.js',
    '.json',
    '.md',
    '.mjs',
    '.ts',
    '.txt',
  ]);
  const termCounts = {};
  let internalMatches = 0;
  for (const relativePath of files) {
    const absolutePath = path.join(cwd, relativePath);
    if (!textExtensions.has(path.extname(relativePath))) continue;
    assert(fs.existsSync(absolutePath), `Missing packed source ${absolutePath}`);
    const text = fs.readFileSync(absolutePath, 'utf8');
    for (const [name, pattern] of INTERNAL_TERMS) {
      const count = [...text.matchAll(pattern)].length;
      if (count === 0) continue;
      termCounts[name] = (termCounts[name] || 0) + count;
      internalMatches += count;
    }
  }
  assert.equal(
    internalMatches,
    0,
    `${pkg.name} tarball contains internal terms: ${
      JSON.stringify(termCounts)
    }`,
  );
  return internalMatches;
}

function packPackages(packRoot) {
  fs.mkdirSync(packRoot, { recursive: true });
  const packs = [];
  for (const pkg of PACKAGES) {
    const cwd = path.join(STAGE_ROOT, pkg.folder);
    const result = npm([
      'pack',
      '--json',
      '--pack-destination',
      packRoot,
    ], { cwd, timeout: 180000 });
    let parsed;
    try {
      parsed = JSON.parse(result.stdout);
    } catch (error) {
      throw new Error(
        `npm pack returned invalid JSON for ${pkg.name}: ${error.message}\n` +
        result.stdout,
      );
    }
    assert(Array.isArray(parsed) && parsed.length === 1);
    const packed = parsed[0];
    const tarPath = path.join(packRoot, packed.filename);
    assert(fs.existsSync(tarPath), `Missing tarball ${tarPath}`);
    const files = (packed.files || []).map((entry) => entry.path);
    assert(
      files.some((file) => /(?:^|\/)README\.md$/.test(file)),
      `${pkg.name} tarball is missing README.md`,
    );
    assert(
      !files.some((file) => /test-types\.ts|tsconfig\.check\.json/.test(file)),
      `${pkg.name} tarball contains development-only files`,
    );
    if (pkg.name === '@casimir-gpu/three') {
      for (const forbidden of [
        'three_hijack_runtime.mjs',
        'tier_a_capability_manifest.json',
      ]) {
        assert(
          !files.some((file) =>
            file === forbidden || file.endsWith(`/${forbidden}`)
          ),
          `${pkg.name} tarball contains ${forbidden}`,
        );
      }
    }
    const internalTermMatches = auditPackedText(pkg, cwd, files);
    packs.push({
      name: pkg.name,
      folder: pkg.folder,
      filename: packed.filename,
      path: tarPath,
      size: packed.size,
      unpackedSize: packed.unpackedSize,
      fileCount: files.length,
      files,
      internalTermMatches,
    });
  }
  return packs;
}

function writeSmokeProject(installRoot) {
  const smokeSource = `
import assert from 'node:assert/strict';
import * as gpu from '@casimir-gpu/gpu';
import * as physics from '@casimir-gpu/jolt-physics';
import * as three from '@casimir-gpu/three';

assert.equal(typeof gpu.requestCasimirGpuDevice, 'function');
assert.equal(typeof physics.requestCasimirPhysics, 'function');
assert.equal(typeof three.CasimirOfflineExporter, 'function');
assert.equal(typeof three.CasimirDirectorStage, 'function');
console.log('ESM_IMPORTS PASS');
`;
  const typeSource = `
import {
  CasimirD3D12Renderer,
  CasimirDirectorStage,
  CasimirOfflineExporter,
  type CasimirOfflineExportOptions,
} from '@casimir-gpu/three';
import { requestCasimirGpuDevice } from '@casimir-gpu/gpu';
import { requestCasimirPhysics } from '@casimir-gpu/jolt-physics';

const device = requestCasimirGpuDevice();
const physics = requestCasimirPhysics();
const renderer = new CasimirD3D12Renderer();
const stage = new CasimirDirectorStage({ renderer });
const options: CasimirOfflineExportOptions = {
  width: 1920,
  height: 1080,
  outputPath: 'casimir-asset://exports/typecheck.mp4',
  showProgressOverlay: true,
  pausePageRaf: true,
  overlayTitle: 'Type check',
};
const exporter = new CasimirOfflineExporter(
  renderer,
  stage.scene,
  stage.camera,
  options,
);
void device;
void physics;
void exporter.cancel();
`;
  fs.writeFileSync(
    path.join(installRoot, 'smoke.mjs'),
    smokeSource,
    'utf8',
  );
  fs.writeFileSync(
    path.join(installRoot, 'smoke.ts'),
    typeSource,
    'utf8',
  );
  const tsconfig = {
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      strict: true,
      noEmit: true,
      skipLibCheck: false,
      lib: ['ES2022', 'DOM'],
      types: [],
    },
    include: ['smoke.ts'],
  };
  fs.writeFileSync(
    path.join(installRoot, 'tsconfig.json'),
    `${JSON.stringify(tsconfig, null, 2)}\n`,
    'utf8',
  );
}

function verifyMcpCli(installRoot) {
  const cli = path.join(
    installRoot,
    'node_modules',
    '@casimir-gpu',
    'mcp',
    'bin',
    'casimir-mcp.mjs',
  );
  assert(fs.existsSync(cli), `Missing installed MCP CLI ${cli}`);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli], {
      cwd: installRoot,
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    const responses = new Map();
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`MCP CLI smoke timed out\nSTDOUT\n${stdout}\nSTDERR\n${stderr}`));
    }, 20000);
    const finishIfReady = () => {
      const initialize = responses.get(1);
      const tools = responses.get(2);
      if (!initialize || !tools) return;
      clearTimeout(timer);
      try {
        assert.equal(initialize.result?.serverInfo?.name, '@casimir-gpu/mcp');
        assert.equal(initialize.result?.serverInfo?.version, VERSION);
        assert.equal(tools.result?.tools?.length, 17);
        assert(tools.result.tools.some((tool) => tool.name === 'capture_preview'));
        child.stdin.end();
        resolve({
          serverName: initialize.result.serverInfo.name,
          version: initialize.result.serverInfo.version,
          tools: tools.result.tools.length,
        });
      } catch (error) {
        child.kill();
        reject(error);
      }
    };
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      let newline;
      while ((newline = stdout.indexOf('\n')) !== -1) {
        const line = stdout.slice(0, newline).trim();
        stdout = stdout.slice(newline + 1);
        if (!line) continue;
        const response = JSON.parse(line);
        responses.set(response.id, response);
        finishIfReady();
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (!responses.has(2)) {
        clearTimeout(timer);
        reject(new Error(
          `MCP CLI exited early with ${code}\nSTDOUT\n${stdout}\nSTDERR\n${stderr}`,
        ));
      }
    });
    child.stdin.write(`${JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'c3-5-smoke', version: '1.0.0' },
      },
    })}\n`);
    child.stdin.write(`${JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    })}\n`);
  });
}

async function installAndSmoke(packs) {
  const installRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), 'casimir-c3-5-install-'),
  );
  fs.writeFileSync(
    path.join(installRoot, 'package.json'),
    `${JSON.stringify({
      name: 'casimir-c3-5-isolated-smoke',
      private: true,
      type: 'module',
    }, null, 2)}\n`,
    'utf8',
  );
  npm([
    'install',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    '--legacy-peer-deps',
    ...packs.map((pack) => pack.path),
  ], { cwd: installRoot, timeout: 300000 });
  writeSmokeProject(installRoot);
  const esm = run(process.execPath, ['smoke.mjs'], {
    cwd: installRoot,
    timeout: 60000,
  });
  assert.match(esm.stdout, /ESM_IMPORTS PASS/);
  assert(fs.existsSync(TSC_CLI), `Missing TypeScript compiler ${TSC_CLI}`);
  const types = run(process.execPath, [TSC_CLI, '--noEmit', '-p', 'tsconfig.json'], {
    cwd: installRoot,
    timeout: 180000,
  });
  const mcp = await verifyMcpCli(installRoot);
  return {
    installRoot,
    esm: esm.stdout.trim(),
    types: `${types.stdout}${types.stderr}`.trim(),
    mcp,
  };
}

function npmAuthStatus() {
  const result = npm(['whoami'], {
    timeout: 30000,
    allowFailure: true,
  });
  const profile = result.status === 0
    ? npm(['profile', 'get', '--json'], {
      timeout: 30000,
      allowFailure: true,
    })
    : null;
  let tfaMode = 'unknown';
  if (profile?.status === 0) {
    try {
      tfaMode = JSON.parse(profile.stdout).tfa?.mode || 'unknown';
    } catch {}
  }
  return {
    ok: result.status === 0,
    user: result.status === 0 ? result.stdout.trim() : '',
    tfaMode,
    error: `${result.stdout || ''}\n${result.stderr || ''}`.trim(),
  };
}

function publishContinuation(flags = '') {
  const script = path.join(
    OPEN_SDK,
    'scripts',
    'publish_npm_alpha.mjs',
  );
  return `node ${script} --publish${flags ? ` ${flags}` : ''}`;
}

function publishOnePackage(pkg) {
  const cwd = path.join(STAGE_ROOT, pkg.folder);
  const args = [
    'publish',
    '--tag',
    'alpha',
    '--access',
    'public',
  ];
  if (INTERACTIVE_AUTH) {
    const result = spawnSync(process.execPath, [NPM_CLI, ...args], {
      cwd,
      stdio: 'inherit',
      timeout: 600000,
      env: {
        ...process.env,
        ...(OTP ? { NPM_CONFIG_OTP: OTP } : {}),
      },
      windowsHide: false,
    });
    return {
      status: result.status,
      stdout: '',
      stderr: '',
      output: '',
      interactive: true,
    };
  }
  const result = npm(args, {
    cwd,
    timeout: 300000,
    allowFailure: true,
    env: {
      ...process.env,
      ...(OTP ? { NPM_CONFIG_OTP: OTP } : {}),
    },
  });
  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    output: `${result.stdout || ''}\n${result.stderr || ''}`,
    interactive: false,
  };
}

function registryVersionState(pkg) {
  const result = npm([
    'view',
    `${pkg.name}@${VERSION}`,
    'version',
    '--json',
  ], {
    timeout: 60000,
    allowFailure: true,
  });
  if (result.status === 0) {
    try {
      if (JSON.parse(result.stdout.trim()) === VERSION) return 'published';
    } catch {}
  }
  const output = `${result.stdout || ''}\n${result.stderr || ''}`;
  if (/E404|404 Not Found/i.test(output)) {
    const saved = readPublishState()[pkg.name];
    if (saved?.version === VERSION && saved.status === 'submitted') {
      return 'pending';
    }
    return 'missing';
  }
  throw new Error(
    `Cannot query ${pkg.name}@${VERSION} before publishing\n${output}`,
  );
}

async function waitForRegistryVersion(pkg, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let lastOutput = '';
  while (Date.now() < deadline) {
    const result = npm([
      'view',
      `${pkg.name}@${VERSION}`,
      'version',
      '--json',
    ], {
      timeout: 60000,
      allowFailure: true,
    });
    lastOutput = `${result.stdout || ''}\n${result.stderr || ''}`;
    if (result.status === 0) {
      let version = null;
      try {
        version = JSON.parse(result.stdout.trim());
      } catch {}
      if (version === VERSION) return true;
    } else if (!/E404|404 Not Found/i.test(lastOutput)) {
      throw new Error(
        `Registry receipt query failed for ${pkg.name}@${VERSION}\n${
          lastOutput
        }`,
      );
    }
    await sleep(3000);
  }
  return false;
}

async function publishPackages(auth) {
  const packageStates = new Map(
    PACKAGES.map((pkg) => [pkg.name, registryVersionState(pkg)]),
  );
  for (const pkg of PACKAGES) {
    const state = packageStates.get(pkg.name);
    if (state === 'published') {
      console.log(`NPM_ALREADY_PUBLISHED ${pkg.name}@${VERSION}`);
    } else if (state === 'pending') {
      console.log(`NPM_REVIEW_PENDING ${pkg.name}@${VERSION}`);
    }
  }
  const missingPackages = PACKAGES.filter(
    (pkg) => packageStates.get(pkg.name) === 'missing',
  );
  if (missingPackages.length === 0) {
    const pending = PACKAGES.filter(
      (pkg) => packageStates.get(pkg.name) === 'pending',
    );
    console.log(
      `NPM_PUBLISH_STATUS published=${
        PACKAGES.length - pending.length
      } pending_review=${pending.length}`,
    );
    return true;
  }
  if (!auth.ok) {
    console.log('NPM_AUTH_REQUIRED action=login-and-2fa');
    console.log('NPM_LOGIN_COMMAND npm login');
    console.log(`NPM_CONTINUE_COMMAND ${publishContinuation('--interactive-auth')}`);
    return false;
  }
  if (auth.tfaMode === 'auth-and-writes' &&
      !INTERACTIVE_AUTH &&
      !OTP) {
    console.log(
      'NPM_AUTH_REQUIRED action=2fa-otp account-configured-auth-and-writes',
    );
    console.log(
      `NPM_INTERACTIVE_COMMAND ${publishContinuation('--interactive-auth')}`,
    );
    console.log(
      `NPM_OTP_COMMAND ${publishContinuation('--otp=<6-digit-code>')}`,
    );
    return false;
  }
  for (const pkg of missingPackages) {
    const result = publishOnePackage(pkg);
    if (result.status !== 0) {
      if (result.interactive) {
        console.log(
          `NPM_PUBLISH_AUTH_INCOMPLETE package=${pkg.name} exit=${result.status}`,
        );
        console.log(
          `NPM_RETRY_COMMAND ${publishContinuation('--interactive-auth')}`,
        );
        return false;
      }
      if (/(E401|E403|ENEEDAUTH|EOTP|one-time pass|otp|2fa|login|authenticate)/i.test(
        result.output,
      )) {
        console.log(
          `NPM_AUTH_REQUIRED action=publish-authentication package=${pkg.name}`,
        );
        console.log(
          `NPM_INTERACTIVE_COMMAND ${publishContinuation('--interactive-auth')}`,
        );
        console.log(
          `NPM_OTP_COMMAND ${publishContinuation('--otp=<6-digit-code>')}`,
        );
        return false;
      }
      throw new Error(
        `npm publish failed for ${pkg.name} with ${result.status}\n${
          result.output
        }`,
      );
    }
    setPublishState(pkg, 'submitted');
    const receiptVisible = await waitForRegistryVersion(pkg);
    if (receiptVisible) {
      setPublishState(pkg, 'published');
      console.log(`NPM_PUBLISHED ${pkg.name}@${VERSION}`);
    } else {
      console.log(
        `NPM_REVIEW_PENDING ${pkg.name}@${VERSION} accepted=true`,
      );
    }
  }
  let pendingCount = 0;
  for (const pkg of PACKAGES) {
    const state = registryVersionState(pkg);
    if (state === 'missing') {
      throw new Error(`Package ${pkg.name}@${VERSION} was not accepted`);
    }
    if (state === 'pending') pendingCount++;
    if (state === 'published') setPublishState(pkg, 'published');
  }
  console.log(
    `NPM_PUBLISH_STATUS published=${
      PACKAGES.length - pendingCount
    } pending_review=${pendingCount}`,
  );
  return true;
}

async function main() {
  assert(fs.existsSync(NPM_CLI), `Missing npm CLI ${NPM_CLI}`);
  const readmes = auditReadmes();
  const metadata = auditPackageMetadata();
  console.log(
    `C3_5_README_AUDIT PASS packages=${readmes.length} cjk=0 terms=0`,
  );
  console.log(`C3_5_METADATA_AUDIT PASS packages=${metadata.length}`);

  prepareStage();
  const rewritten = rewriteStagedImports();
  assert(rewritten.length >= 8, `Staged import rewrite count is too low: ${rewritten.length}`);
  const packRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), 'casimir-c3-5-pack-'),
  );
  const packs = packPackages(packRoot);
  const smoke = await installAndSmoke(packs);
  console.log(
    `C3_5_NPM_VERIFY PASS packages=${packs.length} ` +
    `readmes=${packs.filter((pack) =>
      pack.files.some((file) => /(?:^|\/)README\.md$/.test(file))
    ).length}`,
  );
  console.log(
    `C3_5_PACKAGE_LEAK_AUDIT PASS packages=${packs.length} terms=0`,
  );
  console.log(`C3_5_ESM_IMPORT PASS`);
  console.log(`C3_5_TYPES PASS`);
  console.log(
    `C3_5_MCP_SMOKE PASS tools=${smoke.mcp.tools} version=${smoke.mcp.version}`,
  );

  if (PUBLISH) {
    const auth = npmAuthStatus();
    const published = await publishPackages(auth);
    if (!published) process.exitCode = 2;
  } else {
    console.log('NPM_PUBLISH SKIPPED use=--publish');
  }
}

main().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
