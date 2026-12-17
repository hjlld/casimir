export interface McpContent { type: 'text'; text: string; }
export interface McpToolResult { content: McpContent[]; isError?: boolean; }
export interface McpTool { name: string; description: string; inputSchema: Record<string, unknown>; }
export interface McpOptions { port?: number; host?: string; targetMatch?: string; timeoutMs?: number; }
export interface ToolExecutionOptions { client?: CdpClient; cdp?: McpOptions; }

export declare class CdpClient {
  constructor(options?: McpOptions);
  connect(): Promise<this>;
  send(method: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
  evaluate<T = unknown>(expression: string, args?: unknown[]): Promise<T>;
  navigate(url: string): Promise<true>;
  close(): void;
}
export declare function getCdpClient(options?: McpOptions): CdpClient;
export declare function setCdpClient(client: CdpClient | null): void;
export declare const TOOLS: readonly McpTool[];
export declare const DIRECTOR_TOOL_NAMES: readonly string[];
export declare function analyzeFrame(input: { width: number; height: number; channels?: number; pixels: ArrayLike<number> }): Record<string, unknown>;
export declare function readBmpNumericBuffer(filePath: string): Record<string, unknown>;
export declare function callCasimirPipe(payload: Record<string, unknown>, timeoutMs?: number, pipePath?: string): Promise<Record<string, unknown>>;
export declare const DEFAULT_PIPE_PATH: string;
export declare function captureNumericFrame(client: CdpClient, args?: Record<string, unknown>, dependencies?: Record<string, unknown>): Promise<Record<string, unknown>>;
export declare function invokeDirectorTool(name: string, args?: Record<string, unknown>, client?: CdpClient): Promise<McpToolResult>;
export declare function directorToolNames(): string[];
export declare function normalizeDirectorToolName(name: string): string;
export declare function executeTool(name: string, args?: Record<string, unknown>, options?: ToolExecutionOptions): Promise<McpToolResult>;
export declare function handleJsonRpcMessage(message: Record<string, unknown>, options?: ToolExecutionOptions): Promise<Record<string, unknown> | null>;
export declare function startStdioServer(options?: ToolExecutionOptions): void;
export declare const SERVER_INFO: Readonly<{ name: string; version: string }>;
export declare const PROTOCOL_VERSION: string;
