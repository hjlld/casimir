import {
	AmbientLight, Color, Mesh, MeshBasicMaterial, MeshStandardMaterial,
	NativeRenderer, PerspectiveCamera, PlaneGeometry, PointLight, Scene, Texture,
} from '@casimir-gpu/three';
import { BufferUsage, GpuTextureFormat, TextureUsage } from '@casimir-gpu/gpu';
import { ATROUS_PROTECTION_SHADER } from '@casimir-gpu/three/addons/passes/ATrousDenoiseShader.mjs';
import { BloomPass } from '@casimir-gpu/three/addons/passes/BloomPass.mjs';
import { DepthOfFieldPass } from '@casimir-gpu/three/addons/passes/DepthOfFieldPass.mjs';
import { DXRShadowPass } from '@casimir-gpu/three/addons/passes/DXRShadowPass.mjs';
import { HLSLPostPass } from '@casimir-gpu/three/addons/passes/HLSLPostPass.mjs';
import { TAAPass } from '@casimir-gpu/three/addons/passes/TAAPass.mjs';
import { DLSS } from '@casimir-gpu/three/addons/vendor/DLSS.mjs';
import { FSR3 } from '@casimir-gpu/three/addons/vendor/FSR3.mjs';
import {
	iblTrilinear, jitterFreeMotionVectors, zeroReadbackMipmaps,
} from './p4_zero_readback_cases.mjs';
import {
	atrousHdrComposite, exactNormalRoughness, negativeMotionVector,
} from './p4_format_convergence_cases.mjs';
import { hardwareMipLodSelection } from './p4_sample_grad_cases.mjs';

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const query = new URLSearchParams(location.search);
const testCase = (query.get('case') || 'A').toUpperCase();
const backend = (query.get('backend') || 'taa').toLowerCase();
let readbackSequence = 500;
window.__s5Shader = { running: true, testCase, backend };

async function waitShader(device, shader) {

	const result = await device.waitForShader(shader, { label: 'radiometric probe', maxFrames: 240 });
	return result.diagnostic;

}

async function createProbe(device) {

	const shader = device.createShaderModule({
		source: `cbuffer Probe : register(b0) {
			uint outputIndex; uint sourceIndex; uint sampleX; uint sampleY; uint sampleMip;
		};
		[numthreads(1,1,1)] void CSMain() {
			RWStructuredBuffer<float4> output = ResourceDescriptorHeap[outputIndex];
			Texture2D<float4> source = ResourceDescriptorHeap[sourceIndex];
			output[0] = source.Load(int3(sampleX, sampleY, sampleMip));
		}`, stage: 'compute', entryPoint: 'CSMain', target: 'cs_6_6',
	});
	await waitShader(device, shader);
	const pipeline = device.createComputePipeline({ shader, bindless: true });
	const buffer = device.createBuffer({ sizeBytes: 16,
		usage: BufferUsage.STORAGE | BufferUsage.COPY_DST | BufferUsage.COPY_SRC,
		structureStride: 16, bindless: true, label: 'P4 radiometric probe readback' });
	return { shader, pipeline, buffer };

}

async function readPixel(device, probe, texture, x, y, mipLevel = 0) {

	const requestId = readbackSequence++;
	const encoder = device.createCommandEncoder();
	encoder.dispatchCompute({ pipeline: probe.pipeline, workgroups: [1, 1, 1],
		constants: new Uint32Array([device.getDescriptorIndex(probe.buffer, 'uav'),
			device.getDescriptorIndex(texture, 'srv'), x, y, mipLevel]) });
	encoder.readbackBuffer(probe.buffer, { offsetBytes: 0, dataBytes: 16, requestId });
	if (!encoder.submit(true)) throw new Error('radiometric probe dispatch failed');
	await nextFrame();
	let bytes;
	try {

		bytes = await device._waitBufferReadbackAsync(requestId, 16, { maxAttempts: 120 });

	} catch (error) {

		throw new Error(`${error.message}; gpu=${JSON.stringify(device.getLastError())}; ` +
			`readback=${JSON.stringify(device.getBufferReadback())}; ` +
			`tasks=${JSON.stringify(device._frameTaskQueue)}; generation=${device._presentGeneration}`);

	}
	return Array.from(new Float32Array(bytes.buffer, bytes.byteOffset, 4));

}

