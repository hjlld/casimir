import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const productVersion = JSON.parse( await readFile( path.join( root, 'package.json' ), 'utf8' ) ).version;
const args = process.argv.slice( 2 );
const outputRoot = path.resolve( root, args.includes( '--out' ) ? args[ args.indexOf( '--out' ) + 1 ] : 'F:/Code/casimir-website/src/content/docs/docs' );

const addonGroups = [
	[ 'rt-and-gi-passes', 'Ray tracing and global illumination passes', [
		'passes/CasimirRadiancePass', 'passes/RadianceResolvePass', 'passes/RadianceResolveShader',
		'passes/WorldRadianceCache', 'passes/WorldRadianceCacheShader',
		'passes/ScreenSpaceBentNormalPass', 'passes/ScreenSpaceBentNormalShader',
		'passes/DualChannelDenoiserPass', 'passes/DualChannelDenoiserShader',
		'passes/SkyAtmospherePass', 'passes/SkyAtmosphereShader',
		'passes/DXRShadowPass', 'passes/DXRReflectionPass', 'passes/RTAOPass', 'passes/RTPassBase',
		'passes/ShadowMapPass',
		'passes/ReSTIRDIPass', 'passes/ReSTIRGIPass', 'passes/ATrousDenoisePass', 'passes/ATrousDenoiseShader',
		'passes/ReSTIRDIShader', 'passes/ReSTIRGIShader', 'passes/RTShaderLibrary', 'passes/RTShaderModes', 'passes/RTShadowShader',
		'passes/WorldLightGridPass', 'passes/WorldLightGridShader',
	]],
	[ 'pathtracing-and-denoise', 'Path tracing and denoise', [ 'passes/PathTracingPass', 'passes/PathTracingShader', 'passes/TransientTexturePool' ]],
	[ 'vendor-upscalers-and-reflex', 'Upscalers and Reflex', [ 'vendor/DLSS', 'vendor/FSR3', 'vendor/FrameGeneration', 'vendor/MetalFX', 'vendor/Reflex', 'vendor/UpscalerPass', 'vendor/errors' ]],
	[ 'post-processing-and-aa', 'Post processing and antialiasing', [ 'passes/TAAPass', 'passes/FXAAPass', 'passes/AutoExposurePass', 'passes/BloomPass', 'passes/DepthOfFieldPass', 'passes/MotionBlurPass', 'passes/ToneMappingPass', 'passes/HLSLPostPass', 'passes/PostCompositePass', 'passes/PostPassBase', 'passes/PostShaders' ]],
	[ 'asset-loaders', 'Asset loaders', [ 'loaders/DirectAssetLoader', 'loaders/KTX2Loader', 'loaders/GLTFLoader', 'loaders/HDRLoader', 'loaders/OBJLoader', 'loaders/PLYLoader', 'loaders/RGBELoader', 'loaders/STLLoader', 'loaders/gltf-parser', 'loaders/gltf-types', 'loaders/gltf-utils' ]],
	[ 'physics-and-controls', 'Physics and controls', [ 'physics/PhysicsWorld', 'physics/shape-extraction', 'controls/OrbitControls', 'controls/TransformControls' ]],
	[ 'offline-exporter-and-lipsync', 'Offline export and lipsync', [ 'exporters/OfflineExporter', 'exporters/OfflineExportUi', 'exporters/OfflineExportValidation', 'exporters/AudioLipsync' ]],
	[ 'director-stage', 'Director stage', [ 'director/DirectorStage', 'director/DirectorCamera', 'director/DirectorCharacter', 'director/DirectorAssets', 'director/DirectorTelemetry' ]],
	[ 'glsl-compat', 'GLSL compatibility', [ 'compat/GLSLCompat', 'compat/ShaderChunkExpander', 'compat/Sha256' ]],
	[ 'virtual-geometry', 'Virtual geometry', [
		'virtual-geometry/index', 'virtual-geometry/CvgFormat', 'virtual-geometry/GpuPagePool',
		'virtual-geometry/HzbPyramid', 'virtual-geometry/InstancedVirtualGeometryMesh',
		'virtual-geometry/PageStreamingManager', 'virtual-geometry/SkinnedVirtualGeometryMesh',
		'virtual-geometry/VirtualGeometryAsset', 'virtual-geometry/VirtualGeometryBinningShaders',
		'virtual-geometry/VirtualGeometryCommonHlsl', 'virtual-geometry/VirtualGeometryCullShaders',
		'virtual-geometry/VirtualGeometryHzbShaders', 'virtual-geometry/VirtualGeometryLifecycle',
		'virtual-geometry/VirtualGeometryLoader', 'virtual-geometry/VirtualGeometryMaterialBins',
		'virtual-geometry/VirtualGeometryMaterialTable', 'virtual-geometry/VirtualGeometryMesh',
		'virtual-geometry/VirtualGeometryPass', 'virtual-geometry/VirtualGeometryPassPipeline',
		'virtual-geometry/VirtualGeometryRasterShaders', 'virtual-geometry/VirtualGeometryRayTracing',
		'virtual-geometry/VirtualGeometryResolveShaders', 'virtual-geometry/VirtualGeometryResolveStage',
		'virtual-geometry/VisBufferHLSLNodeBuilder', 'virtual-geometry/VisBufferNodeTemplates',
	]],
	[ 'fluid', 'Fluid simulation', [
		'fluid/index',
		'fluid/common/FluidConstants', 'fluid/common/FluidResourceUtils', 'fluid/common/JoltFluidBridge',
		'fluid/ocean/index', 'fluid/ocean/BuoyancySampler', 'fluid/ocean/LocalWaveShaders',
		'fluid/ocean/LocalWaveSolver', 'fluid/ocean/OceanCausticsPass', 'fluid/ocean/OceanFftShaders',
		'fluid/ocean/OceanFftSolver', 'fluid/ocean/OceanMeshShaders', 'fluid/ocean/OceanSurface',
		'fluid/ocean/OceanSurfacePass', 'fluid/ocean/OceanSurfacePsShaders', 'fluid/ocean/OceanUnderwaterPass', 'fluid/ocean/OceanUnderwaterShaders',
		'fluid/liquid/index', 'fluid/liquid/LiquidPbfShaders', 'fluid/liquid/LiquidSsfrShaders', 'fluid/liquid/LiquidWhitewaterShaders',
		'fluid/liquid/LiquidVolume', 'fluid/liquid/PbfLiquidSolver', 'fluid/liquid/SsfrLiquidPass',
		'fluid/gas/index', 'fluid/gas/GasRaymarchPass', 'fluid/gas/GasRaymarchShaders',
		'fluid/gas/GasSparseGridShaders', 'fluid/gas/GasVolume', 'fluid/gas/SparseGasSolver',
	]],
	[ 'particles', 'GPU particles and ribbons', [
		'particles/index',
		'particles/common/ParticleConstants', 'particles/common/ParticleResourceUtils',
		'particles/events/GpuParticleEventBus',
		'particles/emitters/GpuImportanceEmitterMap', 'particles/emitters/GpuImportanceEmitterShaders',
		'particles/sort/index', 'particles/sort/GpuRadixSort', 'particles/sort/GpuRadixSortShaders',
		'particles/solver/GpuParticleSolver', 'particles/solver/GpuParticleSolverStep',
		'particles/solver/GpuParticleShaders', 'particles/solver/GpuParticleCommonShaders',
		'particles/solver/GpuParticleEmitShader', 'particles/solver/GpuParticleSimulateShader',
		'particles/render/GpuParticlePass', 'particles/render/GpuParticlePassRecord',
		'particles/render/GpuParticlePassShaders', 'particles/render/GpuParticlePassComputeShaders',
		'particles/render/GpuParticlePassBillboardShaders',
		'particles/render/GpuMicroDropletPass', 'particles/render/GpuMicroDropletShaders',
		'particles/mesh/index', 'particles/mesh/GpuParticleMeshPass', 'particles/mesh/GpuParticleMeshShaders',
		'particles/ribbon/index', 'particles/ribbon/GpuRibbonTrail', 'particles/ribbon/GpuRibbonPass', 'particles/ribbon/GpuRibbonShaders',
		'particles/bridges/FluidParticleBridges',
	]],
];
const addonByFile = new Map( addonGroups.flatMap( ( [ slug, , files ] ) => (
	files.map( ( file ) => [ `packages/three/addons/${file}.d.ts`, `three-addons/${slug}` ] )
) ) );

