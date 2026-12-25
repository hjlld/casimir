/** Map from `${platform}-${arch}` to npm optionalDependencies binary packages. */
export const PLATFORM_PACKAGES: Readonly<Record<string, string>>;

/** Returns the npm optionalDependencies binary package name for a platform/arch pair. */
export function resolvePlatformPackageName( platform?: string, arch?: string ): string | null;

/** Resolves the native casimir-vgeo executable path or returns null if unavailable. */
export function resolveVgeoBinary(): string | null;
