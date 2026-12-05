// @casimir-gpu/adapters/playcanvas — Tier 2 Zero-Abstraction-Cliff PlayCanvas Pipeline & Adapter
import { createCasimirClient, CASIMIR_LEVEL, CASIMIR_FEAT } from '../sdk/index.mjs';

function preserveTrack1Upscaler(client, passMask) {
  const cfg = client.getConfig?.();
  const requested = Number(cfg?.featureMask) || 0;
  return passMask | (requested & (CASIMIR_FEAT.FSR3_SR | CASIMIR_FEAT.DLSS_SR));
}
import { NativeRayTracedShadowPass } from './rt_shadow_pass.mjs';

function mat4ColMajorToRow3x4(d) {
  return [
    d[0], d[4], d[8], d[12],
    d[1], d[5], d[9], d[13],
    d[2], d[6], d[10], d[14],
  ];
}

export class CasimirPlayCanvasAdapter {
  constructor(options = {}) {
    this.client = createCasimirClient();
    this.isNative = this.client.isNative;
    this._meshMap = new WeakMap();
    this._matMap = new WeakMap();
    if (this.isNative && options.level !== undefined) {
      this.client.setEnhanceLevel(options.level, options.featureMask || (CASIMIR_FEAT.PATH_TRACE | CASIMIR_FEAT.DLSS_RR));
    }
  }

  syncCamera(cameraEntity, opts = {}) {
    const camComp = cameraEntity?.camera;
    if (!this.isNative || !camComp) return false;
    const view = camComp.viewMatrix?.data;
    const proj = camComp.projectionMatrix?.data;
    const pos = cameraEntity.getPosition?.();
    if (!view || !proj || !pos) return false;
    const cam = {
      viewMatrix: Array.from(view),
      projMatrix: Array.from(proj),
      cameraPos: [pos.x || 0, pos.y || 0, pos.z || 0],
      fovY: ((camComp.fov || 45) * Math.PI) / 180.0,
      nearPlane: camComp.nearClip || 0.1,
      farPlane: camComp.farClip || 1000.0,
      spp: opts.spp || 2,
      maxBounces: opts.maxBounces || 4,
    };
    this.client.setCameraMetadata(cam);
    return this.client.scene.setCamera(cam);
  }

  syncMeshInstances(meshInstances = [], cameraEntity = null, opts = {}) {
    if (!this.isNative) return { nativeSynced: false, instances: 0 };
    if (opts.rebuild) {
      this.client.scene.clear();
      this._meshMap = new WeakMap();
      this._matMap = new WeakMap();
    }
    const instances = [];
    for (const mi of meshInstances) {
      if (!mi || !mi.visible || !mi.mesh) continue;
      const mesh = mi.mesh;
      let meshId = this._meshMap.get(mesh);
      if (meshId === undefined && typeof mesh.getPositions === 'function') {
        const pos = [];
        const nrm = [];
        const uv = [];
        const idx = [];
        mesh.getPositions(pos);
        if (typeof mesh.getNormals === 'function') mesh.getNormals(nrm);
        if (typeof mesh.getUvs === 'function') mesh.getUvs(0, uv);
        if (typeof mesh.getIndices === 'function') mesh.getIndices(idx);
        if (pos.length > 0 && idx.length > 0) {
          meshId = this.client.scene.addMesh(
            pos,
            nrm.length ? nrm : new Float32Array(pos.length),
            uv.length ? uv : new Float32Array((pos.length / 3) * 2),
            idx
          );
          this._meshMap.set(mesh, meshId);
        }
      }
      if (meshId === undefined) continue;

      const mat = mi.material;
      let matId = mat ? this._matMap.get(mat) : 0;
      if (mat && matId === undefined) {
        const d = mat.diffuse || { r: 0.8, g: 0.8, b: 0.8 };
        const e = mat.emissive || { r: 0, g: 0, b: 0 };
        matId = this.client.scene.addMaterial({
          baseColor: [d.r, d.g, d.b, mat.opacity ?? 1.0],
          emissive: [e.r, e.g, e.b, mat.emissiveIntensity ?? 0.0],
          metallic: mat.metalness ?? 0.0,
          roughness: mat.gloss !== undefined ? 1.0 - mat.gloss : 0.5,
        });
        this._matMap.set(mat, matId);
      }
      const wm = mi.node?.getWorldTransform?.()?.data;
      if (wm) {
        instances.push({ mesh: meshId, material: matId ?? 0, transform: mat4ColMajorToRow3x4(wm) });
      }
    }
    if (instances.length > 0) this.client.scene.setInstances(instances);
    if (cameraEntity) this.syncCamera(cameraEntity, opts);
    this.client.scene.flush();
    return { nativeSynced: true, instances: instances.length };
  }
}

export class CasimirPlayCanvasPipeline {
  constructor(app, cameraEntity) {
    this.app = app;
    this.cameraEntity = cameraEntity;
    this.adapter = new CasimirPlayCanvasAdapter();
    this.shadowPass = new NativeRayTracedShadowPass();
    this.isNative = this.adapter.isNative;
    this._mode = 'off';
    this._shadowOpts = null;
    this._ptOpts = null;
    this._ptBuilt = false;
  }

