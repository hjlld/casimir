import type { GpuResource, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { DataTexture, NativeRenderer, Texture } from '../../../index.d.ts';

export interface ParticleCurveStop {
	t: number;
	color?: readonly [ number, number, number ];
	opacity?: number;
	size?: number;
	emissive?: number;
	additiveWeight?: number;
}

export declare function retireGpuResource(
	device: NativeGpuDevice | null,
	renderer: NativeRenderer | null,
	resource: GpuResource | null | undefined,
): void;

export declare function safeDescriptorIndex(
	device: NativeGpuDevice | null,
	resource: GpuResource | null | undefined,
	view?: 'srv' | 'uav',
	mipLevel?: number,
): number;

export declare function resolveParticleTextureSrv(
	device: NativeGpuDevice | null,
	renderer: NativeRenderer | null,
	tex: Texture | TextureResource | null | undefined,
): number;

export declare function generateProceduralSoftSpriteBytes( size?: number ): Uint8Array;

export declare function generateProceduralSplashFlipbookBytes( gridSize?: number, cellSize?: number ): {
	data: Uint8Array;
	width: number;
	height: number;
	cols: number;
	rows: number;
};

export declare function generateProceduralSixWaySmokeFlipbookBytes( gridSize?: number, cellSize?: number ): {
	positive: Uint8Array;
	negative: Uint8Array;
	width: number;
	height: number;
	cols: number;
	rows: number;
};

export declare function generateProceduralSixWaySmokeBytes( size?: number ): {
	positive: Uint8Array;
	negative: Uint8Array;
	size: number;
};

export declare function createParticleCurveLut(
	stops?: readonly ParticleCurveStop[] | null,
	width?: number,
): DataTexture;

export declare function createNativeRgba8Texture(
	device: NativeGpuDevice,
	width: number,
	height: number,
	bytes: Uint8Array,
	label: string,
): TextureResource | null;
