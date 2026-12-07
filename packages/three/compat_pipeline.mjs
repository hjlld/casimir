// @casimir-gpu/three — compatibility pipeline for the original Three.js adapter API.
// Built on top of Tier 1 (@casimir-gpu/gpu) and Track 2 Path Tracing so Three.js developers
// never drop down to raw GPU handles, byte-strides, or HLSL strings.
import { createCasimirClient, CASIMIR_LEVEL, CASIMIR_FEAT } from '../sdk/index.mjs';
import { NativeRayTracedShadowPass, invertMat4ColMajor, mulMat4ColMajor } from '../adapters/rt_shadow_pass.mjs';

function mat4ColMajorToRow3x4(e) {
  return [
    e[0], e[4], e[8], e[12],
    e[1], e[5], e[9], e[13],
    e[2], e[6], e[10], e[14],
  ];
}

function preserveTrack1Upscaler(client, passMask) {
  const cfg = client.getConfig?.();
  const requested = Number(cfg?.featureMask) || 0;
  return passMask | (requested & (CASIMIR_FEAT.FSR3_SR | CASIMIR_FEAT.DLSS_SR));
}

export class CasimirThreeAdapter {
  constructor(options = {}) {
    this.client = createCasimirClient();
    this.isNative = this.client.isNative;
    this._meshMap = new WeakMap();
    this._matMap = new WeakMap();
    if (this.isNative && options.preset) {
      this.enablePreset(options.preset);
    }
  }

  getCapabilities() {
    return this.client.getCapabilities();
  }

  enablePreset(name) {
    if (!this.isNative) return false;
    switch (name) {
      case 'native':
      case 'l0':
        return this.client.setEnhanceLevel(CASIMIR_LEVEL.L0_PASSTHROUGH, 0);
      case 'l1_balanced':
        return this.client.setEnhanceLevel(
          CASIMIR_LEVEL.L1_TRUE_DEPTH,
          CASIMIR_FEAT.GTAO | CASIMIR_FEAT.SSGI | CASIMIR_FEAT.TEMPORAL
        );
      case 'dxr_ultra':
      case 'l2_dxr':
        return this.client.setEnhanceLevel(
          CASIMIR_LEVEL.L2_HYBRID_DXR,
          CASIMIR_FEAT.DXR_AO | CASIMIR_FEAT.DXR_GI | CASIMIR_FEAT.DXR_REFL | CASIMIR_FEAT.FSR3_SR | CASIMIR_FEAT.TEMPORAL
        );
      case 'pathtrace':
      case 'pathtrace_rr':
        return this.client.setEnhanceLevel(
          CASIMIR_LEVEL.TRACK2_PATHTRACE,
          CASIMIR_FEAT.PATH_TRACE | CASIMIR_FEAT.DLSS_RR
        );
      default:
        return false;
    }
  }

  syncCamera(threeCamera, opts = {}) {
    if (!this.isNative || !threeCamera) return false;
    if (typeof threeCamera.updateMatrixWorld === 'function') threeCamera.updateMatrixWorld();
    const view = threeCamera.matrixWorldInverse?.elements;
    const proj = threeCamera.projectionMatrix?.elements;
    const pos = threeCamera.position;
    if (!view || !proj || !pos) return false;

    const camPayload = {
      viewMatrix: Array.from(view),
      projMatrix: Array.from(proj),
      cameraPos: [pos.x || 0, pos.y || 0, pos.z || 0],
      fovY: ((threeCamera.fov || 50) * Math.PI) / 180.0,
      nearPlane: threeCamera.near || 0.05,
      farPlane: threeCamera.far || 500.0,
      spp: opts.spp || 2,
      maxBounces: opts.maxBounces || 4,
      enableSky: opts.enableSky !== false,
      exposure: opts.exposure || 1.0,
    };
    this.client.setCameraMetadata(camPayload);
    return this.client.scene.setCamera(camPayload);
  }

