import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callCasimirPipe } from '../../scripts/lib/casimir_pipe_client.mjs';

const SDK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE = path.resolve(SDK, '..');
const RELEASE = path.join(CORE, 'cef_workspace/chromium_git/chromium/src/out/Release_GN_x64');
const EXE = path.join(RELEASE, 'cu_browser.exe');
const PORT = 19621;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const only = process.env.CASIMIR_SAMPLE_ONLY ? String(process.env.CASIMIR_SAMPLE_ONLY) : '';
const samples = fs.readdirSync(path.join(SDK, 'samples')).filter((name) => /^\d\d_.*\.html$/.test(name) && (!only || name.startsWith(only))).sort();

async function waitFor(check, timeout, label) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try { const value = await check(); if (value) return value; } catch (error) { last = error; }
    await sleep(100);
  }
  throw new Error(`${label} timed out${last ? `: ${last.message}` : ''}`);
}

function readBmp(file) {
  const data = fs.readFileSync(file);
  const offset = data.readUInt32LE(10), width = Math.abs(data.readInt32LE(18)), height = Math.abs(data.readInt32LE(22));
  const bits = data.readUInt16LE(28), bytes = bits / 8, stride = Math.ceil(width * bits / 32) * 4;
  let luminance = 0, maxLuminance = 0, nonBlack = 0, nanCount = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = offset + y * stride + x * bytes;
    const r = data[p + 2] / 255, g = data[p + 1] / 255, b = data[p] / 255;
    if (!Number.isFinite(r + g + b)) nanCount++;
    const value = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    luminance += value; maxLuminance = Math.max(maxLuminance, value); if (value > 0.01) nonBlack++;
  }
  return { width, height, meanLuminance: luminance / (width * height), maxLuminance,
    nonBlackRatio: nonBlack / (width * height), nanCount };
}

