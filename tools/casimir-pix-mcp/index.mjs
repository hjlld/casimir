#!/usr/bin/env node

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERVER_INFO, PROTOCOL_VERSION, TOOLS } from './src/constants.mjs';
import { discoverPixEnvironment } from './src/pix-process.mjs';
import { captureGpuEvents, captureTiming } from './src/pix-capture.mjs';
import { queryTimingPasses } from './src/sqlite-analyzer.mjs';
import { selfTest } from './src/selftest.mjs';


async function checkEnvironment(args) {
  const environment = await discoverPixEnvironment(args.installDir);
  if (environment.ok) {
    const sqlite = environment.selected.sqlite;
    if (!sqlite.available) {
      environment.humanActionRequired = true;
      environment.warning =
        'PIX is installed, but the 64-bit PixStorage SQLite export was not verified. pixtool.exe event-list export remains available.';
    }
  }
  return {
    isError: !environment.ok,
    content: [{ type: 'text', text: JSON.stringify(environment, null, 2) }],
  };
}

export async function executeTool(name, args = {}) {
  switch (name) {
    case 'pix_check_environment':
      return checkEnvironment(args);
    case 'pix_capture_timing':
      return captureTiming(args);
    case 'pix_query_timing_passes':
      return queryTimingPasses(args);
    case 'pix_capture_gpu_events':
      return captureGpuEvents(args);
    default:
      throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32601 });
  }
}

export async function handleJsonRpcMessage(message) {
  if (!message || message.jsonrpc !== '2.0' || !message.method) {
    return {
      jsonrpc: '2.0',
      id: message?.id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
    };
  }
  const isNotification = message.id === undefined;
  try {
    switch (message.method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id: message.id,
          result: {
            protocolVersion:
              message.params?.protocolVersion || PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: SERVER_INFO,
          },
        };
      case 'notifications/initialized':
      case 'initialized':
      case 'notifications/cancelled':
        return null;
      case 'ping':
        return { jsonrpc: '2.0', id: message.id, result: {} };
      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id: message.id,
          result: { tools: TOOLS },
        };
      case 'tools/call': {
        const result = await executeTool(
          message.params?.name,
          message.params?.arguments || {},
        );
        return { jsonrpc: '2.0', id: message.id, result };
      }
      default:
        if (isNotification) return null;
        return {
          jsonrpc: '2.0',
          id: message.id,
          error: {
            code: -32601,
            message: `Method not found: ${message.method}`,
          },
        };
    }
  } catch (error) {
    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id: message.id,
      error: {
        code: error.code || -32000,
        message: error.message || String(error),
      },
    };
  }
}

export function startStdioServer() {
  let input = '';
  let queue = Promise.resolve();
  process.stdin.setEncoding('utf8');
  const handleLine = async (line) => {
    let request;
    try {
      request = JSON.parse(line);
    } catch {
      process.stdout.write(`${JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      })}\n`);
      return;
    }
    const response = await handleJsonRpcMessage(request);
    if (response) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  };
  process.stdin.on('data', (chunk) => {
    input += chunk;
    let newline;
    while ((newline = input.indexOf('\n')) >= 0) {
      const line = input.slice(0, newline).trim();
      input = input.slice(newline + 1);
      if (!line) continue;
      queue = queue.then(() => handleLine(line)).catch((error) => {
        process.stderr.write(
          `[casimir-pix-mcp] ${error?.stack || error}\n`,
        );
      });
    }
  });
}

export { SERVER_INFO, PROTOCOL_VERSION, TOOLS } from './src/constants.mjs';
export { discoverPixEnvironment } from './src/pix-process.mjs';
export { runProcess } from './src/pix-process.mjs';
export { discoverHostPath } from './src/pix-process.mjs';
export { resolveOutputPath, resolveCaptureInputPath } from './src/env-detector.mjs';
export { computeMarkerDurationMetrics } from './src/sqlite-analyzer.mjs';
export { canonicalPassName, normalizeName, EXPECTED_PASSES } from './src/pass-contract.mjs';

const invokedDirectly = process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  if (process.argv.includes('--self-test')) await selfTest();
  else startStdioServer();
}
