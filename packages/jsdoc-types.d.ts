/**
 * Shared names used by JSDoc in source modules that do not import the
 * corresponding public TypeScript declaration. This file is a type-check aid;
 * it is not a runtime package entry point.
 */
declare global {
  type Handle = import('./gpu/index.js').Handle;
  type BufferResource = import('./gpu/index.js').BufferResource;
  type TextureResource = import('./gpu/index.js').TextureResource;
  type ShaderResource = import('./gpu/index.js').ShaderResource;
  type PipelineResource = import('./gpu/index.js').PipelineResource;
  type BlasResource = import('./gpu/index.js').BlasResource;
  type TlasResource = import('./gpu/index.js').TlasResource;
  type FenceResource = import('./gpu/index.js').FenceResource;
  type RecorderResource = import('./gpu/index.js').RecorderResource;
  type Resource = import('./gpu/index.js').Resource;
  type ResourceRef<T extends GpuResource = GpuResource> = import('./gpu/index.js').ResourceRef<T>;
  type GpuResource<K extends ResourceKind = ResourceKind> = import('./gpu/index.js').GpuResource<K>;
  type ResourceKind = import('./gpu/index.js').ResourceKind;
  type TypedArray = ArrayBufferView | ArrayBuffer;
  type Object3D = import('./three/index.js').Object3D;
  type Matrix4 = import('./three/index.js').Matrix4;
  type CdpClient = import('./mcp-server/src/cdp-client.mjs').CdpClient;
}

export {};
