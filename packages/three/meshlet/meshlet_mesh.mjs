import { CasimirMeshletAsset } from './meshlet_asset.mjs';

function finite(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function copyVector(target, value) {
  if (!value) return;
  if (typeof target.set === 'function') {
    target.set(value.x, value.y, value.z);
  } else {
    target.x = finite(value.x, target.x);
    target.y = finite(value.y, target.y);
    target.z = finite(value.z, target.z);
  }
}

function copyRotation(target, value) {
  if (!value) return;
  target.set(
    finite(value.x),
    finite(value.y),
    finite(value.z),
  );
}

/**
 * Native meshlet scene object. In a D3D12 runtime this object is consumed by
 * the AS+MS/ExecuteIndirect path; in Node and standard browsers it remains a
 * safe transform-bearing object without a WebGL/WebGPU proxy.
 */
export class CasimirMeshletMesh extends CasimirMeshletAsset {
  constructor(descriptor = {}) {
    super(descriptor);
    this.isObject3D = true;
    this.isCasimirMeshletAsset = true;
    this.isCasimirMeshletMesh = true;
    this.type = 'CasimirMeshletMesh';
    this.lodErrorThreshold = Math.max(
      0,
      finite(descriptor.lodErrorThreshold, 1),
    );
    this.frustumCulled = descriptor.frustumCulled !== false;
    this.hiZCulling = descriptor.hiZCulling !== false;
    this.castShadow = descriptor.castShadow !== false;
    this.receiveShadow = descriptor.receiveShadow !== false;
    this.materialOverride = descriptor.materialOverride ?? null;
    if (descriptor.position) copyVector(this.position, descriptor.position);
    if (descriptor.rotation) copyRotation(this.rotation, descriptor.rotation);
    if (descriptor.scale) copyVector(this.scale, descriptor.scale);
  }

  getMeshletStats() {
    return {
      meshletCount: this.meshletCount,
      triangleCount: this.triangleCount,
      instanceCount: this.instanceCount,
      textureCount: this.textureCount,
      lodErrorThreshold: this.lodErrorThreshold,
      allTexturesReady: this.allTexturesReady === true,
    };
  }

  clone() {
    const cloned = super.clone();
    cloned.lodErrorThreshold = this.lodErrorThreshold;
    cloned.frustumCulled = this.frustumCulled;
    cloned.hiZCulling = this.hiZCulling;
    cloned.castShadow = this.castShadow;
    cloned.receiveShadow = this.receiveShadow;
    cloned.materialOverride = this.materialOverride;
    return cloned;
  }
}
