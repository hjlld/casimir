/**
 * HLSL SM 6.6 Bindless Mesh + Pixel Shaders for `GpuParticlePass` (Niagara-Grade).
 */
import { PARTICLE_PASS_COMMON } from './GpuParticlePassComputeShaders.mjs';

/**
 * Mesh Shader (`ms_6_6`): emits 16 sorted particles (64 vertices, 32 triangles) per workgroup,
 * supporting camera billboards, velocity-stretched sprites, horizontal decals, Y-locked quads,
 * over-life Curve LUTs, Flipbook animation, opt-in 1-ray/particle hardware `Inline RayQuery` sun shadow,
 * and zero-copy PBF whitewater rendering.
 * @type {string}
 */
export const PARTICLE_BILLBOARD_MS_HLSL = `${PARTICLE_PASS_COMMON}

struct ParticleVertOut {
	float4 clipPos : SV_Position;
	float2 quadUv : TEXCOORD0;
	float3 worldPos : TEXCOORD1;
	float4 colorAlpha : TEXCOORD2;
	float4 emissiveAdd : TEXCOORD3;   // rgb = emissive, a = additiveWeight
	float4 quadRightLife : TEXCOORD4; // xyz = quadRight, w = lifeFrac
	float4 quadUpViewZ : TEXCOORD5;   // xyz = quadUp, w = viewZ
	nointerpolation uint sourceId : TEXCOORD6;
	nointerpolation float2 flipAndSunTrans : TEXCOORD7; // x = flipFrame, y = sunShadowTransmittance
};

[numthreads(16, 1, 1)]
[outputtopology("triangle")]
void MSMain(
	uint gtid : SV_GroupThreadID,
	uint gid : SV_GroupID,
	out vertices ParticleVertOut verts[64],
	out indices uint3 tris[32]) {

	StructuredBuffer<uint> passCounter = ResourceDescriptorHeap[u1.x];
	uint totalVis = min(passCounter[0], u1.w);
	uint baseIdx = gid * 16u;
	uint count = min(16u, select(baseIdx < totalVis, totalVis - baseIdx, 0u));
	SetMeshOutputCounts(count * 4u, count * 2u);
	if (gtid >= count) return;

	uint sortedSlot = baseIdx + gtid;
	StructuredBuffer<uint> sortedVals = ResourceDescriptorHeap[u0.w];
	uint packed = sortedVals[sortedSlot];
	uint sourceId = (packed >> 24u) & 0xFFu;
	uint pid = packed & 0x00FFFFFFu;

	StructuredBuffer<ParticleSourceDesc> sources = ResourceDescriptorHeap[u0.y];
	ParticleSourceDesc desc = sources[sourceId];
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];

	float3 wp = float3(0.0f, 0.0f, 0.0f);
	float3 vel = float3(0.0f, 0.0f, 0.0f);
	float lifeFrac = 0.0f;
	float baseSize = 0.1f;
	float rotRad = 0.0f;
	float seed01 = 0.5f;
	float3 tint = float3(1.0f, 1.0f, 1.0f);
	float heatAlpha = 1.0f;

	if (desc.r0.x == 0u) {
		StructuredBuffer<GpuParticle> pool = ResourceDescriptorHeap[NonUniformResourceIndex(desc.r0.y)];
		GpuParticle p = pool[pid];
		wp = p.posAge.xyz;
		vel = p.velLife.xyz;
		lifeFrac = saturate(p.posAge.w / max(p.velLife.w, 1e-4f));
		baseSize = p.geomParams.x;
		rotRad = p.geomParams.y;
		seed01 = p.geomParams.w;
		tint = p.colorTint.rgb;
		heatAlpha = p.colorTint.a;
	} else {
		// Zero-copy PbfLiquidSolver whitewaterBuffer
		StructuredBuffer<float4> wwBuf = ResourceDescriptorHeap[NonUniformResourceIndex(desc.r0.y)];
		float4 pLife = wwBuf[pid * 2u + 0u];
		float4 vMax = wwBuf[pid * 2u + 1u];
		wp = pLife.xyz;
		vel = vMax.xyz;
		lifeFrac = saturate(1.0f - (pLife.w / max(vMax.w, 1e-4f)));
		seed01 = Hash11P(pid);
		baseSize = (0.032f + 0.048f * seed01) * (0.65f + 0.55f * sin(lifeFrac * PI));
		rotRad = seed01 * (2.0f * PI) + lifeFrac * 1.4f;
		tint = float3(1.0f, 1.0f, 1.0f);
		heatAlpha = 1.0f;
	}

	float3 col = lerp(desc.colorStartOpacity.rgb, desc.colorEndAdditive.rgb, lifeFrac);
	float lifeEnv = smoothstep(0.0f, 0.14f, lifeFrac) * smoothstep(1.0f, 0.62f, lifeFrac);
	float alpha = desc.colorStartOpacity.a * lifeEnv;
	float sizeMul = desc.scaleParams.y;
	float emissiveMul = desc.scaleParams.x;
	float additiveW = saturate(desc.colorEndAdditive.a);

	// Optional hot-swappable Curve LUT DataTexture (row 0 = RGBA color/opacity, row 1 = size*0.25, emissive*0.25, additiveW)
	if ((desc.r2.w & 8u) != 0u && desc.r2.x != 0u) {
		Texture2D<float4> lut = ResourceDescriptorHeap[NonUniformResourceIndex(desc.r2.x)];
		float4 row0 = lut.SampleLevel(g_LinearClamp, float2(lifeFrac, 0.25f), 0.0f);
		float4 row1 = lut.SampleLevel(g_LinearClamp, float2(lifeFrac, 0.75f), 0.0f);
		col = row0.rgb;
		alpha = desc.colorStartOpacity.a * row0.a;
		sizeMul *= (row1.r * 4.0f);
		emissiveMul *= (row1.g * 4.0f);
		additiveW = saturate(max(additiveW, row1.b));
	} else {
		col *= lerp(float3(1.0f, 1.0f, 1.0f), tint, 0.35f);
		alpha *= saturate(0.45f + 0.55f * heatAlpha);
	}

	// Opt-in 1-ray-per-particle hardware Inline RayQuery sun shadow transmittance
	float sunTrans = 1.0f;
	if ((desc.r2.w & 512u) != 0u && desc.r3.y != 0u && u2.z > 0u && u2.y != 0u) {
		StructuredBuffer<LightData> lights = ResourceDescriptorHeap[u2.y];
		LightData sunLd = lights[0u];
		if (sunLd.colorType.w < 0.5f && sunLd.directionIntensity.w > 1e-4f) {
			float3 sunDir = normalize(sunLd.directionIntensity.xyz);
			RaytracingAccelerationStructure tlas = ResourceDescriptorHeap[NonUniformResourceIndex(desc.r3.y)];
			RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH | RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> rq;
			RayDesc ray;
			ray.Origin = wp + sunDir * 0.12f;
			ray.Direction = sunDir;
			ray.TMin = 0.02f;
			ray.TMax = 120.0f;
			rq.TraceRayInline(tlas, 0u, 0xFFu, ray);
			rq.Proceed();
			if (rq.CommittedStatus() == COMMITTED_TRIANGLE_HIT) {
				sunTrans = 1.0f - saturate(desc.vfxParams.w);
			}
		}
	}

	float4x4 vp = transpose(float4x4(fb[0], fb[1], fb[2], fb[3]));
	float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
	float3 camRight = fb[13].xyz;
	float3 camUp = fb[14].xyz;
	float viewZ = max(0.02f, -mul(viewMat, float4(wp, 1.0f)).z);

	float radius = max(baseSize * sizeMul, 0.002f);
	// Overdraw guard: clamp runaway close-up billboard screen size if maxScreenPx > 0
	float maxScreenPx = desc.extraParams.w;
	if (maxScreenPx > 1.0f && u3.y > 0u) {
		float maxWorldR = (maxScreenPx / float(u3.y)) * viewZ;
		radius = min(radius, maxWorldR);
	}
	float minScreenPx = desc.extraParams.z;
	if (minScreenPx > 0.25f && u3.y > 0u) {
		float minWorldR = (minScreenPx / float(u3.y)) * viewZ;
		radius = max(radius, minWorldR);
	}

	uint orient = (desc.r2.w >> 4u) & 3u;
	float3 axisU = camRight;
	float3 axisV = camUp;
	float stretchU = 1.0f;
	float stretchV = 1.0f;

	if (orient == 1u) {
		// VELOCITY_STRETCH
		float2 vScr = float2(dot(vel, camRight), dot(vel, camUp));
		float vLen = length(vScr);
		if (vLen > 0.25f) {
			float2 d = vScr / vLen;
			axisU = camRight * d.x + camUp * d.y;
			axisV = -camRight * d.y + camUp * d.x;
			stretchU = 1.0f + min(vLen * max(desc.scaleParams.z, 0.12f), 4.5f);
			stretchV = max(0.42f, 1.0f / sqrt(stretchU));
		}
	} else if (orient == 2u) {
		// HORIZONTAL
		float cR = cos(rotRad), sR = sin(rotRad);
		axisU = float3(cR, 0.0f, sR);
		axisV = float3(-sR, 0.0f, cR);
	} else if (orient == 3u) {
		// LOCKED_Y
		axisU = normalize(float3(camRight.x, 0.0f, camRight.z) + float3(1e-5f, 0.0f, 0.0f));
		axisV = float3(0.0f, 1.0f, 0.0f);
	} else {
		// BILLBOARD with per-particle roll
		float cR = cos(rotRad), sR = sin(rotRad);
		axisU = camRight * cR + camUp * sR;
		axisV = -camRight * sR + camUp * cR;
	}

	float totalFrames = float(max(1u, desc.r2.y * desc.r2.z));
	float flipFrame = (lifeFrac * max(desc.extraParams.y, 1.0f) + seed01) * totalFrames;

	static const float2 kCorners[4] = {
		float2(-1.0f, -1.0f), float2(1.0f, -1.0f), float2(-1.0f, 1.0f), float2(1.0f, 1.0f),
	};
	static const float2 kUvs[4] = {
		float2(0.0f, 1.0f), float2(1.0f, 1.0f), float2(0.0f, 0.0f), float2(1.0f, 0.0f),
	};

	uint vBase = gtid * 4u;
	uint tBase = gtid * 2u;
	[unroll]
	for (uint c = 0u; c < 4u; ++c) {
		float2 corner = kCorners[c];
		float3 cw = wp + (axisU * (corner.x * stretchU) + axisV * (corner.y * stretchV)) * radius;
		ParticleVertOut vo;
		vo.clipPos = mul(vp, float4(cw, 1.0f));
		vo.quadUv = kUvs[c];
		vo.worldPos = cw;
		vo.colorAlpha = float4(col, saturate(alpha));
		vo.emissiveAdd = float4(col * emissiveMul, additiveW);
		vo.quadRightLife = float4(axisU, lifeFrac);
		vo.quadUpViewZ = float4(axisV, viewZ);
		vo.sourceId = sourceId;
		vo.flipAndSunTrans = float2(flipFrame, sunTrans);
		verts[vBase + c] = vo;
	}
	tris[tBase + 0u] = uint3(vBase + 0u, vBase + 1u, vBase + 2u);
	tris[tBase + 1u] = uint3(vBase + 1u, vBase + 3u, vBase + 2u);
}
`;