const pages = [
	[ 'gpu/binary-command-encoder', 'Binary command encoder', '@casimir-gpu/gpu' ],
	[ 'gpu/cbuffer-packer', 'CBufferPacker', '@casimir-gpu/gpu' ],
	[ 'gpu/constants-and-types', 'GPU constants and types', '@casimir-gpu/gpu' ],
	[ 'gpu/device', 'Native GPU device', '@casimir-gpu/gpu' ],
	[ 'jolt-physics/world-and-factory', 'Jolt world and factory', '@casimir-gpu/jolt-physics' ],
	[ 'jolt-physics/handles-and-enums', 'Physics handles and enums', '@casimir-gpu/jolt-physics' ],
	[ 'three-core/native-renderer', 'Native renderer', '@casimir-gpu/three' ],
	[ 'three-core/render-graph', 'Render graph', '@casimir-gpu/three' ],
	[ 'three-core/materials-and-shaders', 'Materials and shaders', '@casimir-gpu/three' ],
	[ 'three-core/meshlets', 'Meshlets', '@casimir-gpu/three' ],
	[ 'three-core/ray-tracing', 'Ray tracing', '@casimir-gpu/three' ],
	[ 'three-core/video-textures', 'Video textures', '@casimir-gpu/three' ],
	[ 'three-core/scene-and-cameras', 'Scene and cameras', '@casimir-gpu/three' ],
	[ 'three-core/lights-and-objects', 'Lights and objects', '@casimir-gpu/three' ],
	[ 'three-core/geometries', 'Geometries', '@casimir-gpu/three' ],
	[ 'three-core/math', 'Math', '@casimir-gpu/three' ],
	[ 'three-core/animation-and-loaders', 'Animation and loaders', '@casimir-gpu/three' ],
	[ 'three-core/compute-and-buffers', 'Compute and buffers', '@casimir-gpu/three' ],
	[ 'three-tsl', 'TSL node materials', '@casimir-gpu/three/tsl' ],
	...addonGroups.map( ( [ slug, title ] ) => [ `three-addons/${slug}`, title, '@casimir-gpu/three' ] ),
	[ 'sdk-and-mcp/sdk-client-and-settings', 'SDK client and settings', '@casimir-gpu/sdk' ],
	[ 'sdk-and-mcp/mcp-server-tools', 'MCP server tools', '@casimir-gpu/mcp' ],
];
const vendorRoutes = new Map();

