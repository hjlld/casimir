/** Runtime import coverage emitted into an isolated release consumer. */
export const RUNTIME_CONSUMER_SOURCE = `
import assert from 'node:assert/strict';
import createClient, {
	createClient as createClientNamed,
	isCasimirRuntime,
	getRuntimeHealth,
	publishRuntimeHealth,
	GRAPHICS_SETTINGS_KEYS,
} from '@casimir-gpu/sdk';

const runtimeImports = [
	'@casimir-gpu/gpu',
	'@casimir-gpu/gpu/binary-command-encoder',
	'@casimir-gpu/gpu/cbuffer-packer',
	'@casimir-gpu/jolt-physics',
	'@casimir-gpu/gamepad',
	'@casimir-gpu/three',
	'@casimir-gpu/three/renderer',
	'@casimir-gpu/three/tsl',
	'@casimir-gpu/three/addons/passes/DXRShadowPass',
	'@casimir-gpu/three/addons/exporters/OfflineExporter',
];

assert.equal( typeof createClient, 'function' );
assert.equal( typeof createClientNamed, 'function' );
assert.equal( typeof isCasimirRuntime, 'function' );
assert.equal( typeof getRuntimeHealth, 'function' );
assert.equal( typeof publishRuntimeHealth, 'function' );
assert.ok( Array.isArray( GRAPHICS_SETTINGS_KEYS ) );
assert.equal( createClient().isNative, false );
for ( const specifier of runtimeImports ) await import( specifier );

const mcp = await import( '@casimir-gpu/mcp' );
assert.ok( Array.isArray( mcp.TOOLS ) );
assert.equal( typeof mcp.startStdioServer, 'function' );
`;
