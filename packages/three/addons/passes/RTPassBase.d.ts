/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
/**
 * Shared base for DXR 1.1 ray-generation passes with history, reservoirs, and configurable filters.
 */

export declare class RTPassBase {
/**
 * Creates a RTPassBase using the supplied configuration.
 * @param {Record<string, JsonValue>} options - Configuration consumed by this operation.
 */
constructor(options?: Record<string, JsonValue>);
/**
 * The call setting or value used by RTPassBase.
 */

[key: string]: JsonValue; }
