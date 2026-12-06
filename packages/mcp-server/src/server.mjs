// @casimir-gpu/mcp — MCP 2024-11-05 Server (Stdio + Streamable-HTTP)
import fs from 'node:fs';
import http from 'node:http';
import { callCasimirPipe } from './pipe_client.mjs';
import { bmpBufferToPngBuffer } from './bmp_to_png.mjs';

const SERVER_INFO = {
  name: '@casimir-gpu/mcp',
  version: '1.0.0-alpha.1',
};

const PROTOCOL_VERSION = '2024-11-05';

const DEBUG_VIEW_MAP = {
  final: 0,
  depth: 1,
  normals: 2,
  ao: 3,
  gtao: 3,
  gi: 4,
  ssgi: 4,
  refl: 5,
  ssr: 5,
};

const TOOLS = [
  {
    name: 'casimir_open_scene',
    description: 'Open or navigate Casimir active viewport to a URL, local dev server, or casimir:// showcase (e.g. casimir://pathtrace/, casimir://demo/, http://localhost:5173).',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Target URL to open in Casimir.' },
        newTab: { type: 'boolean', description: 'Open in a new tab instead of navigating active tab.', default: false },
        mode: { type: 'string', enum: ['play', 'studio', 'render'], description: 'Optional workspace mode to switch into.' },
      },
      required: ['url'],
    },
  },
  {
    name: 'casimir_capture_frame',
    description: 'Capture the live GPU-rendered frame from Casimir (Final, Linear Depth, Normals, AO, GI, Reflections, or A/B Split) and return a base64 PNG image for visual inspection.',
    inputSchema: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          enum: ['final', 'depth', 'normals', 'ao', 'gi', 'refl', 'split'],
          default: 'final',
          description: 'Render buffer or A/B comparison view to capture.',
        },
        splitRatio: { type: 'number', minimum: 0.05, maximum: 0.95, default: 0.5 },
        waitMs: { type: 'integer', minimum: 0, maximum: 5000, default: 250, description: 'Settling delay in ms before capturing.' },
      },
    },
  },
  {
    name: 'casimir_get_diagnostics',
    description: 'Retrieve live Casimir GPU telemetry, frame timing (FPS, DXR us, Upscaler/FG us), AI Auto-Tuner classification, Video Capture state, active tabs, and recent page JS console logs.',
    inputSchema: {
      type: 'object',
      properties: {
        exportBundle: { type: 'boolean', default: false, description: 'Also export a persistent JSON diagnostic bundle to captures/.' },
      },
    },
  },
  {
    name: 'casimir_set_graphics',
    description: 'Configure Casimir native graphics pipeline in real time (L0 Passthrough, L1 True-Depth, L2 Hybrid DXR, Track 2 Path Tracing, DLSS-RR, FSR 3.1, AI Auto-Tune, intensities).',
    inputSchema: {
      type: 'object',
      properties: {
        enhanceLevel: { type: 'integer', minimum: 0, maximum: 3, description: '0=L0 Native, 1=L1 Depth, 2=L2 DXR, 3=Track 2 Path Tracing' },
        featureMask: { type: 'integer', description: 'Bitmask of CU_FEAT_* flags.' },
        preset: { type: 'string', enum: ['native', 'low', 'medium', 'high', 'custom'] },
        upscaler: { type: 'string', enum: ['off', 'fsr', 'dlss'] },
        frameGen: { type: 'string', enum: ['off', 'fsr31', 'dlssg'] },
        renderScale: { type: 'number', minimum: 0.5, maximum: 1.0 },
        sharpness: { type: 'number', minimum: 0.0, maximum: 1.0 },
        reflex: { type: 'string', enum: ['off', 'on', 'boost'] },
        ao: { type: 'string', enum: ['off', 'gtao', 'dxr'] },
        gi: { type: 'string', enum: ['off', 'ssgi', 'dxr'] },
        reflections: { type: 'string', enum: ['off', 'ssr', 'dxr'] },
        temporal: { type: 'string', enum: ['auto', 'off', 'on'] },
        tonemap: { type: 'boolean' },
        autoTune: { type: 'boolean' },
        pathTracing: { type: 'boolean' },
        dlssRr: { type: 'string', enum: ['off', 'dlaa', 'quality', 'balanced'] },
        debugView: { type: 'integer', minimum: 0, maximum: 5 },
        splitCompare: { type: 'integer', minimum: 0, maximum: 1 },
        splitRatio: { type: 'number', minimum: 0.0, maximum: 1.0 },
        aoIntensity: { type: 'number', minimum: 0.0, maximum: 3.0 },
        giIntensity: { type: 'number', minimum: 0.0, maximum: 3.0 },
        ssrIntensity: { type: 'number', minimum: 0.0, maximum: 3.0 },
        exposure: { type: 'number', minimum: 0.1, maximum: 4.0 },
      },
    },
  },
  {
    name: 'casimir_list_mounted_assets',
    description: 'List user-authorized local DirectStorage virtual mounts (opaque mountIds and casimir-asset:// URIs only — raw filesystem paths are never exposed).',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'casimir_render_video',
    description: 'Render the active 3D scene to a video file using Casimir Dual-Mode Code-to-Video (Deterministic Offline Virtual Clock or Live NVENC, hardware HEVC 10-bit / H.264 / AV1 / LGPL ProRes / PNG sequence).',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['offline', 'realtime'], default: 'offline' },
        codec: { type: 'string', enum: ['hevc10', 'h264', 'av1', 'prores', 'ffv1', 'png'], default: 'hevc10' },
        res: { type: 'string', default: '1280x720', description: 'Target output resolution WxH.' },
        fps: { type: 'integer', minimum: 1, maximum: 240, default: 30 },
        duration: { type: 'integer', minimum: 1, maximum: 600, default: 2 },
        spp: { type: 'integer', minimum: 1, maximum: 64, default: 4 },
        out: { type: 'string', default: 'C:\\cu_x\\captures\\casimir_mcp_render.mp4' },
        waitForCompletion: { type: 'boolean', default: true },
      },
    },
  },
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function executeTool(name, args = {}) {
  switch (name) {
    case 'casimir_open_scene': {
      if (args.mode) {
        await callCasimirPipe({ method: 'set_mode', mode: String(args.mode) });
      }
      const res = await callCasimirPipe({
        method: args.newTab ? 'open_tab' : 'navigate',
        url: String(args.url),
      });
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    case 'casimir_set_graphics': {
      const payload = Object.assign({ method: 'set_config' }, args);
      const res = await callCasimirPipe(payload);
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    case 'casimir_get_diagnostics': {
      const st = await callCasimirPipe({ method: 'status' });
      let bundle = null;
      if (args.exportBundle) {
        bundle = await callCasimirPipe({ method: 'diag_bundle' });
      }
      return {
        content: [{
          type: 'text',
          text: JSON.stringify(bundle ? { state: st, bundle } : st, null, 2),
        }],
      };
    }

    case 'casimir_capture_frame': {
      const view = String(args.view || 'final').toLowerCase();
      const prevState = await callCasimirPipe({ method: 'status' });
      const prevCfg = prevState?.config || {};
      let modifiedView = false;

      if (view === 'split') {
        await callCasimirPipe({
          method: 'set_config',
          debugView: 0,
          splitCompare: 1,
          splitRatio: typeof args.splitRatio === 'number' ? args.splitRatio : 0.5,
        });
        modifiedView = true;
      } else if (view in DEBUG_VIEW_MAP) {
        await callCasimirPipe({
          method: 'set_config',
          debugView: DEBUG_VIEW_MAP[view],
          splitCompare: 0,
        });
        modifiedView = true;
      }

      const waitMs = typeof args.waitMs === 'number' ? args.waitMs : 250;
      if (waitMs > 0) await sleep(waitMs);

      const dumpRes = await callCasimirPipe({ method: 'dump_frame' }, 10000);

      if (modifiedView && prevCfg) {
        await callCasimirPipe({
          method: 'set_config',
          debugView: prevCfg.debugView ?? 0,
          splitCompare: prevCfg.splitCompare ?? 0,
          splitRatio: prevCfg.splitRatio ?? 0.5,
        }).catch(() => {});
      }

      if (!dumpRes.ok || !dumpRes.prefix) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Frame capture failed: ${JSON.stringify(dumpRes)}` }],
        };
      }

      const outBmpPath = `${dumpRes.prefix}_out.bmp`;
      const origBmpPath = `${dumpRes.prefix}_orig.bmp`;
      const bmpPath = fs.existsSync(outBmpPath) ? outBmpPath : origBmpPath;
      if (!fs.existsSync(bmpPath)) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Dump succeeded but BMP file missing: ${bmpPath}` }],
        };
      }

      const pngBuf = bmpBufferToPngBuffer(fs.readFileSync(bmpPath));
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              ok: true,
              view,
              prefix: dumpRes.prefix,
              pngBytes: pngBuf.length,
            }),
          },
          {
            type: 'image',
            data: pngBuf.toString('base64'),
            mimeType: 'image/png',
          },
        ],
      };
    }

    case 'casimir_list_mounted_assets': {
      const res = await callCasimirPipe({ method: 'mounts_list' }).catch(() => ({
        ok: true,
        mounts: [],
        note: 'No authorized mounts registered yet; configure via casimir://mounts/',
      }));
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    }

    case 'casimir_render_video': {
      const startPayload = {
        method: args.mode === 'realtime' ? 'video_start' : 'video_render_offline',
        mode: args.mode || 'offline',
        codec: args.codec || 'hevc10',
        res: args.res || '1280x720',
        fps: args.fps || 30,
        duration: args.duration || 2,
        spp: args.spp || 4,
        out: args.out || 'C:\\cu_x\\captures\\casimir_mcp_render.mp4',
      };
      const started = await callCasimirPipe(startPayload);
      if (!started.ok) {
        return { isError: true, content: [{ type: 'text', text: JSON.stringify(started) }] };
      }

      if (args.waitForCompletion !== false) {
        const deadline = Date.now() + Math.max(15000, (startPayload.duration * 6000) + 15000);
        await sleep(300);
        let lastStatus = null;
        while (Date.now() < deadline) {
          lastStatus = await callCasimirPipe({ method: 'video_status' });
          if (!lastStatus.active && !lastStatus.coordinating) break;
          await sleep(250);
        }
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ ok: true, out: startPayload.out, status: lastStatus }, null, 2),
          }],
        };
      }

      return { content: [{ type: 'text', text: JSON.stringify(started, null, 2) }] };
    }

    default:
      throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32601 });
  }
}

