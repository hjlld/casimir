import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { runPage, assertNoOwnedProcesses } from './lib/s5_e2e_runner.mjs';
import {
  CORE, MOUNT_PATH, parseMp4, prepareMount, writeSpeechWav,
} from './lib/s6_1_gate_helpers.mjs';
import { runMcpGate } from './lib/s6_1_mcp_gate.mjs';

const hardwareOnly = process.argv.includes('--hardware-only');
const output = path.join(CORE, 'captures', 'TASK_OPENSDK_V2_S6_1_GATES_RESULT.json');
const results = { startedAt: new Date().toISOString(), gates: {}, pass: false };

async function gateA() {
  fs.mkdirSync(MOUNT_PATH, { recursive: true });
  for (const name of ['out_h264_av.mp4', 'out_hevc10.mp4']) {
    fs.rmSync(path.join(MOUNT_PATH, name), { force: true });
  }
  const wav = writeSpeechWav(path.join(MOUNT_PATH, 'speech.wav'));
  const recorded = await runPage({
    page: 's6_1_export_page.mjs', port: 19641, beforeNavigate: prepareMount,
  });
  const page = recorded.result;
  assert.equal(page.pass, true, JSON.stringify(page));
  const h264 = page.h264; const hevc = page.hevc;
  for (const [codec, stats, frames] of [['h264', h264, 12], ['hevc-10bit', hevc, 8]]) {
    assert.equal(stats.zeroCopyInput, true, `${codec} zeroCopyInput`);
    assert.equal(stats.cpuPixelReadback, false, `${codec} cpuPixelReadback`);
    assert.equal(stats.encodedFrames, frames, `${codec} encodedFrames`);
    assert.equal(stats.droppedFrames, 0, `${codec} droppedFrames`);
    assert.equal(stats.gpuError?.seq, 0, `${codec} gpuError`);
    assert.equal(stats.outputPath, `casimir-asset://s6-export/out_${codec === 'h264' ? 'h264_av' : 'hevc10'}.mp4`);
  }
  for (const restore of [page.restoreAfterH264, page.restoreAfterHevc]) {
    assert.ok(Math.abs(restore.aspect - 4 / 3) < 1e-6, 'camera aspect restored');
    assert.ok(restore.projectionError < 1e-6, 'projection restored');
    assert.equal(restore.width, 800); assert.equal(restore.height, 600);
  }
  const h264Mp4 = parseMp4(path.join(MOUNT_PATH, 'out_h264_av.mp4'));
  const hevcMp4 = parseMp4(path.join(MOUNT_PATH, 'out_hevc10.mp4'));
  for (const mp4 of [h264Mp4, hevcMp4]) {
    assert.ok(mp4.sizeBytes > 1024);
    assert.equal(mp4.hasFtyp && mp4.hasMoov && mp4.hasMdat, true, JSON.stringify(mp4));
  }
  assert.ok(h264Mp4.audioTracks >= 1 && h264Mp4.videoTracks >= 1, JSON.stringify(h264Mp4));
  assert.ok(hevcMp4.videoSampleEntries >= 1, JSON.stringify(hevcMp4));
  const decoded = [];
  for (const [index, frame] of [1, 6, 12].entries()) {
    const decodedPage = await runPage({
      page: 's6_1_decode_page.mjs', query: `frame=${frame}`, port: 19642 + index,
      beforeNavigate: prepareMount, dump: true, boxes: { center: [160, 90, 320, 180] },
    });
    assert.equal(decodedPage.result.pass, true, JSON.stringify(decodedPage.result));
    const center = decodedPage.numeric.regions.center;
    assert.ok(center.luminance > 0.1, `frame ${frame} luminance ${center.luminance}`);
    assert.equal(decodedPage.result.lastError.seq, 0);
    decoded.push({ frame, currentFrame: decodedPage.result.currentFrame,
      luminance: center.luminance, rgb: center.rgb, digest: decodedPage.numeric.pixelDigest });
  }
  assert.ok(new Set(decoded.map((frame) => frame.digest)).size >= 2, 'decoded frames lack temporal motion');
  return { pass: true, wav, h264, hevc, restore: [page.restoreAfterH264, page.restoreAfterHevc],
    mp4: { h264: h264Mp4, hevc10: hevcMp4 }, decoded };
}

