/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
/**
 * Builds the ReSTIR indirect-illumination shader.
 */

export declare function buildRestirGiShader(options?: Record<string, JsonValue>): string;
