import { Camera, Object3D } from '@casimir-gpu/three';

/** Editable translate, rotate, and scale gizmo for one Object3D. */
export class TransformControls extends Object3D {
  constructor(camera: Camera, domElement?: HTMLElement);
  enabled: boolean;
  attach(object: Object3D): this;
  detach(): this;
  getHelper(): Object3D;
  setMode(mode: 'translate' | 'rotate' | 'scale'): void;
}
