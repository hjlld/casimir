import { AutoExposurePass } from '@casimir-gpu/three/addons/passes/AutoExposurePass.mjs';
import { BloomPass } from '@casimir-gpu/three/addons/passes/BloomPass.mjs';
import { DepthOfFieldPass } from '@casimir-gpu/three/addons/passes/DepthOfFieldPass.mjs';
import { FXAAPass } from '@casimir-gpu/three/addons/passes/FXAAPass.mjs';
import { MotionBlurPass } from '@casimir-gpu/three/addons/passes/MotionBlurPass.mjs';
import { TAAPass } from '@casimir-gpu/three/addons/passes/TAAPass.mjs';
import { ToneMappingPass } from '@casimir-gpu/three/addons/passes/ToneMappingPass.mjs';
import { DLSS } from '@casimir-gpu/three/addons/vendor/DLSS.mjs';
import { FSR3 } from '@casimir-gpu/three/addons/vendor/FSR3.mjs';
import { Reflex } from '@casimir-gpu/three/addons/vendor/Reflex.mjs';
import { TextureUsage } from '@casimir-gpu/gpu';
import { Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry } from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

const state = await startSample({
  defaultSphere: false,
  async prepare({ renderer, device, state, scene }) {
    const colors = [0x69d9ff, 0xff9d5c, 0xff5f9f];
    colors.forEach((color, index) => {
      const ring = new Mesh(new TorusGeometry(1 + index * 0.32, 0.045, 20, 96), new MeshStandardMaterial({
        color, emissive: color, emissiveIntensity: 5.5, roughness: 0.22, metalness: 0.5,
      }));
      ring.position.set(0, 0, -0.7 - index * 0.55);
      ring.rotation.x = Math.PI / 2 + (index - 1) * 0.18;
      scene.add(ring);
    });
    const target = new Mesh(new SphereGeometry(0.22, 28, 20), new MeshStandardMaterial({
      color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 4, roughness: 0.14, metalness: 0.75,
    }));
    scene.add(target);
    const exposure = new AutoExposurePass({ id: 'AutoExposure' });
    exposure.attach(renderer);
    const passes = [
      new BloomPass({ id: 'Bloom', threshold: 0.8, strength: 0.2 }),
      new DepthOfFieldPass({ id: 'DepthOfField', maxBlur: 0.2 }),
      new MotionBlurPass({ id: 'MotionBlur', velocityScale: 0.5 }),
      new TAAPass({ id: 'TAA' }), new FXAAPass({ id: 'FXAA' }),
      new ToneMappingPass({ id: 'ToneMapping', mode: 'agx', exposure }),
    ];
    for (const pass of passes) {
      pass.attach(renderer);
      if (pass.id === 'FXAA') pass.setEnabled(false);
      await pass.compile(device, renderer);
    }
    const dlss = new DLSS({ id: 'DLSS', mode: 'balanced' });
    const fsr = new FSR3({ id: 'FSR3', mode: 'balanced' });
    const reflex = new Reflex({ id: 'Reflex', mode: 'on' });
    dlss.attach?.(renderer); fsr.attach?.(renderer); reflex.attach?.(renderer);
    fsr.setEnabled(false);
    const tileSize = Math.max(1, Number(device.getAdapterInfo().shadingRateImageTileSize) || 16);
    const rateWidth = Math.ceil(640 / tileSize);
    const rateHeight = Math.ceil(360 / tileSize);
    const vrsTexture = device.createTexture({
      width: rateWidth, height: rateHeight, format: 'r8uint', bindless: true,
      usage: TextureUsage.SHADING_RATE | TextureUsage.SAMPLED | TextureUsage.COPY_DST,
      label: 'Sample09 VRS Tier 2 tiles',
    });
    const rates = new Uint8Array(rateWidth * rateHeight);
    for (let y = 0; y < rateHeight; y++) for (let x = 0; x < rateWidth; x++) {
      const edgeDistance = Math.min(x, y, rateWidth - 1 - x, rateHeight - 1 - y);
      rates[y * rateWidth + x] = edgeDistance >= 4 ? 10 : edgeDistance >= 1 ? 5 : 0;
    }
    device.writeTexture(vrsTexture,
      { width: rateWidth, height: rateHeight, bytesPerRow: rateWidth },
      rates);
    renderer.setShadingRate({
      image: vrsTexture, baseRate: '1x1', combiner: 'override',
    });
    state.passes = { exposure, passes, dlss, fsr, reflex };
    state.vrs = { texture: vrsTexture, rateWidth, rateHeight, tileSize };
    state.focusTarget = target;
  },
});
state.update = ({ time }) => {
  const angle = time * 0.0008;
  state.focusTarget.position.set(Math.cos(angle) * 1.35, Math.sin(angle * 1.7) * 0.58, 0.45);
};
