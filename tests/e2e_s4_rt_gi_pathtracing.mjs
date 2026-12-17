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
    'Get-CimInstance Win32_Process|Where-Object{$p=$_.ExecutablePath;$p -and ' +
    '($roots|Where-Object{$p.StartsWith($_,[StringComparison]::OrdinalIgnoreCase)})}|' +
    'Select-Object -ExpandProperty ProcessId|ConvertTo-Json -Compress';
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
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) { last = error; }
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
const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden;background:#000}canvas{display:block}</style><canvas id="c" width="640" height="480"></canvas><script type="importmap">${JSON.stringify({ imports })}</script><script type="module">await import('/open_sdk/tests/e2e_s4_page.mjs?v=${Date.now()}');</script>`;
const server = http.createServer((request, response) => {
  response.setHeader('cache-control', 'no-store');
  const pathname = decodeURIComponent(new URL(request.url, 'http://local').pathname);
  if (pathname === '/favicon.ico') {
    response.writeHead(204); response.end(); return;
  }
  if (pathname === '/') {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(html); return;
  }
  if (pathname === '/tests/fixtures/stained_glass_grill_alpha.ktx2') {
    response.writeHead(200, { 'content-type': 'image/ktx2' });
    response.end(fs.readFileSync(path.join(SDK,
      'tests/fixtures/stained_glass_grill_alpha.ktx2')));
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
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const port = 19481;
const result = { startedAt: new Date().toISOString(), url };
let child, socket;

function parseBmp(file, regions = {}) {
  const bmp = fs.readFileSync(file);
  assert.equal(bmp.subarray(0, 2).toString('ascii'), 'BM');
  const offset = bmp.readUInt32LE(10);
  const width = bmp.readInt32LE(18);
  const signedHeight = bmp.readInt32LE(22);
  const height = Math.abs(signedHeight);
  const bits = bmp.readUInt16LE(28);
  assert.equal(bits, 24);
  const stride = Math.ceil(width * bits / 32) * 4;
  const pixel = (x, top) => {
    const y = signedHeight > 0 ? height - 1 - top : top;
    const at = offset + y * stride + x * 3;
    return { b: bmp[at] / 255, g: bmp[at + 1] / 255, r: bmp[at + 2] / 255 };
  };
  const summarize = (box) => {
    const [left, top, boxWidth, boxHeight] = box;
    const sum = { r: 0, g: 0, b: 0 };
    let square = 0, count = 0;
    for (let y = top; y < top + boxHeight; y += 1)
      for (let x = left; x < left + boxWidth; x += 1) {
        const value = pixel(x, y);
        const lum = (value.r + value.g + value.b) / 3;
        sum.r += value.r; sum.g += value.g; sum.b += value.b;
        square += lum * lum; count++;
      }
    const mean = { r: sum.r / count, g: sum.g / count, b: sum.b / count };
    const lum = (mean.r + mean.g + mean.b) / 3;
    return { ...mean, luminance: lum,
      variance: Math.max(0, square / count - lum * lum) };
  };
  const globalSum = { r: 0, g: 0, b: 0 };
  let count = 0;
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
    const value = pixel(x, y);
    globalSum.r += value.r; globalSum.g += value.g; globalSum.b += value.b;
    count++;
  }
  const global = { r: globalSum.r / count, g: globalSum.g / count,
    b: globalSum.b / count };
  global.mean = (global.r + global.g + global.b) / 3;
  const rois = {};
  for (const [name, box] of Object.entries(regions)) rois[name] = summarize(box);
  return { file, width, height, bits, global, rois };
}

async function dump() {
  let value;
  for (let attempt = 0; attempt < 3; attempt++) {
    value = await callCasimirPipe({ method: 'dump_frame', format: 'bmp' }, 10000);
    if (value.ok) return parseBmp(`${value.prefix}_out.bmp`);
    await sleep(250);
  }
  throw new Error(`dump_frame failed: ${JSON.stringify(value)}`);
}

try {
  assert.equal(owned().length, 0, 'owned process existed before S4 gate');
  child = spawn(EXE, ['--url=about:blank', `--remote-debugging-port=${port}`,
    '--window-size=640,480', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding'],
  { cwd: CORE, windowsHide: true, stdio: 'ignore' });
  await waitFor(async () =>
    (await callCasimirPipe({ method: 'status' }, 1500))?.brand === 'Casimir',
  30000, 'Casimir startup');
  const nav = await callCasimirPipe({ method: 'navigate', url }, 15000);
  assert.equal(nav.ok, true, JSON.stringify(nav));
  const target = await waitFor(async () => {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    return list.find((entry) => entry.type === 'page' &&
      entry.url.startsWith(url));
  }, 20000, 'S4 target');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let id = 0;
  const pending = new Map(), browserErrors = [];
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    const item = pending.get(message.id);
    if (message.method === 'Runtime.exceptionThrown') {
      browserErrors.push(message.params?.exceptionDetails?.exception?.description ||
        message.params?.exceptionDetails?.text || 'exception');
    }
    if (message.method === 'Log.entryAdded' &&
        message.params?.entry?.level === 'error') {
      browserErrors.push(message.params.entry.text);
    }
    if (!item) return;
    pending.delete(message.id);
    message.error ? item.reject(new Error(JSON.stringify(message.error))) :
      item.resolve(message.result);
  });
  socket.send(JSON.stringify({ id: ++id, method: 'Runtime.enable' }));
  socket.send(JSON.stringify({ id: ++id, method: 'Log.enable' }));
  socket.send(JSON.stringify({ id: ++id, method: 'Network.enable' }));
  socket.send(JSON.stringify({ id: ++id, method: 'Network.setCacheDisabled',
    params: { cacheDisabled: true } }));
  socket.send(JSON.stringify({ id: ++id, method: 'Page.navigate',
    params: { url } }));
  const evaluate = (expression) => new Promise((resolve, reject) => {
    const requestId = ++id;
    pending.set(requestId, {
      resolve: (answer) => answer.exceptionDetails ?
        reject(new Error(answer.exceptionDetails.exception?.description ||
          'evaluate failed')) : resolve(answer.result.value),
      reject,
    });
    socket.send(JSON.stringify({ id: requestId, method: 'Runtime.evaluate',
      params: { expression, awaitPromise: true, returnByValue: true } }));
  });
  const waitStage = async (stage, timeout = 120000) => {
    const reached = await waitFor(async () => {
    const value = await evaluate(
      '({stage:window.__s4Stage||null,result:window.__s4Result||null})');
    result.stage = value.stage;
    if (value.result?.running === false) {
      return value;
    }
    return value.stage === stage ? value : null;
    }, timeout, stage);
    if (reached.result?.running === false && reached.result.pass !== true)
      throw new Error(`page failed at ${reached.stage}: ${reached.result.error}`);
    return reached;
  };
  await waitStage('atrous-bmp');
  const regions = await evaluate('window.__s4Regions');
  result.regions = regions;
  const atrousBmp = await dump();
  atrousBmp.rois = {};
  const parsedAtrous = parseBmp(atrousBmp.file, regions);
  result.bmp = { atrous: parsedAtrous };
  const atrousBmpOK = parsedAtrous.width === 640 &&
    parsedAtrous.height === 480 &&
    parsedAtrous.rois.redWall.r > parsedAtrous.rois.redWall.g + 25 / 255 &&
    parsedAtrous.rois.greenWall.g > parsedAtrous.rois.greenWall.r + 25 / 255 &&
    parsedAtrous.rois.bmpDirect.luminance >
      parsedAtrous.rois.bmpCaster.luminance + 15 / 255;
  await evaluate('window.__s4AllowPath = true');
  await waitStage('path-bmp');
  const pathFile = await dump();
  const pathBmp = parseBmp(pathFile.file, regions);
  result.bmp.path = pathBmp;
  const pathBmpOK = pathBmp.width === 640 && pathBmp.height === 480 &&
    pathBmp.rois.redWall.r > pathBmp.rois.redWall.g + 25 / 255 &&
    pathBmp.rois.greenWall.g > pathBmp.rois.greenWall.r + 25 / 255 &&
    pathBmp.global.mean > 0.05 && pathBmp.global.mean < 0.80;
  await evaluate('window.__s4AllowReset = true');
  const page = await waitFor(async () => {
    const value = await evaluate(
      'window.__s4Result && !window.__s4Result.running ? window.__s4Result : null');
    if (value) return value;
    const error = await evaluate('window.__s4Error || null');
    if (error) throw new Error(String(error));
    return null;
  }, 120000, 'S4 page');
  result.page = page;
  result.bmpChecks = { atrous: atrousBmpOK, path: pathBmpOK };
  result.browserErrors = browserErrors.slice();
  assert.equal(page.pass, true, JSON.stringify(page));
  assert.equal(atrousBmpOK, true, 'A-Trous BMP physical checks failed');
  assert.equal(pathBmpOK, true, 'Path Tracing BMP physical checks failed');
  assert.equal(browserErrors.length, 0, JSON.stringify(browserErrors));
  const status = await callCasimirPipe({ method: 'status' }, 5000);
  result.nativeGpu = status?.nativeGpu || null;
  assert.equal(result.nativeGpu?.errorSeq, 0);
  assert.equal(result.nativeGpu?.lastError, '');
  assert.equal(Array.isArray(result.nativeGpu?.recentErrors), true);
  assert.equal(result.nativeGpu.recentErrors.length, 0);
  result.pass = true;
} catch (error) {
  result.pass = false;
  result.error = String(error?.stack || error);
} finally {
  try { socket?.close(); } catch {}
  try { child?.kill(); } catch {}
  cleanup();
  server.close();
  result.remainingOwnedProcesses = owned().length;
  if (result.remainingOwnedProcesses !== 0) result.pass = false;
  result.completedAt = new Date().toISOString();
  fs.mkdirSync(path.join(CORE, 'captures'), { recursive: true });
  const output = path.join(CORE, 'captures/TASK_OPENSDK_V2_S4_6_RESULTS.json');
  fs.writeFileSync(output, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ pass: result.pass, error: result.error || null,
    output }, null, 2));
  process.exitCode = result.pass ? 0 : 1;
}
