/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
/**
 * Views binary input as bytes without copying.
 */

export declare function bytesOf(input: JsonValue): Uint8Array;
/**
 * Decodes a data URI payload.
 */

export declare function decodeDataUri(uri: string): Uint8Array;
/**
 * Parses a binary glTF 2.0 container.
 */

export declare function parseGlb(input: JsonValue): Record<string, JsonValue>;
/**
 * Parses binary GLB or UTF-8 glTF JSON.
 */

export declare function parseGltf(input: JsonValue): Record<string, JsonValue>;
/**
 * Reads an accessor, including sparse overrides.
 */

export declare function readAccessor(json: JsonValue, buffers: JsonValue[], index: number): JsonValue;
/**
 * Reads an accessor as a typed buffer attribute.
 */

export declare function readAttribute(json: JsonValue, buffers: JsonValue[], index: number): JsonValue;
/**
 * Reads an optional index accessor.
 */

export declare function readIndices(json: JsonValue, buffers: JsonValue[], index: number): JsonValue;
