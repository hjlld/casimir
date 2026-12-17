import fs from 'node:fs';
import {
  analyzeFrame, captureInPageExpression, readBmpNumericBuffer,
} from './frame-metrics.mjs';
import { callCasimirPipe } from './pipe-client.mjs';

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function ensureRenderedFrame(client) {
  await client.evaluate(`async () => {
    const state = globalThis.__sampleState || globalThis.__casimirDirectorStage || {};
    const renderer = state.renderer || state.stage?.renderer ||
      globalThis.__casimirRenderer;
    const device = renderer?.device || state.device || globalThis.__casimirDevice;
    for (let index = 0; index < 2; index++) {
      device?.pumpFrame?.();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return {
      framesExecuted: device?.getAdapterInfo?.()?.framesExecuted ?? null,
      errorSeq: device?.getLastError?.()?.seq ?? null,
    };
  }`);
}

function numericDumpPaths(prefix) {
  const normalized = String(prefix || '').replaceAll('\\\\', '\\');
  return {
    normalized,
    out: `${normalized}_out.bmp`,
    temporary: [`${normalized}_orig.bmp`, `${normalized}_out.bmp`],
  };
}

/**
 * Captures frame bytes through the page hook or native control pipe.
 * @param {CdpClient} client - Browser automation client.
 * @param {Parameters<typeof import('@casimir-gpu/mcp').captureNumericFrame>[1]} [args] - Timeout and dump-retention options.
 * @param {Parameters<typeof import('@casimir-gpu/mcp').captureNumericFrame>[2]} [dependencies] - Injectable pipe, clock, delay, and BMP reader.
 * @returns {ReturnType<typeof import('@casimir-gpu/mcp').captureNumericFrame>} Numeric image and frame metrics.
 * @throws {Error} When capture or analysis fails.
 */
export async function captureNumericFrame(
  client, args = {}, dependencies = {},
) {
  let hookError = null;
  try {
    const raw = await client.evaluate(captureInPageExpression(), [args]);
    const metrics = analyzeFrame(raw);
    return {
      ok: metrics.nanCount === 0, ...metrics, captureSource: 'page-hook',
      file: raw.file ?? null, metadata: raw.metadata ?? null,
    };
  } catch (error) {
    hookError = error;
  }
  const timeoutMs = Math.max(500, Number(args.timeoutMs) || 15000);
  const pipe = dependencies.pipe ?? callCasimirPipe;
  const delay = dependencies.sleep ?? sleep;
  const clock = dependencies.now ?? Date.now;
  const readBmp = dependencies.readBmp ?? readBmpNumericBuffer;
  await ensureRenderedFrame(client);
  let dump;
  try {
    dump = await pipe({ method: 'dump_frame' }, timeoutMs, dependencies.pipePath);
  } catch (error) {
    throw new Error(`Numeric capture failed: ${error.message}; page hook: ${
      hookError?.message ?? 'unavailable'}`);
  }
  if (!dump?.ok || !dump.prefix) {
    throw new Error(`dump_frame failed: ${dump?.error ?? 'missing dump prefix'}`);
  }
  const paths = numericDumpPaths(dump.prefix);
  const deadline = clock() + timeoutMs;
  while (clock() < deadline) {
    if (fs.existsSync(paths.out) && fs.statSync(paths.out).size > 54) break;
    await delay(25);
  }
  if (!fs.existsSync(paths.out) || fs.statSync(paths.out).size <= 54) {
    throw new Error(`dump_frame did not create a complete BMP: ${paths.out}`);
  }
  try {
    const metrics = readBmp(paths.out);
    const keep = args.keepDump === true;
    return {
      ok: metrics.nanCount === 0, ...metrics, captureSource: 'host-pipe',
      file: keep ? { path: paths.out, sizeBytes: fs.statSync(paths.out).size } : null,
      metadata: { dumpPrefix: paths.normalized, kept: keep },
    };
  } finally {
    if (args.keepDump !== true) {
      for (const file of paths.temporary) fs.rmSync(file, { force: true });
    }
  }
}