  syncScene(threeScene, threeCamera, opts = {}) {
    if (!this.isNative || !threeScene || typeof threeScene.traverse !== 'function') {
      return { nativeSynced: false, meshes: 0, instances: 0, lights: 0 };
    }
    if (opts.rebuild) {
      this.client.scene.clear();
      this._meshMap = new WeakMap();
      this._matMap = new WeakMap();
    }

    const instances = [];
    let meshCount = 0;
    let lightCount = 0;

    threeScene.traverse((obj) => {
      if (!obj || obj.visible === false) return;
      if (obj.isLight && opts.rebuild) {
        const c = obj.color || { r: 1, g: 1, b: 1 };
        const p = obj.position || { x: 0, y: 5, z: 0 };
        const type = obj.isDirectionalLight ? 0 : obj.isRectAreaLight ? 2 : 1;
        this.client.scene.addLight({
          type,
          position: [p.x, p.y, p.z],
          color: [c.r, c.g, c.b],
          intensity: obj.intensity ?? 10.0,
          radius: obj.width ? obj.width * 0.5 : 0.4,
        });
        lightCount++;
        return;
      }

      if (!obj.isMesh || !obj.geometry) return;
      const geom = obj.geometry;
      const posAttr = geom.attributes?.position;
      if (!posAttr || !posAttr.array) return;

      let meshId = this._meshMap.get(geom);
      if (meshId === undefined) {
        const nrmAttr = geom.attributes?.normal;
        const uvAttr = geom.attributes?.uv;
        const vCount = posAttr.count;
        const normals = nrmAttr ? nrmAttr.array : new Float32Array(vCount * 3);
        const uvs = uvAttr ? uvAttr.array : new Float32Array(vCount * 2);
        let indices = geom.index ? geom.index.array : null;
        if (!indices) {
          indices = new Uint32Array(vCount);
          for (let i = 0; i < vCount; ++i) indices[i] = i;
        }
        meshId = this.client.scene.addMesh(posAttr.array, normals, uvs, indices);
        this._meshMap.set(geom, meshId);
        meshCount++;
      }

      const matObj = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      let matId = matObj ? this._matMap.get(matObj) : 0;
      if (matObj && matId === undefined) {
        const col = matObj.color || { r: 0.8, g: 0.8, b: 0.8 };
        const em = matObj.emissive || { r: 0, g: 0, b: 0 };
        matId = this.client.scene.addMaterial({
          baseColor: [col.r, col.g, col.b, matObj.opacity ?? 1.0],
          emissive: [em.r, em.g, em.b, matObj.emissiveIntensity ?? 0.0],
          metallic: matObj.metalness ?? 0.0,
          roughness: matObj.roughness ?? 0.5,
          ior: matObj.ior ?? 1.5,
          transmission: matObj.transmission ?? 0.0,
          clearcoat: matObj.clearcoat ?? 0.0,
        });
        this._matMap.set(matObj, matId);
      }

      if (obj.isInstancedMesh && obj.instanceMatrix?.array) {
        const arr = obj.instanceMatrix.array;
        const count = obj.count || 0;
        for (let i = 0; i < count; ++i) {
          const base = i * 16;
          instances.push({
            mesh: meshId,
            material: matId ?? 0,
            transform: mat4ColMajorToRow3x4(arr.subarray(base, base + 16)),
          });
        }
      } else if (obj.matrixWorld?.elements) {
        instances.push({
          mesh: meshId,
          material: matId ?? 0,
          transform: mat4ColMajorToRow3x4(obj.matrixWorld.elements),
        });
      }
    });

    if (instances.length > 0) this.client.scene.setInstances(instances);
    if (threeCamera) this.syncCamera(threeCamera, opts);
    this.client.scene.flush();
    return { nativeSynced: true, meshes: meshCount, instances: instances.length, lights: lightCount };
  }
}

