# Casimir Asset Plugin Protocol

This package defines the public subprocess boundary for on-device asset importers.
The wire protocol is JSON-RPC 2.0 over the child process's `stdin` and `stdout`.
Diagnostics belong on `stderr`; writing logs to `stdout` corrupts the protocol.

## Framing

Every message uses an LSP-style frame:

```text
Content-Length: <UTF-8 byte count>\r\n
\r\n
<UTF-8 JSON>
```

The browser host limits a frame to 16 MiB. The default request timeout is 15
seconds. A plugin must not write any bytes to `stdout` outside a complete frame.

## Methods

All methods have JSON-RPC `params` containing the object shown below.

### `manifest`

```json
{
  "abiVersion": 2,
  "providerId": "string",
  "displayName": "string",
  "supportedKinds": ["scene", "mesh", "texture"],
  "configSchema": [
    { "key": "gameDir", "type": "directory", "required": true }
  ]
}
```

### `probe`

```json
{"config":{"gameDir":"string"}}
```

Result:

```json
{"ok":true,"archiveCount":1,"assetCount":123,"gameVersion":"string","error":""}
```

### `list`

```json
{"prefix":"string","query":"string","cursor":"string","limit":200}
```

Result:

```json
{
  "items":[
    {"virtualPath":"a/b/c","kind":"scene|mesh|texture","sizeHint":0}
  ],
  "nextCursor":""
}
```

### `resolve`

```json
{
  "requestId":"string",
  "virtualPath":"string",
  "format":"cmeshpack|ctexpack|scene",
  "outputDir":"string"
}
```

Result:

```json
{
  "ok":true,
  "files":[
    {"relPath":"example.cmeshpack","sha256":"hex","byteSize":1024,"kind":"cmeshpack"}
  ],
  "dependencies":[],
  "meta":{}
}
```

`outputDir` is a browser-managed sandbox directory and is never exposed to a
web page. A plugin treats it as a write-only destination.

### `cancel`

```json
{"requestId":"string"}
```

Result:

```json
{"ok":true,"cancelled":true}
```

## Security Requirements

- `list.virtualPath` and `resolve.files[].relPath` must be relative UTF-8 paths.
- Neither path may contain `..`, a backslash, a colon, or a leading slash.
- The browser normalizes paths, rejects symlink escapes, and confines every file
  to the provider-specific cooked-cache directory.
- The browser must reject an unsafe response with
  `E_PLUGIN_SECURITY_VIOLATION`.
- The browser must terminate a crashed child, reject all pending requests with
  `E_PLUGIN_CRASHED`, and recover through a fresh process.
- The host never exposes plugin executable paths, configuration paths, cooked
  cache paths, or native disk paths to the renderer.

## Cooked Package Contracts

- `casimir_cmeshpack.h` defines position-first, 4-byte-aligned vertex data and
  32-bit global triangle indices. Meshlets contain at most 64 vertices and 124
  triangles.
- `casimir_ctexpack.h` defines texture and mip tables. The `format` field uses
  the `CuGpuTextureFormat` numeric mapping. A zero `rowPitch` denotes compact
  block rows suitable for DirectStorage texture-region transfer.
- `scene.schema.json` defines scene graph, material, coordinate-system, and URI
  references.