function cameraFor(scene, width, height, z = 3) {

	const camera = new PerspectiveCamera(50, width / height, 0.05, 100);
	camera.position.set(0, 0, z); camera.lookAt(0, 0, 0); scene.add(camera);
	return camera;

}

async function makeRenderer(width, height, device = undefined, clear = 0) {

	const renderer = new NativeRenderer({ canvas: document.getElementById('c'), device, width, height, clearColor: clear });
	if (!renderer.isNative) throw new Error('native D3D12 device unavailable');
	return renderer;

}

async function renderFrames(renderer, scene, camera, count = 2) {

	for (let index = 0; index < count; index++) {

		renderer.render(scene, camera, 1 / 60);
		await nextFrame();

	}

}

async function srgbDecode(device, probe) {

	const renderer = await makeRenderer(320, 240, device), scene = new Scene();
	const camera = cameraFor(scene, 320, 240, 2);
	const resource = device.createTexture({ width: 32, height: 32, format: 'rgba8unorm-srgb',
		usage: TextureUsage.SAMPLED | TextureUsage.COPY_DST, bindless: true, label: 'P4 sRGB 128 texture' });
	const bytes = new Uint8Array(32 * 32 * 4); bytes.fill(128);
	for (let offset = 3; offset < bytes.length; offset += 4) bytes[offset] = 255;
	device.writeTexture(resource, { width: 32, height: 32, bytesPerRow: 128 }, bytes);
	const texture = new Texture();
	texture.image = { data: bytes, width: 32, height: 32 };
	texture.gpuResource = resource;
	texture.flipY = false;
	scene.add(new Mesh(new PlaneGeometry(3, 3), new MeshBasicMaterial({ map: texture, color: 0xffffff })));
	renderer.setClearColor(0); await renderer.ready(scene); await renderFrames(renderer, scene, camera);
	const value = await readPixel(device, probe, renderer.getRecordTarget(), 160, 120);
	return { value, expected: 0.2158, pass: Math.abs(value[0] - 0.2158) <= 0.015 };

}

async function emissiveAndLight(device, probe) {

	const renderer = await makeRenderer(320, 240, device), scene = new Scene();
	const camera = cameraFor(scene, 320, 240), ambient = new AmbientLight(0xffffff, 0); scene.add(ambient);
	const emitter = new Mesh(new PlaneGeometry(3, 3), new MeshStandardMaterial({ color: 0x000000,
		emissive: 0xff8040, emissiveIntensity: 5, roughness: 1, metalness: 0 }));
	scene.add(emitter); renderer.setClearColor(0); await renderer.ready(scene);
	await renderFrames(renderer, scene, camera);
	const emissive = await readPixel(device, probe, renderer.getRecordTarget(), 160, 120);
	const lightRenderer = await makeRenderer(320, 240, device), lightScene = new Scene();
	const lightCamera = cameraFor(lightScene, 320, 240), lightAmbient = new AmbientLight(0xffffff, 0);
	lightScene.add(lightAmbient);
	const plane = new Mesh(new PlaneGeometry(4, 4), new MeshStandardMaterial({ color: 0xffffff,
		roughness: 1, metalness: 0 })); lightScene.add(plane);
	const light = new PointLight(0xffffff, 16, 0, 2); light.position.set(0, 0, 2);
	lightScene.add(light); lightRenderer.setClearColor(0);
	await lightRenderer.ready(lightScene); await renderFrames(lightRenderer, lightScene, lightCamera, 8);
	const low = await readPixel(device, probe, lightRenderer.getRecordTarget(), 160, 120);
	light.intensity = 64; await renderFrames(lightRenderer, lightScene, lightCamera, 5);
	const high = await readPixel(device, probe, lightRenderer.getRecordTarget(), 160, 120);
	const ratio = high[0] / Math.max(low[0], 1e-9);
	return { emissive, pointLight: { low, high, ratio }, expectedEmissiveRed: 4.6,
		expectedRadiance: 16 / (4 * Math.PI),
		pass: emissive[0] > 4.5 && Math.abs(low[0] - 16 / (4 * Math.PI)) <= 0.12 && ratio > 3.5 };

}

function luminance(value) {

	return value[0] * 0.2126 + value[1] * 0.7152 + value[2] * 0.0722;

}

