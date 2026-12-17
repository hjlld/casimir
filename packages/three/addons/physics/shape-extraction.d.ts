/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
/**
 * Selects a collision shape from explicit options or geometry data.
 */

export declare function extractCollisionShape(source: JsonValue, options?: Record<string, JsonValue>, motionName?: string): Record<string, JsonValue>;
