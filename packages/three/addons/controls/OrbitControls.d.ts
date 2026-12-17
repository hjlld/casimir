import type { Camera, Vector3 } from '@casimir-gpu/three';

/**
 * Describes orbit controls pointer event data exchanged with the Casimir SDK.
 */

export interface OrbitControlsPointerEvent {
  /**
   * Numeric pointer ID parameter retained by OrbitControlsPointerEvent.
   */

  pointerId?: number;
  /**
   * Text identifying pointer type for OrbitControlsPointerEvent.
   */

  pointerType?: 'mouse' | 'pen' | 'touch';
  /**
   * Numeric button parameter retained by OrbitControlsPointerEvent.
   */

  button?: number;
  /**
   * Numeric buttons parameter retained by OrbitControlsPointerEvent.
   */

  buttons?: number;
  /**
   * Numeric client x parameter retained by OrbitControlsPointerEvent.
   */

  clientX?: number;
  /**
   * Numeric client y parameter retained by OrbitControlsPointerEvent.
   */

  clientY?: number;
  /**
   * Numeric delta y parameter retained by OrbitControlsPointerEvent.
   */

  deltaY?: number;
  /**
   * Numeric delta mode parameter retained by OrbitControlsPointerEvent.
   */

  deltaMode?: number;
  /**
   * Whether shift key is enabled for OrbitControlsPointerEvent.
   */

  shiftKey?: boolean;
  /**
   * Callback that handles prevent default for OrbitControlsPointerEvent.
   */

  preventDefault?: () => void;
}

/**
 * Describes orbit controls element data exchanged with the Casimir SDK.
 */

export interface OrbitControlsElement {
  /**
   * Numeric client height parameter retained by OrbitControlsElement.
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
   * Creates an OrbitControls; supplied values configure camera, domElement.
   * @param {Camera} camera - Structured camera value retained by this operation.
   * @param {OrbitControlsElement | null} [domElement] - Selection for dom element accepted by this operation.
   */
  constructor(camera: Camera, domElement?: OrbitControlsElement | null);
  /**
   * Structured object value retained by OrbitControls.
   */

  readonly object: Camera;
  /**
   * Selection for dom element accepted by OrbitControls.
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
   * Whether enable rotate is enabled for OrbitControls.
   */

  enableRotate: boolean;
  /**
   * Whether enable zoom is enabled for OrbitControls.
   */

  enableZoom: boolean;
  /**
   * Whether enable pan is enabled for OrbitControls.
   */

  enablePan: boolean;
  /**
   * Whether enable damping is enabled for OrbitControls.
   */

  enableDamping: boolean;
  /**
   * Numeric damping factor parameter retained by OrbitControls.
   */

  dampingFactor: number;
  /**
   * Whether auto rotate is enabled for OrbitControls.
   */

  autoRotate: boolean;
  /**
   * Numeric auto rotate speed parameter retained by OrbitControls.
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
   * Numeric rotate speed parameter retained by OrbitControls.
   */

  rotateSpeed: number;
  /**
   * Numeric zoom speed parameter retained by OrbitControls.
   */

  zoomSpeed: number;
  /**
   * Numeric pan speed parameter retained by OrbitControls.
   */

  panSpeed: number;
  /**
   * Whether screen space panning is enabled for OrbitControls.
   */

  screenSpacePanning: boolean;
  /**
   * Text identifying mouse buttons for OrbitControls.
   */

  readonly mouseButtons: Readonly<{ LEFT: string; MIDDLE: string; RIGHT: string }>;
  /**
   * Invokes the connect operation on OrbitControls.
   * @param {OrbitControlsElement | null} [element] - Selection for element accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  connect(element?: OrbitControlsElement | null): this;
  /**
   * Invokes the disconnect operation on OrbitControls.
   * @returns {this} Returns this instance for method chaining.
   */
  disconnect(): this;
  /**
   * Invokes the pointer down operation on OrbitControls.
   * @param {OrbitControlsPointerEvent} event - Structured event value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  pointerDown(event: OrbitControlsPointerEvent): this;
  /**
   * Invokes the pointer move operation on OrbitControls.
   * @param {OrbitControlsPointerEvent} event - Structured event value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  pointerMove(event: OrbitControlsPointerEvent): this;
  /**
   * Invokes the pointer up operation on OrbitControls.
   * @param {OrbitControlsPointerEvent} event - Structured event value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  pointerUp(event: OrbitControlsPointerEvent): this;
  /**
   * Invokes the wheel operation on OrbitControls.
   * @param {OrbitControlsPointerEvent} event - Structured event value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  wheel(event: OrbitControlsPointerEvent): this;
  /**
   * Invokes the rotate operation on OrbitControls.
   * @param {number} deltaX - Numeric delta x parameter retained by this operation.
   * @param {number} deltaY - Numeric delta y parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  rotate(deltaX: number, deltaY: number): this;
  /**
   * Invokes the dolly operation on OrbitControls.
   * @param {number} scale - Scale factors applied on each axis.
   * @returns {this} Returns this instance for method chaining.
   */
  dolly(scale: number): this;
  /**
   * Invokes the pan operation on OrbitControls.
   * @param {number} deltaX - Numeric delta x parameter retained by this operation.
   * @param {number} deltaY - Numeric delta y parameter retained by this operation.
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