async function gateC() {
  const run = await runPage({
    page: 's6_1_glsl_page.mjs', port: 19646, dump: true,
    boxes: { center: [160, 90, 320, 180] },
  });
  const page = run.result;
  assert.equal(page.pass, true, JSON.stringify(page));
  assert.equal(page.resultPass, true, JSON.stringify(page));
  assert.equal(page.valid.lastError.seq, 0);
  assert.ok(run.numeric.regions.center.luminance > 0.1);
  assert.equal(page.rejections.length, 4);
  assert.equal(page.rejections[3].ok, false);
  assert.ok(page.framesAfter >= page.framesBefore + 4);
  return { pass: true, valid: page.valid, rejections: page.rejections,
    framesBefore: page.framesBefore, framesAfter: page.framesAfter,
    numeric: run.numeric.regions.center, postError: page.postError };
}

function command(args, cwd) {
  const run = spawnSync(args[0], args.slice(1), {
    cwd, encoding: 'utf8', windowsHide: true, timeout: 240000,
    maxBuffer: 32 * 1024 * 1024,
  });
  return { exitCode: run.status, stdoutTail: String(run.stdout).slice(-1000),
    stderrTail: String(run.stderr).slice(-1000) };
}

async function gateD() {
  const run = command([process.execPath, 'tests/e2e_d2_gpu_examples_sweep.mjs'], CORE + '\\open_sdk');
  const report = JSON.parse(fs.readFileSync(
    path.join(CORE, 'captures', 'TASK_SDK_DOCS_D2_HARDWARE.json'), 'utf8'));
  assert.equal(run.exitCode, 0, JSON.stringify(run));
  assert.equal(report.pass, true);
  return { pass: true, run, examples: report.samples };
}

function gateE() {
  const npm = (script) => command([process.env.ComSpec ?? 'cmd.exe', '/d', '/s', '/c', script],
    path.join(CORE, 'open_sdk'));
  const commands = {
    types: npm('npm run check:types'),
    tests: npm('npm test'),
    pix: command([process.execPath, 'tools/casimir-pix-mcp/index.mjs', '--self-test'], path.join(CORE, 'open_sdk')),
  };
  const pass = Object.values(commands).every((entry) => entry.exitCode === 0);
  assert.equal(pass, true, JSON.stringify(commands));
  return { pass, commands };
}

try {
  const onlyGate = process.argv.find((value) => value.startsWith('--gate='))?.slice(7) ?? '';
  if (!onlyGate || onlyGate === 'A') {
    results.gates['S6-A'] = await gateA();
    assertNoOwnedProcesses();
  }
  if (!onlyGate || onlyGate === 'B') {
    results.gates['S6-B'] = await runMcpGate();
    assertNoOwnedProcesses();
  }
  if (!onlyGate || onlyGate === 'C') {
    results.gates['S6-C'] = await gateC();
    assertNoOwnedProcesses();
  }
  if (!hardwareOnly) {
    results.gates['S6-D'] = await gateD();
    results.gates['S6-E'] = gateE();
  }
  const required = onlyGate ? [`S6-${onlyGate}`] : ['S6-A', 'S6-B', 'S6-C'];
  results.pass = required.every((name) => results.gates[name]?.pass === true) &&
    (hardwareOnly || (results.gates['S6-D']?.pass && results.gates['S6-E']?.pass));
} catch (error) {
  results.error = String(error?.stack ?? error);
  results.pass = false;
} finally {
  results.completedAt = new Date().toISOString();
  results.remainingOwnedProcesses = assertNoOwnedProcesses();
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, `${JSON.stringify(results, null, 2)}\n`);
  console.log(JSON.stringify({ pass: results.pass, error: results.error ?? null, output }));
  process.exitCode = results.pass ? 0 : 1;
}
