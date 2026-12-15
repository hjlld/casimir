export interface CasimirMcpJsonSchema {
  type: 'object';
  properties: Record<string, unknown>;
  required?: readonly string[];
  additionalProperties: boolean;
  [key: string]: unknown;
}

export interface CasimirMcpTool {
  name: string;
  description: string;
  inputSchema: CasimirMcpJsonSchema;
}

export interface CasimirMcpTextContent {
  type: 'text';
  text: string;
}

export interface CasimirMcpImageContent {
  type: 'image';
  data: string;
  mimeType: 'image/png';
}

export type CasimirMcpContent =
  | CasimirMcpTextContent
  | CasimirMcpImageContent;

export interface CasimirMcpToolResult {
  content: CasimirMcpContent[];
  isError?: boolean;
}

export interface CasimirMcpInitializeResult {
  protocolVersion: string;
  capabilities: {
    tools: {
      listChanged: boolean;
    };
  };
  serverInfo: {
    name: string;
    version: string;
  };
  instructions?: string;
}

export interface CasimirMcpJsonRpcSuccess {
  jsonrpc: '2.0';
  id: string | number;
  result: unknown;
}

export interface CasimirMcpJsonRpcError {
  jsonrpc: '2.0';
  id: string | number | null;
  error: {
    code: number;
    message: string;
  };
}

export type CasimirMcpJsonRpcResponse =
  | CasimirMcpJsonRpcSuccess
  | CasimirMcpJsonRpcError;

export interface CasimirMcpServerHandle {
  shutdown(): Promise<void>;
}

export interface CasimirMcpHttpOptions {
  token?: string;
  logToken?: boolean;
}

export const PUBLIC_TOOLS: readonly CasimirMcpTool[];

export function executeTool(
  name: string,
  args?: Record<string, unknown>,
): Promise<CasimirMcpToolResult>;

export function handleJsonRpcMessage(
  message: unknown,
): Promise<CasimirMcpJsonRpcResponse | null>;

export function startStdioServer(): CasimirMcpServerHandle;

export function startHttpServer(
  port?: number,
  host?: string,
  options?: CasimirMcpHttpOptions,
): Promise<unknown>;

export function closeMcpRuntime(): Promise<void>;

export function isAllowedHttpHost(value: unknown): boolean;
export function loopbackCorsOrigin(value: unknown): string | null;
export function resolveHttpAccessToken(
  env?: Record<string, string | undefined>,
): string;
export function validateNavigationUrl(value: unknown): string;
