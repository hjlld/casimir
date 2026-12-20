import {
  AmbientLight, BoxGeometry, DirectionalLight, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, NativeRenderer, PerspectiveCamera, PlaneGeometry, Scene,
  Texture,
} from '@casimir-gpu/three';
import { TextureUsage } from '@casimir-gpu/gpu';
import { AutoExposurePass } from '@casimir-gpu/three/addons/passes/AutoExposurePass.mjs';
import { BloomPass } from '@casimir-gpu/three/addons/passes/BloomPass.mjs';
import { DepthOfFieldPass } from '@casimir-gpu/three/addons/passes/DepthOfFieldPass.mjs';
import { FXAAPass } from '@casimir-gpu/three/addons/passes/FXAAPass.mjs';
import { HLSLPostPass } from '@casimir-gpu/three/addons/passes/HLSLPostPass.mjs';
import { MotionBlurPass } from '@casimir-gpu/three/addons/passes/MotionBlurPass.mjs';
import { TAAPass } from '@casimir-gpu/three/addons/passes/TAAPass.mjs';
import { ToneMappingPass } from '@casimir-gpu/three/addons/passes/ToneMappingPass.mjs';

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const q = new URLSearchParams(location.search);
const scenario = q.get('scenario') || 'custom';
const on = q.get('on') !== '0';
window.__s5Shader = { running: true };
let renderer;
try {
  renderer = new NativeRenderer({ canvas: document.getElementById('c'),
    width: 640, height: 480, clearColor: 0x000000 });
  const { device } = renderer;
  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 640 / 480, 0.1, 100);
  camera.position.set(0, 0, 5);
  const passes = [];
  const checker = (low = 0, high = 255) => {
    const resource = device.createTexture({ width: 32, height: 32, format: 'rgba8unorm',
      usage: TextureUsage.SAMPLED | TextureUsage.COPY_DST, bindless: true, label: 'S5 checker' });
    const bytes = new Uint8Array(32 * 32 * 4);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const value = ((x >> 2) + (y >> 2)) & 1 ? high : low;
      bytes.fill(value, (y * 32 + x) * 4, (y * 32 + x) * 4 + 3);
      bytes[(y * 32 + x) * 4 + 3] = 255;
    }
    device.writeTexture(resource, { width: 32, height: 32, bytesPerRow: 128 }, bytes);
    const texture = new Texture();
    texture.image = { data: bytes, width: 32, height: 32 };
    texture.gpuResource = resource;
    texture.flipY = false;
    return texture;
  };
  if (scenario === 'bloom') {
    const light = new DirectionalLight(0xffffff, 18); light.position.set(1, 2, 3);
    scene.add(light, new Mesh(new BoxGeometry(1.15, 1.15, 0.3),
      new MeshStandardMaterial({ color: 0xffffff, roughness: 1 })));
    if (on) passes.push(new BloomPass({ threshold: 1, strength: 0.65 }));
    await nextFrame();
  } else if (scenario === 'custom') {
    scene.add(new Mesh(new PlaneGeometry(6, 5),
      new MeshBasicMaterial({ color: 0x808080 })));
    passes.push(new HLSLPostPass({ uniforms: { gain: on ? 4 : 1 },
      hlslSource: 'return float4(inputColor.rgb * gain, 1.0);' }));
  } else if (scenario === 'auto') {
    const intensity = Number(q.get('intensity') || 1);
    const light = new DirectionalLight(0xffffff, intensity); light.position.set(1, 2, 3);
    scene.add(light, new Mesh(new PlaneGeometry(6, 5),
      new MeshStandardMaterial({ color: 0xffffff, roughness: 1 })));
    const exposure = new AutoExposurePass({ adaptationSpeed: 2, minExposure: 0.25, maxExposure: 8 });
    passes.push(exposure, new ToneMappingPass({ mode: q.get('tone') || 'aces', exposure }));
  } else if (scenario === 'dof') {
    const texture = checker(scenario === 'fxaa' ? 150 : 0, scenario === 'fxaa' ? 185 : 255);
    const make = (depth, x, width, height) => {
      const mesh = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map: texture }));
      mesh.position.set(x, 0, depth); scene.add(mesh);
    };
    make(2, -1.8, 0.9, 3.0); make(0, 0, 1.45, 4.5); make(-2, 2.25, 2.1, 6.5);
    if (on) passes.push(new DepthOfFieldPass({ focusDistance: 5, focalLength: 50,
      fStop: 0.1, maxBlur: 18 }));
    await nextFrame();
  } else {
    const texture = checker(scenario === 'fxaa' ? 150 : 0, scenario === 'fxaa' ? 185 : 255);
    scene.add(new Mesh(new PlaneGeometry(3.4, 2.6), new MeshBasicMaterial({ map: texture })));
    if (scenario === 'fxaa' && on) passes.push(new FXAAPass({ contrastThreshold: 0.01,
      relativeThreshold: 0.01, subpixelBlend: 0.8, edgeThreshold: 2 }));
    if (scenario === 'taa' && on) passes.push(new TAAPass({ historyBlend: 0.8,
      velocityWeight: 0, cameraJumpThreshold: 1 }));
    if (scenario === 'motion' && on) passes.push(new MotionBlurPass({ velocityScale: 8,
      maxVelocity: 0.35, sampleCount: 16 }));
    await nextFrame();
  }
  for (const pass of passes) pass.attach(renderer);
  await renderer.ready(scene);
  for (let i = 0; i < 6; i++) {
    if (scenario === 'motion' || scenario === 'taa') {
      const motionOffset = scenario === 'motion' ? 0.2 : 0.08;
      camera.position.x = i % 2 ? motionOffset : -motionOffset;
    }
    renderer.render(scene, camera, 1 / 60);
    await nextFrame();
  }
  device.pumpFrame();
  let exposure = null;
  const auto = passes.find((pass) => pass.isAutoExposurePass);
  if (auto) {
    const bytes = await device.readbackBufferAsync(auto.getExposureBuffer(), 0, 4);
    exposure = new Float32Array(bytes.buffer, bytes.byteOffset, 1)[0];
  }
  const error = device.getLastError();
  window.__s5Shader = { running: false, pass: error.seq === 0, scenario, on,
    exposure, frames: renderer.info.render.frame, error,
    bloomStats: passes.find((pass) => pass.type === 'BloomPass')?.getStats() || null,
    passNames: passes.map((pass) => pass.type) };
  const keepAlive = () => {
    if (scenario === 'motion' || scenario === 'taa') {
      camera.position.x = -camera.position.x;
    }
    renderer.render(scene, camera, 1 / 60);
    device.pumpFrame();
    requestAnimationFrame(keepAlive);
  };
  window.__s5PresentOnce = () => {
    try {
      if (scenario === 'motion' || scenario === 'taa') {
        camera.position.x = -camera.position.x;
      }
      renderer.render(scene, camera, 1 / 60);
      device.pumpFrame();
      window.__s5PresentCount = (window.__s5PresentCount || 0) + 1;
    } catch (error) {
      window.__s5PresentError = String(error?.stack || error);
    }
  };
  window.__s5KeepAlive = keepAlive;
  requestAnimationFrame(keepAlive);
} catch (error) {
  window.__s5Shader = { running: false, pass: false, scenario, on,
    error: String(error?.stack || error),
    diagnostic: renderer?.device?.getLastShaderDiag?.() || null,
    lastError: renderer?.device?.getLastError?.() || null };
}
