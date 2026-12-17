/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
/**
 * Builds the progressive path-tracing compute shader.
 */

export declare function buildPathTracingShader(options?: Record<string, JsonValue>): string;
