// @casimir-gpu/mcp — MCP 2024-11-05 Server (Stdio + Streamable-HTTP)

import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import { callCasimirPipe } from './pipe_client.mjs';
import { bmpBufferToPngBuffer } from './bmp_to_png.mjs';
import {
  closeDirectorBridge,
  requestDirectorBridge,
} from './cdp_director_bridge.mjs';

const SERVER_INFO = {
  name: '@casimir-gpu/mcp',
  version: '0.1.0-alpha.2',
};

const PROTOCOL_VERSION = '2024-11-05';

const DEBUG_VIEW_MAP = {
  final: 0,
  depth: 1,
  normals: 2,
  ao: 3,
  gtao: 3,
  gi: 4,
  ssgi: 4,
  refl: 5,
  ssr: 5,
};

const LOOPBACK_AUTHORITY =
  /^(?:127\.0\.0\.1|localhost|\[::1\])(?::(\d{1,5}))?$/i;
const LOOPBACK_ORIGIN =
  /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::(\d{1,5}))?$/i;

function validOptionalPort(port) {
  return port == null || Number(port) <= 65535;
}

export function isAllowedHttpHost(value) {
  if (typeof value !== 'string') return false;
  const match = LOOPBACK_AUTHORITY.exec(value);
  return Boolean(match) && validOptionalPort(match[1]);
}

export function loopbackCorsOrigin(value) {
  if (typeof value !== 'string') return null;
  const match = LOOPBACK_ORIGIN.exec(value);
  return match && validOptionalPort(match[1]) ? value : null;
}

export function resolveHttpAccessToken(env = process.env) {
  const configured = String(env?.CASIMIR_MCP_HTTP_TOKEN || '').trim();
  return configured || crypto.randomBytes(24).toString('hex');
}

export function validateNavigationUrl(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) {
    throw new TypeError('Navigation URL must be a non-empty string');
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new TypeError('Navigation URL is not a valid absolute URL');
  }
  if (!['http:', 'https:', 'casimir:'].includes(parsed.protocol)) {
    throw new TypeError(
      `Unsupported navigation URL scheme: ${parsed.protocol || '(none)'}`,
    );
  }
  return raw;
}

const VEC3_SCHEMA = {
  type: 'array',
  items: { type: 'number' },
  minItems: 3,
  maxItems: 3,
};

const VEC4_SCHEMA = {
  type: 'array',
  items: { type: 'number' },
  minItems: 4,
  maxItems: 4,
};

const LOOK_TARGET_SCHEMA = {
  anyOf: [
    { type: 'string', minLength: 1 },
    VEC3_SCHEMA,
  ],
};