const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://local').pathname);
  const relative = pathname.startsWith('/open_sdk/') ? pathname.slice('/open_sdk'.length) : pathname;
  const file = path.resolve(SDK, `.${relative}`);
  if (!file.startsWith(SDK) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    response.writeHead(404); response.end(); return;
  }
  const ext = path.extname(file).toLowerCase();
  response.writeHead(200, { 'content-type': ext === '.html' ? 'text/html; charset=utf-8' :
    ext === '.mjs' ? 'text/javascript; charset=utf-8' : 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(4382, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let child; let socket; let serial = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++serial; pending.set(id, { resolve, reject });
  socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
  const answer = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text);
  return answer.result.value;
};
const results = { startedAt: new Date().toISOString(), samples: [], pass: false };
try {
  child = spawn(EXE, ['--url=about:blank', `--remote-debugging-port=${PORT}`,
    '--window-size=640,360', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  { cwd: CORE, windowsHide: true, stdio: 'ignore' });
  await waitFor(async () => (await callCasimirPipe({ method: 'status' }, 1500))?.brand === 'Casimir', 30000, 'browser start');
  const target = await waitFor(async () => {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    return list.find((entry) => entry.type === 'page');
  }, 20000, 'CDP target');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id != null) {
      const item = pending.get(message.id); pending.delete(message.id);
      if (item) message.error ? item.reject(new Error(message.error.message)) : item.resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    } else if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      if (!String(message.params.entry.url ?? '').endsWith('/favicon.ico')) {
        errors.push(`${message.params.entry.url ?? ''} ${message.params.entry.text}`);
      }
    }
  });
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  const videoMount = path.join(CORE, 'captures', 's5_video_mount');
  await callCasimirPipe({ method: 'mounts_remove', id: 'video-demo' }, 5000).catch(() => null);
  const added = await callCasimirPipe({
    method: 'mounts_add', id: 'video-demo', label: 'SDK video sample',
    format: 'captures', path: videoMount,
  }, 15000);
  const granted = await callCasimirPipe({ method: 'mounts_grant', id: 'video-demo', origin }, 15000);
  if (!added?.ok || !granted?.ok) throw new Error(`Unable to authorize video-demo mount: ${JSON.stringify({ added, granted })}`);
  for (const sample of samples) {
    errors.length = 0;
    await send('Page.navigate', { url: `${origin}/open_sdk/samples/${sample}` });
    const row = { sample };
    try {
      await waitFor(() => evaluate(`(() => {
        const s = globalThis.__sampleState;
        if (!s?.ready || s.framesExecuted < 8 || s.device?.getLastError?.().seq !== 0) return false;
        const graph = s.renderer.inspectRenderGraph();
        const executed = graph.passes.filter((pass) => pass.executed);
        return graph.frame >= 8 && executed.length > 0 &&
          executed.every((pass) => Number.isFinite(pass.gpuTimeMs) && pass.gpuTimeMs >= 0);
      })()`), Number(process.env.CASIMIR_SAMPLE_TIMEOUT_MS ?? 25000), sample);
      row.state = await evaluate(`(() => {
        const s = globalThis.__sampleState, r = s.renderer;
        return { framesExecuted: s.framesExecuted, errors: s.errors,
          graph: r.inspectRenderGraph(), adapter: s.device.getAdapterInfo(),
          lastError: s.device.getLastError(), bindless: s.bindless ?? null,
          vrs: s.vrs ? { ...s.vrs, texture: s.vrs.texture?.handle ?? null } : null };
      })()`);
      const dump = await callCasimirPipe({ method: 'dump_frame' }, 20000);
      if (!dump.ok) throw new Error(JSON.stringify(dump));
      const file = `${String(dump.prefix).replaceAll('\\\\', '\\')}_out.bmp`;
      await waitFor(() => fs.existsSync(file) && fs.statSync(file).size > 54, 10000, `${sample} dump`);
      row.frame = readBmp(file);
      const executed = row.state.graph?.passes?.filter((pass) => pass.executed) ?? [];
      const timingComplete = executed.length > 0 &&
        executed.every((pass) => Number.isFinite(pass.gpuTimeMs) && pass.gpuTimeMs >= 0);
      const bindlessOk = !sample.startsWith('01') ||
        (row.state.bindless?.dispatchesExecuted >= 4 &&
          row.state.bindless.descriptorIndices.every((value) => value > 0));
      const vrsOk = !sample.startsWith('09') || row.state.graph?.vrs?.enabled === true;
      const sampleSpecific = bindlessOk && vrsOk;
      row.pass = row.state.lastError.seq === 0 && row.frame.nanCount === 0 &&
        (row.frame.meanLuminance > 0.01 || row.frame.maxLuminance > 0.08) &&
        row.state.graph?.passes?.length >= 2 && timingComplete && sampleSpecific &&
        errors.length === 0 && row.state.errors.length === 0;
      row.consoleErrors = [...errors];
    } catch (error) {
      row.pass = false; row.error = String(error?.stack ?? error); row.consoleErrors = [...errors];
      row.debug = await evaluate(`(() => ({
        url: location.href,
        state: globalThis.__sampleState ? {
          ready: globalThis.__sampleState.ready,
          framesExecuted: globalThis.__sampleState.framesExecuted,
          errors: globalThis.__sampleState.errors,
          lastError: globalThis.__sampleState.device?.getLastError?.(),
        } : null,
      }))()`).catch((evaluationError) => ({ evaluationError: String(evaluationError) }));
    }
    results.samples.push(row);
    console.log(JSON.stringify({ sample, pass: row.pass, error: row.error ?? null,
      meanLuminance: row.frame?.meanLuminance ?? null }));
  }
  results.pass = results.samples.length === 12 && results.samples.every((row) => row.pass);
} catch (error) {
  results.error = String(error?.stack ?? error);
} finally {
  if (socket?.readyState === WebSocket.OPEN) socket.close();
  await callCasimirPipe({ method: 'shutdown' }, 3000).catch(() => null);
  try { child?.kill(); } catch {}
  await new Promise((resolve) => server.close(resolve));
  results.completedAt = new Date().toISOString();
  const output = path.join(CORE, 'captures', 'TASK_OPENSDK_V2_S6_SAMPLE_PROBE.json');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, `${JSON.stringify(results, null, 2)}\n`);
  console.log(JSON.stringify({ pass: results.pass, output }));
  process.exitCode = results.pass ? 0 : 1;
}
