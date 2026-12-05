// @casimir-gpu/adapters/babylon — Tier 2 Zero-Abstraction-Cliff Babylon.js Pipeline & Adapter
import { createCasimirClient, CASIMIR_LEVEL, CASIMIR_FEAT } from '../sdk/index.mjs';

function preserveTrack1Upscaler(client, passMask) {
  const cfg = client.getConfig?.();
  const requested = Number(cfg?.featureMask) || 0;
  return passMask | (requested & (CASIMIR_FEAT.FSR3_SR | CASIMIR_FEAT.DLSS_SR));
}
import { NativeRayTracedShadowPass } from './rt_shadow_pass.mjs';

function mat4ColMajorToRow3x4(m) {
  return [
    m[0], m[4], m[8], m[12],
    m[1], m[5], m[9], m[13],
    m[2], m[6], m[10], m[14],
  ];
}

export class CasimirBabylonAdapter {
  constructor(options = {}) {
    this.client = createCasimirClient();
    this.isNative = this.client.isNative;
    this._meshMap = new WeakMap();
    this._matMap = new WeakMap();
    if (this.isNative && options.level !== undefined) {
      this.client.setEnhanceLevel(options.level, options.featureMask || (CASIMIR_FEAT.PATH_TRACE | CASIMIR_FEAT.DLSS_RR));
    }
  }

  syncCamera(babylonCamera, opts = {}) {
    if (!this.isNative || !babylonCamera) return false;
    const view = babylonCamera.getViewMatrix?.()?.m;
    const proj = babylonCamera.getProjectionMatrix?.()?.m;
    const pos = babylonCamera.globalPosition || babylonCamera.position;
    if (!view || !proj || !pos) return false;
    const cam = {
      viewMatrix: Array.from(view),
      projMatrix: Array.from(proj),
      cameraPos: [pos.x || 0, pos.y || 0, pos.z || 0],
      fovY: babylonCamera.fov || 0.8,
      nearPlane: babylonCamera.minZ || 0.1,
      farPlane: babylonCamera.maxZ || 1000.0,
      spp: opts.spp || 2,
      maxBounces: opts.maxBounces || 4,
    };
    this.client.setCameraMetadata(cam);
    return this.client.scene.setCamera(cam);
  }

  syncScene(babylonScene, opts = {}) {
    if (!this.isNative || !babylonScene) {
      return { nativeSynced: false, instances: 0 };
    }
    if (opts.rebuild) {
      this.client.scene.clear();
      this._meshMap = new WeakMap();
      this._matMap = new WeakMap();
      for (const l of babylonScene.lights || []) {
        const c = l.diffuse || { r: 1, g: 1, b: 1 };
        const p = l.position || { x: 0, y: 5, z: 0 };
        this.client.scene.addLight({
          type: l.direction && !l.position ? 0 : 1,
          position: [p.x, p.y, p.z],
          color: [c.r, c.g, c.b],
          intensity: (l.intensity ?? 1.0) * 10.0,
          radius: 0.4,
        });
      }
    }

    const instances = [];
    for (const mesh of babylonScene.meshes || []) {
      if (!mesh.isVisible || !mesh.isEnabled?.()) continue;
      const pos = mesh.getVerticesData?.('position');
      const idx = mesh.getIndices?.();
      if (!pos || !idx || idx.length === 0) continue;

      let meshId = this._meshMap.get(mesh);
      if (meshId === undefined) {
        const nrm = mesh.getVerticesData?.('normal') || new Float32Array(pos.length);
        const uv = mesh.getVerticesData?.('uv') || new Float32Array((pos.length / 3) * 2);
        meshId = this.client.scene.addMesh(pos, nrm, uv, idx);
        this._meshMap.set(mesh, meshId);
      }

      const m = mesh.material;
      let matId = m ? this._matMap.get(m) : 0;
      if (m && matId === undefined) {
        const c = m.albedoColor || m.diffuseColor || { r: 0.8, g: 0.8, b: 0.8 };
        const em = m.emissiveColor || { r: 0, g: 0, b: 0 };
        matId = this.client.scene.addMaterial({
          baseColor: [c.r, c.g, c.b, m.alpha ?? 1.0],
          emissive: [em.r, em.g, em.b, m.emissiveIntensity ?? 0.0],
          metallic: m.metallic ?? 0.0,
          roughness: m.roughness ?? 0.5,
          ior: m.indexOfRefraction ?? 1.5,
        });
        this._matMap.set(m, matId);
      }

      const wm = mesh.getWorldMatrix?.()?.m;
      if (wm) {
        instances.push({ mesh: meshId, material: matId ?? 0, transform: mat4ColMajorToRow3x4(wm) });
      }
    }

    if (instances.length > 0) this.client.scene.setInstances(instances);
    if (babylonScene.activeCamera) this.syncCamera(babylonScene.activeCamera, opts);
    this.client.scene.flush();
    return { nativeSynced: true, instances: instances.length, level: CASIMIR_LEVEL.TRACK2_PATHTRACE };
  }
}

export class CasimirBabylonPipeline {
  constructor(engine, scene, camera = null) {
    this.engine = engine;
    this.scene = scene;
    this.camera = camera;
    this.adapter = new CasimirBabylonAdapter();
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

  enableRayTracedShadows({ light = null, softness = 0.35, bias = 0.025, strength = 0.85 } = {}) {
    if (!this.isNative) return this;
    this.adapter.client.scene.deactivate?.();
    this.adapter.client.setEnhanceLevel(
      CASIMIR_LEVEL.L0_PASSTHROUGH,
      preserveTrack1Upscaler(this.adapter.client, 0),
    );
    this._shadowOpts = { light, softness, bias, strength };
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

  update() {
    if (!this.isNative || !this.scene) return false;
    const cam = this.camera || this.scene.activeCamera;
    if (!cam) return false;
    if (this._mode === 'hybrid_gi') return this.adapter.syncCamera(cam);
    if (this._mode === 'pathtrace') {
      this.adapter.syncScene(this.scene, Object.assign({ rebuild: !this._ptBuilt }, this._ptOpts));
      this._ptBuilt = true;
      return true;
    }
    if (this._mode === 'rt_shadows') {
      const instances = [];
      for (const mesh of this.scene.meshes || []) {
        if (!mesh.isVisible || !mesh.isEnabled?.()) continue;
        const pos = mesh.getVerticesData?.('position');
        const idx = mesh.getIndices?.();
        if (!pos || !idx || idx.length === 0) continue;
        const blas = this.shadowPass.getOrCreateBlas(mesh, pos, idx);
        const wm = mesh.getWorldMatrix?.()?.m;
        if (blas && wm) instances.push({ blas, instanceId: instances.length, transform: mat4ColMajorToRow3x4(wm) });
      }
      const view = cam.getViewMatrix?.()?.m;
      const proj = cam.getProjectionMatrix?.()?.m;
      const cp = cam.globalPosition || cam.position || { x: 0, y: 2, z: 6 };
      const light = this._shadowOpts?.light || (this.scene.lights && this.scene.lights[0]);
      const lp = light?.position || { x: 2, y: 5, z: 2 };
      const w = this.engine?.getRenderWidth?.() || 1280;
      const h = this.engine?.getRenderHeight?.() || 720;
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

export default CasimirBabylonAdapter;
