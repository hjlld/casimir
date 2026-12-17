import type { GraphicsSettingsPatch } from '@casimir-gpu/sdk';

/** JSON primitive accepted by client-to-server protocol messages. */
export type JsonPrimitive = string | number | boolean | null;

/** JSON object carried by an open protocol message. */
export type JsonObject = { [key: string]: JsonValue };

/** JSON-compatible value used only at dynamic protocol boundaries. */
export type JsonValue = JsonPrimitive | JsonValue[] | JsonObject;

/** JSON-RPC request identifier. */
export type JsonRpcId = string | number | null;

/** Text content block returned by an MCP tool. */
export interface McpContent {
  /** Content discriminator. */
  type: 'text';
  /** UTF-8 text payload. */
  text: string;
}

/** MCP tool result containing text content and an optional error flag. */
export interface McpToolResult {
  /** Text content blocks in result order. */
  content: McpContent[];
  /** Whether the tool reported an error. */
  isError?: boolean;
}

/** JSON schema declared by an MCP tool. */
export interface McpJsonSchema {
  /** JSON type name. */
  type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';
  /** Property schemas for object values. */
  properties?: Readonly<Record<string, McpJsonSchema>>;
  /** Required object property names. */
  required?: readonly string[];
  /** Item schema for arrays. */
  items?: McpJsonSchema;
  /** Allowed literal values. */
  enum?: readonly JsonPrimitive[];
  /** Whether unspecified object properties are accepted. */
  additionalProperties?: boolean | McpJsonSchema;
  /** Description shown to an MCP client. */
  description?: string;
}

/** Tool definition advertised by the server. */
export interface McpTool {
  /** Tool name used in `tools/call`. */
  name: string;
  /** Human-readable behavior summary. */
  description: string;
  /** JSON schema for tool arguments. */
  inputSchema: McpJsonSchema;
}

/** Connection information for the Casimir Chrome DevTools endpoint. */
export interface McpOptions {
  /** Debugging port. */
  port?: number;
  /** Debugging host name or address. */
  host?: string;
  /** Substring used to select one CDP target. */
  targetMatch?: string;
  /** Request timeout in milliseconds. */
  timeoutMs?: number;
}

/** Injectable services used by tool dispatch. */
export interface ToolExecutionOptions {
  /** Existing CDP connection. */
  client?: CdpClient;
  /** Options used when a connection must be created. */
  cdp?: McpOptions;
}

/** Minimal CDP client used by scene, capture, and Director tools. */
export declare class CdpClient {
  /** Creates a lazily connected client. */
  constructor(options?: McpOptions);
  /** Connects to the selected debugging target. */
  connect(): Promise<this>;
  /** Sends one CDP method and returns its JSON result object. */
  send(method: string, params?: JsonObject): Promise<JsonObject>;
  /** Evaluates an expression and returns the selected serializable type. */
  evaluate<T = JsonValue>(expression: string, args?: readonly JsonValue[]): Promise<T>;
  /** Navigates the selected page and resolves after commit. */
  navigate(url: string): Promise<true>;
  /** Closes sockets owned by this client. */
  close(): void;
}

/** Returns or creates the process-default CDP client. */
export declare function getCdpClient(options?: McpOptions): CdpClient;

/** Replaces the process-default CDP client, or clears it with null. */
export declare function setCdpClient(client: CdpClient | null): void;

/** All tool definitions advertised by the stdio server. */
export declare const TOOLS: readonly McpTool[];

/** Canonical Director method-style tool names. */
export declare const DIRECTOR_TOOL_NAMES: readonly DirectorToolName[];

/** Arguments for opening a page in the owned CDP target. */
export interface OpenSceneArguments {
  /** Page URL to open. */
  url: string;
}

/** Arguments for numeric frame capture. */
export interface CaptureFrameArguments {
  /** Capture mode. */
  mode?: 'frame' | 'preview';
  /** Optional output URI. */
  uri?: string;
  /** Maximum capture wait in milliseconds. */
  timeoutMs?: number;
  /** Whether to retain temporary BMP files. */
  keepDump?: boolean;
}

