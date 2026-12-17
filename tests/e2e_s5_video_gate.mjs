import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertNoOwnedProcesses, runPage } from './lib/s5_e2e_runner.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MOUNT = path.join(ROOT, 'captures', 's5_video_mount');
const ID = 's5-video';

async function mount({ origin }) {
  await callCasimirPipe({ method: 'mounts_remove', id: ID }, 5000).catch(() => null);
  const added = await callCasimirPipe({ method: 'mounts_add', id: ID,
    label: 'OpenSDK S5 video', format: 'captures', path: MOUNT }, 15000);
  assert.equal(added.ok, true, JSON.stringify(added));
  const granted = await callCasimirPipe({ method: 'mounts_grant', id: ID, origin }, 15000);
  assert.equal(granted.ok, true, JSON.stringify(granted));
}

async function callCasimirPipe(request, timeout) {
  const client = await import('../../scripts/lib/casimir_pipe_client.mjs');
  return client.callCasimirPipe(request, timeout);
}

export async function runVideoGate() {
  fs.mkdirSync(MOUNT, { recursive: true });
  const output = path.join(MOUNT, 'gate.mp4');
  if (fs.existsSync(output)) fs.rmSync(output, { force: true });
  const record = await runPage({ page: 'e2e_s5_video_record_page.mjs',
    port: 19531, beforeNavigate: mount });
  assert.equal(record.result.pass, true, JSON.stringify(record.result));
  assert.equal(record.result.stats.encodedFrames, 12);
  assert.ok(fs.statSync(output).size > 0, 'recorded MP4 is empty');
  const frames = [];
  for (const [index, frame] of [1, 5, 9, 13].entries()) {
    const run = await runPage({ page: 'e2e_s5_video_playback_page.mjs',
      query: `frame=${frame}`, port: 19532 + index, beforeNavigate: mount, dump: true,
      boxes: { center: [240, 160, 160, 160] } });
    assert.equal(run.result.pass, true, JSON.stringify(run.result));
    const rgb = run.numeric.regions.center.rgb;
    const dominant = index === 0 || index === 3 ? rgb[0] > rgb[1] + 80 / 255 &&
      rgb[0] > rgb[2] + 80 / 255 :
      index === 1 ? rgb[1] > rgb[0] + 80 / 255 && rgb[1] > rgb[2] + 80 / 255 :
      rgb[2] > rgb[0] + 80 / 255 && rgb[2] > rgb[1] + 80 / 255;
    assert.equal(dominant, true, `frame ${frame} RGB ${rgb.join(',')}`);
    frames.push({ requested: frame, currentFrame: run.result.currentFrame,
      handle: run.result.handle, rgb, dominant });
  }
  const remainingOwnedProcesses = assertNoOwnedProcesses();
  return { pass: true, output, fileSizeBytes: fs.statSync(output).size,
    encodedFrames: record.result.stats.encodedFrames,
    recorder: record.result.stats, frames, remainingOwnedProcesses };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await runVideoGate();
  console.log(JSON.stringify(result, null, 2));
}
