/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
/**
 * Defines the fields required to configure or inspect mcp content.
 */

export interface McpContent {
/**
 * Kind or type selected for this value.
 */

type: 'text';
/**
 * The text setting or value used by McpContent.
 */

text: string; }
/**
 * Defines the fields required to configure or inspect mcp tool result.
 */

export interface McpToolResult {
/**
 * The content setting or value used by McpToolResult.
 */

content: McpContent[];
/**
 * Controls whether McpToolResult uses error.
 */

isError?: boolean; }
/**
 * Defines the fields required to configure or inspect mcp tool.
 */

export interface McpTool {
/**
 * Name used to identify this object in diagnostics.
 */

name: string;
/**
 * The description setting or value used by McpTool.
 */

description: string;
/**
 * The input schema setting or value used by McpTool.
 */

inputSchema: Record<string, JsonValue>; }
/**
 * Defines the fields required to configure or inspect mcp options.
 */

export interface McpOptions {
/**
 * The port setting or value used by McpOptions.
 */

port?: number;
/**
 * The host setting or value used by McpOptions.
 */

host?: string;
/**
 * The target match setting or value used by McpOptions.
 */

targetMatch?: string;
/**
 * The timeout ms setting or value used by McpOptions.
 */

timeoutMs?: number; }
/**
 * Defines the fields required to configure or inspect tool execution options.
 */

export interface ToolExecutionOptions {
/**
 * The client setting or value used by ToolExecutionOptions.
 */

client?: CdpClient;
/**
 * The cdp setting or value used by ToolExecutionOptions.
 */

cdp?: McpOptions; }

/**
 * Chrome DevTools Protocol client for browser automation and page evaluation.
 */

export declare class CdpClient {
  /**
   * Creates a CdpClient using the supplied configuration.
   * @param {McpOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: McpOptions);
  /**
   * Performs connect for this CdpClient.
   * @returns {Promise<this>} Returns the result produced by the operation.
   */
  connect(): Promise<this>;
  /**
   * Performs send for this CdpClient.
   * @param {string} method - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} params - Input value consumed by this operation.
   * @returns {Promise<Record<string, JsonValue>>} Returns the result produced by the operation.
   */
  send(method: string, params?: Record<string, JsonValue>): Promise<Record<string, JsonValue>>;
  /**
   * Performs evaluate for this CdpClient.
   * @param {string} expression - Input value consumed by this operation.
   * @param {JsonValue[]} args - Input value consumed by this operation.
   * @returns {Promise<T>} Returns the result produced by the operation.
   */
  evaluate<T = JsonValue>(expression: string, args?: JsonValue[]): Promise<T>;
  /**
   * Performs navigate for this CdpClient.
   * @param {string} url - Input value consumed by this operation.
   * @returns {Promise<true>} Returns the result produced by the operation.
   */
  navigate(url: string): Promise<true>;
  /**
   * Performs close for this CdpClient.
   * @returns {void} Completes without returning a value.
   */
  close(): void;
}
/**
 * Returns the shared client, replacing it when options are supplied.
 */

export declare function getCdpClient(options?: McpOptions): CdpClient;
/**
 * Replaces the shared client.
 */

export declare function setCdpClient(client: CdpClient | null): void;
/**
 * Constants or factory values exported as TOOLS.
 */

export declare const TOOLS: readonly McpTool[];
/**
 * Constants or factory values exported as DIRECTOR_TOOL_NAMES.
 */

export declare const DIRECTOR_TOOL_NAMES: readonly string[];
/**
 * Computes numeric luminance, channel means, non-black coverage, and a digest for pixel data.
 */

export declare function analyzeFrame(input: { width: number; height: number; channels?: number; pixels: ArrayLike<number> }): Record<string, JsonValue>;
/**
 * Reads an uncompressed 24-bit or 32-bit BMP and computes frame metrics.
 */

export declare function readBmpNumericBuffer(filePath: string): Record<string, JsonValue>;
/**
 * Sends one JSON request to the Casimir control pipe.
 */

export declare function callCasimirPipe(payload: Record<string, JsonValue>, timeoutMs?: number, pipePath?: string): Promise<Record<string, JsonValue>>;
/**
 * Constants or factory values exported as DEFAULT_PIPE_PATH.
 */

export declare const DEFAULT_PIPE_PATH: string;
/**
 * Captures frame bytes through the page hook or native control pipe.
 */

export declare function captureNumericFrame(client: CdpClient, args?: Record<string, JsonValue>, dependencies?: Record<string, JsonValue>): Promise<Record<string, JsonValue>>;
/**
 * Invokes a Director tool against the page stage.
 */

export declare function invokeDirectorTool(name: string, args?: Record<string, JsonValue>, client?: CdpClient): Promise<McpToolResult>;
/**
 * Lists supported Director tool names.
 */

export declare function directorToolNames(): string[];
/**
 * Removes the optional Director tool prefix.
 */

export declare function normalizeDirectorToolName(name: string): string;
/**
 * Executes a scene, Director, or runtime-health tool.
 */

export declare function executeTool(name: string, args?: Record<string, JsonValue>, options?: ToolExecutionOptions): Promise<McpToolResult>;
/**
 * Handles one JSON-RPC message for the MCP server.
 */

export declare function handleJsonRpcMessage(message: Record<string, JsonValue>, options?: ToolExecutionOptions): Promise<Record<string, JsonValue> | null>;
/**
 * Starts line-delimited JSON-RPC handling on standard input and output.
 */

export declare function startStdioServer(options?: ToolExecutionOptions): void;
/**
 * Constants or factory values exported as SERVER_INFO.
 */

export declare const SERVER_INFO: Readonly<{ name: string; version: string }>;
/**
 * Constants or factory values exported as PROTOCOL_VERSION.
 */

export declare const PROTOCOL_VERSION: string;