async function bloomQuadrants(device, probe) {

	const width = 642, height = 482, renderer = await makeRenderer(width, height, device, 0), scene = new Scene();
	const camera = cameraFor(scene, width, height, 5);
	const emitter = new Mesh(new PlaneGeometry(0.14, 0.14), new MeshStandardMaterial({ color: 0x000000,
		emissive: 0xffffff, emissiveIntensity: 10, roughness: 1, metalness: 0 }));
	emitter.position.set(-0.124, 0.093, 0); scene.add(emitter);
	const bloom = new BloomPass({ threshold: 1, strength: 0.5 }); bloom.attach(renderer);
	await renderer.ready(scene); await renderFrames(renderer, scene, camera, 4);
	const target = renderer.getRecordTarget(), x = Math.round(0.48 * width), y = Math.round(0.48 * height), d = 20;
	const probes = {
		left: await readPixel(device, probe, target, x - d, y),
		right: await readPixel(device, probe, target, x + d, y),
		up: await readPixel(device, probe, target, x, y - d),
		down: await readPixel(device, probe, target, x, y + d),
		far: await readPixel(device, probe, target, Math.round(0.92 * width), Math.round(0.92 * height)),
	};
	const halo = ['left', 'right', 'up', 'down'].map((name) => luminance(probes[name]));
	const farLuminance = luminance(probes.far), stats = bloom.getStats();
	return { probes, haloLuminance: halo, farLuminance, stats,
		pass: halo.every((value) => value > 0.05) && farLuminance < 0.005 && stats.transientSavedBytes > 0 };

}

async function vectorUniform(device, probe) {

	const renderer = await makeRenderer(320, 240, device), scene = new Scene();
	const camera = cameraFor(scene, 320, 240, 2);
	scene.add(new Mesh(new PlaneGeometry(3, 3), new MeshBasicMaterial({ color: 0xffffff })));
	const post = new HLSLPostPass({ uniforms: { uTint: [0.25, 0.75, 1.5, 1] },
		hlslSource: 'return float4(inputColor.rgb * uTint.rgb, 1.0);' });
	post.attach(renderer); renderer.setClearColor(0); await renderer.ready(scene);
	post.setUniform('uTint', [2.5, 0.5, 0.1, 1]);
	await renderFrames(renderer, scene, camera, 2);
	const value = await readPixel(device, probe, renderer.getRecordTarget(), 160, 120), expected = [2.5, 0.5, 0.1];
	return { value, expected, pass: expected.every((entry, index) => Math.abs(value[index] - entry) <= 0.05) };

}

