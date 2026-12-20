import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callCasimirPipe } from '../../../scripts/lib/casimir_pipe_client.mjs';

const SDK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CORE = path.resolve(SDK, '..');
const CAPTURES = path.join(CORE, 'captures');
const DUMP_DIRECTORY = process.env.CASIMIR_TEST_DUMP_DIR || CAPTURES;

process.env.CASIMIR_CAPTURES_DIR = DUMP_DIRECTORY;
const RELEASE = path.join(CORE,
  'cef_workspace/chromium_git/chromium/src/out/Release_GN_x64');
const EXE = path.join(RELEASE, 'Casimir.exe');
const ROOTS = [RELEASE, path.join(CORE, 'engine/build'), path.join(CORE, 'host/build')];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const imports = {
  '@casimir-gpu/gpu': '/open_sdk/packages/gpu/index.mjs',
  '@casimir-gpu/gpu/binary-command-encoder': '/open_sdk/packages/gpu/binary-command-encoder.mjs',
  '@casimir-gpu/gpu/cbuffer-packer': '/open_sdk/packages/gpu/cbuffer-packer.mjs',
  '@casimir-gpu/jolt-physics': '/open_sdk/packages/jolt-physics/index.mjs',
  '@casimir-gpu/three': '/open_sdk/packages/three/index.mjs',
  '@casimir-gpu/three/tsl': '/open_sdk/packages/three/tsl.mjs',
  '@casimir-gpu/three/addons/': '/open_sdk/packages/three/addons/',
};

function owned() {
  const roots = ROOTS.map((root) => root.toLowerCase().replaceAll("'", "''"));
  const script = `$roots=@(${roots.map((root) => `'${root}'`).join(',')});` +
    'Get-CimInstance Win32_Process|Where-Object{$p=$_.ExecutablePath;$p -and ' +
    '($roots|Where-Object{$p.StartsWith($_,[StringComparison]::OrdinalIgnoreCase)})}|' +
    'Select-Object -ExpandProperty ProcessId|ConvertTo-Json -Compress';
  const run = spawnSync('pwsh', ['-NoProfile', '-Command', script],
    { encoding: 'utf8', windowsHide: true });
  if (!run.stdout.trim()) return [];
  const value = JSON.parse(run.stdout);
  return (Array.isArray(value) ? value : [value]).map(Number);
}

function stopOwned() {
  for (const pid of owned()) spawnSync('pwsh', ['-NoProfile', '-Command',
    `Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`],
  { windowsHide: true, stdio: 'ignore' });
}

export function parseBmpSummary(file, boxes = {}) {
  const bmp = fs.readFileSync(file);
  assert.equal(bmp.subarray(0, 2).toString('ascii'), 'BM');
  const offset = bmp.readUInt32LE(10), width = bmp.readInt32LE(18);
  const signedHeight = bmp.readInt32LE(22), height = Math.abs(signedHeight);
  const bits = bmp.readUInt16LE(28);
  assert.equal(bits, 24);
  const stride = Math.ceil(width * bits / 32) * 4;
  const pixel = (x, top) => {
    const y = signedHeight > 0 ? height - 1 - top : top;
    const at = offset + y * stride + x * 3;
    return [bmp[at + 2] / 255, bmp[at + 1] / 255, bmp[at] / 255];
  };
  const summarize = ([left, top, boxWidth, boxHeight]) => {
    const sum = [0, 0, 0]; let count = 0, luminanceSquared = 0;
    for (let y = top; y < top + boxHeight; y++) {
      for (let x = left; x < left + boxWidth; x++) {
        const value = pixel(x, y);
        const luminance = value[0] * 0.2126 + value[1] * 0.7152 + value[2] * 0.0722;
        sum[0] += value[0]; sum[1] += value[1]; sum[2] += value[2];
        luminanceSquared += luminance * luminance; count++;
      }
    }
    const rgb = sum.map((value) => value / Math.max(1, count));
    const luminance = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    return { rgb, luminance,
      luminanceVariance: Math.max(0, luminanceSquared / Math.max(1, count) - luminance * luminance) };
  };
  const regions = {};
  for (const [name, box] of Object.entries(boxes)) regions[name] = summarize(box);
  return { width, height, bits, regions };
}

async function waitFor(check, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    try { const value = await check(); if (value) return value; } catch (error) { last = error; }
    await sleep(120);
  }
  throw new Error(`${label} timed out${last ? `: ${last.message}` : ''}`);
}

