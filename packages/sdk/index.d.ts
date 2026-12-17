/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;

/**
 * Names the graphics quality values used by the Casimir SDK.
 */

export type GraphicsQuality = 'low' | 'medium' | 'med' | 'high';

/**
 * Names the graphics preset values used by the Casimir SDK.
 */

export type GraphicsPreset = 'native' | 'low' | 'medium' | 'high' | 'custom';

/**
 * Names the graphics upscaler values used by the Casimir SDK.
 */

export type GraphicsUpscaler = 'fsr' | 'dlss' | 'off';

/**
 * Names the graphics denoiser values used by the Casimir SDK.
 */

export type GraphicsDenoiser = 'auto' | 'atrous' | 'dlss_rr' | 'off';

/**
 * Names the graphics reflex values used by the Casimir SDK.
 */

export type GraphicsReflex = 'on' | 'boost' | 'off';

/**
 * Names the graphics frame generation values used by the Casimir SDK.
 */

export type GraphicsFrameGeneration = 'fsr31' | 'fsr' | 'dlssg' | 'off';

/**
 * Names the graphics ambient occlusion values used by the Casimir SDK.
 */

export type GraphicsAmbientOcclusion = 'off' | 'gtao' | 'dxr';

/**
 * Names the graphics global illumination values used by the Casimir SDK.
 */

export type GraphicsGlobalIllumination = 'off' | 'ssgi' | 'dxr';

/**
 * Names the graphics reflections values used by the Casimir SDK.
 */

export type GraphicsReflections = 'off' | 'ssr' | 'dxr';

/**
 * Names the graphics temporal values used by the Casimir SDK.
 */

export type GraphicsTemporal = 'auto' | 'off' | 'on';

/**
 * Names the graphics ray reconstruction values used by the Casimir SDK.
 */

export type GraphicsRayReconstruction = 'dlaa' | 'quality' | 'balanced' | 'off';

/**
 * Defines the fields required to configure or inspect graphics settings.
 */

export interface GraphicsSettings {
  /**
   * The preset setting or value used by GraphicsSettings.
   */

  preset: GraphicsPreset;
  /**
   * The upscaler setting or value used by GraphicsSettings.
   */

  upscaler: GraphicsUpscaler;
  /**
   * The render scale setting or value used by GraphicsSettings.
   */

  renderScale: number;
  /**
   * The sharpness setting or value used by GraphicsSettings.
   */

  sharpness: number;
  /**
   * The denoiser setting or value used by GraphicsSettings.
   */

  denoiser: GraphicsDenoiser;
  /**
   * The reflex setting or value used by GraphicsSettings.
   */

  reflex: GraphicsReflex;
  /**
   * The frame gen setting or value used by GraphicsSettings.
   */

  frameGen: GraphicsFrameGeneration;
  /**
   * The ao setting or value used by GraphicsSettings.
   */

  ao: GraphicsAmbientOcclusion;
  /**
   * The ao quality setting or value used by GraphicsSettings.
   */

  aoQuality: GraphicsQuality;
  /**
   * The ao intensity setting or value used by GraphicsSettings.
   */

  aoIntensity: number;
  /**
   * The gi setting or value used by GraphicsSettings.
   */

  gi: GraphicsGlobalIllumination;
  /**
   * The gi quality setting or value used by GraphicsSettings.
   */

  giQuality: GraphicsQuality;
  /**
   * The gi intensity setting or value used by GraphicsSettings.
   */

  giIntensity: number;
  /**
   * The reflections setting or value used by GraphicsSettings.
   */

  reflections: GraphicsReflections;
  /**
   * The refl quality setting or value used by GraphicsSettings.
   */

  reflQuality: GraphicsQuality;
  /**
   * The refl intensity setting or value used by GraphicsSettings.
   */

  reflIntensity: number;
  /**
   * The temporal setting or value used by GraphicsSettings.
   */

