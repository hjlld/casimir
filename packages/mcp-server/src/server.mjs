import { readFileSync } from 'node:fs';
import { SCENE_TOOL_HANDLERS } from './scene-tools.mjs';
import { invokeDirectorTool, isDirectorTool } from './director-tools.mjs';
import { getCdpClient } from './cdp-client.mjs';
import { TOOLS } from './tool-schemas.mjs';

const pkg = JSON.parse( readFileSync( new URL( '../package.json', import.meta.url ), 'utf8' ) );

/**
		* MCP server identity reported during initialization.
		* @type {typeof import('@casimir-gpu/mcp').SERVER_INFO}
		*/
export const SERVER_INFO = Object.freeze( { name: '@casimir-gpu/mcp', version: String( pkg.version || '0.0.0' ) } );
/**
		* JSON-RPC protocol version used by the server.
		* @type {string}
		*/
export const PROTOCOL_VERSION = '2025-03-26';

function textResult( value ) {

	return { content: [ { type: 'text', text: JSON.stringify( value, null, 2 ) } ] };

}

/**
		* Executes a scene, Director, or runtime-health tool.
		* @param {string} name - Tool name.
		* @param {Parameters<typeof import('@casimir-gpu/mcp').executeTool>[1]} [args] - Tool arguments.
		* @param {Parameters<typeof import('@casimir-gpu/mcp').executeTool>[2]} [options] - Browser client and connection settings.
		* @returns {ReturnType<typeof import('@casimir-gpu/mcp').executeTool>} MCP text-content result.
		* @throws {Error} When the tool is unknown or execution fails.
		*/
export async function executeTool( name, args = {}, options = {} ) {

	if ( name === 'casimir_get_runtime_health' ) {

		const client = options.client ?? getCdpClient( options.cdp );
		const value = await client.evaluate( `async () => {
		const value = globalThis.__casimirRuntimeHealth;
		return typeof value === 'function' ? await value() : value ?? null;
		}` );
		return textResult( value );

	}

	if ( isDirectorTool( name ) ) {

		return invokeDirectorTool( name, args, options.client ?? getCdpClient( options.cdp ) );

	}

	const handler = SCENE_TOOL_HANDLERS[ name ];
	if ( ! handler ) throw Object.assign( new Error( `Unknown tool: ${name}` ), { code: - 32601 } );
	return handler( args, options.client ?? getCdpClient( options.cdp ) );

}

/**
		* Handles one JSON-RPC message for the MCP server.
		* @param {Parameters<typeof import('@casimir-gpu/mcp').handleJsonRpcMessage>[0]} message - JSON-RPC request or notification.
		* @param {Parameters<typeof import('@casimir-gpu/mcp').handleJsonRpcMessage>[1]} [options] - Tool execution settings.
		* @returns {ReturnType<typeof import('@casimir-gpu/mcp').handleJsonRpcMessage>} JSON-RPC response, or null for notifications.
		*/
export async function handleJsonRpcMessage( message, options = {} ) {

	if ( ! message || message.jsonrpc !== '2.0' || ! message.method ) {

		return { jsonrpc: '2.0', id: message?.id ?? null, error: { code: - 32600, message: 'Invalid JSON-RPC 2.0 request' } };

	}

	const notification = message.id === undefined;
	try {

		if ( message.method === 'initialize' ) return {
			jsonrpc: '2.0', id: message.id,
			result: { protocolVersion: message.params?.protocolVersion ?? PROTOCOL_VERSION,
				capabilities: { tools: {} }, serverInfo: SERVER_INFO },
		};
		if ( [ 'notifications/initialized', 'initialized', 'notifications/cancelled' ].includes( message.method ) ) return null;
		if ( message.method === 'ping' ) return { jsonrpc: '2.0', id: message.id, result: {} };
		if ( message.method === 'tools/list' ) return { jsonrpc: '2.0', id: message.id, result: { tools: TOOLS } };
		if ( message.method === 'tools/call' ) return {
			jsonrpc: '2.0', id: message.id,
			result: await executeTool( message.params?.name, message.params?.arguments ?? {}, options ),
		};
		if ( notification ) return null;
		return { jsonrpc: '2.0', id: message.id, error: { code: - 32601, message: `Method not found: ${message.method}` } };

	} catch ( error ) {

		if ( notification ) return null;
		return { jsonrpc: '2.0', id: message.id, error: { code: error.code ?? - 32000, message: error.message ?? String( error ) } };

	}

}

/**
		* Starts line-delimited JSON-RPC handling on standard input and output.
		* @param {Parameters<typeof import('@casimir-gpu/mcp').startStdioServer>[0]} [options] - Browser client and tool settings.
		*/
export function startStdioServer( options = {} ) {

	let buffer = ''; let queue = Promise.resolve();
	process.stdin.setEncoding( 'utf8' );
	const handle = async ( line ) => {

		let message;
		try {

			message = JSON.parse( line );

		} catch {

			process.stdout.write( `${JSON.stringify( { jsonrpc: '2.0', id: null, error: { code: - 32700, message: 'Parse error' } } )}\n` );
			return;

		}

		const output = await handleJsonRpcMessage( message, options );
		if ( output ) process.stdout.write( `${JSON.stringify( output )}\n` );

	};

	process.stdin.on( 'data', ( chunk ) => {

		buffer += chunk;
		for ( let index; ( index = buffer.indexOf( '\n' ) ) >= 0; ) {

			const line = buffer.slice( 0, index ).trim(); buffer = buffer.slice( index + 1 );
			if ( line ) queue = queue.then( () => handle( line ) ).catch( ( error ) => process.stderr.write( `${error.stack ?? error}\n` ) );

		}

	} );

}
