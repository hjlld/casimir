import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { GRAPHICS_SETTINGS_KEYS } from '../index.mjs';

const fallbackSchema = [
	'preset', 'upscaler', 'renderScale', 'sharpness', 'denoiser', 'reflex',
	'frameGen', 'ao', 'aoQuality', 'aoIntensity', 'gi', 'giQuality',
	'giIntensity', 'reflections', 'reflQuality', 'reflIntensity', 'temporal',
	'tonemap', 'exposure', 'contrast', 'saturation', 'highlightGuardLow',
	'highlightGuardHigh', 'autoTune', 'pathTracing', 'dlssRr',
	'dxrReflections', 'dxrShadows', 'restirGi', 'rtao', 'volumetric',
	'extraBloom', 'superResolution', 'dlssRrEnabled',
];

test( 'GRAPHICS_SETTINGS_KEYS matches the host patch schema one-for-one', () => {

	const headerUrl = new URL(
		'../../../../host/shell/casimir_graphics_settings.h',
		import.meta.url,
	);
	let schema = fallbackSchema;
	if ( existsSync( fileURLToPath( headerUrl ) ) ) {

		const source = readFileSync( headerUrl, 'utf8' );
		const declaration = source.match( /struct GraphicsSettingsPatch \{([\s\S]*?)\};/ );
		assert.ok( declaration, 'GraphicsSettingsPatch declaration is present' );
		schema = [ ...declaration[ 1 ].matchAll(
			/std::optional<[^>]+>\s+(\w+);/g,
		) ].map( ( match ) => match[ 1 ] );

	}

	assert.deepEqual( [ ...GRAPHICS_SETTINGS_KEYS ], schema );
	assert.deepEqual( [ ...GRAPHICS_SETTINGS_KEYS ], fallbackSchema );

} );
