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

## Capture boundaries

- A live capture can trigger a Windows UAC confirmation. Do not treat capture
  tools as unattended operations when the machine policy prompts for elevation.
- Pass the CEF GPU subprocess PID to `processId`, not the browser main-process
  PID. D3D12 rendering lives in the process whose command line contains
  `--type=gpu-process`.
- Timing Capture querying is an offline SQLite operation. It requires neither
  UAC nor Windows Developer Mode.
- Windows Developer Mode is only needed when exporting the GPU event tree from
  an existing GPU Capture. Timing Capture pass querying does not use that
  export path.
- `PixCpuMarkerRange` spans describe CPU command-recording scopes. Parent and
  child scopes are nested, so their durations must not be summed as exclusive
  pass costs. Use Casimir's built-in three-frame GPU Timestamp Ring for
  authoritative GPU pass timings.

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
