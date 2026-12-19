import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER_INFO = Object.freeze({
  name: 'casimir-pix-mcp',
  version: '0.20261219.1',
});
const PROTOCOL_VERSION = '2024-11-05';
const MODULE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPOSITORY_ROOT = process.env.CASIMIR_ROOT
  ? path.resolve(process.env.CASIMIR_ROOT)
  : path.resolve(MODULE_DIR, '../../..');
const CAPTURE_DIR = process.env.CASIMIR_CAPTURE_DIR
  ? path.resolve(process.env.CASIMIR_CAPTURE_DIR)
  : path.join(REPOSITORY_ROOT, 'captures', 'pix');
const TOOLS = [
  {
    name: 'pix_check_environment',
    description:
      'Detect the standard Microsoft PIX installation, pixtool.exe, GPU/timing capturer DLLs, PixStorage.dll, and 64-bit SQLite exports. Returns explicit human installation steps when PIX is unavailable.',
    inputSchema: {
      type: 'object',
      properties: {
        installDir: {
          type: 'string',
          description:
            'Optional PIX root or version directory override. Defaults to PIX_INSTALL_DIR and the standard Program Files locations.',
        },
      },
    },
  },
  {
    name: 'pix_capture_timing',
    description:
      'Attach pixtool.exe to the running CEF GPU subprocess, or launch a host with --pix-capture, and save a real .wpix Timing Capture. A live capture can trigger a Windows UAC confirmation. Never reads image or texture exports.',
    inputSchema: {
      type: 'object',
      properties: {
        processId: {
          type: 'integer',
          minimum: 1,
          description:
            'CEF GPU-process PID (the process whose command line contains --type=gpu-process), not the browser main-process PID. A live capture can trigger a Windows UAC confirmation.',
        },
        hostPath: {
          type: 'string',
          description:
            'Optional host executable path for launch mode. Standard Casimir output paths are discovered automatically.',
        },
        url: {
          type: 'string',
          description: 'Optional URL passed to a launched host.',
        },
        workingDirectory: {
          type: 'string',
          description: 'Optional host working directory.',
        },
        durationMs: {
          type: 'integer',
          minimum: 50,
          maximum: 600000,
          default: 1500,
        },
        output: {
          type: 'string',
          description:
            'Output .wpix path. Relative paths resolve under the Casimir PIX capture directory.',
        },
        timeoutMs: {
          type: 'integer',
          minimum: 1000,
          maximum: 900000,
          default: 90000,
        },
      },
    },
  },
  {
    name: 'pix_query_timing_passes',
    description:
      'Offline-read .wpix Timing Capture SQLite with no UAC and no Developer Mode requirement. PixCpuMarkerRange records CPU command-recording spans; parent and child scopes are nested and must not be added as exclusive costs. Use the Casimir built-in three-frame GPU Timestamp Ring for authoritative GPU pass durations.',
    inputSchema: {
      type: 'object',
      properties: {
        capturePath: {
          type: 'string',
          description: 'Existing .wpix Timing Capture path.',
        },
        outputCsv: {
          type: 'string',
          description:
            'Optional event-list CSV path. Relative paths resolve under the Casimir PIX capture directory.',
        },
        timeoutMs: {
          type: 'integer',
          minimum: 1000,
          maximum: 900000,
          default: 120000,
        },
      },
      required: ['capturePath'],
    },
  },
  {
    name: 'pix_capture_gpu_events',
    description:
      'Capture one real .wpix GPU frame through pixtool.exe and export a structured Pass event summary. Windows Developer Mode is required only for the event-tree export; a live capture can trigger a Windows UAC confirmation. No screenshots or texture images are read or produced.',
    inputSchema: {
      type: 'object',
      properties: {
        processId: {
          type: 'integer',
          minimum: 1,
          description:
            'CEF GPU-process PID (the process whose command line contains --type=gpu-process), not the browser main-process PID. A live capture can trigger a Windows UAC confirmation.',
        },
        hostPath: {
          type: 'string',
          description:
            'Optional host executable path for launch mode. Standard Casimir output paths are discovered automatically.',
        },
        url: {
          type: 'string',
          description: 'Optional URL passed to a launched host.',
        },
        workingDirectory: {
          type: 'string',
          description: 'Optional host working directory.',
        },
        frames: {
          type: 'integer',
          minimum: 1,
          maximum: 32,
          default: 1,
        },
        output: {
          type: 'string',
          description:
            'Output .wpix path. Relative paths resolve under the Casimir PIX capture directory.',
        },
        timeoutMs: {
          type: 'integer',
          minimum: 1000,
          maximum: 900000,
          default: 90000,
        },
      },
    },
  },
];
export { SERVER_INFO, PROTOCOL_VERSION, MODULE_DIR, REPOSITORY_ROOT, CAPTURE_DIR, TOOLS };