/**
 * Tier 2 Ergonomic Three.js Native DXR Pipeline (Zero Abstraction Cliff).
 *
 * Usage:
 *   const pipeline = new CasimirThreePipeline(renderer, scene, camera);
 *   pipeline.enableRayTracedShadows({ light: keyLight, softness: 0.35 });
 *   // Inside animate():
 *   renderer.render(scene, camera);
 *   pipeline.update();
 */
export class CasimirThreePipeline {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.adapter = new CasimirThreeAdapter();
    this.shadowPass = new NativeRayTracedShadowPass();
    this.isNative = this.adapter.isNative;
    this._mode = 'off';
    this._shadowOpts = null;
    this._megaLightOpts = null;
    this._restirGiOpts = null;
    this._lightsBuf = null;
    this._sotaOutTex = null;
    this._ptOpts = null;
    this._ptBuilt = false;
  }

  get mode() {
    return this._mode;
  }

  enableHybridGI({ ao = true, bounceGI = true, reflections = true, temporal = true } = {}) {
    if (!this.isNative) return this;
    this._stopTier1Shadow();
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

  /**
   * UE5 MegaLights / ReSTIR DI: evaluates up to 256 dynamic Three.js PointLights / AreaLights
   * with hardware DXR shadows at 1 shadow ray/pixel!
   */
  enableMegaLights({ lights = null, ambient = 0.04, exposure = 1.15, bias = 0.03, splitCompare = false, splitRatio = 0.35 } = {}) {
    if (!this.isNative) return this;
    this.adapter.client.scene.deactivate?.();
    this.adapter.client.setEnhanceLevel(
      CASIMIR_LEVEL.L0_PASSTHROUGH,
      preserveTrack1Upscaler(this.adapter.client, 0),
    );
    this._megaLightOpts = { lights, ambient, exposure, bias, splitCompare, splitRatio };
    this._mode = 'megalights';
    return this;
  }

  /**
   * ReSTIR GI / World-Space Radiance Cache: real-time 1-SPP spatiotemporal multi-bounce GI.
   */
  enableRestirGI({ giStrength = 1.15, exposure = 1.05, bias = 0.025, splitCompare = false, splitRatio = 0.38 } = {}) {
    if (!this.isNative) return this;
    this.adapter.client.scene.deactivate?.();
    this.adapter.client.setEnhanceLevel(
      CASIMIR_LEVEL.L0_PASSTHROUGH,
      preserveTrack1Upscaler(this.adapter.client, 0),
    );
    this._restirGiOpts = { giStrength, exposure, bias, splitCompare, splitRatio };
    this._mode = 'restir_gi';
    return this;
  }

  enablePathTracing({ bounces = 4, spp = 2, denoiser = 'dlss_rr', exposure = 1.0, enableSky = true } = {}) {
    if (!this.isNative) return this;
    this._stopTier1Shadow();
    const feat = CASIMIR_FEAT.PATH_TRACE | (denoiser === 'fsr3' ? CASIMIR_FEAT.FSR3_SR : CASIMIR_FEAT.DLSS_RR);
    this.adapter.client.setEnhanceLevel(CASIMIR_LEVEL.TRACK2_PATHTRACE, feat);
    this._ptOpts = { maxBounces: bounces, spp, exposure, enableSky };
    this._ptBuilt = false;
    this._mode = 'pathtrace';
    return this;
  }

  disable() {
    if (!this.isNative) return this;
    this._stopTier1Shadow();
    this.adapter.client.scene.deactivate?.();
    this.adapter.client.setEnhanceLevel(CASIMIR_LEVEL.L0_PASSTHROUGH, 0);
    this._mode = 'off';
    return this;
  }

  _stopTier1Shadow() {
    if (this._mode === 'rt_shadows' || this._mode === 'megalights' || this._mode === 'restir_gi') {
      this.shadowPass.gpu.createCommandEncoder().submit(false);
    }
  }

  update() {
    if (!this.isNative || !this.scene || !this.camera) return false;
    if (typeof this.scene.updateMatrixWorld === 'function') this.scene.updateMatrixWorld(true);
    if (typeof this.camera.updateMatrixWorld === 'function') this.camera.updateMatrixWorld(true);

    if (this._mode === 'hybrid_gi') {
      return this.adapter.syncCamera(this.camera);
    }

    if (this._mode === 'pathtrace') {
      this.adapter.syncScene(this.scene, this.camera, Object.assign({ rebuild: !this._ptBuilt }, this._ptOpts));
      this._ptBuilt = true;
      return true;
    }

    if (this._mode === 'rt_shadows') {
      const instances = [];
      let foundLight = this._shadowOpts?.light || null;
      this.scene.traverse((obj) => {
        if (!obj || obj.visible === false) return;
        if (!foundLight && obj.isLight) foundLight = obj;
        if (!obj.isMesh || !obj.geometry || obj.castShadow === false) return;
        const posAttr = obj.geometry.attributes?.position;
        if (!posAttr || !posAttr.array) return;
        let idx = obj.geometry.index ? obj.geometry.index.array : null;
        if (!idx) {
          idx = new Uint32Array(posAttr.count);
          for (let i = 0; i < posAttr.count; ++i) idx[i] = i;
        }
        const blas = this.shadowPass.getOrCreateBlas(obj.geometry, posAttr.array, idx);
        if (!blas) return;
        if (obj.isInstancedMesh && obj.instanceMatrix?.array) {
          const arr = obj.instanceMatrix.array;
          for (let i = 0; i < (obj.count || 0); ++i) {
            instances.push({
              blas,
              instanceId: instances.length,
              transform: mat4ColMajorToRow3x4(arr.subarray(i * 16, i * 16 + 16)),
            });
          }
        } else if (obj.matrixWorld?.elements) {
          instances.push({
            blas,
            instanceId: instances.length,
            transform: mat4ColMajorToRow3x4(obj.matrixWorld.elements),
          });
        }
      });

      const canvas = this.renderer?.domElement;
      const w = canvas ? canvas.width : 1280;
      const h = canvas ? canvas.height : 720;
      const lp = foundLight?.position || { x: 2, y: 5, z: 2 };
      const cp = this.camera.position || { x: 0, y: 2, z: 6 };
      return this.shadowPass.submitFrame({
        instances,
        viewMatrix: this.camera.matrixWorldInverse.elements,
        projMatrix: this.camera.projectionMatrix.elements,
        cameraPos: [cp.x || 0, cp.y || 0, cp.z || 0],
        lightPos: [lp.x || 0, lp.y || 5, lp.z || 0],
        softness: this._shadowOpts?.softness ?? 0.35,
        bias: this._shadowOpts?.bias ?? 0.025,
        strength: this._shadowOpts?.strength ?? 0.85,
        width: w,
        height: h,
      });
    }

    if (this._mode === 'megalights' || this._mode === 'restir_gi') {
      const gpu = this.shadowPass.gpu;
      const instances = [];
      const sceneLights = [];
      this.scene.traverse((obj) => {
        if (!obj || obj.visible === false) return;
        if (obj.isLight) sceneLights.push(obj);
        if (!obj.isMesh || !obj.geometry) return;
        const posAttr = obj.geometry.attributes?.position;
        if (!posAttr || !posAttr.array) return;
        let idx = obj.geometry.index ? obj.geometry.index.array : null;
        if (!idx) {
          idx = new Uint32Array(posAttr.count);
          for (let i = 0; i < posAttr.count; ++i) idx[i] = i;
        }
        const blas = this.shadowPass.getOrCreateBlas(obj.geometry, posAttr.array, idx);
        if (blas && obj.matrixWorld?.elements) {
          instances.push({ blas, instanceId: instances.length, transform: mat4ColMajorToRow3x4(obj.matrixWorld.elements) });
        }
      });
      if (!instances.length) return false;
      if (!this._sotaOutTex) this._sotaOutTex = gpu.createTexture({ width: 0, height: 0, format: 'rgba8unorm', usage: 3 });
      const enc = gpu.createCommandEncoder();
      if (!this.shadowPass._tlas) {
        this.shadowPass._tlas = gpu.createTLAS({ instances });
        this.shadowPass._ownedResources.push(this.shadowPass._tlas);
      } else {
        enc.updateTLAS(this.shadowPass._tlas, instances);
      }
      const vp = mulMat4ColMajor(this.camera.projectionMatrix.elements, this.camera.matrixWorldInverse.elements);
      const inv = invertMat4ColMajor(vp);
      const invRow = [
        inv[0], inv[4], inv[8], inv[12],
        inv[1], inv[5], inv[9], inv[13],
        inv[2], inv[6], inv[10], inv[14],
        inv[3], inv[7], inv[11], inv[15],
      ];
      const cp = this.camera.position || { x: 0, y: 2, z: 6 };

      if (this._mode === 'megalights') {
        const list = (this._megaLightOpts?.lights && this._megaLightOpts.lights.length) ? this._megaLightOpts.lights : sceneLights;
        const count = Math.min(Math.max(list.length, 1), 256);
        const packed = new Float32Array(count * 8);
        for (let i = 0; i < count; ++i) {
          const l = list[i] || { position: { x: 0, y: 4, z: 0 }, color: { r: 1, g: 1, b: 1 }, intensity: 12 };
          const p = l.position || { x: 0, y: 4, z: 0 };
          const c = l.color || { r: 1, g: 1, b: 1 };
          packed[i * 8 + 0] = p.x || 0; packed[i * 8 + 1] = p.y || 0; packed[i * 8 + 2] = p.z || 0; packed[i * 8 + 3] = l.radius || 0.25;
          packed[i * 8 + 4] = c.r ?? 1; packed[i * 8 + 5] = c.g ?? 1; packed[i * 8 + 6] = c.b ?? 1; packed[i * 8 + 7] = l.intensity ?? 10;
        }
        if (!this._lightsBuf) {
          this._lightsBuf = gpu.createBuffer({ size: 256 * 32, usage: 0x1F, data: packed });
        } else {
          gpu.writeBuffer(this._lightsBuf, 0, packed);
        }
        enc.runRestirDiPass({
          tlas: this.shadowPass._tlas,
          lightsBuffer: this._lightsBuf,
          colorOut: this._sotaOutTex,
          lightCount: count,
          invViewProj: invRow,
          cameraPos: [cp.x || 0, cp.y || 0, cp.z || 0],
          useCanvasDepth: true,
          ambient: this._megaLightOpts?.ambient ?? 0.04,
          exposure: this._megaLightOpts?.exposure ?? 1.15,
          bias: this._megaLightOpts?.bias ?? 0.03,
          splitCompare: !!this._megaLightOpts?.splitCompare,
          splitRatio: this._megaLightOpts?.splitRatio ?? 0.35,
        });
      } else {
        enc.runRestirGiPass({
          tlas: this.shadowPass._tlas,
          colorOut: this._sotaOutTex,
          invViewProj: invRow,
          cameraPos: [cp.x || 0, cp.y || 0, cp.z || 0],
          useCanvasDepth: true,
          giStrength: this._restirGiOpts?.giStrength ?? 1.15,
          exposure: this._restirGiOpts?.exposure ?? 1.05,
          bias: this._restirGiOpts?.bias ?? 0.025,
          splitCompare: !!this._restirGiOpts?.splitCompare,
          splitRatio: this._restirGiOpts?.splitRatio ?? 0.38,
        });
      }
      enc.compositeToCanvas({ source: this._sotaOutTex, mode: 'replace', opacity: 1.0 }).submit(true);
      return true;
    }

    return false;
  }

  dispose() {
    this.disable();
    this.shadowPass.dispose();
  }
}

export const ChromeUnlimitedThreeAdapter = CasimirThreeAdapter;
export default CasimirThreeAdapter;