  enableHybridGI({ ao = true, bounceGI = true, reflections = true, temporal = true } = {}) {
    if (!this.isNative) return this;
    this.shadowPass.gpu.createCommandEncoder().submit(false);
    this.adapter.client.scene.deactivate?.();
    let mask = 0;
    if (ao) mask |= CASIMIR_FEAT.DXR_AO;
    if (bounceGI) mask |= CASIMIR_FEAT.DXR_GI;
    if (reflections) mask |= CASIMIR_FEAT.DXR_REFL;
    if (temporal) mask |= CASIMIR_FEAT.TEMPORAL;
    this.adapter.client.setEnhanceLevel(
      CASIMIR_LEVEL.L2_HYBRID_DXR,
      preserveTrack1Upscaler(this.adapter.client, mask),
    );
    this._mode = 'hybrid_gi';
    return this;
  }

  enableRayTracedShadows({ lightEntity = null, softness = 0.35, bias = 0.025, strength = 0.85 } = {}) {
    if (!this.isNative) return this;
    this.adapter.client.scene.deactivate?.();
    this.adapter.client.setEnhanceLevel(
      CASIMIR_LEVEL.L0_PASSTHROUGH,
      preserveTrack1Upscaler(this.adapter.client, 0),
    );
    this._shadowOpts = { lightEntity, softness, bias, strength };
    this._mode = 'rt_shadows';
    return this;
  }

  enablePathTracing({ bounces = 4, spp = 2, denoiser = 'dlss_rr' } = {}) {
    if (!this.isNative) return this;
    this.shadowPass.gpu.createCommandEncoder().submit(false);
    const feat = CASIMIR_FEAT.PATH_TRACE | (denoiser === 'fsr3' ? CASIMIR_FEAT.FSR3_SR : CASIMIR_FEAT.DLSS_RR);
    this.adapter.client.setEnhanceLevel(CASIMIR_LEVEL.TRACK2_PATHTRACE, feat);
    this._ptOpts = { maxBounces: bounces, spp };
    this._ptBuilt = false;
    this._mode = 'pathtrace';
    return this;
  }

  disable() {
    if (!this.isNative) return this;
    this.shadowPass.gpu.createCommandEncoder().submit(false);
    this.adapter.client.scene.deactivate?.();
    this.adapter.client.setEnhanceLevel(CASIMIR_LEVEL.L0_PASSTHROUGH, 0);
    this._mode = 'off';
    return this;
  }

  update(meshInstances = null) {
    if (!this.isNative || !this.cameraEntity) return false;
    const list = meshInstances || this.app?.scene?.drawCalls || [];
    if (this._mode === 'hybrid_gi') return this.adapter.syncCamera(this.cameraEntity);
    if (this._mode === 'pathtrace') {
      this.adapter.syncMeshInstances(list, this.cameraEntity, Object.assign({ rebuild: !this._ptBuilt }, this._ptOpts));
      this._ptBuilt = true;
      return true;
    }
    if (this._mode === 'rt_shadows') {
      const instances = [];
      for (const mi of list) {
        if (!mi || !mi.visible || !mi.mesh || typeof mi.mesh.getPositions !== 'function') continue;
        const pos = [];
        const idx = [];
        mi.mesh.getPositions(pos);
        if (typeof mi.mesh.getIndices === 'function') mi.mesh.getIndices(idx);
        if (!pos.length || !idx.length) continue;
        const blas = this.shadowPass.getOrCreateBlas(mi.mesh, pos, idx);
        const wm = mi.node?.getWorldTransform?.()?.data;
        if (blas && wm) instances.push({ blas, instanceId: instances.length, transform: mat4ColMajorToRow3x4(wm) });
      }
      const camComp = this.cameraEntity.camera;
      const view = camComp?.viewMatrix?.data;
      const proj = camComp?.projectionMatrix?.data;
      const cp = this.cameraEntity.getPosition?.() || { x: 0, y: 2, z: 6 };
      const lp = this._shadowOpts?.lightEntity?.getPosition?.() || { x: 2, y: 5, z: 2 };
      const w = this.app?.graphicsDevice?.width || 1280;
      const h = this.app?.graphicsDevice?.height || 720;
      if (!view || !proj) return false;
      return this.shadowPass.submitFrame({
        instances,
        viewMatrix: view,
        projMatrix: proj,
        cameraPos: [cp.x || 0, cp.y || 0, cp.z || 0],
        lightPos: [lp.x || 0, lp.y || 5, lp.z || 0],
        softness: this._shadowOpts?.softness ?? 0.35,
        bias: this._shadowOpts?.bias ?? 0.025,
        strength: this._shadowOpts?.strength ?? 0.85,
        width: w,
        height: h,
      });
    }
    return false;
  }

  dispose() {
    this.disable();
    this.shadowPass.dispose();
  }
}

export default CasimirPlayCanvasAdapter;
