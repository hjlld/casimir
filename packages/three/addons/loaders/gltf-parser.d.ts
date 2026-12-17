/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
/**
 * Builds Three-compatible scenes, materials, skins, and animations from glTF JSON.
 */

export declare class GltfParser {
/**
 * Creates a GltfParser using the supplied configuration.
 * @param {Record<string, JsonValue>} options - Configuration consumed by this operation.
 */
constructor(options?: Record<string, JsonValue>);
/**
 * Performs parse async for this GltfParser.
 * @param {JsonValue} input - Input value consumed by this operation.
 * @returns {Promise<Record<string, JsonValue>>} Returns the result produced by the operation.
 */
parseAsync(input: JsonValue): Promise<Record<string, JsonValue>>; }
/**
 * Provides clone transform through the Casimir SDK.
 */

export declare function cloneTransform(source: JsonValue, target: JsonValue): JsonValue;
