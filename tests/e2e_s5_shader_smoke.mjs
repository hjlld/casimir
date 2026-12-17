import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callCasimirPipe } from '../../scripts/lib/casimir_pipe_client.mjs';

const SDK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE = path.resolve(SDK, '..');
const RELEASE = path.join(CORE, 'cef_workspace/chromium_git/chromium/src/out/Release_GN_x64');
const EXE = path.join(RELEASE, 'Casimir.exe');
const roots = [RELEASE, path.join(CORE, 'engine/build'), path.join(CORE, 'host/build')];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function owned() {
  const values = roots.map((root) => root.toLowerCase().replaceAll("'", "''"));
  const script = `$r=@(${values.map((value) => `'${value}'`).join(',')});Get-CimInstance Win32_Process|Where-Object{$p=$_.ExecutablePath;$p -and($r|Where-Object{$p.StartsWith($_,[StringComparison]::OrdinalIgnoreCase)})}|Select -Expand ProcessId|ConvertTo-Json -Compress`;
  const out = spawnSync('pwsh', ['-NoProfile', '-Command', script], { encoding: 'utf8', windowsHide: true }).stdout.trim();
  if (!out) return []; const value = JSON.parse(out); return (Array.isArray(value) ? value : [value]).map(Number);
}
function stopOwned() {
  for (const pid of owned()) spawnSync('pwsh', ['-NoProfile', '-Command',
    `Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`], { windowsHide: true, stdio: 'ignore' });
}
const imports = { '@casimir-gpu/gpu': '/open_sdk/packages/gpu/index.mjs',
  '@casimir-gpu/gpu/binary-command-encoder': '/open_sdk/packages/gpu/binary-command-encoder.mjs',
  '@casimir-gpu/gpu/cbuffer-packer': '/open_sdk/packages/gpu/cbuffer-packer.mjs',
  '@casimir-gpu/jolt-physics': '/open_sdk/packages/jolt-physics/index.mjs',
  '@casimir-gpu/three': '/open_sdk/packages/three/index.mjs',
  '@casimir-gpu/three/addons/': '/open_sdk/packages/three/addons/' };
const pageModule = process.env.S5_PAGE || 'e2e_s5_shader_page.mjs';
const html = `<!doctype html><meta charset="utf-8"><canvas id="c" width="320" height="240"></canvas><script type="importmap">${JSON.stringify({ imports })}</script><script type="module">await import('/open_sdk/tests/${pageModule}')</script>`;
const server = http.createServer((request, response) => {
  const name = decodeURIComponent(new URL(request.url, 'http://local').pathname);
  if (name === '/') { response.writeHead(200, { 'content-type': 'text/html' }); response.end(html); return; }
  if (name.startsWith('/open_sdk/')) {
    let file = path.resolve(CORE, name.slice(1));
    if (!fs.existsSync(file) && fs.existsSync(`${file}.mjs`)) file = `${file}.mjs`;
    if (!file.startsWith(path.join(SDK, 'packages')) && !file.startsWith(path.join(SDK, 'tests'))) {
      response.writeHead(403); response.end(); return;
    }
    response.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' });
    response.end(fs.readFileSync(file)); return;
  }
  response.writeHead(404); response.end();
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}/`;
const url = process.env.S5_ONLY ? `${baseUrl}?only=${process.env.S5_ONLY}` :
  process.env.S5_QUERY ? `${baseUrl}?${process.env.S5_QUERY}` : baseUrl, port = 19451;
let socket, result = null;
try {
  stopOwned();
  spawn(EXE, [`--url=${url}`, `--remote-debugging-port=${port}`, '--window-size=320,240',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  { cwd: CORE, windowsHide: true, stdio: 'ignore' });
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline && !result) {
    try {
      const status = await callCasimirPipe({ method: 'status' }, 1500);
      if (status?.brand !== 'Casimir') { await sleep(150); continue; }
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const target = pages.find((entry) => entry.type === 'page' && entry.url.startsWith(url));
      if (!target) { await sleep(150); continue; }
      socket = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true });
        socket.addEventListener('error', reject, { once: true }); });
      const answer = await new Promise((resolve, reject) => {
        socket.addEventListener('message', (event) => { const msg = JSON.parse(String(event.data));
          if (msg.id === 1) resolve(msg.result?.result?.value); });
        socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: {
          expression: 'window.__s5Shader && !window.__s5Shader.running ? window.__s5Shader : null',
          awaitPromise: true, returnByValue: true } })); setTimeout(() => reject(new Error('evaluation timeout')), 5000);
      });
      if (answer) result = answer;
    } catch { await sleep(150); }
  }
  assert.ok(result, 'shader smoke timed out');
  console.log(JSON.stringify(result, null, 2));
  assert.equal(result.pass, true, result.error || JSON.stringify(result.lastError));
} finally {
  try { socket?.close(); } catch {}
  stopOwned();
  await new Promise((resolve) => server.close(resolve));
}
const remainingOwnedProcesses = owned().length;
assert.equal(remainingOwnedProcesses, 0);
