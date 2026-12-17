import type { Camera, Vector3 } from '@casimir-gpu/three';

/**
 * Related data structure.
 */

export interface OrbitControlsPointerEvent {
  /**
   * Numeric value stored by the owning declaration.
   */

  pointerId?: number;
  /**
   * Text associated with the owning declaration.
   */

  pointerType?: 'mouse' | 'pen' | 'touch';
  /**
   * Numeric value stored by the owning declaration.
   */

  button?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  buttons?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  clientX?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  clientY?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  deltaY?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  deltaMode?: number;
  /**
   * Boolean option for the owning declaration.
   */

  shiftKey?: boolean;
  /**
   * Callback that handles prevent default for OrbitControlsPointerEvent.
   */

  preventDefault?: () => void;
}

/**
 * Related data structure.
 */

export interface OrbitControlsElement {
  /**
   * Numeric value stored by the owning declaration.
   */

  clientHeight?: number;
  /**
   * Adds the supplied input to this OrbitControlsElement.
   * @param {string} type - Kind or type selected for this value.
   * @param {(event: OrbitControlsPointerEvent) => void} listener - Callback that handles listener for this operation.
   * @param {AddEventListenerOptions | boolean} [options] - Options controlling this operation.
   * @returns {void} Completes without returning a value.
   */
  addEventListener(type: string, listener: (event: OrbitControlsPointerEvent) => void, options?: AddEventListenerOptions | boolean): void;
  /**
   * Removes the identified item from this OrbitControlsElement.
   * @param {string} type - Kind or type selected for this value.
   * @param {(event: OrbitControlsPointerEvent) => void} listener - Callback that handles listener for this operation.
   * @param {EventListenerOptions | boolean} [options] - Options controlling this operation.
   * @returns {void} Completes without returning a value.
   */
  removeEventListener(type: string, listener: (event: OrbitControlsPointerEvent) => void, options?: EventListenerOptions | boolean): void;
}

/**
 * Orbiting camera controller with rotate, pan, zoom, touch, damping, and optional auto-rotation.
 */

export class OrbitControls {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {Camera} camera - Input accepted by this operation.
   * @param {OrbitControlsElement | null} [domElement] - Selected input accepted by this operation.
   */
  constructor(camera: Camera, domElement?: OrbitControlsElement | null);
  /**
   * Value stored by the owning declaration.
   */

  readonly object: Camera;
  /**
   * Selected value carried by the owning declaration.
   */

  domElement: OrbitControlsElement | null;
  /**
   * Destination or target selected for this operation.
   */

  readonly target: Vector3;
  /**
   * Whether the feature is active.
   */

  enabled: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  enableRotate: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  enableZoom: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  enablePan: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  enableDamping: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  dampingFactor: number;
  /**
   * Boolean option for the owning declaration.
   */

  autoRotate: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  autoRotateSpeed: number;
  /**
   * min distance bound used by OrbitControls.
   */

  minDistance: number;
  /**
   * max distance bound used by OrbitControls.
   */

  maxDistance: number;
  /**
   * min polar angle bound used by OrbitControls.
   */

  minPolarAngle: number;
  /**
   * max polar angle bound used by OrbitControls.
   */

  maxPolarAngle: number;
  /**
   * min azimuth angle bound used by OrbitControls.
   */

  minAzimuthAngle: number;
  /**
   * max azimuth angle bound used by OrbitControls.
   */

  maxAzimuthAngle: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  rotateSpeed: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  zoomSpeed: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  panSpeed: number;
  /**
   * Boolean option for the owning declaration.
   */

  screenSpacePanning: boolean;
  /**
   * Text associated with the owning declaration.
   */

  readonly mouseButtons: Readonly<{ LEFT: string; MIDDLE: string; RIGHT: string }>;
  /**
   * Performs the operation declared by this signature.
   * @param {OrbitControlsElement | null} [element] - Selected input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  connect(element?: OrbitControlsElement | null): this;
  /**
   * Performs the operation declared by this signature.
   * @returns {this} Returns this instance for method chaining.
   */
  disconnect(): this;
  /**
   * Performs the operation declared by this signature.
   * @param {OrbitControlsPointerEvent} event - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  pointerDown(event: OrbitControlsPointerEvent): this;
  /**
   * Performs the operation declared by this signature.
   * @param {OrbitControlsPointerEvent} event - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  pointerMove(event: OrbitControlsPointerEvent): this;
  /**
   * Performs the operation declared by this signature.
   * @param {OrbitControlsPointerEvent} event - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  pointerUp(event: OrbitControlsPointerEvent): this;
  /**
   * Performs the operation declared by this signature.
   * @param {OrbitControlsPointerEvent} event - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  wheel(event: OrbitControlsPointerEvent): this;
  /**
   * Performs the operation declared by this signature.
   * @param {number} deltaX - Numeric input accepted by this operation.
   * @param {number} deltaY - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  rotate(deltaX: number, deltaY: number): this;
  /**
   * Performs the operation declared by this signature.
   * @param {number} scale - Scale factors applied on each axis.
   * @returns {this} Returns this instance for method chaining.
   */
  dolly(scale: number): this;
  /**
   * Performs the operation declared by this signature.
   * @param {number} deltaX - Numeric input accepted by this operation.
   * @param {number} deltaY - Numeric input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  pan(deltaX: number, deltaY: number): this;
  /**
   * Updates the  state of this OrbitControls.
   * @param {number} [deltaSeconds] - Elapsed time in seconds.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  update(deltaSeconds?: number): boolean;
  /**
   * Releases native resources held by this OrbitControls.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}

export default OrbitControls;
