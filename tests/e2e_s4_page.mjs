import { NativeRenderer } from '@casimir-gpu/three';
import { DXRShadowPass } from '@casimir-gpu/three/addons/passes/DXRShadowPass';
import { DXRReflectionPass } from '@casimir-gpu/three/addons/passes/DXRReflectionPass';
import { RTAOPass } from '@casimir-gpu/three/addons/passes/RTAOPass';
import { ReSTIRDIPass } from '@casimir-gpu/three/addons/passes/ReSTIRDIPass';
import { ReSTIRGIPass } from '@casimir-gpu/three/addons/passes/ReSTIRGIPass';
import { ATrousDenoisePass } from '@casimir-gpu/three/addons/passes/ATrousDenoisePass';
import { PathTracingPass } from '@casimir-gpu/three/addons/passes/PathTracingPass';
import { createS4Scene, S4ProbePass, settle, summarize,
  WIDTH, HEIGHT } from './e2e_s4_scene.mjs';

window.__s4Result = { running: true };
window.__s4Stage = 'init';
let renderer;
const meanAbsolute = (a, b) => {
  let sum = 0, count = 0;
  for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++)
    if (Number.isFinite(a[i+c]) && Number.isFinite(b[i+c]))
      sum += Math.abs(a[i+c] - b[i+c]), count++;
  return sum / count;
};

