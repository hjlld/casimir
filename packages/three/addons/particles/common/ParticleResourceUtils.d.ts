import type { GpuResource, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { DataTexture, NativeRenderer, Texture } from '../../../index.d.ts';

/**
 * Keyframe control point sampled along a normalized particle lifetime to build a 1D curve LUT.
 */
export interface ParticleCurveStop {
	/** Normalized lifetime position in `[0, 1]` where this curve keyframe applies. */
	t: number;
	/** Optional linear RGB tint `[r, g, b]` evaluated at this lifetime stop. */
	color?: readonly [ number, number, number ];
	/** Optional opacity multiplier in `[0, 1]` evaluated at this lifetime stop. */
	opacity?: number;
	/** Optional relative particle size multiplier evaluated at this lifetime stop. */
	size?: number;
	/** Optional emissive intensity multiplier evaluated at this lifetime stop. */
	emissive?: number;
	/** Optional additive blend weight in `[0, 1]` evaluated at this lifetime stop. */
	additiveWeight?: number;
}

/**
 * Defers destruction of a native GPU buffer or texture resource until in-flight frames finish referencing it.
 */
export declare function retireGpuResource(
	device: NativeGpuDevice | null,
	renderer: NativeRenderer | null,
	resource: GpuResource | null | undefined,
): void;

/**
 * Returns the bindless SRV or UAV descriptor heap index for a GPU resource, or an invalid sentinel when unavailable.
 */
export declare function safeDescriptorIndex(
	device: NativeGpuDevice | null,
	resource: GpuResource | null | undefined,
	view?: 'srv' | 'uav',
	mipLevel?: number,
): number;

/**
 * Resolves a Three.js `Texture` or native `TextureResource` to its bindless SRV descriptor index, uploading if needed.
 */
export declare function resolveParticleTextureSrv(
	device: NativeGpuDevice | null,
	renderer: NativeRenderer | null,
	tex: Texture | TextureResource | null | undefined,
): number;

/**
 * Generates an RGBA8 radial soft-circle sprite texture buffer suitable for fallback mist and glow particles.
 */
export declare function generateProceduralSoftSpriteBytes( size?: number ): Uint8Array;

/**
 * Generates an animated RGBA8 liquid splash flipbook texture atlas along with its grid and pixel dimensions.
 */
export declare function generateProceduralSplashFlipbookBytes( gridSize?: number, cellSize?: number ): {
	data: Uint8Array;
	width: number;
	height: number;
	cols: number;
	rows: number;
};

/**
 * Generates paired positive- and negative-axis six-way lightmap flipbook atlases for volumetric smoke shading.
 */
export declare function generateProceduralSixWaySmokeFlipbookBytes( gridSize?: number, cellSize?: number ): {
	positive: Uint8Array;
	negative: Uint8Array;
	width: number;
	height: number;
	cols: number;
	rows: number;
};

/**
 * Generates a single-frame pair of positive- and negative-axis six-way smoke lightmap RGBA8 textures.
 */
export declare function generateProceduralSixWaySmokeBytes( size?: number ): {
	positive: Uint8Array;
	negative: Uint8Array;
	size: number;
};

/**
 * Bakes an array of `ParticleCurveStop` keyframes into a 2-row RGBA `DataTexture` lookup table for shader sampling.
 */
export declare function createParticleCurveLut(
	stops?: readonly ParticleCurveStop[] | null,
	width?: number,
): DataTexture;

/**
 * Allocates and uploads a 2D RGBA8 native GPU texture resource from raw pixel bytes for particle rendering.
 */
export declare function createNativeRgba8Texture(
	device: NativeGpuDevice,
	width: number,
	height: number,
	bytes: Uint8Array,
	label: string,
): TextureResource | null;
