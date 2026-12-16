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
const EXE = path.join(RELEASE, 'Casimir.exe'), CAPTURES = path.join(CORE, 'captures');
const ownedRoots = [RELEASE, path.join(CORE, 'engine/build'), path.join(CORE, 'host/build')];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function ownedProcesses() {
  const roots = ownedRoots.map((root) => root.toLowerCase().replaceAll("'", "''"));
  const script = `$roots=@(${roots.map((root) => `'${root}'`).join(',')}); Get-CimInstance Win32_Process | Where-Object { $p=$_.ExecutablePath; $p -and ($roots | Where-Object { $p.StartsWith($_,[StringComparison]::OrdinalIgnoreCase) }) } | Select-Object -ExpandProperty ProcessId | ConvertTo-Json -Compress`;
  const result = spawnSync('pwsh', ['-NoProfile', '-Command', script], { encoding: 'utf8', windowsHide: true });
  if (!result.stdout.trim()) return [];
  const value = JSON.parse(result.stdout); return (Array.isArray(value) ? value : [value]).map(Number);
}
function stopOwned() {
  for (const pid of ownedProcesses()) spawnSync('pwsh', ['-NoProfile', '-Command', `Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`], { windowsHide: true, stdio: 'ignore' });
}
async function wall(check, timeout, label) {
  const deadline = Date.now() + timeout; let last;
  while (Date.now() < deadline) { try { const value = await check(); if (value) return value; } catch (error) { last = error; } await sleep(100); }
  throw new Error(`${label} timed out${last ? `: ${last.message}` : ''}`);
}
function readBmp(file) {
  const data = fs.readFileSync(file); assert.equal(data.subarray(0, 2).toString('ascii'), 'BM');
  const offset = data.readUInt32LE(10), width = Math.abs(data.readInt32LE(18)), height = Math.abs(data.readInt32LE(22));
  const bits = data.readUInt16LE(28), bottomUp = data.readInt32LE(22) > 0;
  assert.ok(bits === 24 || bits === 32, `unsupported BMP depth ${bits}`);
  const bytes = bits / 8, stride = Math.ceil(width * bits / 32) * 4;
  const rgb = (x, y) => {
    y = Math.max(0, Math.min(height - 1, Math.floor(y))); x = Math.max(0, Math.min(width - 1, Math.floor(x)));
    const p = offset + (bottomUp ? height - 1 - y : y) * stride + x * bytes;
    return [data[p + 2], data[p + 1], data[p]];
  };
  const sums = [0, 0, 0], squares = [0, 0, 0]; let nonBlack = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const c = rgb(x, y); if (Math.max(...c) > 8) nonBlack++;
    for (let k = 0; k < 3; k++) { sums[k] += c[k]; squares[k] += c[k] * c[k]; }
  }
  const count = width * height, mean = sums.map((v) => v / count);
  const region = (x0, y0, x1, y1) => {
    const s = [0, 0, 0], q = [0, 0, 0]; let n = 0, peak = [0, 0, 0];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const c = rgb(x, y); n++; for (let k = 0; k < 3; k++) { s[k] += c[k]; q[k] += c[k] ** 2; peak[k] = Math.max(peak[k], c[k]); }
    }
    const average = s.map((v) => v / n);
    return { average, peak, std: q.map((v, k) => Math.sqrt(Math.max(0, v / n - average[k] ** 2))) };
  };
  return { width, height, bits, nonBlackRatio: nonBlack / count, meanRgb: mean,
    stdRgb: squares.map((v, k) => Math.sqrt(Math.max(0, v / count - mean[k] ** 2))),
    regions: { background: region(8, 8, 48, 48), custom: region(100, 110, 150, 155), standard: region(355, 240, 385, 265) } };
}

const imports = { '@casimir-gpu/gpu': '/open_sdk/packages/gpu/index.mjs',
  '@casimir-gpu/gpu/binary-command-encoder': '/open_sdk/packages/gpu/binary-command-encoder.mjs',
  '@casimir-gpu/gpu/cbuffer-packer': '/open_sdk/packages/gpu/cbuffer-packer.mjs',
  '@casimir-gpu/three': '/open_sdk/packages/three/index.mjs' };
