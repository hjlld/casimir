import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { callCasimirPipe } from '../../../scripts/lib/casimir_pipe_client.mjs';
import { CdpClient } from '../../packages/mcp-server/src/cdp-client.mjs';
import { CORE, SDK, MOUNT_PATH, parseMp4, prepareMount } from './s6_1_gate_helpers.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(check, timeout, label) {
  const end = Date.now() + timeout; let last;
  while (Date.now() < end) {
    try { const value = await check(); if (value) return value; } catch (error) { last = error; }
    await sleep(100);
  }
  throw new Error(`${label} timed out${last ? `: ${last.message}` : ''}`);
}

function stdioSession(child) {
  let buffer = ''; let serial = 0; const pending = new Map();
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    for (let at; (at = buffer.indexOf('\n')) >= 0;) {
      const line = buffer.slice(0, at).trim(); buffer = buffer.slice(at + 1);
      if (!line) continue;
      let message; try { message = JSON.parse(line); } catch { continue; }
      const request = pending.get(message.id); if (!request) continue;
      pending.delete(message.id);
      message.error ? request.reject(new Error(message.error.message)) : request.resolve(message.result);
    }
  });
  return {
    request(method, params = {}) {
      const id = ++serial;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });
    },
    close() { for (const value of pending.values()) value.reject(new Error('MCP server closed')); pending.clear(); },
  };
}

function textResult(response) {
  if (response?.isError) throw new Error(response.content?.[0]?.text ?? 'MCP tool error');
  return JSON.parse(response?.content?.[0]?.text ?? 'null');
}

