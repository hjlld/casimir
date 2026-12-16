import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { CompressedTexture } from '@casimir-gpu/three';

export class KTX2Loader {
  constructor(device?: NativeGpuDevice | null, options?: {
    maxAttempts?: number; pollIntervalMs?: number; name?: string; colorSpace?: string;
  });
  readonly isKTX2Loader: true;
  device: NativeGpuDevice | null;
  setDevice(device: NativeGpuDevice): this;
  setTranscoderPath(path?: string): never;
  loadAsync(urlOrBytes: string | ArrayBuffer | ArrayBufferView): Promise<CompressedTexture>;
  transcodeBufferAsync(bytes: ArrayBuffer | ArrayBufferView): Promise<CompressedTexture>;
  dispose(): void;
}
export default KTX2Loader;