export async function runPage({ page, query = '', port = 19520,
  beforeNavigate = null, dump = false, boxes = {} }) {
  const server = http.createServer((request, response) => {
    const name = decodeURIComponent(new URL(request.url, 'http://local').pathname);
    if (name === '/') {
      response.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
      response.end(`<!doctype html><style>html,body{margin:0;background:#000;overflow:hidden}` +
        `canvas{display:block}</style><canvas id="c" width="640" height="640"></canvas>` +
        `<script type="importmap">${JSON.stringify({ imports })}</script>` +
        `<script type="module">await import('/open_sdk/tests/${page}')</script>`);
      return;
    }
    if (!name.startsWith('/open_sdk/')) { response.writeHead(404); response.end(); return; }
    let file = path.resolve(CORE, name.slice(1));
    if (!fs.existsSync(file) && fs.existsSync(`${file}.mjs`)) file = `${file}.mjs`;
    if (!file.startsWith(path.join(SDK, 'packages')) && !file.startsWith(path.join(SDK, 'tests'))) {
      response.writeHead(403); response.end(); return;
    }
    response.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' });
    response.end(fs.readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const url = `${origin}/${query ? `?${query}` : ''}`;
  let socket, child;
  try {
    assert.equal(owned().length, 0, 'owned Casimir process existed before scenario');
    const gpuSandboxArguments = process.env.CASIMIR_S5_DISABLE_GPU_SANDBOX === '1'
      ? ['--disable-gpu-sandbox'] : [];
    child = spawn(EXE, [`--url=about:blank`, `--remote-debugging-port=${port}`,
      '--window-size=640,480', '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--disable-features=CalculateNativeWinOcclusion', ...gpuSandboxArguments],
    { cwd: CORE, windowsHide: false, stdio: 'ignore' });
    await waitFor(async () => (await callCasimirPipe({ method: 'status' }, 1500))?.brand === 'Casimir',
      30000, 'Casimir startup');
    if (beforeNavigate) await beforeNavigate({ origin });
    const navigation = await callCasimirPipe({ method: 'navigate', url }, 15000);
    assert.equal(navigation.ok, true, JSON.stringify(navigation));
    const target = await waitFor(async () => {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      return list.find((entry) => entry.type === 'page' && entry.url.startsWith(origin));
    }, 20000, 'debug target');
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let evaluateId = 0;
    const pending = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      const item = pending.get(message.id);
      if (!item) return;
      pending.delete(message.id);
      message.error ? item.reject(new Error(JSON.stringify(message.error))) :
        item.resolve(message.result?.result?.value);
    });
    const evaluateExpression = (expression) => new Promise((resolve, reject) => {
      const id = ++evaluateId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: {
        expression,
        awaitPromise: true, returnByValue: true } }));
      setTimeout(() => {
        if (pending.delete(id)) reject(new Error('page evaluation timeout'));
      }, 5000);
    });
    const evaluate = () => evaluateExpression(
      'window.__s5Shader && !window.__s5Shader.running ? window.__s5Shader : null');
    const result = await waitFor(async () => {
      try { return await evaluate(); } catch { return null; }
    }, 90000, 'page result');
    assert.ok(result, 'page did not publish a result');
    let numeric = null;
    if (dump) {
      await evaluateExpression(
        'clearInterval(window.__s5DumpPresent); window.__s5DumpPresent = setInterval(() => window.__s5PresentOnce?.(), 16); true');
      try {
        const value = await callCasimirPipe({ method: 'dump_frame', format: 'bmp' }, 15000);
        if (!value.ok) {
          const present = await evaluateExpression(
            '({ count: window.__s5PresentCount || 0, error: window.__s5PresentError || null })');
          throw new Error(`dump_frame failed: ${JSON.stringify(value)}; present=${JSON.stringify(present)}`);
        }
        const file = `${value.prefix}_out.bmp`;
        numeric = { ...parseBmpSummary(file, boxes),
          pixelDigest: crypto.createHash('sha256').update(fs.readFileSync(file).subarray(54))
            .digest('hex') };
      } finally {
        await evaluateExpression('clearInterval(window.__s5DumpPresent); delete window.__s5DumpPresent; true');
      }
    }
    return { url, result, numeric };
  } finally {
    try { socket?.close(); } catch {}
    stopOwned();
    await new Promise((resolve) => server.close(resolve));
  }
}

export function assertNoOwnedProcesses() {
  const remainingOwnedProcesses = owned().length;
  assert.equal(remainingOwnedProcesses, 0);
  return remainingOwnedProcesses;
}
