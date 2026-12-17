export declare function bytesOf(input: unknown): Uint8Array;
export declare function decodeDataUri(uri: string): Uint8Array;
export declare function parseGlb(input: unknown): Record<string, unknown>;
export declare function parseGltf(input: unknown): Record<string, unknown>;
export declare function readAccessor(json: unknown, buffers: unknown[], index: number): unknown;
export declare function readAttribute(json: unknown, buffers: unknown[], index: number): unknown;
export declare function readIndices(json: unknown, buffers: unknown[], index: number): unknown;