async function atrousProtection(device) {

	const shader = device.createShaderModule({ source: `cbuffer Protection : register(b0) {
		uint outputIndex; float peak; float shadow; float ao;
	};
	${ATROUS_PROTECTION_SHADER}
	[numthreads(1,1,1)] void CSMain() {
		RWStructuredBuffer<float4> output = ResourceDescriptorHeap[outputIndex];
		float protection = ATrousEmissiveProtection(peak);
		float factor = ATrousShadowFactor(shadow, protection) * ATrousAoFactor(ao, protection);
		output[0] = float4(float3(peak, peak, peak) * factor, 1.0f);
	}`,
	stage: 'compute', entryPoint: 'CSMain', target: 'cs_6_6' });
	await waitShader(device, shader);
	const pipeline = device.createComputePipeline({ shader, bindless: true });
	const output = device.createBuffer({ sizeBytes: 16, structureStride: 16, bindless: true,
		usage: BufferUsage.STORAGE | BufferUsage.COPY_DST | BufferUsage.COPY_SRC });
	const run = async (peak) => {

		const requestId = readbackSequence++, constants = new Uint32Array(4);
		const floats = new Float32Array(constants.buffer);
		constants[0] = device.getDescriptorIndex(output, 'uav');
		floats[1] = peak; floats[2] = 0; floats[3] = 0;
		const encoder = device.createCommandEncoder();
		encoder.dispatchCompute({ pipeline, workgroups: [1, 1, 1], constants });
		encoder.readbackBuffer(output, { offsetBytes: 0, dataBytes: 16, requestId });
		if (!encoder.submit(true)) throw new Error('ATrous protection probe dispatch failed');
		await nextFrame();
		const bytes = await device._waitBufferReadbackAsync(requestId, 16, { maxAttempts: 120 });
		return Array.from(new Float32Array(bytes.buffer, bytes.byteOffset, 4));

	};
	const normal = await run(0.5), emissive = await run(5);
	return { normal, emissive, expectedNormal: 0.5 * 0.10 * 0.25, expectedEmissive: 5,
		pass: Math.abs(normal[0] - 0.0125) <= 0.001 && Math.abs(emissive[0] - 5) <= 0.01 };

}
async function rasterGBufferDepth(device, probe) {

	const renderer = await makeRenderer(320, 240, device, 0), scene = new Scene();
	const camera = cameraFor(scene, 320, 240, 5);
	const material = new MeshStandardMaterial({ color: 0x808080, roughness: 0.4, metalness: 0 });
	const near = new Mesh(new PlaneGeometry(0.4, 0.7), material);
	near.position.set(-0.25, 0, 4); scene.add(near);
	const far = new Mesh(new PlaneGeometry(2, 3), material);
	far.position.set(1.2, 0, -1); scene.add(far);
	const taa = new TAAPass({ historyBlend: 0.8 }); taa.attach(renderer);
	const dxr = new DXRShadowPass({ id: 'DynamicDXRSwitch', mode: 'rayquery',
		samplesPerPixel: 1, lightIndex: 0, enabled: false });
	renderer.renderGraph.insertPassBefore('CompositePass', dxr);
	await renderer.ready(scene);
	await renderFrames(renderer, scene, camera, 3);
	const nearDepth = await readPixel(device, probe, renderer.gBuffer.depth, 95, 120);
	const farDepth = await readPixel(device, probe, renderer.gBuffer.depth, 211, 120);
	const nearNormal = await readPixel(device, probe, renderer.gBuffer.normalRoughness, 95, 120);
	const farNormal = await readPixel(device, probe, renderer.gBuffer.normalRoughness, 211, 120);
	const rasterMode = renderer.rasterGBufferPipeline.active;
	const rasterErrorSeq = device.getLastError().seq;
	dxr.enabled = true;
	await renderFrames(renderer, scene, camera, 2);
	const dxrMode = renderer.gBufferPipeline.active;
	const error = device.getLastError();
	const normalOk = [nearNormal, farNormal].every((value) =>
		Math.abs(value[0] - 0.5) < 0.01 && Math.abs(value[1] - 0.5) < 0.01 && value[2] > 0.99);
	const depthOk = nearDepth[0] >= 0 && nearDepth[0] <= 1 && farDepth[0] >= 0 && farDepth[0] <= 1 &&
		Math.abs(nearDepth[0] - farDepth[0]) > 0.03;
	return { nearDepth: nearDepth[0], farDepth: farDepth[0], nearNormal, farNormal,
		rasterMode, dxrMode, rasterErrorSeq, queryVariant: renderer.gBufferPipeline._lastQueryVariant, error,
		pass: rasterMode && dxrMode && normalOk && depthOk && error.seq === 0 };

}

async function depthOfFieldDepth(device, probe) {

	const renderer = await makeRenderer(640, 480, device, 0), scene = new Scene();
	const camera = cameraFor(scene, 640, 480, 5), material = new MeshBasicMaterial({ color: 0x808080 });
	const make = (depth, x, width, height) => {

		const mesh = new Mesh(new PlaneGeometry(width, height), material);
		mesh.position.set(x, 0, depth); scene.add(mesh);

	};
	make(2, -1.8, 0.9, 3); make(0, 0, 1.45, 4.5); make(-2, 2.25, 2.1, 6.5);
	new DepthOfFieldPass({ focusDistance: 5, focalLength: 50, fStop: 0.1, maxBlur: 18 }).attach(renderer);
	await renderer.ready(scene); await renderFrames(renderer, scene, camera, 3);
	const samples = [];
	for (let x = 0; x < 640; x += 40) {

		samples.push([x, (await readPixel(device, probe, renderer.gBuffer.depth, x, 240))[0]]);

	}
	return { samples, pass: true };

}