const materialNames = /^(?:Material|ShaderMaterial|Mesh(?:Basic|Standard|Physical)?Material|LineBasicMaterial|PointsMaterial|RawShaderMaterial|HLSLMaterial|HLSLMaterialOptions|Texture|TextureOptions|TextureDataSource|Source|CubeTexture|DataTexture|DepthTexture|StorageTexture|CompressedTexture|CompressedMipmap|RenderTarget|RenderTargetOptions|CubeRenderTarget|WebGLCubeRenderTarget|Cache|Loader|LoaderCache|LoaderCacheEntry|LoadingManager|DefaultLoadingManager|FileLoader|ImageBitmapLoader|TextureLoader|LoaderUtils|UniformMap|UniformValue|MaterialParameter.*|.*(?:Blending|Depth|Wrapping|Filter|Type|Format|ColorSpace|ToneMapping)|FrontSide|BackSide|DoubleSide|CullFace.*)$/;
const rendererNames = /^(?:NativeRenderer|NativeRendererOptions|NativeRendererDebug|NativeRenderSubmissionOptions|NativeShadowMapState|BuiltinRenderPassId|MissingMaterialPolicy|CompileMaterialOptions|GenerateMipmapsOptions|GpuMipmapCompute|GpuSceneBatcher|GpuSceneBatcherOptions|OffscreenViewPass|OffscreenViewPassOptions|OffscreenRenderTargetBundle|ensureRenderTargetResources|recordOffscreenView|GpuResourceCache|BuiltinPipelines|BuiltinPipelineSet|BuiltinShaderState|BuiltinVariantState|CompiledBuiltinPipelines|CompiledComputePass|CompiledGBufferPipeline|CompiledRayTracing.*|NativeGBufferPipeline|GBufferPipeline|GBufferTargets|HardwareVideoEncoderLike|CommandEncoderLike|RendererRenderState|RendererViewport|SceneLightTable|GeometryCacheRecord|PassRecordContext|PreviousCameraState)$/;