try {
  renderer = new NativeRenderer({ canvas: document.getElementById('c'),
    width: WIDTH, height: HEIGHT, pixelRatio: 1, clearColor: 0x05070a });
  const { device } = renderer;
  const setup = await createS4Scene(device);
  const { scene, camera, regions, compressedReady, project, region,
    ktx } = setup;
  window.__s4Regions = regions;
  const shadowRayquery = new DXRShadowPass({ id: 'ShadowRayQuery',
    mode: 'rayquery', lightIndex: 0, samplesPerPixel: 4, bias: 0.01 });
  const shadowRTPSO = new DXRShadowPass({ id: 'ShadowRTPSO',
    mode: 'rtpso', lightIndex: 0, samplesPerPixel: 4, bias: 0.01 });
  const reflection = new DXRReflectionPass({ maxRoughness: 0.3, bias: 0.01 });
  const ao = new RTAOPass({ samplesPerPixel: 4, radius: 1.1,
    temporalBlend: 0.8, bias: 0.01, intensity: 1 });
  const di = new ReSTIRDIPass({ bias: 0.01 });
  const gi = new ReSTIRGIPass({ bias: 0.01, maxDistance: 8 });
  const atrous = new ATrousDenoisePass({ iterations: 4, compose: true,
    restirGiPass: gi, restirDiPass: di, aoPass: ao,
    reflectionPass: reflection, shadowPass: shadowRayquery, bias: 0.01 });
  const passes = [shadowRayquery, shadowRTPSO, reflection, ao, di, gi, atrous];
  for (const pass of passes)
    renderer.renderGraph.insertPassBefore('CompositePass', pass);
  const probe = new S4ProbePass(device, 40);
  renderer.renderGraph.insertPassBefore('CompositePass', probe);
  window.__s4Stage = 'compile';
  await renderer.ready(scene);
  renderer.render(scene, camera);
  await settle(device, 3);
  for (const pass of [ao, di, gi, atrous]) {
    pass._frame = 0; pass._signature = ''; pass._historyValid = false;
    pass.sampleCount = 0; pass._reservoirIndex = 0;
  }

  async function frame(specs = []) {
    const registered = specs.map((spec, slot) => ({ ...spec, slot }));
    probe.queue.push(...registered);
    renderer.render(scene, camera);
    await settle(device, 3);
    const result = {};
    for (const spec of registered)
      result[spec.label] = await probe.read(spec.slot);
    return result;
  }
  const advances = async (count) => {
    for (let i = 0; i < count; i++) { renderer.render(scene, camera);
      await settle(device, 3); }
  };
  const view = (texture, roi, label, scalar = false) =>
    ({ texture, roi, label, scalar });
  const results = (raw, spec) => summarize(raw[spec.label],
    spec.scalar ? 1 : 3);

  window.__s4Stage = 'restir-first';
  const locator = await frame([
    view(() => gi.outputResource, [0,0,WIDTH,HEIGHT], 'gi'),
    view(renderer.gBuffer.albedoMetallic, [0,0,WIDTH,HEIGHT], 'material'),
  ]);
  let giCell = { x: 1, y: 1 }, giValue = -1;
  for (let y = 1; y < 31; y++) for (let x = 1; x < 31; x++) {
    const at = (y * 32 + x) * 4, value = locator.gi[at];
    if (locator.material[at] < 0.8 || locator.material[at+1] < 0.8 ||
        locator.material[at+2] < 0.8 || value <= giValue) continue;
    giCell = { x, y }; giValue = value;
  }
  regions.giStable = [giCell.x * 20 + 2, giCell.y * 15 + 1, 16, 13];
  for (const pass of [di, gi]) {
    pass._frame = 0; pass._signature = ''; pass._historyValid = false;
    pass.sampleCount = 0; pass._reservoirIndex = 0;
  }
  const firstSpecs = [
    view(() => di.outputResource, regions.direct, 'di'),
    view(() => gi.outputResource, regions.giStable, 'gi'),
  ];
  const firstRaw = await frame(firstSpecs);
  const diFirst = summarize(firstRaw.di), giFirst = summarize(firstRaw.gi);
  await advances(6);
  const eightSpecs = [
    ...firstSpecs,
    view(() => shadowRayquery.outputResource, regions.direct, 'sqDirect'),
    view(() => shadowRayquery.outputResource, regions.caster, 'sqCaster'),
    view(() => shadowRayquery.outputResource, regions.cutout, 'sqCutout'),
    view(() => shadowRayquery.outputResource, regions.noShadow, 'sqNoShadow'),
    view(() => shadowRTPSO.outputResource, regions.direct, 'rtDirect'),
    view(() => shadowRTPSO.outputResource, regions.caster, 'rtCaster'),
    view(() => shadowRTPSO.outputResource, regions.cutout, 'rtCutout'),
    view(() => shadowRTPSO.outputResource, regions.noShadow, 'rtNoShadow'),
    view(renderer.gBuffer.depth, [0,0,WIDTH,HEIGHT], 'depth', true),
    view(renderer.gBuffer.depth, [315,235,10,10], 'depthCenter', true),
    view(renderer.gBuffer.depth, regions.noCasterObject, 'noCasterDepth', true),
    view(() => reflection.outputResource, regions.mirror, 'reflection'),
    view(() => ao.outputResource, regions.aoCorner, 'aoCorner'),
    view(() => ao.outputResource, regions.aoFlat, 'aoFlat'),
    view(() => gi.outputResource, regions.redBleed, 'redBleed'),
    view(() => gi.outputResource, regions.greenBleed, 'greenBleed'),
    view(renderer.gBuffer.albedoMetallic, regions.greenBleed,
      'greenMaterial'),
    view(() => atrous.outputResource, regions.redBleed, 'denoised'),
    view(renderer._frameTarget, regions.mirror, 'initialFrame'),
    view(renderer.gBuffer.albedoMetallic, regions.direct, 'albedoDirect'),
    view(renderer.gBuffer.albedoMetallic, regions.caster, 'albedoCaster'),
    view(renderer.gBuffer.albedoMetallic, regions.mirror, 'albedoMirror'),
    view(renderer.gBuffer.albedoMetallic, regions.noCasterObject,
      'albedoNoCaster'),
    view(renderer.gBuffer.depth, regions.direct, 'depthDirect', true),
    view(renderer.gBuffer.depth, regions.caster, 'depthCaster', true),
    view(renderer.gBuffer.depth, regions.mirror, 'depthMirror', true),
    view(renderer.gBuffer.normalRoughness, regions.mirror,
      'normalMirror'),
    view(() => shadowRayquery.outputResource, [0,0,WIDTH,HEIGHT], 'sqGrid'),
    view(() => ao.outputResource, [0,0,WIDTH,HEIGHT], 'aoGrid'),
    view(() => reflection.outputResource, [0,0,WIDTH,HEIGHT],
      'reflectionGrid'),
    view(() => gi.outputResource, [0,0,WIDTH,HEIGHT], 'giGrid'),
    view(renderer.gBuffer.albedoMetallic, [0,0,WIDTH,HEIGHT],
      'materialGrid'),
    view(renderer.gBuffer.normalRoughness, [0,0,WIDTH,HEIGHT],
      'normalGrid'),
  ];
  const eighthRaw = await frame(eightSpecs);
  const diEighth = summarize(eighthRaw.di), giEighth = summarize(eighthRaw.gi);
  const metrics = {};
  for (const spec of eightSpecs.slice(2))
    metrics[spec.label] = summarize(eighthRaw[spec.label],
      spec.scalar ? 1 : 3);
  let rawGi = summarize(eighthRaw.redBleed);
  metrics.redBleed = rawGi;
  metrics.greenBleed = summarize(eighthRaw.greenBleed);
  const shadowRows = [];
  const aoRows = [], reflectionRows = [];
  for (let y = 0; y < 32; y++) {
    let row = '', aoRow = '', reflectionRow = '';
    for (let x = 0; x < 32; x++) {
      const at = (y * 32 + x) * 4;
      row += eighthRaw.sqGrid[at] > 0.5 ? '#' : '.';
      aoRow += Math.max(0, Math.min(9,
        Math.round(eighthRaw.aoGrid[at] * 9)));
      const value = eighthRaw.reflectionGrid;
      reflectionRow += value[at] > value[at+1] * 1.3 ? 'R' :
        value[at+1] > value[at] * 1.3 ? 'G' :
        value[at+2] > value[at] * 1.3 ? 'B' : 'k';
    }
    shadowRows.push(row);
    aoRows.push(aoRow); reflectionRows.push(reflectionRow);
  }
  const cellAt = (grid, point) => {
    const [px, py] = project(point);
    const x = Math.max(0, Math.min(31, Math.floor(px / 20)));
    const y = Math.max(0, Math.min(31, Math.floor(py / 15)));
    const at = (y * 32 + x) * 4;
    return [grid[at], grid[at+1], grid[at+2], grid[at+3]];
  };
  const sampleGrid = (grid, point) => cellAt(grid, point)[0];
  let flatPoint, flatValue = -Infinity;
  for (let x = -1.6; x <= 1.6; x += 0.4)
    for (let y = -1.0; y <= 1.0; y += 0.4) {
      const point = [x,y,-2.2], value = sampleGrid(eighthRaw.aoGrid, point);
      if (value > flatValue) { flatValue = value; flatPoint = point; }
    }
  let cornerPoint, cornerValue = Infinity;
  for (let y = -1.0; y <= 1.2; y += 0.2)
    for (const point of [[-2.2,y,-2.15],[-2.15,y,-2.2]]) {
      const value = sampleGrid(eighthRaw.aoGrid, point);
      if (value < cornerValue) { cornerValue = value; cornerPoint = point; }
    }
  regions.aoFlat = region(flatPoint, 17);
  regions.aoCorner = region(cornerPoint, 17);
  let redPoint, redScore = -Infinity;
  for (let z = -1.9; z <= -0.5; z += 0.2) {
    for (let x = -2.05; x <= -1.2; x += 0.15) {
      const point = [x,-1.6,z], albedo = cellAt(eighthRaw.materialGrid,
        point), color = cellAt(eighthRaw.giGrid, point);
      if (albedo[0] < 0.8 || albedo[1] < 0.8 || albedo[2] < 0.8) continue;
      const score = color[0] / Math.max(color[1] + color[2], 0.001);
      if (score > redScore) { redScore = score; redPoint = point; }
    }
  }
  regions.redBleed = region(redPoint, 18);
  let greenCell = { x: 1, y: 1 }, greenScore = -1;
  for (let y = 1; y < 31; y++) for (let x = 1; x < 31; x++) {
    const at = (y * 32 + x) * 4, material = eighthRaw.materialGrid,
      color = eighthRaw.giGrid, normal = eighthRaw.normalGrid;
    if (material[at] < 0.8 || material[at+1] < 0.8 ||
        material[at+2] < 0.8 || material[at+3] > 0.2 ||
        normal[at] < 0.35 || normal[at] > 0.65 ||
        normal[at+1] < 0.8 ||
        normal[at+2] < 0.35 || normal[at+2] > 0.65) continue;
    const score = x * 100 + color[at+1] /
      Math.max(color[at], color[at+2], 0.001);
    if (score > greenScore) {
      greenScore = score; greenCell = { x, y };
    }
  }
  regions.greenBleed = [greenCell.x * 20 + 1, greenCell.y * 15 + 1,
    18, 13];
  let mirrorCell = null, mirrorScore = Infinity, mirrorSignal = false;
  for (let y = 1; y < 31; y++) for (let x = 1; x < 31; x++) {
    const at = (y * 32 + x) * 4, albedo = eighthRaw.materialGrid,
      reflected = eighthRaw.reflectionGrid;
    if (albedo[at] < 0.8 || albedo[at+3] < 0.7) continue;
    const distance = (x - 24) ** 2 + (y - 13) ** 2;
    const signal = reflected[at] > 0.03;
    if ((signal && !mirrorSignal) ||
        (signal === mirrorSignal && distance < mirrorScore)) {
      mirrorSignal = signal; mirrorScore = distance; mirrorCell = { x, y };
    }
  }
  regions.mirror = [mirrorCell.x * 20, mirrorCell.y * 15, 16, 14];
  const refined = await frame([
    view(() => ao.outputResource, regions.aoCorner, 'corner'),
    view(() => ao.outputResource, regions.aoFlat, 'flat'),
    view(() => gi.outputResource, regions.redBleed, 'redBleed'),
    view(() => gi.outputResource, regions.greenBleed, 'greenBleed'),
    view(renderer.gBuffer.albedoMetallic, regions.greenBleed,
      'greenMaterial'),
    view(() => atrous.outputResource, regions.redBleed, 'denoised'),
    view(() => reflection.outputResource, regions.mirror, 'reflection'),
  ]);
  metrics.aoCorner = summarize(refined.corner);
  metrics.aoFlat = summarize(refined.flat);
  metrics.redBleed = rawGi = summarize(refined.redBleed);
  metrics.greenBleed = summarize(refined.greenBleed);
  metrics.greenMaterial = summarize(refined.greenMaterial);
  metrics.denoised = summarize(refined.denoised);
  metrics.reflection = summarize(refined.reflection);

  window.__s4Stage = 'reflection-toggle';
  const savedLightRadius = shadowRayquery.lightRadius;
  ao.enabled = false; di.enabled = false; gi.enabled = false;
  shadowRayquery.lightRadius = 0;
  const toggleBase = await frame([view(renderer._frameTarget,
    regions.mirror, 'frame')]);
  reflection.enabled = false;
  const offRaw = await frame([view(renderer._frameTarget,
    regions.mirror, 'frame')]);
  reflection.enabled = true;
  const restoredRaw = await frame([view(renderer._frameTarget,
    regions.mirror, 'frame')]);
  const reflectionDelta = {
    off: meanAbsolute(toggleBase.frame, offRaw.frame),
    restored: meanAbsolute(toggleBase.frame, restoredRaw.frame),
  };
  ao.enabled = true; di.enabled = true; gi.enabled = true;
  shadowRayquery.lightRadius = savedLightRadius;
  await advances(2);
  const acceleration = renderer.accelerationStructures.get(scene)?.instances || [];
  const flags = {};
  for (const entry of acceleration)
    flags[entry.object?.name] = { mask: entry.mask, flags: entry.flags };
  regions.bmpDirect = regions.caster;
  regions.bmpCaster = regions.direct;
  window.__s4Stage = 'atrous-bmp';
  while (!window.__s4AllowPath) await frame();

  window.__s4Stage = 'path-compile';
  for (const pass of passes) renderer.renderGraph.setPassEnabled(pass, false);
  for (const pass of passes) pass.enabled = false;
  const path = new PathTracingPass({ maxBounces: 4, samplesPerFrame: 2,
    takeover: true, fireflyClamp: 4, bias: 0.01 });
  renderer.renderGraph.insertPassBefore('S4ProbePass', path);
  await renderer.ready(scene);
  window.__s4Stage = 'path-render';
  const pathFirstRaw = await frame([
    view(() => path.outputResource, regions.direct, 'path'),
  ]);
  const pathFirst = summarize(pathFirstRaw.path);
  await advances(14);
  const pathFinalRaw = await frame([
    view(() => path.outputResource, regions.direct, 'pathDirect'),
    view(() => path.outputResource, [0,0,WIDTH,HEIGHT], 'pathAll'),
    view(() => path.outputResource, regions.redWall, 'pathRed'),
    view(() => path.outputResource, regions.greenWall, 'pathGreen'),
    view(renderer._frameTarget, regions.redWall, 'screenRed'),
    view(renderer._frameTarget, regions.greenWall, 'screenGreen'),
  ]);
  const pathFinal = summarize(pathFinalRaw.pathDirect);
  const pathAll = summarize(pathFinalRaw.pathAll);
  const pathRed = summarize(pathFinalRaw.pathRed);
  const pathGreen = summarize(pathFinalRaw.pathGreen);
  const stableCount = path.sampleCount;
  const order = renderer.renderGraph.inspect().lastRecorded
    .map((entry) => entry.name).filter((name) => name !== 'S4ProbePass');
  window.__s4Stage = 'path-bmp';
  window.__s4AllowReset = false;
  while (!window.__s4AllowReset) await frame();
  window.__s4Stage = 'path-reset';
  camera.position.x += 0.4; camera.updateMatrixWorld();
  await frame([view(() => path.outputResource, regions.direct, 'reset')]);
  const reset = path.sampleCount === 1 && path.lastRecord?.reset === true;
  const lastError = device.getLastError();
  const shadowOK = (prefix) =>
    metrics[`${prefix}Direct`].mean > 0.85 &&
    metrics[`${prefix}Caster`].mean < 0.20 &&
    metrics[`${prefix}Cutout`].mean > 0.10 &&
    metrics[`${prefix}Cutout`].mean < 0.90 &&
    metrics[`${prefix}Cutout`].variance > 0.01 &&
    metrics[`${prefix}NoShadow`].mean > 0.85;
  const checked = [...Object.values(metrics), diFirst, diEighth, giFirst,
    giEighth, pathFirst, pathFinal, pathAll, pathRed, pathGreen];
  const pass =
    compressedReady && ktx.gpuResource?.handle > 0 &&
    flags.caster?.mask === 0xff && flags['no-caster']?.mask === 0xfd &&
    flags['alpha-cutout']?.flags === 1 &&
    metrics.depth.nonzero > 800 && metrics.depthCenter.mean > 0.1 &&
    checked.every((value) => value.nan === 0 && value.inf === 0) &&
    shadowOK('sq') && shadowOK('rt') &&
    metrics.noCasterDepth.mean > 0.1 &&
    metrics.reflection.mean > 0.03 &&
    metrics.reflection.r > metrics.reflection.g * 1.3 &&
    metrics.aoFlat.mean - metrics.aoCorner.mean >= 0.08 &&
    diFirst.mean > 0.01 && giFirst.mean > 0.01 &&
    diEighth.variance < diFirst.variance &&
    giEighth.variance < giFirst.variance &&
    metrics.redBleed.r > metrics.redBleed.g * 1.15 &&
    metrics.redBleed.r > metrics.redBleed.b * 1.15 &&
    metrics.greenBleed.g > metrics.greenBleed.r * 1.15 &&
    metrics.greenBleed.g > metrics.greenBleed.b * 1.15 &&
    metrics.denoised.variance < rawGi.variance &&
    reflectionDelta.off > 0.02 && reflectionDelta.restored < 0.01 &&
    order.join('>') ===
      'OpaqueForwardPass>TransparentForwardPass>PathTracingPass>CompositePass' &&
    pathFirst.mean > 0.01 && pathFinal.variance < pathFirst.variance &&
    pathAll.mean > 0.05 && pathAll.mean < 0.80 &&
    pathRed.r > pathRed.g * 1.25 &&
    pathGreen.g > pathGreen.r * 1.25 &&
    stableCount >= 16 && reset && lastError.seq === 0;
  window.__s4Result = { running: false, pass, compressedReady, metrics,
    flags, regions, restir: { diFirst, diEighth, giFirst, giEighth },
    reflectionDelta, denoise: { rawVariance: rawGi.variance,
      denoiseVariance: metrics.denoised.variance },
    path: { first: pathFirst, final: pathFinal, all: pathAll,
      red: pathRed, green: pathGreen, stableCount, reset },
    order, lastError, shadowRows, aoRows, reflectionRows };
  window.__s4Stage = 'done';
} catch (error) {
  window.__s4Result = { running: false, pass: false,
    error: String(error?.stack || error), stage: window.__s4Stage,
    lastError: renderer?.device.getLastError?.() };
}