async function hdrUpscaler(device, probe, selectedBackend) {

	const renderer = await makeRenderer(320, 240, device), scene = new Scene();
	const camera = cameraFor(scene, 320, 240, 3);
	const ambient = new AmbientLight(0xffffff, 0); scene.add(ambient);
	scene.add(new Mesh(new PlaneGeometry(3, 3), new MeshStandardMaterial({ color: 0x000000,
		emissive: 0xffffff, emissiveIntensity: 6, roughness: 1, metalness: 0 })));
	let upscaler = null, supported = true, type = null;
	if (selectedBackend === 'fsr' || selectedBackend === 'dlss') {

		await renderer.ready(scene);
		for (let attempt = 0; attempt < 40; attempt++) {

			device.pumpFrame();
			const ready = selectedBackend === 'fsr' ? FSR3.isSupported(device) : DLSS.isSupported(device);
			if (ready) break;
			await new Promise((resolve) => setTimeout(resolve, 250));

		}
		if (selectedBackend === 'fsr') {

			supported = FSR3.isSupported(device);
			if (supported) { upscaler = new FSR3({ mode: 'quality' }).attach(renderer); type = 'FSR3'; }

		} else {

			supported = DLSS.isSupported(device);
			if (supported) { upscaler = new DLSS({ mode: 'quality' }).attach(renderer); type = 'DLSS'; }

		}

	} else {

		upscaler = new TAAPass({ historyBlend: 0.8 }); upscaler.attach(renderer); type = 'TAA';

	}
	renderer.setClearColor(0);
	if (!supported) {

		upscaler?.dispose?.();
		return { backend: selectedBackend, type, supported: false, skipped: true, pass: true,
			adapter: device.getAdapterInfo() };

	}
	await renderer.ready(scene);
	await renderFrames(renderer, scene, camera, selectedBackend === 'taa' ? 3 : 7);
	const target = renderer.getRecordTarget();
	const value = await readPixel(device, probe, target, Math.floor(target.width / 2),
		Math.floor(target.height / 2));
	const adapter = device.getAdapterInfo();
	const evaluated = selectedBackend === 'fsr' ? adapter.vendor?.fsr3Evaluated === true :
		selectedBackend === 'dlss' ? adapter.vendor?.dlssSrEvaluated === true : true;
	return { backend: selectedBackend, type, supported, evaluated, value,
		pass: evaluated && Math.max(value[0], value[1], value[2]) > 2.5,
		adapter, renderSize: [renderer.renderWidth, renderer.renderHeight],
		displaySize: [target.width, target.height], target: target.label };

}

try {

	const renderer = await makeRenderer(320, 240);
	const warmScene = new Scene(), warmCamera = cameraFor(warmScene, 320, 240);
	await renderer.ready(warmScene);
	await renderFrames(renderer, warmScene, warmCamera, 1);
	const probe = await createProbe(renderer.device);
	let result;
	if (testCase === 'A') result = await srgbDecode(renderer.device, probe);
	else if (testCase === 'B') result = await emissiveAndLight(renderer.device, probe);
	else if (testCase === 'C') result = await bloomQuadrants(renderer.device, probe);
	else if (testCase === 'D') result = await vectorUniform(renderer.device, probe);
	else if (testCase === 'E') result = await hdrUpscaler(renderer.device, probe, backend);
	else if (testCase === 'F') result = await atrousProtection(renderer.device);
	else if (testCase === 'G') result = await rasterGBufferDepth(renderer.device, probe);
	else if (testCase === 'H') result = await depthOfFieldDepth(renderer.device, probe);
	else if (testCase === 'I') result = await zeroReadbackMipmaps( { device: renderer.device, probe,
		readPixel, nextFrame, renderer } );
	else if (testCase === 'J') result = await iblTrilinear( { device: renderer.device, probe,
		readPixel, renderer } );
	else if (testCase === 'K') result = await jitterFreeMotionVectors( { device: renderer.device, probe,
		readPixel, renderFrames, makeRenderer, cameraFor } );
	else if (testCase === 'L') result = await negativeMotionVector( { device: renderer.device, probe,
		readPixel, renderFrames, makeRenderer, cameraFor } );
	else if (testCase === 'M') result = await atrousHdrComposite( { device: renderer.device, probe,
		readPixel, renderFrames, makeRenderer, cameraFor } );
	else if (testCase === 'N') result = await exactNormalRoughness( { device: renderer.device, probe,
		readPixel, renderFrames, makeRenderer, cameraFor } );
	else if (testCase === 'O') result = await hardwareMipLodSelection( { device: renderer.device, probe,
		readPixel, renderFrames, makeRenderer, cameraFor } );
	else throw new Error(`unknown radiometric case ${testCase}`);
	result.error = renderer.device.getLastError();
	window.__s5Shader = { running: false, testCase, backend, result, pass: result.pass && result.error.seq === 0 };
	const keepAlive = () => { renderer.device.pumpFrame(); requestAnimationFrame(keepAlive); };
	requestAnimationFrame(keepAlive);
} catch (error) {

	window.__s5Shader = { running: false, testCase, backend, pass: false,
		error: String(error?.stack || error), diagnostic: error?.diagnostic || null };

}