function corePage( name ) {

	if ( /^(?:ComputePass.*|StorageBuffer.*|UniformPacker.*|PackedComputeUniforms)$/.test( name ) ) return 'three-core/compute-and-buffers';
	if ( /^(?:RenderGraph.*|RenderPassCallback)$/.test( name ) ) return 'three-core/render-graph';
	if ( rendererNames.test( name ) ) return 'three-core/native-renderer';
	if ( /^(?:Meshlet.*|PackedMeshletBuffers)$/.test( name ) ) return 'three-core/meshlets';
	if ( /^(?:GpuRay.*|RayTracing.*|Acceleration.*|DenoiserResourceBinding|EmissiveLightTable.*|WalkerAliasTable.*|buildWalkerAliasTable|RT_LIGHT_SAMPLING_HLSL)$/.test( name ) ) return 'three-core/ray-tracing';
	if ( /^(?:HardwareVideo.*|StepVideoTextureOptions)$/.test( name ) ) return 'three-core/video-textures';
	if ( /^(?:Vector[234]|Matrix[34]|Quaternion|Euler|Box[23]|Sphere|Plane|Ray|Frustum|MathUtils|Color|Cylindrical|Spherical|VectorLike)$/.test( name ) ) return 'three-core/math';
	if ( /^(?:Object3D|Scene|Group|Camera|PerspectiveCamera|OrthographicCamera|ArrayCamera|CubeCamera|StereoCamera|EventDispatcher|EventLike|Layers|Fog|FogExp2|LOD)$/.test( name ) ) return 'three-core/scene-and-cameras';
	if ( /^(?:Light|AmbientLight|DirectionalLight|HemisphereLight|PointLight|SpotLight|Mesh|InstancedMesh|SkinnedMesh|QuadMesh|Line|LineSegments|Points|Sprite|Bone|Skeleton|GridHelper|AxesHelper|BoxHelper)$/.test( name ) ) return 'three-core/lights-and-objects';
	if ( /^(?:BufferGeometry|BufferAttribute|Geometry.*|BoxGeometry|SphereGeometry|PlaneGeometry|CylinderGeometry|ConeGeometry|TorusGeometry|TubeGeometry|ExtrudeGeometry|Shape|InstancedBufferGeometry|.*BufferAttribute|InterleavedBuffer|InterleavedBufferAttribute|InstancedInterleavedBuffer|.*DrawUsage|NumberArray)$/.test( name ) ) return 'three-core/geometries';
	if ( /^(?:Animation.*|KeyframeTrack|.*KeyframeTrack|Clock|LoopOnce|LoopRepeat|LoopPingPong|Curve|CurvePath|CatmullRomCurve3)$/.test( name ) ) return 'three-core/animation-and-loaders';
	if ( materialNames.test( name ) ) return 'three-core/materials-and-shaders';
	if ( /^(?:JsonObject|JsonValue|REVISION)$/.test( name ) ) return 'three-core/native-renderer';
	throw new Error( `Unrouted @casimir-gpu/three export: ${name}` );

}

function route( file, name ) {

	if ( addonByFile.has( file ) ) return addonByFile.get( file );
	if ( file.startsWith( 'packages/gpu/' ) ) {

		if ( file.endsWith( '/binary-command-encoder.d.ts' ) || name.includes( 'BinaryCommandEncoder' ) ) return 'gpu/binary-command-encoder';
		if ( file.endsWith( '/cbuffer-packer.d.ts' ) || name.startsWith( 'CBufferPacker' ) ) return 'gpu/cbuffer-packer';
		if ( /^(?:NativeGpuDevice|DeviceErrorRecord|DeviceTiming|DeviceMemory|PipelineResource|ShaderResource|TextureResource|BufferResource|TlasResource|BlasResource|ShaderReflection|ShaderCBufferReflection|ShaderResourceReflection|.*Descriptor|.*Options|.*State|.*Status|.*Callback|.*Info|.*Stats)$/.test( name ) && file.endsWith( '/index.d.ts' ) ) return 'gpu/device';
		if ( file.endsWith( '/index.d.ts' ) ) return 'gpu/constants-and-types';

	}

	if ( file.startsWith( 'packages/jolt-physics/' ) ) return /^(?:isNativePhysicsSupported|requestPhysics|getPhysicsCapabilities|JoltPhysics|JoltWorld|WorldOptions|PhysicsCapabilities)$/.test( name ) ? 'jolt-physics/world-and-factory' : 'jolt-physics/handles-and-enums';
	if ( file.startsWith( 'packages/sdk/' ) ) return 'sdk-and-mcp/sdk-client-and-settings';
	if ( file.startsWith( 'packages/mcp-server/' ) ) return 'sdk-and-mcp/mcp-server-tools';
	if ( file.endsWith( 'packages/three/tsl.d.ts' ) ) return 'three-tsl';
	if ( file.includes( '/r187-types/src/' ) && vendorRoutes.has( name ) ) return vendorRoutes.get( name );
	if ( file.endsWith( 'packages/three/index.d.ts' ) || file.endsWith( 'packages/three/native.d.ts' ) || file.endsWith( 'packages/three/native-exports.d.ts' ) || file.endsWith( 'packages/three/renderer.d.ts' ) ) return corePage( name );
	throw new Error( `Unclaimed declaration module: ${file}` );

}