  temporal: GraphicsTemporal;
  /**
   * The tonemap setting or value used by GraphicsSettings.
   */

  tonemap: boolean;
  /**
   * The exposure setting or value used by GraphicsSettings.
   */

  exposure: number;
  /**
   * The contrast setting or value used by GraphicsSettings.
   */

  contrast: number;
  /**
   * The saturation setting or value used by GraphicsSettings.
   */

  saturation: number;
  /**
   * The highlight guard low setting or value used by GraphicsSettings.
   */

  highlightGuardLow: number;
  /**
   * The highlight guard high setting or value used by GraphicsSettings.
   */

  highlightGuardHigh: number;
  /**
   * The auto tune setting or value used by GraphicsSettings.
   */

  autoTune: boolean;
  /**
   * The path tracing setting or value used by GraphicsSettings.
   */

  pathTracing: boolean;
  /**
   * The dlss rr setting or value used by GraphicsSettings.
   */

  dlssRr: GraphicsRayReconstruction;
  /**
   * The dxr reflections setting or value used by GraphicsSettings.
   */

  dxrReflections: boolean;
  /**
   * The dxr shadows setting or value used by GraphicsSettings.
   */

  dxrShadows: boolean;
  /**
   * The restir gi setting or value used by GraphicsSettings.
   */

  restirGi: boolean;
  /**
   * The rtao setting or value used by GraphicsSettings.
   */

  rtao: boolean;
  /**
   * The volumetric setting or value used by GraphicsSettings.
   */

  volumetric: boolean;
  /**
   * The extra bloom setting or value used by GraphicsSettings.
   */

  extraBloom: boolean;
  /**
   * The super resolution setting or value used by GraphicsSettings.
   */

  superResolution: boolean;
  /**
   * The dlss rr enabled setting or value used by GraphicsSettings.
   */

  dlssRrEnabled: boolean;
}
/**
 * Names the graphics settings patch values used by the Casimir SDK.
 */

export type GraphicsSettingsPatch = Partial<GraphicsSettings>;
/**
 * Defines the fields required to configure or inspect runtime capabilities.
 */

export interface RuntimeCapabilities {
  /**
   * Controls whether RuntimeCapabilities uses native.
   */

  readonly isNative: boolean;
  /**
   * The call setting or value used by RuntimeCapabilities.
   */

  readonly [key: string]: JsonValue;
}
/**
 * Defines the fields required to configure or inspect mount result.
 */

export interface MountResult {
  /**
   * The ok setting or value used by MountResult.
   */

  readonly ok: boolean;
  /**
   * The authorized setting or value used by MountResult.
   */

  readonly authorized: boolean;
  /**
   * The call setting or value used by MountResult.
   */

  readonly [key: string]: JsonValue;
}
/**
 * Defines the fields required to configure or inspect graphics client.
 */

export interface GraphicsClient {
  /**
   * Performs get for this GraphicsClient.
   * @returns {GraphicsSettings | null} Returns the result produced by the operation.
   */
  get(): GraphicsSettings | null;
  /**
   * Performs set for this GraphicsClient.
   * @param {GraphicsSettingsPatch} settings - Configuration consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  set(settings: GraphicsSettingsPatch): boolean;
}
/**
 * Defines the fields required to configure or inspect mounts client.
 */

export interface MountsClient {
  /**
   * Performs list for this MountsClient.
   * @returns {Promise<readonly JsonValue[]>} Returns the result produced by the operation.
   */
  list(): Promise<readonly JsonValue[]>;
  /**
   * Performs request mount for this MountsClient.
   * @param {string} mountId - Input value consumed by this operation.
   * @returns {Promise<MountResult>} Returns the result produced by the operation.
   */
  requestMount(mountId: string): Promise<MountResult>;
}
/**
 * Defines the fields required to configure or inspect telemetry client.
 */

export interface TelemetryClient {
  /**
   * Returns the stats represented by this TelemetryClient.
   * @returns {Readonly<Record<string, JsonValue>> | null} Returns the result produced by the operation.
   */
  getStats(): Readonly<Record<string, JsonValue>> | null;
}
/**
 * Defines the fields required to configure or inspect runtime diagnostics renderer.
 */

export interface RuntimeDiagnosticsRenderer {
  /**
   * Performs inspect render graph for this RuntimeDiagnosticsRenderer.
   * @returns {JsonValue} Returns the result produced by the operation.
   */
  inspectRenderGraph(): JsonValue;
}
/**
 * Defines the fields required to configure or inspect runtime health.
 */

export interface RuntimeHealth {
  /**
   * The schema version setting or value used by RuntimeHealth.
   */

