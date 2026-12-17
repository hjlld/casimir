import assert from 'node:assert/strict';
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
const ownedRoots = [RELEASE, path.join(CORE, 'engine/build'), path.join(CORE, 'host/build')];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function ownedProcesses() {
  const roots = ownedRoots.map((root) => root.toLowerCase().replaceAll("'", "''"));
  const script = `$roots=@(${roots.map((root) => `'${root}'`).join(',')}); ` +
    `Get-CimInstance Win32_Process | Where-Object { $p=$_.ExecutablePath; $p -and ` +
    `($roots | Where-Object { $p.StartsWith($_,[StringComparison]::OrdinalIgnoreCase) }) } | ` +
    `Select-Object -ExpandProperty ProcessId | ConvertTo-Json -Compress`;
  const result = spawnSync('pwsh', ['-NoProfile', '-Command', script], { encoding: 'utf8', windowsHide: true });
  if (!result.stdout.trim()) return [];
  const parsed = JSON.parse(result.stdout);
  return (Array.isArray(parsed) ? parsed : [parsed]).map(Number);
}
function stopOwned() {
  for (const pid of ownedProcesses()) {
    spawnSync('pwsh', ['-NoProfile', '-Command', `Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`],
      { windowsHide: true, stdio: 'ignore' });
  }
}
async function wall(check, timeout, label) {
  const deadline = Date.now() + timeout; let last;
  while (Date.now() < deadline) {
    try { const value = await check(); if (value) return value; } catch (error) { last = error; }
    await sleep(100);
  }
  throw new Error(`${label} timed out${last ? `: ${last.message}` : ''}`);
}
function readBmp(file) {
  const data = fs.readFileSync(file);
  assert.equal(data.subarray(0, 2).toString('ascii'), 'BM');
  const offset = data.readUInt32LE(10), width = Math.abs(data.readInt32LE(18));
  const signedHeight = data.readInt32LE(22), height = Math.abs(signedHeight);
  const bits = data.readUInt16LE(28), bytes = bits / 8;
  const stride = Math.ceil(width * bits / 32) * 4;
  const pixel = (x, y) => {
    const row = signedHeight > 0 ? height - 1 - y : y;
    const position = offset + row * stride + x * bytes;
    return [data[position + 2], data[position + 1], data[position]];
  };
  const region = (x0, y0, x1, y1) => {
    const sum = [0, 0, 0], square = [0, 0, 0]; let count = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const color = pixel(x, y); count++;
      for (let channel = 0; channel < 3; channel++) {
        sum[channel] += color[channel]; square[channel] += color[channel] ** 2;
      }
    }
    const average = sum.map((value) => value / count);
    return {
      average, std: square.map((value, channel) => Math.sqrt(Math.max(0, value / count - average[channel] ** 2))),
      pixels: count,
    };
  };
  const regions = {
    gltf: region(135, 185, 230, 270),
    meshlet: region(330, 245, 390, 315),
    raytrace: region(480, 30, 605, 105),
    background: region(18, 18, 72, 72),
  };
  return { file, width, height, bits, regions };
}

