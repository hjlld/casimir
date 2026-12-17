/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
/**
 * Serializes deterministic public stage state.
 */

export declare function serializeDirectorState(stage: JsonValue): Record<string, JsonValue>;
/**
 * Computes an FNV-1a hash of serialized stage state.
 */

export declare function hashDirectorState(state: JsonValue): string;
