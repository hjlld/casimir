/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { Camera, Vector3 } from '@casimir-gpu/three';

/**
 * Defines the fields required to configure or inspect orbit controls pointer event.
 */

export interface OrbitControlsPointerEvent {
  /**
   * The pointer id setting or value used by OrbitControlsPointerEvent.
   */

  pointerId?: number;
  /**
   * The pointer type setting or value used by OrbitControlsPointerEvent.
   */

  pointerType?: string;
  /**
   * The button setting or value used by OrbitControlsPointerEvent.
   */

  button?: number;
  /**
   * The buttons setting or value used by OrbitControlsPointerEvent.
   */

  buttons?: number;
  /**
   * The client x setting or value used by OrbitControlsPointerEvent.
   */

  clientX?: number;
  /**
   * The client y setting or value used by OrbitControlsPointerEvent.
   */

  clientY?: number;
  /**
   * The delta y setting or value used by OrbitControlsPointerEvent.
   */

  deltaY?: number;
  /**
   * The delta mode setting or value used by OrbitControlsPointerEvent.
   */

  deltaMode?: number;
  /**
   * The shift key setting or value used by OrbitControlsPointerEvent.
   */

  shiftKey?: boolean;
  /**
   * The prevent default setting or value used by OrbitControlsPointerEvent.
   */

  preventDefault?: () => void;
}

/**
 * Defines the fields required to configure or inspect orbit controls element.
 */

export interface OrbitControlsElement {
  /**
   * The client height setting or value used by OrbitControlsElement.
   */

  clientHeight?: number;
  /**
   * Adds the supplied input to this OrbitControlsElement.
   * @param {string} type - Kind or type selected for this value.
   * @param {(event: OrbitControlsPointerEvent) => void} listener - Input value consumed by this operation.
   * @param {JsonValue} options - Configuration consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  addEventListener(type: string, listener: (event: OrbitControlsPointerEvent) => void, options?: JsonValue): void;
  /**
   * Removes the identified item from this OrbitControlsElement.
   * @param {string} type - Kind or type selected for this value.
   * @param {(event: OrbitControlsPointerEvent) => void} listener - Input value consumed by this operation.
   * @param {JsonValue} options - Configuration consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  removeEventListener(type: string, listener: (event: OrbitControlsPointerEvent) => void, options?: JsonValue): void;
}

/**
 * Orbiting camera controller with rotate, pan, zoom, touch, damping, and optional auto-rotation.
 */

export class OrbitControls {
  /**
   * Creates a OrbitControls using the supplied configuration.
   * @param {Camera} camera - Input value consumed by this operation.
   * @param {OrbitControlsElement | null} domElement - Input value consumed by this operation.
   */
  constructor(camera: Camera, domElement?: OrbitControlsElement | null);
  /**
   * The object setting or value used by OrbitControls.
   */

  readonly object: Camera;
  /**
   * The dom element setting or value used by OrbitControls.
   */

  domElement: OrbitControlsElement | null;
  /**
   * The target setting or value used by OrbitControls.
   */

  readonly target: Vector3;
  /**
   * Whether the feature is active.
   */

  enabled: boolean;
  /**
   * The enable rotate setting or value used by OrbitControls.
   */

  enableRotate: boolean;
  /**
   * The enable zoom setting or value used by OrbitControls.
   */

  enableZoom: boolean;
  /**
   * The enable pan setting or value used by OrbitControls.
   */

  enablePan: boolean;
  /**
   * The enable damping setting or value used by OrbitControls.
   */

  enableDamping: boolean;
  /**
   * The damping factor setting or value used by OrbitControls.
   */

  dampingFactor: number;
  /**
   * The auto rotate setting or value used by OrbitControls.
   */

  autoRotate: boolean;
  /**
   * The auto rotate speed setting or value used by OrbitControls.
   */

  autoRotateSpeed: number;
  /**
   * The min distance setting or value used by OrbitControls.
   */

  minDistance: number;
  /**
   * The max distance setting or value used by OrbitControls.
   */

  maxDistance: number;
  /**
   * The min polar angle setting or value used by OrbitControls.
   */

  minPolarAngle: number;
  /**
   * The max polar angle setting or value used by OrbitControls.
   */

  maxPolarAngle: number;
  /**
   * The min azimuth angle setting or value used by OrbitControls.
   */

  minAzimuthAngle: number;
  /**
   * The max azimuth angle setting or value used by OrbitControls.
   */

  maxAzimuthAngle: number;
  /**
   * The rotate speed setting or value used by OrbitControls.
   */

  rotateSpeed: number;
  /**
   * The zoom speed setting or value used by OrbitControls.
   */

  zoomSpeed: number;
  /**
   * The pan speed setting or value used by OrbitControls.
   */

  panSpeed: number;
  /**
   * The screen space panning setting or value used by OrbitControls.
   */

  screenSpacePanning: boolean;
  /**
   * The mouse buttons setting or value used by OrbitControls.
   */

  readonly mouseButtons: Readonly<{ LEFT: string; MIDDLE: string; RIGHT: string }>;
  /**
   * Performs connect for this OrbitControls.
   * @param {OrbitControlsElement | null} element - Input value consumed by this operation.
   * @returns {this} Returns this OrbitControls for method chaining.
   */
  connect(element?: OrbitControlsElement | null): this;
  /**
   * Performs disconnect for this OrbitControls.
   * @returns {this} Returns this OrbitControls for method chaining.
   */
  disconnect(): this;
  /**
   * Performs pointer down for this OrbitControls.
   * @param {OrbitControlsPointerEvent} event - Input value consumed by this operation.
   * @returns {this} Returns this OrbitControls for method chaining.
   */
  pointerDown(event: OrbitControlsPointerEvent): this;
  /**
   * Performs pointer move for this OrbitControls.
   * @param {OrbitControlsPointerEvent} event - Input value consumed by this operation.
   * @returns {this} Returns this OrbitControls for method chaining.
   */
  pointerMove(event: OrbitControlsPointerEvent): this;
  /**
   * Performs pointer up for this OrbitControls.
   * @param {OrbitControlsPointerEvent} event - Input value consumed by this operation.
   * @returns {this} Returns this OrbitControls for method chaining.
   */
  pointerUp(event: OrbitControlsPointerEvent): this;
  /**
   * Performs wheel for this OrbitControls.
   * @param {OrbitControlsPointerEvent} event - Input value consumed by this operation.
   * @returns {this} Returns this OrbitControls for method chaining.
   */
  wheel(event: OrbitControlsPointerEvent): this;
  /**
   * Performs rotate for this OrbitControls.
   * @param {number} deltaX - Input value consumed by this operation.
   * @param {number} deltaY - Input value consumed by this operation.
   * @returns {this} Returns this OrbitControls for method chaining.
   */
  rotate(deltaX: number, deltaY: number): this;
  /**
   * Performs dolly for this OrbitControls.
   * @param {number} scale - Scale factors applied on each axis.
   * @returns {this} Returns this OrbitControls for method chaining.
   */
  dolly(scale: number): this;
  /**
   * Performs pan for this OrbitControls.
   * @param {number} deltaX - Input value consumed by this operation.
   * @param {number} deltaY - Input value consumed by this operation.
   * @returns {this} Returns this OrbitControls for method chaining.
   */
  pan(deltaX: number, deltaY: number): this;
  /**
   * Updates the  state of this OrbitControls.
   * @param {number} deltaSeconds - Elapsed time in seconds.
   * @returns {boolean} Returns the result produced by the operation.
   */
  update(deltaSeconds?: number): boolean;
  /**
   * Releases native resources held by this OrbitControls.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}

export default OrbitControls;
