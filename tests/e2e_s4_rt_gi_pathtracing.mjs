import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callCasimirPipe } from '../../scripts/lib/casimir_pipe_client.mjs';

const SDK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE = path.resolve(SDK, '..');
const RELEASE = path.join(CORE,
  'cef_workspace/chromium_git/chromium/src/out/Release_GN_x64');
const EXE = path.join(RELEASE, 'Casimir.exe');
const ROOTS = [RELEASE, path.join(CORE, 'engine/build'), path.join(CORE, 'host/build')];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function owned() {
  const roots = ROOTS.map((root) => root.toLowerCase().replaceAll("'", "''"));
  const script = `$roots=@(${roots.map((root) => `'${root}'`).join(',')});` +
    `Get-CimInstance Win32_Process|Where-Object{$p=$_.ExecutablePath;$p -and ` +
    `($roots|Where-Object{$p.StartsWith($_,[StringComparison]::OrdinalIgnoreCase)})}|` +
    `Select-Object -ExpandProperty ProcessId|ConvertTo-Json -Compress`;
  const result = spawnSync('pwsh', ['-NoProfile', '-Command', script],
    { encoding: 'utf8', windowsHide: true });
  if (!result.stdout.trim()) return [];
  const value = JSON.parse(result.stdout);
  return (Array.isArray(value) ? value : [value]).map(Number);
}
function cleanup() {
  for (const pid of owned()) spawnSync('pwsh', ['-NoProfile', '-Command',
    `Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`],
  { windowsHide: true, stdio: 'ignore' });
}
async function waitFor(check, timeout, label) {
  const end = Date.now() + timeout; let last;
  while (Date.now() < end) {
    try { const value = await check(); if (value) return value; } catch (error) { last = error; }
    await sleep(100);
  }
  throw new Error(`${label} timed out${last ? `: ${last.message}` : ''}`);
}
const imports = {
  '@casimir-gpu/gpu': '/open_sdk/packages/gpu/index.mjs',
  '@casimir-gpu/gpu/binary-command-encoder':
    '/open_sdk/packages/gpu/binary-command-encoder.mjs',
  '@casimir-gpu/gpu/cbuffer-packer':
    '/open_sdk/packages/gpu/cbuffer-packer.mjs',
  '@casimir-gpu/three': '/open_sdk/packages/three/index.mjs',
  '@casimir-gpu/three/addons/passes/DXRShadowPass':
    '/open_sdk/packages/three/addons/passes/DXRShadowPass.mjs',
  '@casimir-gpu/three/addons/passes/DXRReflectionPass':
    '/open_sdk/packages/three/addons/passes/DXRReflectionPass.mjs',
  '@casimir-gpu/three/addons/passes/RTAOPass':
    '/open_sdk/packages/three/addons/passes/RTAOPass.mjs',
  '@casimir-gpu/three/addons/passes/ReSTIRDIPass':
    '/open_sdk/packages/three/addons/passes/ReSTIRDIPass.mjs',
  '@casimir-gpu/three/addons/passes/ReSTIRGIPass':
    '/open_sdk/packages/three/addons/passes/ReSTIRGIPass.mjs',
  '@casimir-gpu/three/addons/passes/ATrousDenoisePass':
    '/open_sdk/packages/three/addons/passes/ATrousDenoisePass.mjs',
  '@casimir-gpu/three/addons/passes/PathTracingPass':
    '/open_sdk/packages/three/addons/passes/PathTracingPass.mjs',
  '@casimir-gpu/three/addons/loaders/KTX2Loader':
    '/open_sdk/packages/three/addons/loaders/KTX2Loader.mjs',
};
const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden;background:#000}canvas{display:block}</style><canvas id="c" width="640" height="480"></canvas><script type="importmap">${JSON.stringify({ imports })}</script><script type="module">await import('/open_sdk/tests/e2e_s4_page.mjs');</script>`;
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://local').pathname);
  if (pathname === '/') {
    response.writeHead(200, { 'content-type': 'text/html' }); response.end(html); return;
  }
  if (pathname === '/tests/fixtures/stained_glass_grill_alpha.ktx2') {
    response.writeHead(200, { 'content-type': 'image/ktx2' });
    response.end(fs.readFileSync(path.join(SDK, 'tests/fixtures/stained_glass_grill_alpha.ktx2')));
    return;
  }
  if (pathname.startsWith('/open_sdk/')) {
    const file = path.resolve(CORE, pathname.slice(1));
    if (!file.startsWith(path.join(SDK, 'packages')) &&
        !file.startsWith(path.join(SDK, 'tests'))) {
      response.writeHead(403); response.end(); return;
    }
    if (file.endsWith('.ktx2')) {
      response.writeHead(200, { 'content-type': 'image/ktx2' });
      response.end(fs.readFileSync(file)); return;
    }
    if (file.endsWith('.mjs')) {
      response.writeHead(200, { 'content-type': 'text/javascript' });
      response.end(fs.readFileSync(file)); return;
    }
  }
  response.writeHead(404); response.end();
});
await new Promise((resolve) => server.listen(19940, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:19940/';
const port = 19481;
const result = { startedAt: new Date().toISOString(), url };
let child, socket;
try {
  assert.equal(owned().length, 0, 'owned process existed before S4 gate');
  child = spawn(EXE, ['--url=about:blank', `--remote-debugging-port=${port}`,
    '--window-size=640,480', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding'], { cwd: CORE, windowsHide: true, stdio: 'ignore' });
  await waitFor(async () => (await callCasimirPipe({ method: 'status' }, 1500))?.brand === 'Casimir',
    30000, 'Casimir startup');
  const nav = await callCasimirPipe({ method: 'navigate', url }, 15000);
  assert.equal(nav.ok, true, JSON.stringify(nav));
  const target = await waitFor(async () => {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    return list.find((entry) => entry.type === 'page' && entry.url.startsWith(url));
  }, 20000, 'S4 target');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let id = 0; const pending = new Map();
  const browserErrors = [];
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data)), item = pending.get(message.id);
    if (message.method === 'Runtime.exceptionThrown') {
      browserErrors.push(message.params?.exceptionDetails?.exception?.description ||
        message.params?.exceptionDetails?.text || 'exception');
    }
    if (message.method === 'Log.entryAdded' && message.params?.entry?.level === 'error') {
      browserErrors.push(message.params.entry.text);
    }
    if (!item) return; pending.delete(message.id);
    message.error ? item.reject(new Error(JSON.stringify(message.error))) : item.resolve(message.result);
  });
  socket.send(JSON.stringify({ id: ++id, method: 'Runtime.enable' }));
  socket.send(JSON.stringify({ id: ++id, method: 'Log.enable' }));
  socket.send(JSON.stringify({ id: ++id, method: 'Page.navigate',
    params: { url } }));
  const evaluate = (expression) => new Promise((resolve, reject) => {
    const requestId = ++id; pending.set(requestId, {
      resolve: (answer) => answer.exceptionDetails
        ? reject(new Error(answer.exceptionDetails.exception?.description || 'evaluate failed'))
        : resolve(answer.result.value), reject,
    });
    socket.send(JSON.stringify({ id: requestId, method: 'Runtime.evaluate',
      params: { expression, awaitPromise: true, returnByValue: true } }));
  });
  const page = await waitFor(async () => {
    const value = await evaluate('window.__s4Result && !window.__s4Result.running ? window.__s4Result : null');
    if (value?.running === false) return value;
    const error = await evaluate('window.__s4Error || null');
    result.stage = await evaluate('window.__s4Stage || null');
    result.browserErrors = browserErrors.slice();
    if (error) throw new Error(String(error));
    return null;
  }, 30000, 'S4 page');
  result.page = page;
  if (page.pass !== true) throw new Error(page.error || 'S4 page failed');
  const dump = await callCasimirPipe({ method: 'dump_frame', format: 'bmp' }, 10000);
  result.dump = dump;
  assert.equal(dump.ok, true, JSON.stringify(dump));
  const bmpFile = `${dump.prefix}_out.bmp`;
  const bmp = fs.readFileSync(bmpFile);
  assert.equal(bmp.subarray(0, 2).toString('ascii'), 'BM');
  const offset = bmp.readUInt32LE(10), width = bmp.readInt32LE(18),
    height = Math.abs(bmp.readInt32LE(22)), bits = bmp.readUInt16LE(28);
  let sum = 0, square = 0, nonblack = 0, pixels = 0;
  const stride = Math.ceil(width * bits / 32) * 4;
  for (let y = 0; y < height; y += 4) for (let x = 0; x < width; x += 4) {
    const at = offset + y * stride + x * bits / 8;
    const b = bmp[at], g = bmp[at + 1], r = bmp[at + 2];
    const value = (r + g + b) / 765; sum += value; square += value * value;
    if (r + g + b > 12) nonblack++; pixels++;
  }
  result.bmp = { file: bmpFile, width, height, bits,
    mean: sum / pixels, variance: square / pixels - (sum / pixels) ** 2,
    nonBlackRatio: nonblack / pixels };
  const status = await callCasimirPipe({ method: 'status' }, 5000);
  result.nativeGpu = status?.nativeGpu || null;
  assert.equal(page.pass, true, JSON.stringify(page));
  assert.equal(page.lastError?.seq, 0, JSON.stringify(page.lastError));
  assert.equal(result.bmp.width, 640); assert.equal(result.bmp.height, 480);
  assert.equal(result.bmp.bits, 24); assert.equal(result.bmp.nonBlackRatio > 0.05, true);
  assert.equal(result.nativeGpu?.errorSeq, 0);
  assert.equal(result.nativeGpu?.lastError, '');
  result.pass = true;
} catch (error) {
  result.pass = false; result.error = String(error?.stack || error);
} finally {
  try { socket?.close(); } catch {}
  try { child?.kill(); } catch {}
  cleanup();
  server.close();
  result.remainingOwnedProcesses = owned().length;
  if (result.remainingOwnedProcesses !== 0) result.pass = false;
  result.completedAt = new Date().toISOString();
  fs.mkdirSync(path.join(CORE, 'captures'), { recursive: true });
  fs.writeFileSync(path.join(CORE, 'captures/TASK_OPENSDK_V2_S4_5_RESULTS.json'),
    JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ pass: result.pass, error: result.error || null,
    output: path.join(CORE, 'captures/TASK_OPENSDK_V2_S4_5_RESULTS.json') }, null, 2));
  process.exitCode = result.pass ? 0 : 1;
}
