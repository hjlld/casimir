import { ATrousDenoisePass } from '@casimir-gpu/three/addons/passes/ATrousDenoisePass.mjs';
import { ReSTIRDIPass } from '@casimir-gpu/three/addons/passes/ReSTIRDIPass.mjs';
import { ReSTIRGIPass } from '@casimir-gpu/three/addons/passes/ReSTIRGIPass.mjs';
import { startSample } from './sample-runtime.mjs';

const state = await startSample({
  async prepare({ renderer, state }) {
    const di = new ReSTIRDIPass({ id: 'ReSTIRDI', temporalBlend: 0.85 });
    const gi = new ReSTIRGIPass({ id: 'ReSTIRGI', temporalBlend: 0.85, maxDistance: 8 });
    const denoise = new ATrousDenoisePass({
      id: 'ATrousDenoise', restirDiPass: di, restirGiPass: gi, iterations: 4,
    });
    for (const pass of [di, gi, denoise]) renderer.renderGraph.insertPassBefore('CompositePass', pass);
    state.passes = { di, gi, denoise };
  },
});
