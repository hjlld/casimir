export interface GraphicsSettings {
  preset: string;
  upscaler: string;
  renderScale: number;
  sharpness: number;
  denoiser: string;
  reflex: string;
  frameGen: string;
  ao: string;
  aoQuality: string;
  aoIntensity: number;
  gi: string;
  giQuality: string;
  giIntensity: number;
  reflections: string;
  reflQuality: string;
  reflIntensity: number;
  temporal: string;
  tonemap: boolean;
  exposure: number;
  contrast: number;
  saturation: number;
  highlightGuardLow: number;
  highlightGuardHigh: number;
  autoTune: boolean;
  pathTracing: boolean;
  dlssRr: string;
  dxrReflections: boolean;
  dxrShadows: boolean;
  restirGi: boolean;
  rtao: boolean;
  volumetric: boolean;
  extraBloom: boolean;
  superResolution: boolean;
  dlssRrEnabled: boolean;
}
export type GraphicsSettingsPatch = Partial<GraphicsSettings>;
export interface RuntimeCapabilities {
  readonly isNative: boolean;
  readonly [key: string]: unknown;
}
export interface MountResult {
  readonly ok: boolean;
  readonly authorized: boolean;
  readonly [key: string]: unknown;
}
export interface GraphicsClient {
  get(): GraphicsSettings | null;
  set(settings: GraphicsSettingsPatch): boolean;
}
export interface MountsClient {
  list(): Promise<readonly unknown[]>;
  requestMount(mountId: string): Promise<MountResult>;
}
export interface TelemetryClient {
  getStats(): Readonly<Record<string, unknown>> | null;
}
export interface RuntimeDiagnosticsRenderer {
  inspectRenderGraph(): unknown;
}
export interface RuntimeHealth {
  readonly schemaVersion: '2.0.0';
  readonly version: string;
  readonly native: boolean;
  readonly revision: number;
  readonly renderGraph: Readonly<Record<string, unknown>> | null;
  readonly settings: GraphicsSettings | null;
  readonly activePasses: readonly string[];
  readonly vendorStatus: Readonly<Record<string, unknown>> | null;
  readonly [key: string]: unknown;
}
export interface RuntimeHealthInput extends Record<string, unknown> {
  renderer?: RuntimeDiagnosticsRenderer | null;
  settings?: GraphicsSettings | null;
}
export interface Client {
  readonly isNative: boolean;
  readonly version: string | null;
  readonly capabilities: RuntimeCapabilities | null;
  readonly graphics: GraphicsClient;
  readonly mounts: MountsClient;
  readonly telemetry: TelemetryClient;
  getStats(): Readonly<Record<string, unknown>> | null;
  bindRenderer(renderer: RuntimeDiagnosticsRenderer): this;
}
export const GRAPHICS_SETTINGS_KEYS: readonly (keyof GraphicsSettings)[];
export function isCasimirRuntime(): boolean;
export function createClient(): Client;
export function publishRuntimeHealth(input?: RuntimeHealthInput): RuntimeHealth;
export function getRuntimeHealth(): RuntimeHealth;
export default createClient;
