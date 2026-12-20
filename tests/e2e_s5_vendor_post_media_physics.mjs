import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertNoOwnedProcesses, runPage } from './lib/s5_e2e_runner.mjs';
import { runVideoGate } from './e2e_s5_video_gate.mjs';
import { isVendoredThreeFile } from './lib/vendor_paths.mjs';

const SDK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE = path.resolve(SDK, '..');
const RESULTS = path.join(CORE, 'captures', 'TASK_OPENSDK_V2_S5_1_RESULTS.json');
const report = { startedAt: new Date().toISOString(), gates: {} };
let port = 19600;
const nextPort = () => port++;
const page = (name, query = '', options = {}) => runPage({
  page: name, query, port: nextPort(), ...options,
});
const luminanceDelta = (a, b) => (b.luminance - a.luminance) * 255;

async function gateA() {
  const vendor = {};
  for (const backend of ['dlss', 'rr', 'fsr', 'reflex']) {
    const run = await page('e2e_s5_vendor_page.mjs', `backend=${backend}`, {
      dump: backend !== 'reflex', boxes: { center: [240, 180, 160, 120] },
    });
    assert.equal(run.result.pass, true, `${backend}: ${JSON.stringify(run.result)}`);
    assert.equal(run.result.error.seq, 0);
    if (backend === 'rr') assert.equal(run.result.dxrDispatched, true);
    if (backend !== 'reflex') {
      assert.ok(run.numeric.regions.center.luminance > 0.02, `${backend} output is black`);
    }
    vendor[backend] = { ...run.result, pixel: run.numeric?.regions.center || null };
  }
  assert.equal(vendor.dlss.evaluated, true);
  assert.equal(vendor.rr.evaluated, true);
  assert.equal(vendor.fsr.evaluated, true);
  assert.equal(vendor.reflex.beforeDispose.reflexMode, 2);
  assert.equal(vendor.reflex.adapter.reflexMode, 0);
  return { pass: true, vendor };
}

async function postOffOn(scenario, query = '', boxes = {}) {
  const off = await page('e2e_s5_post_numeric_page.mjs',
    `scenario=${scenario}&on=0&${query}`, { dump: true, boxes });
  const on = await page('e2e_s5_post_numeric_page.mjs',
    `scenario=${scenario}&on=1&${query}`, { dump: true, boxes });
  assert.equal(off.result.pass, true, JSON.stringify(off.result));
  assert.equal(on.result.pass, true, JSON.stringify(on.result));
  return { off, on };
}

async function gateB() {
  const result = {};
  const bloom = await postOffOn('bloom', '', { halo: [124, 240, 20, 10] });
  const bloomDelta = luminanceDelta(bloom.off.numeric.regions.halo, bloom.on.numeric.regions.halo);
  assert.ok(bloomDelta > 8, `bloom halo delta ${bloomDelta}`);
  assert.ok(bloom.on.result.bloomStats.transientHeapBytes > 0);
  assert.ok(bloom.on.result.bloomStats.transientSavedBytes > 0);
  result.bloom = { pass: true, halo8BitDelta: bloomDelta, stats: bloom.on.result.bloomStats };

  const autoBoxes = { center: [240, 180, 160, 120], corner: [10, 10, 40, 40] };
  const dim = await page('e2e_s5_post_numeric_page.mjs',
    'scenario=auto&intensity=0.15&tone=aces', { dump: true, boxes: autoBoxes });
  const bright = await page('e2e_s5_post_numeric_page.mjs',
    'scenario=auto&intensity=8&tone=aces', { dump: true, boxes: autoBoxes });
  assert.ok(dim.result.exposure > bright.result.exposure,
    `exposure not monotonic: ${dim.result.exposure} <= ${bright.result.exposure}`);
  result.autoExposure = { pass: true, dim: dim.result.exposure, bright: bright.result.exposure };
  result.toneMapping = {};
  for (const tone of ['aces', 'agx', 'reinhard']) {
    const run = tone === 'aces' ? bright : await page('e2e_s5_post_numeric_page.mjs',
      `scenario=auto&intensity=8&tone=${tone}`, { dump: true, boxes: autoBoxes });
    const { center, corner } = run.numeric.regions;
    assert.ok(center.luminance > 0.01 && corner.luminance > 0.01,
      `${tone} frame regions are black`);
    assert.ok(center.luminance <= 1 && corner.luminance <= 1);
    result.toneMapping[tone] = { pass: true, center, corner, exposure: run.result.exposure };
  }
  const customBoxes = { center: [160, 120, 320, 240] };
  const custom = await postOffOn('custom', '', customBoxes);
  const customDelta = custom.on.numeric.regions.center.luminance -
    custom.off.numeric.regions.center.luminance;
  assert.ok(customDelta > 0.25, `custom uniform tint delta ${customDelta}`);
  result.hlslUniform = { pass: true, luminanceDelta: customDelta };

  const fxaa = await postOffOn('fxaa');
  assert.notEqual(fxaa.on.numeric.pixelDigest, fxaa.off.numeric.pixelDigest);
  result.fxaa = { pass: true, digestChanged: true };
  const dofBoxes = { near: [0, 0, 120, 480], focus: [250, 0, 140, 480],
    far: [430, 0, 210, 480] };
  const dof = await postOffOn('dof', '', dofBoxes);
  assert.ok(dof.on.numeric.regions.near.luminanceVariance <
    dof.off.numeric.regions.near.luminanceVariance * 0.75);
  assert.ok(dof.on.numeric.regions.far.luminanceVariance <
    dof.off.numeric.regions.far.luminanceVariance * 0.75);
  assert.ok(Math.abs(dof.on.numeric.regions.focus.luminanceVariance -
    dof.off.numeric.regions.focus.luminanceVariance) < 0.005);
  result.dof = { pass: true, off: dof.off.numeric.regions, on: dof.on.numeric.regions };

  for (const scenario of ['motion', 'taa']) {
    const pair = await postOffOn(scenario);
    assert.notEqual(pair.on.numeric.pixelDigest, pair.off.numeric.pixelDigest,
      `${scenario} produced no frame delta`);
    result[scenario] = { pass: true, offDigest: pair.off.numeric.pixelDigest,
      onDigest: pair.on.numeric.pixelDigest };
  }
  const vrs = await page('e2e_s5_shader_page.mjs');
  assert.equal(vrs.result.pass, true, JSON.stringify(vrs.result));
  assert.equal(vrs.result.vrs.rateWidth, 20);
  assert.equal(vrs.result.vrs.rateHeight, 15);
  result.vrsAndPostChain = { pass: true, frameCount: vrs.result.frame,
    vrs: vrs.result.vrs, errors: vrs.result.errors.length };
  return { pass: true, ...result };
}

