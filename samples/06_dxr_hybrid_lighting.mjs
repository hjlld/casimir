import { ATrousDenoisePass } from '@casimir-gpu/three/addons/passes/ATrousDenoisePass.mjs';
import { DXRReflectionPass } from '@casimir-gpu/three/addons/passes/DXRReflectionPass.mjs';
import { DXRShadowPass } from '@casimir-gpu/three/addons/passes/DXRShadowPass.mjs';
import { RTAOPass } from '@casimir-gpu/three/addons/passes/RTAOPass.mjs';
import { startSample } from './sample-runtime.mjs';

const state = await startSample({
  async prepare({ renderer, state }) {
    const shadow = new DXRShadowPass({ id: 'DXRShadow', samplesPerPixel: 2 });
    const reflection = new DXRReflectionPass({ id: 'DXRReflection' });
    const ao = new RTAOPass({ id: 'RTAO', samplesPerPixel: 2 });
    const denoise = new ATrousDenoisePass({
      id: 'ATrousDenoise', shadowPass: shadow, aoPass: ao, reflectionPass: reflection,
    });
    for (const pass of [shadow, reflection, ao, denoise]) {
      renderer.renderGraph.insertPassBefore('CompositePass', pass);
    }
    state.passes = { shadow, reflection, ao, denoise };
  },
});
