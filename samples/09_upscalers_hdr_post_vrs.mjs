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
import { startSample } from './sample-runtime.mjs';

const state = await startSample({
  async prepare({ renderer, device, state }) {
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
    device.writeTexture(vrsTexture,
      { width: rateWidth, height: rateHeight, bytesPerRow: rateWidth },
      new Uint8Array(rateWidth * rateHeight));
    renderer.setShadingRate({
      image: vrsTexture, baseRate: '1x1', combiner: 'override',
    });
    state.passes = { exposure, passes, dlss, fsr, reflex };
    state.vrs = { texture: vrsTexture, rateWidth, rateHeight, tileSize };
  },
});