  readonly schemaVersion: '2.0.0';
  /**
   * Version reported by the implementation or data format.
   */

  readonly version: string;
  /**
   * The native setting or value used by RuntimeHealth.
   */

  readonly native: boolean;
  /**
   * Monotonic revision number for the recorded state.
   */

  readonly revision: number;
  /**
   * The render graph setting or value used by RuntimeHealth.
   */

  readonly renderGraph: Readonly<Record<string, JsonValue>> | null;
  /**
   * The settings setting or value used by RuntimeHealth.
   */

  readonly settings: GraphicsSettings | null;
  /**
   * The active passes setting or value used by RuntimeHealth.
   */

  readonly activePasses: readonly string[];
  /**
   * The vendor status setting or value used by RuntimeHealth.
   */

  readonly vendorStatus: Readonly<Record<string, JsonValue>> | null;
  /**
   * The call setting or value used by RuntimeHealth.
   */

  readonly [key: string]: JsonValue;
}
/**
 * Defines the fields required to configure or inspect runtime health input.
 */

export interface RuntimeHealthInput extends Record<string, JsonValue> {
  /**
   * Casimir renderer associated with the operation.
   */

  renderer?: RuntimeDiagnosticsRenderer | null;
  /**
   * The settings setting or value used by RuntimeHealthInput.
   */

  settings?: GraphicsSettings | null;
}
/**
 * Defines the fields required to configure or inspect client.
 */

export interface Client {
  /**
   * Controls whether Client uses native.
   */

  readonly isNative: boolean;
  /**
   * Version reported by the implementation or data format.
   */

  readonly version: string | null;
  /**
   * The capabilities setting or value used by Client.
   */

  readonly capabilities: RuntimeCapabilities | null;
  /**
   * The graphics setting or value used by Client.
   */

  readonly graphics: GraphicsClient;
  /**
   * The mounts setting or value used by Client.
   */

  readonly mounts: MountsClient;
  /**
   * The telemetry setting or value used by Client.
   */

  readonly telemetry: TelemetryClient;
  /**
   * Returns the stats represented by this Client.
   * @returns {Readonly<Record<string, JsonValue>> | null} Returns the result produced by the operation.
   */
  getStats(): Readonly<Record<string, JsonValue>> | null;
  /**
   * Performs bind renderer for this Client.
   * @param {RuntimeDiagnosticsRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this Client for method chaining.
   */
  bindRenderer(renderer: RuntimeDiagnosticsRenderer): this;
}
/**
 * Constants or factory values exported as GRAPHICS_SETTINGS_KEYS.
 */

export const GRAPHICS_SETTINGS_KEYS: readonly (keyof GraphicsSettings)[];
/**
 * Reports whether the current JavaScript context exposes the native Casimir host.
 */

export function isCasimirRuntime(): boolean;
/**
 * Creates a frozen capability facade that is safe to use in standard browsers.
 */

export function createClient(): Client;
/**
 * Publishes renderer and graphics health to the Casimir host when it is available.
 */

export function publishRuntimeHealth(input?: RuntimeHealthInput): RuntimeHealth;
/**
 * Reads the latest runtime health published by the native host integration.
 */

export function getRuntimeHealth(): RuntimeHealth;
export default createClient;