const LEGACY_TOOLS = [
  {
    name: 'casimir_open_scene',
    description:
      'Open or navigate Casimir to a URL, local dev server, or casimir:// ' +
      'showcase, including the director stage and existing Web 3D scenes.',
    inputSchema: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          minLength: 1,
          description: 'Target URL to open in Casimir.',
        },
        newTab: {
          type: 'boolean',
          default: false,
          description: 'Open in a new tab instead of the active tab.',
        },
        mode: {
          type: 'string',
          enum: ['play', 'studio', 'render'],
          description: 'Optional workspace mode.',
        },
      },
      required: ['url'],
      additionalProperties: false,
    },
  },
  {
    name: 'casimir_capture_frame',
    description:
      'Capture a low-level Casimir render buffer (final, depth, normals, AO, ' +
      'GI, reflections, or split) as a base64 PNG image.',
    inputSchema: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          enum: ['final', 'depth', 'normals', 'ao', 'gi', 'refl', 'split'],
          default: 'final',
        },
        splitRatio: {
          type: 'number',
          minimum: 0.05,
          maximum: 0.95,
          default: 0.5,
        },
        waitMs: {
          type: 'integer',
          minimum: 0,
          maximum: 5000,
          default: 250,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'casimir_get_diagnostics',
    description:
      'Retrieve Casimir GPU telemetry, timing, auto-tuner, video capture ' +
      'state, active tabs, and recent page diagnostics.',
    inputSchema: {
      type: 'object',
      properties: {
        exportBundle: {
          type: 'boolean',
          default: false,
          description: 'Also create a persistent JSON diagnostic bundle.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'casimir_set_graphics',
    description:
      'Configure Casimir native graphics, GI, path tracing, upscaler, frame ' +
      'generation, and debug views in real time.',
    inputSchema: {
      type: 'object',
      properties: {
        enhanceLevel: { type: 'integer', minimum: 0, maximum: 3 },
        featureMask: { type: 'integer' },
        preset: {
          type: 'string',
          enum: ['native', 'low', 'medium', 'high', 'custom'],
        },
        upscaler: { type: 'string', enum: ['off', 'fsr', 'dlss'] },
        frameGen: { type: 'string', enum: ['off', 'fsr31', 'dlssg'] },
        renderScale: { type: 'number', minimum: 0.5, maximum: 1.0 },
        sharpness: { type: 'number', minimum: 0.0, maximum: 1.0 },
        reflex: { type: 'string', enum: ['off', 'on', 'boost'] },
        ao: { type: 'string', enum: ['off', 'gtao', 'dxr'] },
        gi: { type: 'string', enum: ['off', 'ssgi', 'dxr'] },
        reflections: { type: 'string', enum: ['off', 'ssr', 'dxr'] },
        temporal: { type: 'string', enum: ['auto', 'off', 'on'] },
        tonemap: { type: 'boolean' },
        autoTune: { type: 'boolean' },
        pathTracing: { type: 'boolean' },
        dlssRr: {
          type: 'string',
          enum: ['off', 'dlaa', 'quality', 'balanced'],
        },
        debugView: { type: 'integer', minimum: 0, maximum: 5 },
        splitCompare: { type: 'integer', minimum: 0, maximum: 1 },
        splitRatio: { type: 'number', minimum: 0.0, maximum: 1.0 },
        aoIntensity: { type: 'number', minimum: 0.0, maximum: 3.0 },
        giIntensity: { type: 'number', minimum: 0.0, maximum: 3.0 },
        ssrIntensity: { type: 'number', minimum: 0.0, maximum: 3.0 },
        exposure: { type: 'number', minimum: 0.1, maximum: 4.0 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'casimir_list_mounted_assets',
    description:
      'List opaque authorized mount IDs and casimir-asset:// URIs. Raw local ' +
      'filesystem paths are never exposed.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'casimir_render_video',
    description:
      'Render the active scene with Casimir Code-to-Video using offline or ' +
      'real-time hardware encoding.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['offline', 'realtime'],
          default: 'offline',
        },
        codec: {
          type: 'string',
          enum: ['hevc10', 'h264', 'av1', 'prores', 'ffv1', 'png'],
          default: 'hevc10',
        },
        res: { type: 'string', default: '1280x720' },
        fps: { type: 'integer', minimum: 1, maximum: 240, default: 30 },
        duration: { type: 'integer', minimum: 1, maximum: 600, default: 2 },
        spp: { type: 'integer', minimum: 1, maximum: 64, default: 4 },
        out: { type: 'string', default: 'captures/casimir_mcp_render.mp4' },
        waitForCompletion: { type: 'boolean', default: true },
      },
      additionalProperties: false,
    },
  },
];

const DIRECTOR_TOOLS = [
  {
    name: 'list_assets',
    description:
      'List deterministic director-stage assets with bounds and capabilities. ' +
      'Optionally include authorized virtual mounts from the Casimir host.',
    inputSchema: {
      type: 'object',
      properties: {
        includeMounts: {
          type: 'boolean',
          default: false,
          description: 'Include authorized mount metadata.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'query_anchors',
    description:
      'Find named, grounded stage anchors by tag, kind, proximity, and limit. ' +
      'Every result includes exact position, rotationY, bounds, and surfaceY.',
    inputSchema: {
      type: 'object',
      properties: {
        tag: { type: 'string' },
        kind: {
          type: 'string',
          enum: ['ground', 'mark', 'surface', 'zone', 'custom'],
        },
        near: {
          anyOf: [
            VEC3_SCHEMA,
            {
              type: 'object',
              properties: {
                point: VEC3_SCHEMA,
                position: VEC3_SCHEMA,
                radius: { type: 'number', minimum: 0 },
              },
              additionalProperties: false,
            },
          ],
        },
        limit: { type: 'integer', minimum: 0, maximum: 256 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'spawn_entity',
    description:
      'Spawn a character, prop, or environment from an asset ID. Anchored ' +
      'placement uses the anchor surface and avoids guessed ground coordinates.',
    inputSchema: {
      type: 'object',
      properties: {
        assetId: { type: 'string', minLength: 1 },
        entityId: { type: 'string', minLength: 1 },
        anchorId: { type: 'string', minLength: 1 },
        offset: VEC3_SCHEMA,
        position: VEC3_SCHEMA,
        rotation: VEC4_SCHEMA,
        scale: {
          anyOf: [
            { type: 'number', exclusiveMinimum: 0 },
            VEC3_SCHEMA,
          ],
        },
        color: {
          anyOf: [
            { type: 'string' },
            { type: 'integer' },
            {
              type: 'object',
              properties: {
                r: { type: 'number', minimum: 0, maximum: 1 },
                g: { type: 'number', minimum: 0, maximum: 1 },
                b: { type: 'number', minimum: 0, maximum: 1 },
              },
              required: ['r', 'g', 'b'],
              additionalProperties: false,
            },
          ],
        },
      },
      required: ['assetId'],
      additionalProperties: false,
    },
  },
  {
    name: 'attach_jolt_body',
    description:
      'Attach a dynamic, static, or kinematic Jolt collider to an entity. ' +
      'Shape dimensions default from the entity bounds and may be overridden.',
    inputSchema: {
      type: 'object',
      properties: {
        entityId: { type: 'string', minLength: 1 },
        motionType: {
          type: 'string',
          enum: ['dynamic', 'static', 'kinematic'],
          default: 'dynamic',
        },
        shape: {
          type: 'string',
          enum: ['box', 'sphere', 'capsule'],
          default: 'box',
        },
        halfExtents: VEC3_SCHEMA,
        radius: { type: 'number', exclusiveMinimum: 0 },
        halfHeight: { type: 'number', exclusiveMinimum: 0 },
        mass: { type: 'number', exclusiveMinimum: 0 },
        friction: { type: 'number', minimum: 0, maximum: 4 },
        restitution: { type: 'number', minimum: 0, maximum: 1 },
        linearVelocity: VEC3_SCHEMA,
      },
      required: ['entityId'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_anim_pose',
    description:
      'Set a character action (idle, walk, wave, talk, or sit), expression, ' +
      'speed, and optional deterministic walk target.',
    inputSchema: {
      type: 'object',
      properties: {
        entityId: { type: 'string', minLength: 1 },
        pose: {
          type: 'string',
          enum: ['idle', 'walk', 'wave', 'talk', 'sit'],
        },
        speed: { type: 'number', exclusiveMinimum: 0 },
        expression: {
          type: 'string',
          enum: ['neutral', 'happy', 'surprised', 'focused'],
        },
        walkTo: VEC3_SCHEMA,
        additive: { type: 'boolean', default: false },
      },
      required: ['entityId', 'pose'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_look_at',
    description:
      'Aim a character head and gaze at the camera, another entity, or an ' +
      'explicit world point with a blend weight.',
    inputSchema: {
      type: 'object',
      properties: {
        entityId: { type: 'string', minLength: 1 },
        target: LOOK_TARGET_SCHEMA,
        weight: { type: 'number', minimum: 0, maximum: 1, default: 1 },
      },
      required: ['entityId', 'target'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_audio_lipsync',
    description:
      'Attach an authorized WAV or MP3 audio track. WAV tracks optionally ' +
      'preload deterministic viseme weights for a target character.',
    inputSchema: {
      type: 'object',
      properties: {
        uri: {
          type: 'string',
          pattern:
            '^casimir-asset://[^/?#\\\\0]+/[^?#\\\\0]+\\.(?:wav|mp3)$',
        },
        startSec: { type: 'number', minimum: 0, default: 0 },
        volume: { type: 'number', minimum: 0, maximum: 4, default: 1 },
        loop: { type: 'boolean', default: false },
        targetEntityId: { type: 'string', minLength: 1 },
      },
      required: ['uri'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_camera_shot',
    description:
      'Set cinematic camera language: wide, medium, closeup, over-shoulder, ' +
      'orbit, or dolly, with an entity, anchor, or explicit look target.',
    inputSchema: {
      type: 'object',
      properties: {
        preset: {
          type: 'string',
          enum: [
            'wide',
            'medium',
            'closeup',
            'over_shoulder',
            'orbit',
            'dolly',
          ],
        },
        targetEntityId: { type: 'string', minLength: 1 },
        targetAnchorId: { type: 'string', minLength: 1 },
        lookAt: VEC3_SCHEMA,
        fov: { type: 'number', minimum: 8, maximum: 140 },
        distance: { type: 'number', exclusiveMinimum: 0 },
        elevation: { type: 'number' },
        orbitSpeed: { type: 'number' },
        dollyEnd: VEC3_SCHEMA,
        durationSec: { type: 'number', exclusiveMinimum: 0 },
      },
      required: ['preset'],
      additionalProperties: false,
    },
  },
  {
    name: 'capture_preview',
    description:
      'Capture the current active tab as a native-window PNG MCP image. On a ' +
      'director page, step and inspect the composition; on any other page, ' +
      'capture it directly without navigation.',
    inputSchema: {
      type: 'object',
      properties: {
        maxWidth: {
          type: 'integer',
          minimum: 1,
          maximum: 1280,
          default: 1280,
        },
        maxHeight: {
          type: 'integer',
          minimum: 1,
          maximum: 720,
          default: 720,
        },
        waitMs: {
          type: 'integer',
          minimum: 0,
          maximum: 5000,
          default: 200,
        },
        stepTimeSec: { type: 'number', minimum: 0 },
        includeTelemetry: {
          type: 'boolean',
          default: false,
          description:
            'Include unified page runtime health, console error count, Jolt diagnostics, and a host status summary in the capture metadata.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'render_offscreen',
    description:
      'Render the director stage with a fixed 1/fps clock through Media ' +
      'Foundation, returning encoder statistics and a deterministic state hash.',
    inputSchema: {
      type: 'object',
      properties: {
        outputPath: {
          type: 'string',
          pattern: '^casimir-asset://[^/?#\\\\0]+/[^?#\\\\0]+\\.(?:mp4|mkv)$',
        },
        width: {
          type: 'integer',
          minimum: 2,
          maximum: 7680,
          default: 1920,
        },
        height: {
          type: 'integer',
          minimum: 2,
          maximum: 4320,
          default: 1080,
        },
        fps: { type: 'number', exclusiveMinimum: 0, default: 60 },
        totalFrames: { type: 'integer', minimum: 1 },
        durationSec: { type: 'number', exclusiveMinimum: 0 },
        warmupFrames: {
          type: 'integer',
          minimum: 0,
          maximum: 300,
          default: 12,
        },
        codec: {
          type: 'string',
          enum: ['hevc10', 'h264', 'av1'],
          default: 'hevc10',
        },
        bitrateMbps: { type: 'number', exclusiveMinimum: 0 },
      },
      required: ['outputPath'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_telemetry',
    description:
      'Return director entity, physics, audio, camera, renderer, GPU memory, ' +
      'error, and last-export telemetry merged with Casimir host status.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
];

const TOOLS = [...LEGACY_TOOLS, ...DIRECTOR_TOOLS];
const TOOL_NAMES = new Set(TOOLS.map((tool) => tool.name));

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function textResult(value) {
  return {
    content: [{
      type: 'text',
      text: typeof value === 'string'
        ? value
        : JSON.stringify(value, null, 2),
    }],
  };
}

function errorHint(tool, error) {
  const message = String(error?.message || error);
  if (/CDP|remote-debugging|WebSocket/i.test(message)) {
    return (
      'Start Casimir.exe with --remote-debugging-port=19222, then open ' +
      'the page to inspect or casimir://examples/27_three_director_stage.html.'
    );
  }
  if (/pipe|Casimir\.exe is running/i.test(message)) {
    return 'Ensure Casimir.exe is running and CASIMIR_PIPE_PATH is correct.';
  }
  if (/asset|mount|WAV|MP3|URI/i.test(message)) {
    return (
      'Register and grant a Casimir virtual mount, then use its ' +
      'casimir-asset:// URI.'
    );
  }
  if (/entity|anchor|character/i.test(message)) {
    return 'Call list_assets and query_anchors, then reuse returned IDs.';
  }
  return `Inspect the ${tool} input schema and Casimir diagnostics.`;
}

function toolError(name, error) {
  return {
    isError: true,
    content: [{
      type: 'text',
      text: JSON.stringify({
        error: String(error?.message || error),
        tool: name,
        hint: errorHint(name, error),
      }),
    }],
  };
}

function validateAssetAudioUri(uri) {
  const value = String(uri || '');
  if (!/^casimir-asset:\/\/[^/?#\0]+\/[^?#\0]+\.(?:wav|mp3)$/i.test(value)) {
    throw new TypeError(
      'uri must be an authorized casimir-asset:// WAV or MP3 URI',
    );
  }
  return value;
}

async function executeLegacyTool(name, args) {
  switch (name) {
    case 'casimir_open_scene': {
      const url = validateNavigationUrl(args.url);
      if (args.mode) {
        await callCasimirPipe({ method: 'set_mode', mode: String(args.mode) });
      }
      const res = await callCasimirPipe({
        method: args.newTab ? 'open_tab' : 'navigate',
        url,
      });
      return textResult(res);
    }

    case 'casimir_set_graphics': {
      const payload = Object.assign({ method: 'set_config' }, args);
      return textResult(await callCasimirPipe(payload));
    }

    case 'casimir_get_diagnostics': {
      const state = await callCasimirPipe({ method: 'status' });
      const bundle = args.exportBundle
        ? await callCasimirPipe({ method: 'diag_bundle' })
        : null;
      return textResult(bundle ? { state, bundle } : state);
    }

    case 'casimir_capture_frame': {
      const view = String(args.view || 'final').toLowerCase();
      const previousState = await callCasimirPipe({ method: 'status' });
      const previousConfig = previousState?.config || {};
      let modifiedView = false;
      if (view === 'split') {
        await callCasimirPipe({
          method: 'set_config',
          debugView: 0,
          splitCompare: 1,
          splitRatio: typeof args.splitRatio === 'number'
            ? args.splitRatio
            : 0.5,
        });
        modifiedView = true;
      } else if (view in DEBUG_VIEW_MAP) {
        await callCasimirPipe({
          method: 'set_config',
          debugView: DEBUG_VIEW_MAP[view],
          splitCompare: 0,
        });
        modifiedView = true;
      }
      const waitMs = typeof args.waitMs === 'number' ? args.waitMs : 250;
      if (waitMs > 0) await sleep(waitMs);
      const dump = await callCasimirPipe({ method: 'dump_frame' }, 10000);
      if (modifiedView && previousConfig) {
        await callCasimirPipe({
          method: 'set_config',
          debugView: previousConfig.debugView ?? 0,
          splitCompare: previousConfig.splitCompare ?? 0,
          splitRatio: previousConfig.splitRatio ?? 0.5,
        }).catch(() => {});
      }
      if (!dump.ok || !dump.prefix) {
        throw new Error(`Frame capture failed: ${JSON.stringify(dump)}`);
      }
      const outputPath = `${dump.prefix}_out.bmp`;
      const originalPath = `${dump.prefix}_orig.bmp`;
      const bmpPath = fs.existsSync(outputPath) ? outputPath : originalPath;
      if (!fs.existsSync(bmpPath)) {
        throw new Error(`Dump succeeded but BMP file is missing`);
      }
      const pngBuffer = bmpBufferToPngBuffer(fs.readFileSync(bmpPath));
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              ok: true,
              view,
              prefix: dump.prefix,
              pngBytes: pngBuffer.length,
            }),
          },
          {
            type: 'image',
            data: pngBuffer.toString('base64'),
            mimeType: 'image/png',
          },
        ],
      };
    }

    case 'casimir_list_mounted_assets': {
      const result = await callCasimirPipe({
        method: 'mounts_list',
      }).catch(() => ({
        ok: true,
        mounts: [],
        note: 'No authorized mounts are registered.',
      }));
      return textResult(result);
    }

    case 'casimir_render_video': {
      const payload = {
        method: args.mode === 'realtime'
          ? 'video_start'
          : 'video_render_offline',
        mode: args.mode || 'offline',
        codec: args.codec || 'hevc10',
        res: args.res || '1280x720',
        fps: args.fps || 30,
        duration: args.duration || 2,
        spp: args.spp || 4,
        out: args.out || 'captures/casimir_mcp_render.mp4',
      };
      const started = await callCasimirPipe(payload);
      if (!started.ok) throw new Error(JSON.stringify(started));
      if (args.waitForCompletion === false) return textResult(started);
      const deadline = Date.now() +
        Math.max(15000, payload.duration * 6000 + 15000);
      await sleep(300);
      let lastStatus = null;
      while (Date.now() < deadline) {
        lastStatus = await callCasimirPipe({ method: 'video_status' });
        if (!lastStatus.active && !lastStatus.coordinating) break;
        await sleep(250);
      }
      return textResult({
        ok: true,
        out: payload.out,
        status: lastStatus,
      });
    }

    default:
      throw new Error(`Unknown legacy tool: ${name}`);
  }
}

async function executeDirectorTool(name, args) {
  const bridge = requestDirectorBridge();
  switch (name) {
    case 'list_assets': {
      const assets = await bridge.callDirectorMethod('listAssets', []);
      let mounts = null;
      if (args.includeMounts === true) {
        mounts = await callCasimirPipe({ method: 'mounts_list' })
          .catch(() => ({ ok: false, mounts: [] }));
      }
      return textResult({ assets, mounts });
    }

    case 'query_anchors': {
      const anchors = await bridge.callDirectorMethod(
        'queryAnchors',
        [args],
      );
      return textResult({ anchors });
    }

    case 'spawn_entity':
      return textResult(await bridge.callDirectorMethod(
        'spawnEntity',
        [args],
      ));

    case 'attach_jolt_body':
      return textResult(await bridge.callDirectorMethod(
        'attachJoltBody',
        [args.entityId, args],
      ));

    case 'set_anim_pose':
      return textResult(await bridge.callDirectorMethod(
        'setAnimPose',
        [args.entityId, args],
      ));

    case 'set_look_at':
      return textResult(await bridge.callDirectorMethod(
        'setLookAt',
        [args.entityId, args.target, args],
      ));

    case 'add_audio_lipsync': {
      const normalized = {
        ...args,
        uri: validateAssetAudioUri(args.uri),
      };
      return textResult(await bridge.callDirectorMethod(
        'addAudioLipsync',
        [normalized],
        120000,
      ));
    }

    case 'set_camera_shot':
      return textResult(await bridge.callDirectorMethod(
        'setCameraShot',
        [args],
      ));

    case 'capture_preview': {
      const preview = await bridge.captureDirectorPreviewPng(args);
      const metadata = {
        width: preview.width,
        height: preview.height,
        bytes: preview.bytes,
        mode: preview.mode,
        url: preview.url,
        timeSec: preview.timeSec,
        captureMethod: preview.captureMethod,
        captureError: preview.captureError || null,
        analysis: preview.analysis,
        renderedFrames: preview.renderedFrames,
        sha256: crypto
          .createHash('sha256')
          .update(preview.pngBuffer)
          .digest('hex'),
      };
      if (preview.mode === 'director') {
        const telemetry = await bridge.callDirectorMethod(
          'getTelemetry',
          [],
          30000,
        );
        metadata.activeShot = telemetry?.activeShot || null;
        metadata.entityCount = Number(telemetry?.entityCount || 0);
      } else {
        metadata.activeShot = null;
        metadata.entityCount = null;
      }
      if (args.includeTelemetry === true) {
        const [pageTelemetry, hostStatus] = await Promise.all([
          preview.runtimeTelemetry
            ? Promise.resolve(preview.runtimeTelemetry)
            : bridge.getRuntimeTelemetry(30000).catch((error) => ({
              health: null,
              page: null,
              jolt: null,
              error: String(error?.message || error),
            })),
          callCasimirPipe({ method: 'status' }).catch((error) => ({
            error: String(error?.message || error),
          })),
        ]);
        metadata.telemetry = {
          page: pageTelemetry,
          host: hostStatus?.error
            ? { error: hostStatus.error }
            : {
              brand: hostStatus?.brand ?? null,
              version: hostStatus?.version ?? null,
              currentUrl: hostStatus?.currentUrl ?? null,
              nativeGpu: {
                valid: hostStatus?.nativeGpu?.valid === true,
                deviceName: hostStatus?.nativeGpu?.deviceName ?? '',
                dxrTier: Number(hostStatus?.nativeGpu?.dxrTier || 0),
                errorSeq: Number(hostStatus?.nativeGpu?.errorSeq || 0),
                lastError: hostStatus?.nativeGpu?.lastError ?? '',
              },
              passes: Array.isArray(hostStatus?.gpuPassTimings?.passes)
                ? hostStatus.gpuPassTimings.passes.map((pass) => ({
                  name: String(pass?.name || ''),
                  gpuMs: Number(pass?.gpuMs || 0),
                }))
                : [],
            },
        };
      }
      return {
        content: [
          {
            type: 'image',
            data: preview.pngBuffer.toString('base64'),
            mimeType: 'image/png',
          },
          {
            type: 'text',
            text: JSON.stringify(metadata),
          },
        ],
      };
    }

    case 'render_offscreen':
      return textResult(await bridge.renderDirectorOffscreen(args));

    case 'get_telemetry': {
      const [telemetry, hostStatus] = await Promise.all([
        bridge.callDirectorMethod('getTelemetry', []),
        callCasimirPipe({ method: 'status' }),
      ]);
      return textResult({
        ...telemetry,
        hostStatus,
      });
    }

    default:
      throw new Error(`Unknown director tool: ${name}`);
  }
}

export async function executeTool(name, args = {}) {
  if (!TOOL_NAMES.has(name)) {
    throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32601 });
  }
  if (args == null) args = {};
  if (typeof args !== 'object' || Array.isArray(args)) {
    throw new TypeError('Tool arguments must be a JSON object');
  }
  if (name.startsWith('casimir_')) {
    return executeLegacyTool(name, args);
  }
  return executeDirectorTool(name, args);
}

function jsonRpcError(id, code, message) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: { code, message },
  };
}

export async function handleJsonRpcMessage(msg) {
  if (!msg || msg.jsonrpc !== '2.0' || !msg.method) {
    return jsonRpcError(msg?.id, -32600, 'Invalid JSON-RPC 2.0 request');
  }
  const isNotification = msg.id === undefined;
  try {
    switch (msg.method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            protocolVersion: PROTOCOL_VERSION,
            capabilities: {
              tools: { listChanged: false },
            },
            serverInfo: SERVER_INFO,
            instructions:
              'Use the semantic director tools to discover assets and anchors, ' +
              'build a scene, inspect capture_preview images, reframe, and then ' +
              'render a deterministic movie.',
          },
        };
      case 'notifications/initialized':
      case 'initialized':
        return null;
      case 'ping':
        return { jsonrpc: '2.0', id: msg.id, result: {} };
      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id: msg.id,
          result: { tools: TOOLS },
        };
      case 'tools/call': {
        const toolName = String(msg.params?.name || '');
        try {
          const result = await executeTool(
            toolName,
            msg.params?.arguments || {},
          );
          return { jsonrpc: '2.0', id: msg.id, result };
        } catch (error) {
          return {
            jsonrpc: '2.0',
            id: msg.id,
            result: toolError(toolName, error),
          };
        }
      }
      default:
        if (isNotification) return null;
        return jsonRpcError(msg.id, -32601, `Method not found: ${msg.method}`);
    }
  } catch (error) {
    if (isNotification) return null;
    return jsonRpcError(msg.id, error.code || -32000, String(
      error?.message || error,
    ));
  }
}

export async function closeMcpRuntime() {
  closeDirectorBridge();
}

export function startStdioServer() {
  let buffer = '';
  let queue = Promise.resolve();
  let ended = false;
  process.stdin.setEncoding('utf8');

  const handleLine = async (line) => {
    if (!line) return;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch (error) {
      process.stdout.write(
        `${JSON.stringify(jsonRpcError(null, -32700, error.message))}\n`,
      );
      return;
    }
    const response = await handleJsonRpcMessage(parsed);
    if (response) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  };

  process.stdin.on('data', (chunk) => {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      queue = queue.then(() => handleLine(line)).catch((error) => {
        process.stderr.write(`[casimir-mcp] ${error.stack || error}\n`);
      });
    }
  });

  const shutdown = async () => {
    if (ended) return;
    ended = true;
    if (buffer.trim()) {
      const line = buffer.trim();
      buffer = '';
      await queue;
      await handleLine(line);
    }
    await queue;
    await closeMcpRuntime();
  };
  process.stdin.on('end', () => {
    shutdown().catch((error) => {
      process.stderr.write(`[casimir-mcp] shutdown: ${error.stack || error}\n`);
    });
  });
  process.stdin.on('error', (error) => {
    process.stderr.write(`[casimir-mcp] stdin: ${error.stack || error}\n`);
  });
  return { shutdown };
}

export function startHttpServer(
  port = 3190,
  host = '127.0.0.1',
  options = {},
) {
  const configuredToken = String(
    process.env.CASIMIR_MCP_HTTP_TOKEN || '',
  ).trim();
  const optionToken = String(options.token || '').trim();
  const generatedToken = !configuredToken && !optionToken;
  const accessToken =
    optionToken || configuredToken || resolveHttpAccessToken(process.env);
  const logAccessToken = options.logToken === true ||
    (generatedToken && options.logToken !== false);
  const requestIsAuthorized = (req) => {
    const header = req.headers.authorization;
    if (typeof header !== 'string' ||
        header.slice(0, 7).toLowerCase() !== 'bearer ') {
      return false;
    }
    const supplied = Buffer.from(header.slice(7));
    const expected = Buffer.from(accessToken);
    return supplied.length === expected.length &&
      crypto.timingSafeEqual(supplied, expected);
  };
  const server = http.createServer((req, res) => {
    if (!isAllowedHttpHost(req.headers.host)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }
    const allowedOrigin = loopbackCorsOrigin(req.headers.origin);
    if (allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, Mcp-Session-Id',
    );
    if (!requestIsAuthorized(req)) {
      res.writeHead(401, {
        'Content-Type': 'text/plain; charset=utf-8',
        'WWW-Authenticate': 'Bearer',
      });
      res.end('Unauthorized');
      return;
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method === 'GET' &&
        (req.url === '/health' || req.url === '/mcp')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ok: true,
        server: SERVER_INFO,
        transport: 'streamable-http',
      }));
      return;
    }
    if (req.method === 'POST' && (req.url === '/mcp' || req.url === '/')) {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk.toString('utf8');
        if (body.length > 8 * 1024 * 1024) req.destroy();
      });
      req.on('end', async () => {
        try {
          const parsed = JSON.parse(body);
          const response = await handleJsonRpcMessage(parsed);
          if (!response) {
            res.writeHead(202);
            res.end();
          } else {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(response));
          }
        } catch (error) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(
            jsonRpcError(null, -32700, String(error?.message || error)),
          ));
        }
      });
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      if (logAccessToken) {
        process.stderr.write(
          `[casimir-mcp] HTTP bearer token: ${accessToken}\n`,
        );
      }
      resolve(server);
    });
  });
}

export const PUBLIC_TOOLS = TOOLS.map((tool) => ({
  ...tool,
  inputSchema: structuredClone(tool.inputSchema),
}));