async function gateD() {
  const run = await page('e2e_s5_physics_page.mjs', '', {
    dump: true, boxes: { center: [200, 140, 240, 200] },
  });
  assert.equal(run.result.pass, true, JSON.stringify(run.result));
  assert.equal(run.result.gpuError.seq, 0);
  assert.ok(run.result.contacts > 0 && run.result.raycast);
  assert.ok(run.numeric.regions.center.luminance > 0.01);
  return { ...run.result, numeric: run.numeric, pass: true };
}

function gateE() {
  const files = [];
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.name.endsWith('.mjs')) files.push(file);
    }
  };
  walk(path.join(SDK, 'packages'));
  walk(path.join(SDK, 'tests'));
  const over = files.filter((file) => !isVendoredThreeFile(file)).map((file) => ({
    file, lines: fs.readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\r\n]*/g, '')
      .split(/\r?\n/).filter((line) => {
        const value = line.trim();
        return value.endsWith(';') || value.startsWith('return ') ||
          /^(?:if|for|while|switch|catch)\s*\(/.test(value) ||
          /^(?:export )?(?:class|function|const|let)\b.*\{$/.test(value);
      }).length,
  })).filter(({ lines }) => lines >= 500);
  assert.deepEqual(over, []);
  let hostHits = 0;
  const walkThree = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) walkThree(file);
      else if (entry.name.endsWith('.mjs')) {
        const text = fs.readFileSync(file, 'utf8');
        hostHits += (text.match(/window\.casimir|globalThis\.chromeUnlimited/g) || []).length;
      }
    }
  };
  walkThree(path.join(SDK, 'packages', 'three'));
  assert.equal(hostHits, 0);
  const nonVendored = files.filter((file) => !isVendoredThreeFile(file));
  return { pass: true, scannedMjs: files.length, maxEffectiveLines: Math.max(...nonVendored.map((file) =>
    fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((line) => {
      const value = line.trim();
      return value.length > 0 && !value.startsWith('//');
    }).length)), hostHits };
}

try {
  const ordered = [
    ['S5-A', gateA], ['S5-B', gateB], ['S5-C', runVideoGate],
    ['S5-D', gateD], ['S5-E', gateE],
  ];
  const gateFilter = process.argv.find((argument) => argument.startsWith('--gates='))?.slice(8)
    .split(',').map((name) => `S5-${name.toUpperCase()}`).filter(Boolean);
  for (const [name, run] of ordered.filter(([entry]) => !gateFilter || gateFilter.includes(entry))) {
    const started = Date.now();
    process.stderr.write(`[S5 combined] starting ${name}\n`);
    try {
      report.gates[name] = await run();
    } catch (error) {
      report.gates[name] = { pass: false, error: String(error?.stack || error) };
    }
    report.gates[name].durationMs = Date.now() - started;
    process.stderr.write(`[S5 combined] completed ${name} in ${report.gates[name].durationMs}ms\n`);
  }
  report.remainingOwnedProcesses = assertNoOwnedProcesses();
  report.overallPass = Object.values(report.gates).every((gate) => gate.pass === true);
} catch (error) {
  report.overallPass = false;
  report.error = String(error?.stack || error);
} finally {
  report.completedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(RESULTS), { recursive: true });
  fs.writeFileSync(RESULTS, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ overallPass: report.overallPass,
    remainingOwnedProcesses: report.remainingOwnedProcesses, results: RESULTS }, null, 2));
}
process.exitCode = report.overallPass === true ? 0 : 1;
