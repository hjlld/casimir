// @casimir-gpu/adapters/three — Zero-Invasive Three.js Adapter for Casimir Track 1 & Track 2
// Works identically in Casimir.exe (native DXR/Path-Tracing) and standard browsers (zero-error no-op).
import { createCasimirClient, CASIMIR_LEVEL, CASIMIR_FEAT } from '../sdk/index.mjs';

function mat4ColMajorToRow3x4(e) {
  // Three.js Matrix4.elements is column-major [m00,m10,m20,m30, m01,m11,m21,m31, ...]
  return [
    e[0], e[4], e[8], e[12],
    e[1], e[5], e[9], e[13],
    e[2], e[6], e[10], e[14],
  ];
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

  /**
   * Syncs Three.js camera view/projection matrices to Casimir for exact motion vectors,
   * DLSS-RR / FSR 3.1 temporal stability, and Track 2 Path Tracing.
   */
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

  /**
   * Uploads Three.js BufferGeometries, MeshStandard/PhysicalMaterials, Lights, and Meshes/InstancedMeshes
   * directly into Casimir's native DX12 hardware BLAS/TLAS Path Tracer.
   */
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

    if (instances.length > 0) {
      this.client.scene.setInstances(instances);
    }
    if (threeCamera) {
      this.syncCamera(threeCamera, opts);
    }
    this.client.scene.flush();
    return { nativeSynced: true, meshes: meshCount, instances: instances.length, lights: lightCount };
  }
}

export const ChromeUnlimitedThreeAdapter = CasimirThreeAdapter;
export default CasimirThreeAdapter;
