# casimir-pix-mcp

Lightweight stdio MCP server for Microsoft PIX. It exposes four tools:

- `pix_check_environment`
- `pix_capture_timing`
- `pix_query_timing_passes`
- `pix_capture_gpu_events`

The server shells out to the installed `pixtool.exe`. It never reads or emits
screenshots, textures, or other image files. Relative capture paths resolve
under `captures/pix` by default; set `CASIMIR_CAPTURE_DIR` to override that
directory.

## Run

```powershell
node tools/casimir-pix-mcp/index.mjs
```

## Self-test

```powershell
npm run self-test
```

The self-test checks the local PIX installation and confirms x64 SQLite export
availability through the `PixStorage.dll` PE export table.