const imports = {
  '@casimir-gpu/gpu': '/open_sdk/packages/gpu/index.mjs',
  '@casimir-gpu/gpu/binary-command-encoder': '/open_sdk/packages/gpu/binary-command-encoder.mjs',
  '@casimir-gpu/gpu/cbuffer-packer': '/open_sdk/packages/gpu/cbuffer-packer.mjs',
  '@casimir-gpu/three': '/open_sdk/packages/three/index.mjs',
  '@casimir-gpu/three/addons/loaders/DirectAssetLoader':
    '/open_sdk/packages/three/addons/loaders/DirectAssetLoader.mjs',
  '@casimir-gpu/three/addons/loaders/GLTFLoader':
    '/open_sdk/packages/three/addons/loaders/GLTFLoader.mjs',
  '@casimir-gpu/three/addons/loaders/KTX2Loader':
    '/open_sdk/packages/three/addons/loaders/KTX2Loader.mjs',
};
const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden;background:#000}canvas{display:block}</style><canvas id="c" width="640" height="480"></canvas><script type="importmap">${JSON.stringify({ imports })}</script><script type="module">await import('/open_sdk/tests/e2e_s3_page.mjs');</script>`;
const directBytes = Buffer.from(new Float32Array([
  -0.22,-0.11,0,1, 0.22,-0.11,0,1, 0,0.20,0,1,
]).buffer);
const gdeflateBytes = fs.readFileSync(path.join(SDK, 'tests/fixtures/S3_1_gdeflate_1mb.bin'));
const textureBytes = Buffer.alloc(256 * 256 * 4);
for (let pixel = 0; pixel < 256 * 256; pixel++) {
  textureBytes[pixel * 4] = 48; textureBytes[pixel * 4 + 1] = 208;
  textureBytes[pixel * 4 + 2] = 96; textureBytes[pixel * 4 + 3] = 255;
}
const mountDir = path.join(CORE, 'captures/s3_direct_mount');
fs.mkdirSync(mountDir, { recursive: true });
fs.writeFileSync(path.join(mountDir, 's3_direct.bin'), directBytes);
fs.writeFileSync(path.join(mountDir, 's3_gdeflate.bin'), gdeflateBytes);
fs.writeFileSync(path.join(mountDir, 's3_texture.rgba'), textureBytes);
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://local').pathname);
  if (pathname === '/') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); response.end(html); return;
  }
  if (pathname === '/fixtures/direct.bin') {
    response.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' });
    response.end(directBytes); return;
  }
  if (pathname === '/fixtures/stained_glass_grill_alpha.ktx2') {
    response.writeHead(200, { 'content-type': 'image/ktx2', 'cache-control': 'no-store' });
    response.end(fs.readFileSync(
      path.join(SDK, 'tests/fixtures/stained_glass_grill_alpha.ktx2'),
    )); return;
  }
  if (pathname.startsWith('/open_sdk/')) {
    const file = path.resolve(CORE, pathname.slice(1));
    if (!file.startsWith(path.join(SDK, 'packages')) && !file.startsWith(path.join(SDK, 'tests'))) {
      response.writeHead(403); response.end(); return;
    }
    response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    response.end(fs.readFileSync(file)); return;
  }
  response.writeHead(404); response.end();
});
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(19890, '127.0.0.1', resolve);
});
const url = 'http://127.0.0.1:19890/';
const debugPort = 19431;
const result = { startedAt: new Date().toISOString(), url, debugPort };
let child, socket;
try {
  assert.equal(ownedProcesses().length, 0, 'owned Casimir processes existed before S3 gate');
  child = spawn(EXE, ['--url=about:blank', `--remote-debugging-port=${debugPort}`, '--window-size=640,480',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  { cwd: CORE, windowsHide: true, stdio: 'ignore' });
  await wall(async () => (await callCasimirPipe({ method: 'status' }, 1500))?.brand === 'Casimir', 30000, 'Casimir startup');
  await callCasimirPipe({ method: 'mounts_remove', id: 's3-direct' }, 5000).catch(() => null);
  const mount = await callCasimirPipe({ method: 'mounts_add', id: 's3-direct',
    label: 'OpenSDK S3.1 DirectStorage', format: 'captures', path: mountDir }, 15000);
  assert.equal(mount.ok, true, JSON.stringify(mount));
  const grant = await callCasimirPipe({ method: 'mounts_grant', id: 's3-direct',
    origin: 'http://127.0.0.1:19890' }, 15000);
  assert.equal(grant.ok, true, JSON.stringify(grant));
  const navigation = await callCasimirPipe({ method: 'navigate', url }, 15000);
  assert.equal(navigation.ok, true, JSON.stringify(navigation));
  const target = await wall(async () => {
    const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    return list.find((entry) => entry.type === 'page' && entry.url.startsWith(url));
  }, 20000, 'S3 target');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let id = 0; const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data)), item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id);
    message.error ? item.reject(new Error(JSON.stringify(message.error))) : item.resolve(message.result);
  });
  const evaluate = (expression) => new Promise((resolve, reject) => {
    const requestId = ++id;
    pending.set(requestId, {
      resolve: (answer) => answer.exceptionDetails
        ? reject(new Error(answer.exceptionDetails.exception?.description || answer.exceptionDetails.text))
        : resolve(answer.result.value), reject,
    });
    socket.send(JSON.stringify({ id: requestId, method: 'Runtime.evaluate',
      params: { expression, awaitPromise: true, returnByValue: true } }));
  });
  const page = await wall(() => evaluate(
    'window.__s3Result && !window.__s3Result.running ? window.__s3Result : null',
  ), 90000, 'S3 page');
  result.page = page;
  assert.ok(page.meshlets.surviving > 0 && page.meshlets.surviving < page.meshlets.total);
  assert.equal(page.ktx2.state.ready, true);
  assert.ok(page.raycaster.every((hit) => hit.distance > 0));
  assert.equal(page.raycaster.filter((hit) => hit.objectType === 'MeshletMesh').length, 1);
  assert.equal(page.raycaster.filter((hit) => hit.objectName === 'NativePbrTile').length, 2);
  assert.ok(page.raycaster.some((hit) => Math.abs(hit.point[2] - 0.56) < 0.02));
  assert.ok(page.raycaster.filter((hit) => hit.objectName === 'NativePbrTile')
    .every((hit) => Math.abs(hit.point[2]) < 0.02));
  await sleep(500);
  const dump = await callCasimirPipe({ method: 'dump_frame' }, 15000);
  result.dumpResponse = dump; assert.equal(dump.ok, true, JSON.stringify(dump));
  const file = `${String(dump.prefix).replaceAll('\\\\', '\\')}_out.bmp`;
  await wall(() => fs.existsSync(file) && fs.statSync(file).size > 54, 10000, 'S3 BMP');
  result.bmp = readBmp(file);
  const regions = result.bmp.regions;
  assert.equal(result.bmp.width, 640); assert.equal(result.bmp.height, 480);
  const distance = (a, b) => Math.hypot(...a.map((value, channel) => value - b[channel]));
  for (const name of ['gltf', 'meshlet', 'raytrace']) {
    assert.ok(distance(regions[name].average, regions.background.average) > 12,
      `${name} is not distinct from background: ${JSON.stringify(regions)}`);
  }
  assert.ok(distance(regions.gltf.average, regions.meshlet.average) > 12, JSON.stringify(regions));
  assert.ok(distance(regions.meshlet.average, regions.raytrace.average) > 12, JSON.stringify(regions));
  assert.ok(distance(regions.gltf.average, regions.raytrace.average) > 12, JSON.stringify(regions));
  const status = await callCasimirPipe({ method: 'status' }, 5000);
  result.nativeGpu = status.nativeGpu;
  result.pass = page.pass === true && status.nativeGpu.errorSeq === 0 &&
    status.nativeGpu.lastError === '' && status.nativeGpu.recentErrors.length === 0 &&
    page.lastError.seq === 0;
  if (!result.pass) process.exitCode = 1;
} catch (error) {
  result.pass = false; result.error = String(error?.stack || error); process.exitCode = 1;
} finally {
  await callCasimirPipe({ method: 'mounts_remove', id: 's3-direct' }, 5000).catch(() => null);
  if (socket?.readyState === WebSocket.OPEN) socket.close();
  await callCasimirPipe({ method: 'shutdown' }, 2500).catch(() => null);
  await wall(() => ownedProcesses().length === 0, 10000, 'process cleanup').catch(stopOwned);
  await new Promise((resolve) => server.close(resolve));
  result.remainingOwnedProcesses = ownedProcesses().length;
  assert.equal(result.remainingOwnedProcesses, 0);
  result.completedAt = new Date().toISOString();
  fs.mkdirSync(CAPTURES, { recursive: true });
  const output = path.join(CAPTURES, 'TASK_OPENSDK_V2_S3_1_RESULTS.json');
  fs.writeFileSync(output, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify({ pass: result.pass, error: result.error || null, output }, null, 2));
}