export async function runMcpGate() {
  fs.mkdirSync(MOUNT_PATH, { recursive: true });
  const debugPort = 19651;
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://local').pathname);
    const relative = pathname.startsWith('/open_sdk/') ? pathname.slice('/open_sdk'.length) : pathname;
    const file = path.resolve(SDK, `.${relative}`);
    if (!file.startsWith(SDK) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      response.writeHead(404); response.end(); return;
    }
    const extension = path.extname(file).toLowerCase();
    response.writeHead(200, {
      'content-type': extension === '.html' ? 'text/html; charset=utf-8' :
        extension === '.mjs' ? 'text/javascript; charset=utf-8' : 'application/octet-stream',
      'cache-control': 'no-store',
    });
    fs.createReadStream(file).pipe(response);
  });
  await new Promise((resolve) => server.listen(4391, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:4391';
  const exe = path.join(CORE,
    'cef_workspace/chromium_git/chromium/src/out/Release_GN_x64/cu_browser.exe');
  let browser; let mcp; let session; let direct;
  try {
    browser = spawn(exe, ['--url=about:blank', `--remote-debugging-port=${debugPort}`,
      '--window-size=640,360', '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding'], { cwd: CORE, windowsHide: true, stdio: 'ignore' });
    await waitFor(async () => (await callCasimirPipe({ method: 'status' }, 1500))?.brand === 'Casimir',
      30000, 'Gate B browser');
    await prepareMount(origin);
    mcp = spawn(process.execPath, ['packages/mcp-server/bin/casimir-mcp.mjs'], {
      cwd: SDK, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, CASIMIR_CDP_PORT: String(debugPort) },
    });
    session = stdioSession(mcp);
    await session.request('initialize', { protocolVersion: '2025-03-26', capabilities: {} });
    const listed = await session.request('tools/list');
    const names = listed.tools.map((tool) => tool.name);
    if (!names.includes('list_assets') || !names.includes('casimir_director_list_assets')) {
      throw new Error('MCP did not expose bare and prefixed Director aliases');
    }
    const call = async (name, args = {}) =>
      textResult(await session.request('tools/call', { name, arguments: args }));
    const scene = await call('casimir_open_scene', {
      url: `${origin}/open_sdk/tests/s6_1_mcp_director_page.html`,
    });
    await waitFor(() => call('get_telemetry').then((value) => value?.result?.entityCount === 0),
      30000, 'Director page initialization');
    await waitFor(async () => {
      const value = await call('casimir_get_diagnostics');
      const graph = value.inspectRenderGraph;
      return graph?.frame >= 4 &&
        graph.passes.every((pass) => pass.executed && Number.isFinite(pass.gpuTimeMs));
    }, 30000, 'Director first timed frame');
    const hero = await call('spawn_entity', {
      entity: { id: 'hero', asset: 'character', position: [0, -0.65, 0], color: 0x45bfd0 },
    });
    const prop = await call('spawn_entity', {
      entity: { id: 'crate', asset: 'cube', position: [0.75, 0.2, 0.1],
        scale: 0.42, color: 0xf08a3c },
    });
    const body = await call('attach_jolt_body', {
      entityId: 'crate', options: { motionType: 'dynamic', mass: 2 },
    });
    await call('set_anim_pose', {
      entityId: 'hero', options: { pose: 'wave', time: 0.25, amount: 0.85 },
    });
    await call('set_look_at', {
      entityId: 'hero', target: [0.4, 0.4, 2],
    });
    const audio = await call('add_audio_lipsync', {
      entityId: 'hero', uri: 'casimir-asset://s6-export/speech.wav',
      startSec: 0, volume: 0.8, loop: false,
    });
    const shot = await call('set_camera_shot', {
      options: { name: 'medium', subject: [0, -0.15, 0] },
    });
    const diagnostics = await call('casimir_get_diagnostics');
    const preview = await call('capture_preview');
    const frameResult = await call('casimir_capture_frame');
    const exported = await call('render_offscreen', {
      outputPath: 'casimir-asset://s6-export/director_mcp.mp4',
      codec: 'h264', width: 640, height: 360, fps: 24, frames: 8,
      warmupFrames: 2, bitrateMbps: 16,
    });
    const telemetry = await call('get_telemetry');
    direct = new CdpClient({ port: debugPort });
    const stateHash = await direct.evaluate(
      '() => globalThis.__casimirDirectorStage.computeStateHash()',
    );
    const outputFile = path.join(MOUNT_PATH, 'director_mcp.mp4');
    await waitFor(() => fs.existsSync(outputFile) && fs.statSync(outputFile).size > 1024,
      5000, 'Director MP4 publication');
    let mp4 = null; let mp4Error = null;
    try { mp4 = parseMp4(outputFile); }
    catch (error) { mp4Error = String(error?.message ?? error); }
    const graph = diagnostics.inspectRenderGraph;
    const exportStats = exported.result ?? exported;
    const audioResult = audio.result ?? audio;
    const pass = hero.ok && prop.ok && body.ok && audioResult.hasVisemeEnvelope === true &&
      graph.schemaVersion === '2.0.0' && graph.passes.length >= 3 &&
      graph.passes.some((entry) => Number.isFinite(entry.gpuTimeMs) && entry.gpuTimeMs >= 0) &&
      graph.descriptors.activeResourceCount > 0 && graph.lastError.seq === 0 &&
      preview.width === 640 && preview.height === 360 && preview.luminance > 0.02 &&
      preview.nanCount === 0 && /^sha256:/.test(preview.digest) &&
      frameResult.width === 640 && frameResult.nanCount === 0 &&
      exportStats.recordedFrames === 8 && exportStats.zeroCopyInput === true &&
      mp4?.hasFtyp && mp4?.hasMoov && mp4?.hasMdat && mp4.audioTracks >= 1 &&
      telemetry.result.entityCount >= 2 && telemetry.result.physics.native === true &&
      /^fnv1a32:/.test(stateHash);
    const source = fs.readFileSync(
      path.join(CORE, 'open_sdk/packages/mcp-server/src/tool-schemas.mjs'), 'utf8');
    return {
      pass, scene, hero, prop, body, audio, shot, diagnostics, preview, frameResult,
      exported: exportStats, telemetry, stateHash, mp4, mp4Error,
      toolAliases: names.filter((name) => name === 'list_assets' ||
        name === 'casimir_director_list_assets'),
      schemasBytes: source.length,
    };
  } finally {
    session?.close();
    try { mcp?.kill(); } catch {}
    try { direct?.close(); } catch {}
    await callCasimirPipe({ method: 'shutdown' }, 3000).catch(() => null);
    try { browser?.kill(); } catch {}
    await new Promise((resolve) => server.close(resolve));
    await waitFor(() => !fs.existsSync(path.join(MOUNT_PATH, 'director_mcp.mp4')),
      1, 'unused').catch(() => null);
  }
}
