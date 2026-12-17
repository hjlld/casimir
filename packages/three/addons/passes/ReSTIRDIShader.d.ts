/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
/**
 * Builds the ReSTIR direct-illumination shader.
 */

export declare function buildRestirDiShader(options?: Record<string, JsonValue>): string;
