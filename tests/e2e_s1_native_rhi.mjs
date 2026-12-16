import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callCasimirPipe } from '../../scripts/lib/casimir_pipe_client.mjs';

const SDK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE = path.resolve(SDK, '..');
const RELEASE = process.env.CASIMIR_TEST_RELEASE
  ? path.resolve(process.env.CASIMIR_TEST_RELEASE)
  : path.join(CORE, 'cef_workspace/chromium_git/chromium/src/out/Release_GN_x64');
const EXE = path.join(RELEASE, 'Casimir.exe');
const CAPTURES = path.join(CORE, 'captures');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ownedRoots = [RELEASE, path.join(CORE, 'engine/build'), path.join(CORE, 'host/build')];

function ownedProcesses() {
  const roots = ownedRoots.map((root) => root.toLowerCase().replaceAll("'", "''"));
  const command = [
    `$roots=@(${roots.map((root) => `'${root}'`).join(',')});`,
    'Get-CimInstance Win32_Process | Where-Object { $p=$_.ExecutablePath; $p -and ',
    '($roots | Where-Object { $p.StartsWith($_,[StringComparison]::OrdinalIgnoreCase) }) } |',
    'Select-Object -ExpandProperty ProcessId | ConvertTo-Json -Compress',
  ].join('');
  const result = spawnSync('pwsh', ['-NoProfile', '-Command', command], {
    encoding: 'utf8', windowsHide: true,
  });
  if (!result.stdout.trim()) return [];
  const parsed = JSON.parse(result.stdout);
  return Array.isArray(parsed) ? parsed.map(Number) : [Number(parsed)];
}

function stopOwned() {
  for (const pid of ownedProcesses()) {
    spawnSync('pwsh', ['-NoProfile', '-Command',
      `Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`],
    { windowsHide: true, stdio: 'ignore' });
  }
}

async function wall(check, timeout, label) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try { const value = await check(); if (value) return value; } catch (error) { last = error; }
    await sleep(100);
  }
  throw new Error(`${label} timed out${last ? `: ${last.message}` : ''}`);
}

function bmpStats(file) {
  const data = fs.readFileSync(file);
  assert.equal(data.subarray(0, 2).toString('ascii'), 'BM');
  const offset = data.readUInt32LE(10);
  const width = Math.abs(data.readInt32LE(18));
  const height = Math.abs(data.readInt32LE(22));
  const bits = data.readUInt16LE(28);
  const stride = Math.ceil(width * bits / 32) * 4;
  let nonBlack = 0, sum = 0, square = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = offset + y * stride + x * (bits / 8);
    const value = (data[p] + data[p + 1] + data[p + 2]) / 3;
    if (value > 8) nonBlack++;
    sum += value; square += value * value;
  }
  const count = width * height, mean = sum / count;
  return { width, height, bits, nonBlackRatio: nonBlack / count,
    mean, variance: square / count - mean * mean };
}