/**
 * Pixel Shader (`ps_6_6`): Flipbook + Optical-Flow / 2D UV Flow Distortion, Dynamic Alpha Erosion,
 * Soft Particle Reversed-Z depth fade, Dual-Lobe Mie Water Scattering (`WATER_MIE`),
 * Six-Way Lightmaps, opt-in hardware RayQuery sun shadows, and unified FP16 Premultiplied Alpha output.
 * @type {string}
 */
export const PARTICLE_BILLBOARD_PS_HLSL = `${PARTICLE_PASS_COMMON}

struct ParticleVertOut {
	float4 clipPos : SV_Position;
	float2 quadUv : TEXCOORD0;
	float3 worldPos : TEXCOORD1;
	float4 colorAlpha : TEXCOORD2;
	float4 emissiveAdd : TEXCOORD3;
	float4 quadRightLife : TEXCOORD4;
	float4 quadUpViewZ : TEXCOORD5;
	nointerpolation uint sourceId : TEXCOORD6;
	nointerpolation float2 flipAndSunTrans : TEXCOORD7;
};

float2 FlipbookFrameUv(float2 localUv, uint frameIdx, uint cols, uint rows) {
	uint total = max(1u, cols * rows);
	uint f = frameIdx % total;
	uint col = f % max(1u, cols);
	uint row = f / max(1u, cols);
	return (float2(float(col), float(row)) + saturate(localUv)) / float2(float(max(1u, cols)), float(max(1u, rows)));
}

float4 PSMain(ParticleVertOut inp) : SV_Target0 {
	if (inp.colorAlpha.a <= 0.002f && dot(inp.emissiveAdd.rgb, float3(1.0f, 1.0f, 1.0f)) <= 0.002f) discard;

	StructuredBuffer<ParticleSourceDesc> sources = ResourceDescriptorHeap[u0.y];
	ParticleSourceDesc desc = sources[inp.sourceId];
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];

	uint cols = max(1u, desc.r2.y);
	uint rows = max(1u, desc.r2.z);
	float flipFrame = inp.flipAndSunTrans.x;
	float sunTrans = inp.flipAndSunTrans.y;
	float lifeFrac = saturate(inp.quadRightLife.w);
	uint f0 = uint(floor(flipFrame));
	uint f1 = f0 + 1u;
	float fBlend = frac(flipFrame);

	float2 uv0 = FlipbookFrameUv(inp.quadUv, f0, cols, rows);
	float2 uv1 = FlipbookFrameUv(inp.quadUv, f1, cols, rows);

	// Optional Optical-Flow Motion Vector UV warping for smooth slow-motion flipbooks
	if ((desc.r2.w & 4u) != 0u && desc.r1.w != 0u && (cols * rows > 1u)) {
		Texture2D<float4> mvTex = ResourceDescriptorHeap[NonUniformResourceIndex(desc.r1.w)];
		float mvStr = desc.lightParams.y;
		float2 mv0 = (mvTex.Sample(g_LinearClamp, uv0).rg * 2.0f - 1.0f) * mvStr;
		float2 mv1 = (mvTex.Sample(g_LinearClamp, uv1).rg * 2.0f - 1.0f) * mvStr;
		uv0 -= mv0 * fBlend;
		uv1 += mv1 * (1.0f - fBlend);
	}

	uint lightMode = (desc.r2.w >> 6u) & 3u;
	bool useSixWay = (lightMode == 2u) && ((desc.r2.w & 2u) != 0u) && (desc.r1.y != 0u) && (desc.r1.z != 0u);
	bool usePackedSplash = ((desc.r2.w & 256u) != 0u) && !useSixWay && ((desc.r2.w & 1u) != 0u) && (desc.r1.x != 0u);
	bool enableErosion = ((desc.r2.w & 1024u) != 0u) && (desc.vfxParams.x > 0.001f);

	float4 texColor = float4(1.0f, 1.0f, 1.0f, 1.0f);
	float4 sixPos = float4(0.5f, 0.5f, 0.5f, 1.0f);
	float4 sixNeg = float4(0.5f, 0.5f, 0.5f, 0.0f);
	float erosionNoise = 1.0f;

	if (useSixWay) {
		Texture2D<float4> posTex = ResourceDescriptorHeap[NonUniformResourceIndex(desc.r1.y)];
		Texture2D<float4> negTex = ResourceDescriptorHeap[NonUniformResourceIndex(desc.r1.z)];
		float uvFlow = desc.vfxParams.z;
		if (uvFlow > 0.001f) {
			float2 dUv = (float2(ProceduralErosionNoiseP(inp.quadUv, flipFrame * 0.07f), ProceduralErosionNoiseP(inp.quadUv + 0.37f, flipFrame * 0.07f)) - 0.5f) * (uvFlow * lifeFrac);
			uv0 = FlipbookFrameUv(inp.quadUv + dUv, f0, cols, rows);
			uv1 = FlipbookFrameUv(inp.quadUv + dUv, f1, cols, rows);
		}
		if (cols * rows > 1u) {
			sixPos = lerp(posTex.Sample(g_LinearClamp, uv0), posTex.Sample(g_LinearClamp, uv1), fBlend);
			sixNeg = lerp(negTex.Sample(g_LinearClamp, uv0), negTex.Sample(g_LinearClamp, uv1), fBlend);
		} else {
			sixPos = posTex.Sample(g_LinearClamp, inp.quadUv);
			sixNeg = negTex.Sample(g_LinearClamp, inp.quadUv);
		}
		texColor = float4(1.0f, 1.0f, 1.0f, sixPos.a);
		erosionNoise = saturate(sixPos.a * 0.55f + ProceduralErosionNoiseP(inp.quadUv * 1.15f, floor(flipFrame) * 0.13f) * 0.55f);
	} else if (usePackedSplash) {
		// Packed splash flipbook: R = splash alpha, G = cellular erosion noise, B/A = 2D curl flow
		Texture2D<float4> spTex = ResourceDescriptorHeap[NonUniformResourceIndex(desc.r1.x)];
		float4 rawS = (cols * rows > 1u)
			? lerp(spTex.Sample(g_LinearClamp, uv0), spTex.Sample(g_LinearClamp, uv1), fBlend)
			: spTex.Sample(g_LinearClamp, inp.quadUv);
		float uvFlow = desc.vfxParams.z;
		if (uvFlow > 0.001f) {
			float2 flow = (rawS.ba * 2.0f - 1.0f) * (uvFlow * (0.25f + 0.75f * lifeFrac));
			float2 warpedLocal = clamp(inp.quadUv - flow, float2(0.01f, 0.01f), float2(0.99f, 0.99f));
			if (cols * rows > 1u) {
				float2 wuv0 = FlipbookFrameUv(warpedLocal, f0, cols, rows);
				float2 wuv1 = FlipbookFrameUv(warpedLocal, f1, cols, rows);
				rawS = lerp(spTex.Sample(g_LinearClamp, wuv0), spTex.Sample(g_LinearClamp, wuv1), fBlend);
			} else {
				rawS = spTex.Sample(g_LinearClamp, warpedLocal);
			}
		}
		texColor = float4(1.0f, 1.0f, 1.0f, rawS.r);
		erosionNoise = rawS.g;
	} else if ((desc.r2.w & 1u) != 0u && desc.r1.x != 0u) {
		Texture2D<float4> spTex = ResourceDescriptorHeap[NonUniformResourceIndex(desc.r1.x)];
		if (cols * rows > 1u) {
			texColor = lerp(spTex.Sample(g_LinearClamp, uv0), spTex.Sample(g_LinearClamp, uv1), fBlend);
		} else {
			texColor = spTex.Sample(g_LinearClamp, inp.quadUv);
		}
		erosionNoise = ProceduralErosionNoiseP(inp.quadUv, floor(flipFrame) * 0.17f);
	} else {
		float2 d = inp.quadUv * 2.0f - 1.0f;
		float r2 = dot(d, d);
		if (r2 >= 1.0f) discard;
		float soft = exp(-r2 * 3.0f) * (1.0f - r2);
		texColor = float4(1.0f, 1.0f, 1.0f, soft);
		erosionNoise = ProceduralErosionNoiseP(inp.quadUv, floor(flipFrame) * 0.17f);
	}

	float finalAlpha = saturate(texColor.a * inp.colorAlpha.a);
	if (enableErosion) {
		// Organic filament breakup as particles age (replaces uniform circular cotton-ball fade)
		float erodeThresh = saturate(pow(lifeFrac, 1.15f) * desc.vfxParams.x);
		float softness = max(desc.vfxParams.y, 0.06f);
		float erosionMask = smoothstep(erodeThresh - softness, erodeThresh + softness, erosionNoise);
		finalAlpha *= erosionMask;
	}
	if (finalAlpha <= 0.002f) discard;

	// Soft Particle depth fade & occlusion against Reversed-Z sceneDepth (full-res or half-res depth)
	uint depthSrv = ((u2.w & 2u) != 0u && u3.z != 0u) ? u3.z : u2.x;
	if (depthSrv != 0u) {
		Texture2D<float> depthTex = ResourceDescriptorHeap[depthSrv];
		int2 px = clamp(int2(inp.clipPos.xy), int2(0, 0), int2(max(1u, u3.x) - 1u, max(1u, u3.y) - 1u));
		float rawDepth = depthTex.Load(int3(px, 0));
		bool reversedZ = (u2.w & 1u) != 0u;
		bool hasScene = reversedZ ? (rawDepth > 1e-6f) : (rawDepth < 0.999999f);
		if (hasScene) {
			float4x4 invVp = transpose(float4x4(fb[4], fb[5], fb[6], fb[7]));
			float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
			float2 uv = (float2(px) + 0.5f) / float2(max(1u, u3.x), max(1u, u3.y));
			float sceneVz = LinearViewZFromDepth(uv, rawDepth, invVp, viewMat);
			float diff = sceneVz - inp.quadUpViewZ.w;
			if (diff <= -0.02f) discard;
			float fadeDist = max(desc.scaleParams.w, 0.01f);
			finalAlpha *= saturate((diff + 0.02f) / fadeDist);
			if (finalAlpha <= 0.002f) discard;
		}
	}

	float3 baseAlbedo = inp.colorAlpha.rgb * texColor.rgb;
	float3 litColor = baseAlbedo;
	float3 emissive = inp.emissiveAdd.rgb * texColor.rgb * finalAlpha;

	if (lightMode != 0u) {
		float3 camPos = fb[12].xyz;
		float3 V = normalize(camPos - inp.worldPos);
		float3 qRight = normalize(inp.quadRightLife.xyz);
		float3 qUp = normalize(inp.quadUpViewZ.xyz);
		float3 qFront = normalize(cross(qRight, qUp));
		if (dot(qFront, V) < 0.0f) qFront = -qFront;

		float2 localP = inp.quadUv * 2.0f - 1.0f;
		float nz = sqrt(max(0.05f, 1.0f - saturate(dot(localP, localP))));
		float3 sphereN = normalize(qRight * localP.x - qUp * localP.y + qFront * nz);

		float3 ambientCol = fb[15].rgb * max(desc.extraParams.x, 0.25f);
		float3 hemiCol = SampleHemisphereLightP(u2.y, sphereN) * max(desc.extraParams.x, 0.25f);
		float3 accumLight = (ambientCol + hemiCol) * (lightMode == 3u ? 0.95f : 0.85f);

		uint lightCount = min(u2.z, 16u);
		if (lightCount > 0u && u2.y != 0u) {
			StructuredBuffer<LightData> lights = ResourceDescriptorHeap[u2.y];
			float gPhase = clamp(desc.lightParams.x, -0.85f, 0.85f);
			float lightScale = max(desc.lightParams.z, 0.1f);
			[loop]
			for (uint li = 0u; li < lightCount; ++li) {
				LightData ld = lights[li];
				float3 L;
				float atten = EvaluateLightAttenP(ld, inp.worldPos, L);
				if (atten <= 1e-4f) continue;
				float shadowMul = (li == 0u && ld.colorType.w < 0.5f) ? sunTrans : 1.0f;
				float3 lRad = ld.colorType.rgb * (atten * lightScale * shadowMul);

				if (useSixWay) {
					// Six-Way directional self-shadowed scattering in billboard tangent frame
					float lx = dot(L, qRight);
					float ly = dot(L, qUp);
					float lz = dot(L, qFront);
					float wX = (lx >= 0.0f) ? (lx * sixPos.r) : (-lx * sixPos.g);
					float wY = (ly >= 0.0f) ? (ly * sixPos.b) : (-ly * sixNeg.r);
					float wZ = (lz >= 0.0f) ? (lz * sixNeg.g) : (-lz * sixNeg.b);
					float sixFactor = saturate((wX + wY + wZ) * 1.35f + 0.08f);
					float backScatter = HgPhase(dot(-V, L), gPhase) * sixNeg.b * 0.85f;
					accumLight += lRad * (sixFactor + backScatter);
				} else if (lightMode == 3u) {
					// WATER_MIE: Achromatic Dual-Lobe Mie scattering (neutralizes heavy warm sun tint so sea/basin mist stays crisp aqua-white)
					float lumaR = dot(lRad, float3(0.2126f, 0.7152f, 0.0722f));
					float3 cleanWaterRad = lerp(lRad, float3(lumaR, lumaR, lumaR), 0.58f);
					float cosTheta = dot(-V, L);
					float fwdMie = HgPhase(cosTheta, clamp(gPhase, 0.45f, 0.80f));
					float backMie = HgPhase(cosTheta, -0.22f);
					float dualMie = min(fwdMie * 0.72f + backMie * 0.28f, 0.85f);
					float wrapNdl = saturate(dot(sphereN, L) * 0.5f + 0.5f);
					float rim = pow(1.0f - saturate(dot(sphereN, V)), 2.5f);
					accumLight += cleanWaterRad * (wrapNdl * 0.42f + dualMie * 1.45f + rim * 0.22f);
				} else {
					// Procedural spherical wrap + Henyey-Greenstein scattering
					float wrapNdl = saturate(dot(sphereN, L) * 0.55f + 0.45f);
					float phase = HgPhase(dot(-V, L), gPhase) * 2.2f;
					accumLight += lRad * (wrapNdl * 0.72f + phase * 0.42f);
				}
			}
		}

		if (lightMode == 3u) {
			// Cool maritime sky rim prevents water spray from looking muddy/grey when side-lit
			float rim = pow(1.0f - saturate(dot(sphereN, V)), 2.4f);
			accumLight += (hemiCol + float3(0.08f, 0.14f, 0.19f)) * (rim * 0.45f);
		}

		litColor = baseAlbedo * accumLight;
		if (useSixWay) {
			emissive *= (0.35f + 0.65f * sixNeg.a);
		}
	}

	// Unified FP16 Premultiplied Alpha encoding for hardware blendMode='alpha' (Src=SRC_ALPHA, Dst=INV_SRC_ALPHA)
	float additiveW = saturate(inp.emissiveAdd.a);
	float effAlpha = finalAlpha * (1.0f - additiveW);
	float3 premultRgb = litColor * finalAlpha + emissive;
	if (effAlpha < 0.0015f) {
		if (dot(premultRgb, float3(1.0f, 1.0f, 1.0f)) <= 1e-5f) discard;
		effAlpha = 0.0015f;
	}
	float3 encodedRgb = min(premultRgb / effAlpha, float3(48000.0f, 48000.0f, 48000.0f));
	return float4(encodedRgb, saturate(effAlpha));
}
`;