const page = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden;background:#000}canvas{display:block}</style><canvas id="c" width="640" height="480"></canvas><script type="importmap">${JSON.stringify({ imports })}</script><script type="module">await import('/open_sdk/tests/e2e_s2_page.mjs');</script>`;
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://local').pathname);
  if (pathname === '/') { response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); response.end(page); return; }
  if (pathname.startsWith('/open_sdk/')) {
    const file = path.resolve(CORE, pathname.slice(1));
    if (!file.startsWith(path.join(SDK, 'packages')) && !file.startsWith(path.join(SDK, 'tests'))) { response.writeHead(403); response.end(); return; }
    response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }); response.end(fs.readFileSync(file)); return;
  }
  response.writeHead(404); response.end();
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`, debugPort = 19411;
const result = { startedAt: new Date().toISOString(), url, debugPort };
let child, socket;
try {
  assert.equal(ownedProcesses().length, 0, 'owned processes existed before Gate 3');
  child = spawn(EXE, [`--url=${url}`, `--remote-debugging-port=${debugPort}`, '--window-size=640,480',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], { cwd: CORE, windowsHide: true, stdio: 'ignore' });
  await wall(async () => (await callCasimirPipe({ method: 'status' }, 1500))?.brand === 'Casimir', 30000, 'Casimir startup');
  const target = await wall(async () => {
    const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    return list.find((entry) => entry.type === 'page' && entry.url.startsWith(url));
  }, 20000, 'S2 target');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let id = 0; const pending = new Map();
  socket.addEventListener('message', (event) => { const message = JSON.parse(String(event.data)); const item = pending.get(message.id); if (item) { pending.delete(message.id); message.error ? item.reject(new Error(JSON.stringify(message.error))) : item.resolve(message.result); } });
  const evaluate = (expression) => new Promise((resolve, reject) => {
    const requestId = ++id; pending.set(requestId, { resolve: (answer) => answer.exceptionDetails
      ? reject(new Error(answer.exceptionDetails.exception?.description || answer.exceptionDetails.text)) : resolve(answer.result.value), reject });
    socket.send(JSON.stringify({ id: requestId, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  });
  const state = await wall(() => evaluate('window.__s2Result && !window.__s2Result.running ? window.__s2Result : null'), 90000, 'S2 page');
  result.page = state; assert.equal(state.pass, true, JSON.stringify(state));
  await sleep(500);
  const dump = await callCasimirPipe({ method: 'dump_frame' }, 15000); result.dumpResponse = dump;
  assert.equal(dump.ok, true, JSON.stringify(dump));
  const file = `${String(dump.prefix).replaceAll('\\\\', '\\')}_out.bmp`;
  await wall(() => fs.existsSync(file) && fs.statSync(file).size > 54, 10000, 'S2 BMP'); result.bmp = { file, ...readBmp(file) };
  const { width, height, nonBlackRatio, stdRgb, regions } = result.bmp;
  assert.equal(width, 640); assert.equal(height, 480); assert.ok(nonBlackRatio > 0.25); assert.ok(stdRgb.every((v) => v > 8));
  assert.ok(regions.custom.average[1] > regions.custom.average[0] * 1.5, `custom region ${JSON.stringify(regions.custom)}`);
  assert.ok(regions.standard.average[0] > regions.background.average[0] + 25, `standard region ${JSON.stringify(regions.standard)}`);
  const status = await callCasimirPipe({ method: 'status' }, 5000); result.nativeGpu = status.nativeGpu;
  assert.equal(status.nativeGpu.lastError, ''); assert.equal(state.lastError.seq, 0); result.pass = true;
} catch (error) { result.pass = false; result.error = String(error?.stack || error); process.exitCode = 1; }
finally {
  if (socket?.readyState === WebSocket.OPEN) socket.close();
  await callCasimirPipe({ method: 'shutdown' }, 2500).catch(() => null);
  await wall(() => ownedProcesses().length === 0, 10000, 'process cleanup').catch(stopOwned);
  await new Promise((resolve) => server.close(resolve));
  result.remainingOwnedProcesses = ownedProcesses().length; assert.equal(result.remainingOwnedProcesses, 0);
  result.completedAt = new Date().toISOString(); fs.mkdirSync(CAPTURES, { recursive: true });
  const output = path.join(CAPTURES, 'TASK_OPENSDK_V2_S2_GATE3_RESULTS.json'); fs.writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify({ pass: result.pass, error: result.error || null, output }, null, 2));
}