/** Arguments for applying graphics settings. */
export interface SetGraphicsArguments {
  /** Partial graphics settings patch validated by Casimir Browser. */
  patch: GraphicsSettingsPatch;
}

/** Arguments for querying or requesting one asset mount. */
export interface ListMountedAssetsArguments {
  /** Optional mount identifier. */
  mountId?: string;
}

/** Arguments for a native video render. */
export interface RenderVideoArguments {
  /** Output codec. */
  codec: 'h264' | 'hevc' | 'hevc-10bit';
  /** Output width in pixels. */
  width: number;
  /** Output height in pixels. */
  height: number;
  /** Output frames per second. */
  fps: number;
  /** Number of frames to record. */
  frames: number;
}

/** Canonical Director tool names. */
export type DirectorToolName =
  | 'list_assets'
  | 'query_anchors'
  | 'spawn_entity'
  | 'attach_jolt_body'
  | 'set_anim_pose'
  | 'set_look_at'
  | 'add_audio_lipsync'
  | 'set_camera_shot'
  | 'capture_preview'
  | 'render_offscreen'
  | 'get_telemetry';

/** Arguments accepted by Director tools and their `casimir_director_` aliases. */
export interface DirectorToolArguments {
  /** Target entity identifier. */
  entityId?: string;
  /** World-space target for gaze or preview. */
  target?: readonly number[];
  /** Tool-specific structured options forwarded to the Director method. */
  options?: JsonObject;
  /** Base64 or inline WAV data. */
  wav?: string | ArrayBuffer | ArrayBufferView;
  /** Authorized WAV or output URI. */
  uri?: string;
  /** Optional capture or output limit in milliseconds. */
  timeoutMs?: number;
}

/** Union of named scene-tool argument types. */
export type SceneToolArguments =
  | OpenSceneArguments
  | CaptureFrameArguments
  | SetGraphicsArguments
  | ListMountedAssetsArguments
  | RenderVideoArguments
  | Readonly<Record<string, never>>;

/** Arguments accepted by generic tool dispatch. */
export type McpToolArguments = SceneToolArguments | DirectorToolArguments;

/** Pixel statistics derived without retaining a screenshot. */
export interface FrameMetrics {
  /** Frame width in pixels. */
  readonly width: number;
  /** Frame height in pixels. */
  readonly height: number;
  /** Interleaved channel count. */
  readonly channels: number;
  /** Number of analyzed pixels. */
  readonly pixelCount: number;
  /** Mean Rec. 709 luma in the range 0 through 1. */
  readonly luminance: number;
  /** Mean linear RGB channel value in the range 0 through 1. */
  readonly meanRGB: number;
  /** Maximum per-pixel Rec. 709 luma. */
  readonly maxLuminance: number;
  /** Pixels whose luma exceeds 0.01. */
  readonly nonBlackPixels: number;
  /** Non-finite component count. */
  readonly nanCount: number;
  /** SHA-256 digest prefixed with `sha256:`. */
  readonly digest: string;
}

/** Input pixels and dimensions accepted by numeric frame analysis. */
export interface FrameAnalysisInput {
  /** Width in pixels. */
  width: number;
  /** Height in pixels. */
  height: number;
  /** Channel count, defaulting from the buffer extent. */
  channels?: number;
  /** Interleaved byte values. */
  pixels: ArrayLike<number>;
}

/** Numeric BMP analysis including file metadata. */
export interface BmpMetrics extends FrameMetrics {
  /** Source BMP path. */
  readonly filePath: string;
  /** File length in bytes. */
  readonly fileSizeBytes: number;
  /** Bits per pixel. */
  readonly bitsPerPixel: 24 | 32;
}

/** Captured frame metrics and source metadata. */
export interface NumericCaptureResult extends FrameMetrics {
  /** Whether no non-finite values were observed. */
  readonly ok: boolean;
  /** Whether metrics came from a page hook or host pipe. */
  readonly captureSource: 'page-hook' | 'host-pipe';
  /** Optional retained file information. */
  readonly file: Readonly<{ path: string; sizeBytes: number }> | null;
  /** Capture-specific metadata. */
  readonly metadata: JsonObject | null;
}