async function walk( relative ) {

	const result = [];
	for ( const entry of await readdir( path.join( root, relative ), { withFileTypes: true } ) ) {

		const child = path.posix.join( relative, entry.name );
		if ( entry.isDirectory() ) result.push( ...( await walk( child ) ) );
		else result.push( child );

	}

	return result;

}

const allDts = ( await walk( 'packages' ) ).filter( ( file ) => file.endsWith( '.d.ts' ) ).sort();
const exportedDts = allDts.filter( ( file ) => ! file.includes( '/r187-types/examples/' ) && ! file.includes( '/test/' ) );
const program = ts.createProgram( allDts.map( ( file ) => path.join( root, file ) ), {
	strict: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext,
	moduleResolution: ts.ModuleResolutionKind.NodeNext, skipLibCheck: true,
} );
const checker = program.getTypeChecker();
const records = [];

async function loadVendorRoutes( directory, prefix = '' ) {

	for ( const entry of await readdir( directory, { withFileTypes: true } ) ) {

		const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
		const target = path.join( directory, entry.name );
		if ( entry.isDirectory() ) await loadVendorRoutes( target, relative );
		else if ( entry.name.endsWith( '.md' ) ) {

			const page = relative.slice( 0, - '.md'.length ).replaceAll( '\\', '/' );
			const markdown = await readFile( target, 'utf8' );
			for ( const match of markdown.matchAll( /^### ([A-Za-z_$][\w$]*)$/gm ) ) {

				if ( ! vendorRoutes.has( match[ 1 ] ) ) vendorRoutes.set( match[ 1 ], page );

			}

		}

	}

}

function commentOf( node, sourceFile ) {

	const ranges = ts.getLeadingCommentRanges( sourceFile.text, node.getFullStart() ) ?? [];
	return ranges.map( ( range ) => sourceFile.text.slice( range.pos, range.end ) ).find( ( value ) => value.startsWith( '/**' ) ) ?? '';

}

function sanitizeDocumentation( value ) {

	return value
		.replace( /\{@link\s+https?:\/\/github\.com\/[^}]*\|\s*([^}]+)\}/g, '$1' )
		.replace( /https?:\/\/github\.com\/\S+/g, '' )
		.replace( /\s+/g, ' ' )
		.trim();

}

function docOf( node, sourceFile ) {

	return sanitizeDocumentation( commentOf( node, sourceFile ).replace( /^\/\*\*|\*\/$/g, '' ).split( /\r?\n/ )
		.map( ( line ) => line.replace( /^\s*\* ?/, '' ).trim() )
		.filter( ( line ) => line && ! line.startsWith( '@' ) ).join( ' ' ) );

}

function jsdocTags( node, sourceFile ) {

	const result = { params: new Map() };
	for ( const line of commentOf( node, sourceFile ).split( /\r?\n/ ).map( ( item ) => item.replace( /^\s*\* ?/, '' ).trim() ) ) {

		const parameter = line.match( /^@param\s+\{[^}]+\}\s+(\[?[^\s\]]+\]?)\s*(?:-\s*)?(.*)$/ );
		if ( parameter ) result.params.set( parameter[ 1 ].replace( /^\[|\]$/g, '' ).split( '=' )[ 0 ], sanitizeDocumentation( parameter[ 2 ] ) );

	}

	return result;

}

function cell( value ) {

	return String( value ).replaceAll( '|', '\\|' ).replace( /\s+/g, ' ' ).trim();

}

function typeText( node, sourceFile ) {

	if ( node.type ) return node.type.getText( sourceFile ).replace( /\s+/g, ' ' ).trim();
	return checker.typeToString( checker.getTypeAtLocation( node ), node, ts.TypeFormatFlags.NoTruncation ).replace( /\s+/g, ' ' );

}

function parameterText( parameter ) {

	return `${parameter.name.getText()}${parameter.questionToken ? '?' : ''}${parameter.type ? `: ${parameter.type.getText().replace( /\s+/g, ' ' )}` : ''}`;

}

