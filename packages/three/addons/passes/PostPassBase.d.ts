/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
/**
 * Constants or factory values exported as POST_PRELUDE.
 */

export declare const POST_PRELUDE: string;
/**
 * Reinterprets a JavaScript number as 32-bit shader constant data.
 */

export declare function constantFloat(value: number): string;
/**
 * Base render-graph pass for full-screen compute post-processing.
 */

export declare class PostPassBase {
/**
 * Creates a PostPassBase using the supplied configuration.
 * @param {Record<string, JsonValue>} options - Configuration consumed by this operation.
 */
constructor(options?: Record<string, JsonValue>);
/**
 * The call setting or value used by PostPassBase.
 */

[key: string]: JsonValue; }
