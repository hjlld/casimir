import type { Camera, Vector3 } from '@casimir-gpu/three';

export interface OrbitControlsPointerEvent {
  pointerId?: number;
  pointerType?: string;
  button?: number;
  buttons?: number;
  clientX?: number;
  clientY?: number;
  deltaY?: number;
  deltaMode?: number;
  shiftKey?: boolean;
  preventDefault?: () => void;
}

export interface OrbitControlsElement {
  clientHeight?: number;
  addEventListener(type: string, listener: (event: OrbitControlsPointerEvent) => void, options?: unknown): void;
  removeEventListener(type: string, listener: (event: OrbitControlsPointerEvent) => void, options?: unknown): void;
}

export class OrbitControls {
  constructor(camera: Camera, domElement?: OrbitControlsElement | null);
  readonly object: Camera;
  domElement: OrbitControlsElement | null;
  readonly target: Vector3;
  enabled: boolean;
  enableRotate: boolean;
  enableZoom: boolean;
  enablePan: boolean;
  enableDamping: boolean;
  dampingFactor: number;
  autoRotate: boolean;
  autoRotateSpeed: number;
  minDistance: number;
  maxDistance: number;
  minPolarAngle: number;
  maxPolarAngle: number;
  minAzimuthAngle: number;
  maxAzimuthAngle: number;
  rotateSpeed: number;
  zoomSpeed: number;
  panSpeed: number;
  screenSpacePanning: boolean;
  readonly mouseButtons: Readonly<{ LEFT: string; MIDDLE: string; RIGHT: string }>;
  connect(element?: OrbitControlsElement | null): this;
  disconnect(): this;
  pointerDown(event: OrbitControlsPointerEvent): this;
  pointerMove(event: OrbitControlsPointerEvent): this;
  pointerUp(event: OrbitControlsPointerEvent): this;
  wheel(event: OrbitControlsPointerEvent): this;
  rotate(deltaX: number, deltaY: number): this;
  dolly(scale: number): this;
  pan(deltaX: number, deltaY: number): this;
  update(deltaSeconds?: number): boolean;
  dispose(): void;
}

export default OrbitControls;