export async function handleJsonRpcMessage(msg) {
  if (!msg || msg.jsonrpc !== '2.0' || !msg.method) {
    return {
      jsonrpc: '2.0',
      id: msg?.id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
    };
  }

  // Notifications have no id and expect no response
  const isNotification = (msg.id === undefined);

  try {
    switch (msg.method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            protocolVersion: PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: SERVER_INFO,
          },
        };
      case 'notifications/initialized':
      case 'initialized':
        return null;
      case 'ping':
        return { jsonrpc: '2.0', id: msg.id, result: {} };
      case 'tools/list':
        return { jsonrpc: '2.0', id: msg.id, result: { tools: TOOLS } };
      case 'tools/call': {
        const toolName = msg.params?.name;
        const toolArgs = msg.params?.arguments || {};
        const result = await executeTool(toolName, toolArgs);
        return { jsonrpc: '2.0', id: msg.id, result };
      }
      default:
        if (isNotification) return null;
        return {
          jsonrpc: '2.0',
          id: msg.id,
          error: { code: -32601, message: `Method not found: ${msg.method}` },
        };
    }
  } catch (err) {
    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id: msg.id,
      error: { code: err.code || -32000, message: err.message || String(err) },
    };
  }
}

export function startStdioServer() {
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', async (chunk) => {
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch (_) {
        continue;
      }
      const resp = await handleJsonRpcMessage(parsed);
      if (resp) {
        process.stdout.write(JSON.stringify(resp) + '\n');
      }
    }
  });
}

export function startHttpServer(port = 3190, host = '127.0.0.1') {
  const srv = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Mcp-Session-Id');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'GET' && (req.url === '/health' || req.url === '/mcp')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, server: SERVER_INFO, transport: 'streamable-http' }));
      return;
    }

    if (req.method === 'POST' && (req.url === '/mcp' || req.url === '/')) {
      let body = '';
      req.on('data', (c) => { body += c.toString('utf8'); });
      req.on('end', async () => {
        try {
          const parsed = JSON.parse(body);
          const resp = await handleJsonRpcMessage(parsed);
          if (!resp) {
            res.writeHead(202);
            res.end();
          } else {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(resp));
          }
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            jsonrpc: '2.0',
            id: null,
            error: { code: -32700, message: err.message },
          }));
        }
      });
      return;
    }

    res.writeHead(404);
    res.end('Not Found');
  });

  return new Promise((resolve) => {
    srv.listen(port, host, () => resolve(srv));
  });
}