function signature( name, node ) {

	return `${name}(${( node.parameters ?? [] ).map( parameterText ).join( ', ' )}): ${typeText( node, node.getSourceFile() )}`;

}

function properties( members, sourceFile ) {

	const rows = members.filter( ( member ) => ts.isPropertySignature( member ) || ts.isPropertyDeclaration( member ) )
		.map( ( member ) => `| \`${cell( member.name.getText( sourceFile ) )}\` | \`${cell( typeText( member, sourceFile ) )}\` | ${cell( docOf( member, sourceFile ) || 'Declared property.' )} |` );
	return rows.length ? [ '#### Properties', '', '| Property | Type | Description |', '| --- | --- | --- |', ...rows, '' ] : [];

}

function nativeDeviceCategory( name ) {

	if ( /Shader|Pipeline|compileShader/i.test( name ) ) return 'Shaders and pipelines';
	if ( /BLAS|TLAS|Ray|Restir|Denoiser|Reflection/i.test( name ) ) return 'Ray tracing';
	if ( /Asset|Compressed|Transcode|Video|Recorder/i.test( name ) ) return 'DirectStorage and video';
	if ( /Adapter|Error|Timing|Memory|ResetGeneration|Diagnostic/i.test( name ) ) return 'Diagnostics';
	if ( /Canvas|CommandEncoder|Submit|Pump|SubmitCommands|TargetCanvasSize|destroy|createFence|BindCanvas/i.test( name ) ) return 'Command submission and fences';
	return 'Resources';

}

function operations( name, members, sourceFile ) {

	const lines = [];
	let category = null;
	const categoryOrder = [ 'Resources', 'Shaders and pipelines', 'Command submission and fences', 'Ray tracing', 'DirectStorage and video', 'Diagnostics' ];
	const native = name === 'NativeGpuDevice';
	const ordered = native ? [ ...members ].sort( ( left, right ) => categoryOrder.indexOf( nativeDeviceCategory( left.name.getText( sourceFile ) ) ) - categoryOrder.indexOf( nativeDeviceCategory( right.name.getText( sourceFile ) ) ) ) : members;
	for ( const member of ordered.filter( ( item ) => ts.isConstructorDeclaration( item ) || ts.isMethodSignature( item ) || ts.isMethodDeclaration( item ) ) ) {

		const constructor = ts.isConstructorDeclaration( member );
		const operation = constructor ? `new ${name}(${( member.parameters ?? [] ).map( parameterText ).join( ', ' )})` : signature( member.name.getText( sourceFile ), member );
		if ( native && ! constructor ) {

			const nextCategory = nativeDeviceCategory( member.name.getText( sourceFile ) );
			if ( nextCategory !== category ) {

				category = nextCategory;
				lines.push( `#### ${category}`, '' );

			}

		}

		const heading = native && ! constructor ? '#####' : '####';
		lines.push( `${heading} \`${operation}\``, '', docOf( member, sourceFile ) || ( constructor ? `Creates an instance of ${name}.` : `Implements the ${name} operation described by this signature.` ), '' );
		const tags = jsdocTags( member, sourceFile );
		const parameters = ( member.parameters ?? [] ).map( ( parameter ) => {

			const parameterName = parameter.name.getText( sourceFile );
			const description = tags.params.get( parameterName ) || `Value passed as \`${parameterName}\`.`;
			return `| \`${cell( parameterName )}\` | \`${cell( parameter.type?.getText( sourceFile ) ?? 'number' )}\` | ${parameter.questionToken || parameter.initializer ? 'No' : 'Yes'} | ${cell( description )} |`;

		} );
		if ( parameters.length ) lines.push( '| Parameter | Type | Required | Description |', '| --- | --- | --- | --- |', ...parameters, '' );

	}

	return lines;

}

function renderSymbol( record ) {

	const { node, sourceFile, name, kind } = record;
	const lines = [ `### ${name}`, '', docOf( node, sourceFile ) || `Declaration of the ${name} ${kind}.`, '' ];
	if ( kind === 'class' ) {

		lines.push( '```ts', `class ${name}`, '```', '', ...properties( node.members ?? [], sourceFile ), ...operations( name, node.members ?? [], sourceFile ) );

	} else if ( kind === 'interface' ) {

		lines.push( '```ts', `interface ${name}`, '```', '', ...properties( node.members ?? [], sourceFile ), ...operations( name, node.members ?? [], sourceFile ) );

	} else if ( kind === 'type' ) {

		lines.push( '```ts', `type ${name} = ${typeText( node, sourceFile )}`, '```', '' );

	} else if ( kind === 'function' ) {

		lines.push( '```ts', `function ${signature( name, node )}`, '```', '' );

	} else if ( kind === 'enum' ) {

		lines.push( '```ts', node.getText( sourceFile ), '```', '' );

	} else {

		lines.push( '```ts', `const ${name}: ${typeText( node, sourceFile )}`, '```', '' );

	}

	return lines;

}

