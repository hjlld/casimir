#!/usr/bin/env node
// Casimir MCP Server CLI — supports both Stdio (default) and Streamable-HTTP (--http --port=3190)
import {
  closeMcpRuntime,
  startStdioServer,
  startHttpServer,
} from '../src/server.mjs';

const args = process.argv.slice(2);
const useHttp = args.includes('--http');
let port = 3190;
for (const a of args) {
  if (a.startsWith('--port=')) {
    port = parseInt(a.slice(7), 10) || 3190;
  }
}

if (useHttp) {
  startHttpServer(port).then(() => {
    process.stderr.write(`[casimir-mcp] Streamable-HTTP MCP listening on http://127.0.0.1:${port}/mcp\n`);
  });
  const shutdown = async () => {
    await closeMcpRuntime();
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
} else {
  startStdioServer();
}
