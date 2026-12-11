import {
  PUBLIC_TOOLS,
  closeMcpRuntime,
  executeTool,
  handleJsonRpcMessage,
  startHttpServer,
  startStdioServer,
  type CasimirMcpContent,
  type CasimirMcpJsonRpcResponse,
  type CasimirMcpServerHandle,
  type CasimirMcpTool,
  type CasimirMcpToolResult,
} from './index.js';

const tools: readonly CasimirMcpTool[] = PUBLIC_TOOLS;
const names: string[] = tools.map((tool) => tool.name);
if (tools.some((tool) => tool.inputSchema.type !== 'object')) {
  throw new Error('MCP tool schemas must be object schemas');
}

const call: Promise<CasimirMcpToolResult> = executeTool('get_telemetry', {});
const response: Promise<CasimirMcpJsonRpcResponse | null> =
  handleJsonRpcMessage({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/list',
  });
const stdio: CasimirMcpServerHandle = startStdioServer();
const http: Promise<unknown> = startHttpServer(3190, '127.0.0.1');
const content: CasimirMcpContent = {
  type: 'text',
  text: '{"ok":true}',
};

void names;
void call;
void response;
void stdio;
void http;
void content;
void closeMcpRuntime();