function recordsForFile( relative ) {

	const sourceFile = program.getSourceFile( path.join( root, relative ) );
	if ( ! sourceFile ) throw new Error( `API declaration file was not loaded: ${relative}` );
	const result = [];
	for ( const node of sourceFile.statements ) {

		if ( ! node.modifiers?.some( ( modifier ) => modifier.kind === ts.SyntaxKind.ExportKeyword ) ) continue;
		if ( ts.isVariableStatement( node ) ) {

			for ( const declaration of node.declarationList.declarations ) {

				result.push( { node: declaration, sourceFile, file: relative, name: declaration.name.getText( sourceFile ), kind: 'const' } );

			}

			continue;

		}

		const name = node.name?.getText( sourceFile );
		const kind = ts.isClassDeclaration( node ) ? 'class' : ts.isInterfaceDeclaration( node ) ? 'interface'
			: ts.isTypeAliasDeclaration( node ) ? 'type' : ts.isFunctionDeclaration( node ) ? 'function'
				: ts.isEnumDeclaration( node ) ? 'enum' : '';
		if ( kind && name && checker.getSymbolAtLocation( node.name ) ) result.push( { node, sourceFile, file: relative, name, kind } );

	}

	return result;

}

function coverageKeys( files ) {

	const keys = [];
	for ( const file of files ) {

		const sourceFile = program.getSourceFile( path.join( root, file ) );
		if ( ! sourceFile ) throw new Error( `API declaration file was not loaded: ${file}` );
		for ( const node of sourceFile.statements ) {

			if ( ! node.modifiers?.some( ( modifier ) => modifier.kind === ts.SyntaxKind.ExportKeyword ) ) continue;
			if ( ts.isVariableStatement( node ) ) {

				for ( const declaration of node.declarationList.declarations ) keys.push( `${file}:${declaration.name.getText( sourceFile )}` );

			} else if ( node.name && ( ts.isClassDeclaration( node ) || ts.isInterfaceDeclaration( node ) || ts.isTypeAliasDeclaration( node ) || ts.isFunctionDeclaration( node ) || ts.isEnumDeclaration( node ) ) ) {

				keys.push( `${file}:${node.name.getText( sourceFile )}` );

			}

		}

	}

	return keys;

}

await loadVendorRoutes( path.join( outputRoot, 'api' ) ).catch( ( error ) => {

	if ( error?.code !== 'ENOENT' ) throw error;

} );

for ( const file of exportedDts ) {

	for ( const record of recordsForFile( file ) ) {

		// The upstream r187 declarations contain a larger internal API than the
		// curated compatibility surface. Refresh every symbol already published
		// by the website, while Casimir-authored and addon declarations remain
		// authoritative without a website baseline.
		if ( file.includes( '/r187-types/src/' ) && ! vendorRoutes.has( record.name ) ) continue;
		records.push( { ...record, page: route( file, record.name ) } );

	}

}

const uniqueRecords = new Map( records.map( ( record ) => [ `${record.file}:${record.name}`, record ] ) );
records.splice( 0, records.length, ...uniqueRecords.values() );
const pageSlugs = new Set( pages.map( ( [ slug ] ) => slug ) );
for ( const record of records ) {

	if ( ! pageSlugs.has( record.page ) ) throw new Error( `API page ${record.page} is not declared for ${record.file}:${record.name}` );

}

function frontmatter( title, description, order ) {

	return `---\ntitle: ${JSON.stringify( title )}\ndescription: ${JSON.stringify( description )}\nsidebar:\n  order: ${order}\n  label: ${JSON.stringify( title )}\n---\n\n`;

}

const outputApi = path.join( outputRoot, 'api' );
await mkdir( outputApi, { recursive: true } );
for ( const entry of await readdir( outputApi ) ) {

	if ( entry.endsWith( '.md' ) || entry.startsWith( '.' ) ) await rm( path.join( outputApi, entry ), { recursive: true, force: true } );

}