const page = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;width:100%;height:100%;overflow:hidden}canvas{display:block;width:100vw;height:100vh}
</style><canvas id="c"></canvas>
<script type="importmap">${JSON.stringify({ imports: {
  '@casimir-gpu/gpu': '/open_sdk/packages/gpu/index.mjs',
  '@casimir-gpu/gpu/binary-command-encoder': '/open_sdk/packages/gpu/binary-command-encoder.mjs',
  '@casimir-gpu/gpu/cbuffer-packer': '/open_sdk/packages/gpu/cbuffer-packer.mjs',
  '@casimir-gpu/jolt-physics': '/open_sdk/packages/jolt-physics/index.mjs',
} })}</script>
<script type="module">
const canvas=document.getElementById('c'),gl=canvas.getContext('webgl2',{antialias:false});
canvas.width=innerWidth;canvas.height=innerHeight;
(function paint(){if(gl){gl.clearColor(.1,.5,.8,1);gl.clear(gl.COLOR_BUFFER_BIT)}requestAnimationFrame(paint)})();
await import('/open_sdk/tests/e2e_s1_page.mjs');
const keepNativeComposite=()=>{
  window.__s1KeepAliveComposite?.();
  requestAnimationFrame(keepNativeComposite);
};
requestAnimationFrame(keepNativeComposite);
</script>`;

const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://local').pathname);
  if (pathname === '/') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    response.end(page); return;
  }
  if (pathname.startsWith('/open_sdk/')) {
    const file = path.resolve(CORE, pathname.slice(1));
    if (!file.startsWith(path.join(SDK, 'packages')) && !file.startsWith(path.join(SDK, 'tests'))) {
      response.writeHead(403); response.end(); return;
    }
    const content = fs.readFileSync(file);
    response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    response.end(content); return;
  }
  response.writeHead(404); response.end();
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const debugPort = 19391;
const result = {
  startedAt: new Date().toISOString(), url, debugPort,
  releaseFingerprint: fs.existsSync(EXE)
    ? crypto.createHash('sha256').update(fs.readFileSync(EXE)).digest('hex') : null,
};
let child;
let socket;
let launchLog = '';
try {
  assert.equal(ownedProcesses().length, 0, 'owned processes existed before Gate 3');
  child = spawn(EXE, [`--url=${url}`, `--remote-debugging-port=${debugPort}`,
    '--window-size=640,480', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding'], {
    cwd: CORE, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const appendLaunchLog = (chunk) => {
    launchLog = `${launchLog}${String(chunk)}`.slice(-65536);
  };
  child.stdout?.on('data', appendLaunchLog);
  child.stderr?.on('data', appendLaunchLog);
  child.once('exit', (code, signal) => {
    result.childExit = { code, signal };
    result.launchLog = launchLog;
  });
  await wall(async () => {
    const status = await callCasimirPipe({ method: 'status' }, 1500);
    return status?.brand === 'Casimir';
  }, 30000, 'Casimir startup');
  const target = await wall(async () => {
    const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    return list.find((entry) => entry.type === 'page' && String(entry.url).startsWith(url));
  }, 20000, 'test page target');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error))); else resolve(message.result);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const answer = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description ||
      answer.exceptionDetails.text);
    return answer.result.value;
  };
  const s1 = await wall(async () => {
    const state = await evaluate('window.__s1Result && !window.__s1Result.running ? window.__s1Result : null');
    return state;
  }, 90000, 'S1 GPU and physics end-to-end probes');
  assert.equal(s1.pass, true, JSON.stringify(s1));
  await sleep(500);
  const dump = await callCasimirPipe({ method: 'dump_frame' }, 15000);
  result.dumpResponse = dump;
  result.s1 = s1;
  assert.equal(dump.ok, true, JSON.stringify(dump));
  const bmpFile = `${String(dump.prefix).replaceAll('\\\\', '\\')}_out.bmp`;
  await wall(() => fs.existsSync(bmpFile) && fs.statSync(bmpFile).size > 54, 10000, 'numeric BMP dump');
  const status = await callCasimirPipe({ method: 'status' }, 5000);
  result.bmp = { file: bmpFile, ...bmpStats(bmpFile) };
  result.nativeGpu = status.nativeGpu;
  assert.equal(status.nativeGpu.lastError, '', 'native GPU error');
  assert.equal(s1.reflectionAndGraphics.error, '');
  assert.equal(s1.asyncTimeline.error, '');
  assert.equal(s1.physics.error.seq, 0);
  result.pass = true;
} catch (error) {
  result.pass = false;
  result.error = String(error?.stack || error);
  process.exitCode = 1;
} finally {
  result.launchLog = launchLog;
  result.childExit ||= child
    ? { code: child.exitCode, signal: child.signalCode }
    : null;
  if (socket?.readyState === WebSocket.OPEN) socket.close();
  await callCasimirPipe({ method: 'shutdown' }, 2500).catch(() => null);
  await wall(() => ownedProcesses().length === 0, 10000, 'graceful process cleanup').catch(() => {
    stopOwned();
  });
  await wall(() => ownedProcesses().length === 0, 10000, 'forced process cleanup').catch(() => {});
  await new Promise((resolve) => server.close(resolve));
  result.remainingOwnedProcesses = ownedProcesses().length;
  assert.equal(result.remainingOwnedProcesses, 0);
  result.completedAt = new Date().toISOString();
  fs.mkdirSync(CAPTURES, { recursive: true });
  const output = path.join(CAPTURES, 'TASK_OPENSDK_V2_S1_GATE3_RESULTS.json');
  fs.writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify({ pass: result.pass, error: result.error || null, output }, null, 2));
}
