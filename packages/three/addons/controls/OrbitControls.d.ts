import type { Camera, Vector3 } from '@casimir-gpu/three';

/**
 * Record carrying the values associated with this declaration.
 */

export interface OrbitControlsPointerEvent {
  /**
   * Numeric setting or measurement for `pointerId`.
   */

  pointerId?: number;
  /**
   * Text identifier or label for `pointerType`.
   */

  pointerType?: 'mouse' | 'pen' | 'touch';
  /**
   * Numeric setting or measurement for `button`.
   */

  button?: number;
  /**
   * Numeric setting or measurement for `buttons`.
   */

  buttons?: number;
  /**
   * Numeric setting or measurement for `clientX`.
   */

  clientX?: number;
  /**
   * Numeric setting or measurement for `clientY`.
   */

  clientY?: number;
  /**
   * Numeric setting or measurement for `deltaY`.
   */

  deltaY?: number;
  /**
   * Numeric setting or measurement for `deltaMode`.
   */

  deltaMode?: number;
  /**
   * Current boolean state of `shiftKey`.
   */

  shiftKey?: boolean;
  /**
   * Callback that handles prevent default for OrbitControlsPointerEvent.
   */

  preventDefault?: () => void;
}

/**
 * Record carrying the values associated with this declaration.
 */

export interface OrbitControlsElement {
  /**
   * Numeric setting or measurement for `clientHeight`.
   */

  clientHeight?: number;
  /**
   * Adds the supplied input to this OrbitControlsElement.
   * @param {string} type - Kind or type selected for this value.
   * @param {(event: OrbitControlsPointerEvent) => void} listener - Callback that handles listener for this operation.
   * @param {AddEventListenerOptions | boolean} [options] - Configuration values for this operation.
   * @returns {void} Completes without returning a value.
   */
  addEventListener(type: string, listener: (event: OrbitControlsPointerEvent) => void, options?: AddEventListenerOptions | boolean): void;
  /**
   * Removes the identified item from this OrbitControlsElement.
   * @param {string} type - Kind or type selected for this value.
   * @param {(event: OrbitControlsPointerEvent) => void} listener - Callback that handles listener for this operation.
   * @param {EventListenerOptions | boolean} [options] - Configuration values for this operation.
   * @returns {void} Completes without returning a value.
   */
  removeEventListener(type: string, listener: (event: OrbitControlsPointerEvent) => void, options?: EventListenerOptions | boolean): void;
}

/**
 * Orbiting camera controller with rotate, pan, zoom, touch, damping, and optional auto-rotation.
 */

export class OrbitControls {
  /**
   * Creates an instance configured by the supplied values.
   * @param {Camera} camera - Value supplied for `camera`.
   * @param {OrbitControlsElement | null} [domElement] - Value supplied for `domElement`.
   */
  constructor(camera: Camera, domElement?: OrbitControlsElement | null);
  /**
   * Current value of `object`.
   */

  readonly object: Camera;
  /**
   * Selected state of `domElement`.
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
   * Current boolean state of `enableRotate`.
   */

  enableRotate: boolean;
  /**
   * Current boolean state of `enableZoom`.
   */

  enableZoom: boolean;
  /**
   * Current boolean state of `enablePan`.
   */

  enablePan: boolean;
  /**
   * Current boolean state of `enableDamping`.
   */

  enableDamping: boolean;
  /**
   * Numeric setting or measurement for `dampingFactor`.
   */

  dampingFactor: number;
  /**
   * Current boolean state of `autoRotate`.
   */

  autoRotate: boolean;
  /**
   * Numeric setting or measurement for `autoRotateSpeed`.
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
   * Numeric setting or measurement for `rotateSpeed`.
   */

  rotateSpeed: number;
  /**
   * Numeric setting or measurement for `zoomSpeed`.
   */

  zoomSpeed: number;
  /**
   * Numeric setting or measurement for `panSpeed`.
   */

  panSpeed: number;
  /**
   * Current boolean state of `screenSpacePanning`.
   */

  screenSpacePanning: boolean;
  /**
   * Text identifier or label for `mouseButtons`.
   */

  readonly mouseButtons: Readonly<{ LEFT: string; MIDDLE: string; RIGHT: string }>;
  /**
   * Performs the operation declared by this signature.
   * @param {OrbitControlsElement | null} [element] - Value supplied for `element`.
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
   * @param {OrbitControlsPointerEvent} event - Value supplied for `event`.
   * @returns {this} Returns this instance for method chaining.
   */
  pointerDown(event: OrbitControlsPointerEvent): this;
  /**
   * Performs the operation declared by this signature.
   * @param {OrbitControlsPointerEvent} event - Value supplied for `event`.
   * @returns {this} Returns this instance for method chaining.
   */
  pointerMove(event: OrbitControlsPointerEvent): this;
  /**
   * Performs the operation declared by this signature.
   * @param {OrbitControlsPointerEvent} event - Value supplied for `event`.
   * @returns {this} Returns this instance for method chaining.
   */
  pointerUp(event: OrbitControlsPointerEvent): this;
  /**
   * Performs the operation declared by this signature.
   * @param {OrbitControlsPointerEvent} event - Value supplied for `event`.
   * @returns {this} Returns this instance for method chaining.
   */
  wheel(event: OrbitControlsPointerEvent): this;
  /**
   * Performs the operation declared by this signature.
   * @param {number} deltaX - Value supplied for `deltaX`.
   * @param {number} deltaY - Value supplied for `deltaY`.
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
   * @param {number} deltaX - Value supplied for `deltaX`.
   * @param {number} deltaY - Value supplied for `deltaY`.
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