const overview = `---\ntitle: "API Reference"\ndescription: "Package entry points and compiler-checked Casimir SDK ${productVersion} declarations."\nsidebar:\n  order: 0\n  label: "API Reference"\n---\n\n## Packages\n\nCasimir SDK ${productVersion} exposes native GPU resources, Jolt physics, Three-compatible scene APIs, hardware passes, and automation through explicit ES module entry points.\n\n| Package | Entry point | Responsibility |\n| --- | --- | --- |\n| GPU | \`@casimir-gpu/gpu\` | D3D12 resources, encoding, synchronization, ray tracing, and video |\n| Physics | \`@casimir-gpu/jolt-physics\` | Native Jolt worlds, bodies, constraints, queries, and characters |\n| Three | \`@casimir-gpu/three\` | Scene graph, render graphs, materials, and addon passes |\n| SDK | \`@casimir-gpu/sdk\` | Host detection, graphics settings, mounts, and health |\n| MCP | \`@casimir-gpu/mcp\` | Local automation tool registration and dispatch |\n\nWindows uses Direct3D 12 and Shader Model 6.6. Browser-only environments can inspect capabilities before requesting native features.`;
await writeFile( path.join( outputApi, 'index.md' ), `${overview}\n`, 'utf8' );

let order = 1;
for ( const [ slug, title, packageName ] of pages ) {

	order += 1;
	const pageRecords = records.filter( ( record ) => record.page === slug ).sort( ( left, right ) => left.name.localeCompare( right.name, 'en' ) );
	const imports = new Map();
	for ( const record of pageRecords ) {

		const specifier = slug.startsWith( 'three-addons/' )
			? `${packageName}/addons/${record.file.slice( 'packages/three/addons/'.length, - '.d.ts'.length )}`
			: packageName;
		if ( ! imports.has( specifier ) ) imports.set( specifier, new Set() );
		imports.get( specifier ).add( record.name );

	}

	const lines = [ '## Import', '' ];
	for ( const [ specifier, names ] of [ ...imports ].sort( ( [ left ], [ right ] ) => left.localeCompare( right ) ) ) {

		lines.push( '```ts', `import { ${[ ...names ].sort().join( ', ' )} } from '${specifier}';`, '```', '' );

	}

	const classes = pageRecords.filter( ( record ) => record.kind === 'class' );
	const types = pageRecords.filter( ( record ) => [ 'interface', 'type', 'enum' ].includes( record.kind ) );
	const functions = pageRecords.filter( ( record ) => record.kind === 'function' );
	const constants = pageRecords.filter( ( record ) => record.kind === 'const' );
	if ( classes.length ) lines.push( '## Classes', '', ...classes.flatMap( renderSymbol ) );
	if ( types.length ) lines.push( '## Interfaces and Types', '', ...types.flatMap( renderSymbol ) );
	if ( functions.length ) lines.push( '## Functions', '', ...functions.flatMap( renderSymbol ) );
	if ( constants.length ) lines.push( '## Constants', '', ...constants.flatMap( renderSymbol ) );
	// Upstream r187 declarations are typechecked above but published from the
	// curated Three.js-compatible pages already checked into the website.
	// Pages with no Casimir-authored declarations therefore keep that baseline.
	if ( ! pageRecords.length ) continue;
	const target = path.join( outputApi, `${slug}.md` );
	await mkdir( path.dirname( target ), { recursive: true } );
	await writeFile( target, `${frontmatter( title, `Casimir SDK ${productVersion} ${title.toLowerCase()} declarations and usage.`, order )}${lines.join( '\n' ).trimEnd()}\n`, 'utf8' );

}

const claimed = new Map();
for ( const record of records ) {

	const key = `${record.file}:${record.name}`;
	if ( claimed.has( key ) ) throw new Error( `API symbol claimed more than once: ${key}` );
	claimed.set( key, record.page );

}

const authoredDts = exportedDts.filter( ( file ) => ! file.includes( '/r187-types/' ) );
const missing = coverageKeys( authoredDts ).filter( ( key ) => ! claimed.has( key ) );
if ( missing.length ) throw new Error( `Unclaimed API symbols:\n${missing.join( '\n' )}` );
process.stdout.write( `Exported ${pages.length + 1} compiler-backed API pages covering ${claimed.size} symbols across ${authoredDts.length} authored and ${exportedDts.length - authoredDts.length} upstream declaration files.\n` );
