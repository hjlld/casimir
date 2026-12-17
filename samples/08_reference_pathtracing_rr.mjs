import { PathTracingPass } from '@casimir-gpu/three/addons/passes/PathTracingPass.mjs';
import { DLSS } from '@casimir-gpu/three/addons/vendor/DLSS.mjs';
import { startSample } from './sample-runtime.mjs';

const state = await startSample({
  async prepare({ renderer, state }) {
    const path = new PathTracingPass({
      id: 'PathTracing', maxBounces: 4, samplesPerFrame: 1, takeover: true,
    });
    renderer.renderGraph.insertPassBefore('CompositePass', path);
    const rr = new DLSS({ id: 'DLSS', mode: 'balanced', rayReconstruction: true });
    rr.attach?.(renderer);
    state.passes = { path, rr };
  },
});