/** Response returned by the native Casimir pipe transport. */
export type CasimirPipeResponse = JsonObject & {
  /** Whether the requested native operation succeeded. */
  ok?: boolean;
  /** Native error text when `ok` is false. */
  error?: string;
};

/** Injectable capture dependencies used by tests and hosts. */
export interface CaptureDependencies {
  /** Native pipe invocation function. */
  pipe?: (payload: JsonObject, timeoutMs?: number, pipePath?: string) => Promise<CasimirPipeResponse>;
  /** Wait function used while polling for a BMP. */
  sleep?: (milliseconds: number) => Promise<void>;
  /** Monotonic clock in milliseconds. */
  now?: () => number;
  /** Numeric BMP reader. */
  readBmp?: (filePath: string) => BmpMetrics;
  /** Explicit native-pipe path. */
  pipePath?: string;
}

/** Computes luminance, RGB, coverage, non-finite count, and SHA-256 digest. */
export declare function analyzeFrame(input: FrameAnalysisInput): FrameMetrics;

/** Reads a 24-bit or 32-bit uncompressed BMP and returns numeric metrics. */
export declare function readBmpNumericBuffer(filePath: string): BmpMetrics;

/** Invokes one native pipe method and resolves with its JSON response. */
export declare function callCasimirPipe(payload: JsonObject, timeoutMs?: number, pipePath?: string): Promise<CasimirPipeResponse>;

/** Native Casimir named-pipe path used when no explicit path is supplied. */
export declare const DEFAULT_PIPE_PATH: string;

/** Captures a frame through an in-page hook or authorized native pipe fallback. */
export declare function captureNumericFrame(
  client: CdpClient,
  args?: CaptureFrameArguments,
  dependencies?: CaptureDependencies,
): Promise<NumericCaptureResult>;

/** Dispatches one canonical or prefixed Director operation. */
export declare function invokeDirectorTool(
  name: DirectorToolName | `casimir_director_${DirectorToolName}`,
  args?: DirectorToolArguments,
  client?: CdpClient,
): Promise<McpToolResult>;

/** Returns canonical Director tool names in registration order. */
export declare function directorToolNames(): string[];

/** Removes the optional `casimir_director_` prefix from a tool name. */
export declare function normalizeDirectorToolName(name: string): string;

/** Executes one registered MCP tool and returns its text result. */
export declare function executeTool(name: string, args?: McpToolArguments, options?: ToolExecutionOptions): Promise<McpToolResult>;

/** JSON-RPC error object embedded in a failed response. */
export interface JsonRpcError {
  /** Numeric JSON-RPC error code. */
  code: number;
  /** Diagnostic message. */
  message: string;
  /** Optional structured error data. */
  data?: JsonValue;
}

/** JSON-RPC 2.0 request or notification. */
export interface JsonRpcRequest {
  /** Protocol marker. */
  jsonrpc: '2.0';
  /** Request identifier, omitted for notifications. */
  id?: JsonRpcId;
  /** Requested MCP method. */
  method: string;
  /** Method params when supplied. */
  params?: JsonValue;
  /** Additional extension members accepted by the transport. */
  [key: string]: JsonValue | JsonRpcId | undefined;
}

/** JSON-RPC 2.0 success or error response. */
export interface JsonRpcResponse {
  /** Protocol marker. */
  jsonrpc: '2.0';
  /** Identifier copied from the request. */
  id: JsonRpcId;
  /** Successful method result. */
  result?: JsonValue;
  /** Failure description. */
  error?: JsonRpcError;
  /** Additional response extension members. */
  [key: string]: JsonValue | JsonRpcId | JsonRpcError | undefined;
}

/** Handles one JSON-RPC message, returning a response or null for a notification. */
export declare function handleJsonRpcMessage(
  message: JsonRpcRequest,
  options?: ToolExecutionOptions,
): Promise<JsonRpcResponse | null>;

/** Starts line-delimited JSON-RPC processing on standard input and output. */
export declare function startStdioServer(options?: ToolExecutionOptions): void;

/** Name and package version advertised during MCP initialization. */
export declare const SERVER_INFO: Readonly<{ name: string; version: string }>;

/** MCP protocol revision implemented by the stdio server. */
export declare const PROTOCOL_VERSION: string;
