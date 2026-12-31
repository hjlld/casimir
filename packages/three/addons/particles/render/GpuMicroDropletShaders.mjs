/**
 * HLSL SM 6.6 Bindless Mesh + Pixel Shaders for `GpuMicroDropletPass`.
 *
 * Renders full-resolution, screen-size-clamped (`1.2-4.5px`) glittering water beads,
 * fine ocean spray droplets, and incandescent micro-sparks directly from:
 * - Zero-copy `PbfLiquidSolver.whitewaterBuffer` (`ParticleSourceKind.PBF_WHITEWATER_32B`)
 * - `GpuParticleSolver` (`ParticleSourceKind.SOLVER_64B`) via direct `ExecuteIndirect` (offset 32)
 *
 * Eliminates half-resolution chunky "rice-grain" artifacts by keeping fine droplets
 * razor-sharp at native resolution with Fresnel + Dual-Lobe Mie sun glints & Reversed-Z occlusion.
 */

const MICRO_DROPLET_COMMON = `
#define PI 3.14159265359f

struct GpuParticle {
	float4 posAge;
	float4 velLife;
	float4 geomParams;
	float4 colorTint;
};

struct LightData {
	float4 positionRange;
	float4 directionIntensity;
	float4 colorType;
	float4 spot;
};

cbuffer MicroDropletRootConstants : register(b0) {
	uint4 u0; // frameBufSrv, particleBufSrv, aliveListSrv, modeAndFlags (bit0=isPbfWw, bit1=reversedZ, bit2=sparkMode, bit3=useRtShadow)
	uint4 u1; // countBufSrv, countSlotIdx, maxCount, tlasSrv
	uint4 u2; // sceneDepthSrv, lightsBufSrv, lightCount, renderW
	uint4 u3; // renderH, frameFloat4Offset, _, _
};

// FrameBuf layout (18 float4s = 288 bytes):
// [0..3]   viewProj (col-major, jittered)
// [4..7]   invViewProj (col-major)
// [8..11]  viewMatrix (col-major)
// [12]     camPos.xyz, nearPlane
// [13]     camRight.xyz, minRadiusPx
// [14]     camUp.xyz, maxRadiusPx
// [15]     ambientColor.rgb, sizeScale
// [16]     colorStart.rgb, opacity
// [17]     colorEnd.rgb, stretchScale (x=emissiveScale via [18].x)
// [18]     emissiveScale, additiveWeight, specGlintScale, shadowStrength

float EvaluateLightAttenMD(LightData light, float3 worldPos, out float3 L) {
	float3 dir = light.directionIntensity.xyz;
	float dirLen = length(dir);
	L = dirLen > 1e-6f ? (dir / dirLen) : float3(0.0f, 1.0f, 0.0f);
	float atten = max(light.directionIntensity.w, 0.0f);
	if (light.colorType.w > 0.5f) {
		float3 toLight = light.positionRange.xyz - worldPos;
		float distSq = dot(toLight, toLight);
		float dist = sqrt(max(distSq, 1e-8f));
		L = toLight / max(dist, 1e-4f);
		float invSq = 1.0f / max(distSq + 0.25f, 0.25f);
		float range = max(light.positionRange.w, 0.0f);
		if (range > 0.0f) {
			float ratio = dist / range;
			float r2 = ratio * ratio;
			float win = saturate(1.0f - r2 * r2);
			invSq *= win * win;
		}
		atten *= invSq;
	}
	return atten;
}

float3 SampleHemisphereLightMD(uint lightsSrv, float3 dir) {
	if (lightsSrv == 0u) return float3(0.0f, 0.0f, 0.0f);
	StructuredBuffer<LightData> lights = ResourceDescriptorHeap[NonUniformResourceIndex(lightsSrv)];
	uint numLights = 0u, stride = 0u;
	lights.GetDimensions(numLights, stride);
	if (numLights <= 128u) return float3(0.0f, 0.0f, 0.0f);
	LightData hemi = lights[128u];
	if (hemi.positionRange.w <= 0.5f) return float3(0.0f, 0.0f, 0.0f);
	float3 up = length(hemi.directionIntensity.xyz) > 1e-6f ? normalize(hemi.directionIntensity.xyz) : float3(0.0f, 1.0f, 0.0f);
	float t = saturate(dot(normalize(dir), up) * 0.5f + 0.5f);
	return lerp(hemi.positionRange.rgb, hemi.colorType.rgb, t);
}

float HgPhaseMD(float cosTheta, float g) {
	float g2 = g * g;
	float denom = max(1.0f + g2 - 2.0f * g * cosTheta, 0.05f);
	return (1.0f - g2) / (4.0f * PI * pow(denom, 1.5f));
}

float Hash11MD(uint n) {
	n = (n ^ 61u) ^ (n >> 16u);
	n *= 9u;
	n = n ^ (n >> 4u);
	n *= 0x27d4eb2du;
	return float((n ^ (n >> 15u)) & 0xFFFFu) * (1.0f / 65535.0f);
}

float LinearViewZMD(float2 uv, float rawDepth, float4x4 invVp, float4x4 viewMat) {
	float4 clip = float4(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f, rawDepth, 1.0f);
	float4 w = mul(invVp, clip);
	float3 wp = w.xyz / max(abs(w.w), 1e-6f);
	return max(0.001f, -mul(viewMat, float4(wp, 1.0f)).z);
}
`;

/**
 * Full-resolution Mesh Shader (`ms_6_6`): emits 16 micro-droplets/sparks per workgroup
 * with strict pixel-radius clamping (`[minRadiusPx, maxRadiusPx]`) and optional 1-ray RayQuery sun shadow.
 * @type {string}
 */
export const MICRO_DROPLET_MS_HLSL = `${MICRO_DROPLET_COMMON}

struct MicroDropletVertOut {
	float4 clipPos : SV_Position;
	float2 localP : TEXCOORD0;
	float3 worldPos : TEXCOORD1;
	float4 colorAlpha : TEXCOORD2;
	float4 qRightViewZ : TEXCOORD3;
	float4 qUpSunTrans : TEXCOORD4;
};

[numthreads(16, 1, 1)]
[outputtopology("triangle")]
void MSMain(
	uint gtid : SV_GroupThreadID,
	uint gid : SV_GroupID,
	out vertices MicroDropletVertOut verts[64],
	out indices uint3 tris[32]) {

	StructuredBuffer<uint> countBuf = ResourceDescriptorHeap[u1.x];
	uint totalCount = min(countBuf[u1.y], u1.z);
	uint baseIdx = gid * 16u;
	uint count = min(16u, select(baseIdx < totalCount, totalCount - baseIdx, 0u));
	SetMeshOutputCounts(count * 4u, count * 2u);
	if (gtid >= count) return;

	uint idx = baseIdx + gtid;
	uint flags = u0.w;
	bool isPbfWw = (flags & 1u) != 0u;
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint fo = u3.y;

	float3 wp = float3(0.0f, 0.0f, 0.0f);
	float3 vel = float3(0.0f, 0.0f, 0.0f);
	float lifeFrac = 0.0f;
	float baseSize = 0.015f;
	float seed01 = Hash11MD(idx);
	float3 tint = float3(1.0f, 1.0f, 1.0f);
	bool alive = false;

	if (isPbfWw) {
		StructuredBuffer<float4> wwBuf = ResourceDescriptorHeap[u0.y];
		float4 pLife = wwBuf[idx * 2u + 0u];
		float4 vMax = wwBuf[idx * 2u + 1u];
		if (pLife.w > 0.008f && vMax.w > 1e-4f) {
			wp = pLife.xyz;
			vel = vMax.xyz;
			lifeFrac = saturate(1.0f - (pLife.w / max(vMax.w, 1e-4f)));
			// Power-law atomization distribution: mostly ultra-fine shimmering spray + sparse larger liquid beads
			float sizeLaw = pow(seed01, 2.5f);
			baseSize = (0.005f + 0.019f * sizeLaw) * (0.5f + 0.55f * (1.0f - lifeFrac * 0.7f));
			alive = true;
		}
	} else {
		StructuredBuffer<uint> aliveList = ResourceDescriptorHeap[u0.z];
		uint pid = aliveList[idx];
		StructuredBuffer<GpuParticle> pool = ResourceDescriptorHeap[u0.y];
		GpuParticle p = pool[pid];
		if (p.velLife.w > 1e-4f && p.posAge.w < p.velLife.w) {
			wp = p.posAge.xyz;
			vel = p.velLife.xyz;
			lifeFrac = saturate(p.posAge.w / max(p.velLife.w, 1e-4f));
			baseSize = p.geomParams.x;
			seed01 = p.geomParams.w;
			tint = p.colorTint.rgb;
			alive = true;
		}
	}

	float4x4 vp = transpose(float4x4(fb[fo + 0u], fb[fo + 1u], fb[fo + 2u], fb[fo + 3u]));
	float4x4 viewMat = transpose(float4x4(fb[fo + 8u], fb[fo + 9u], fb[fo + 10u], fb[fo + 11u]));
	float viewZ = -mul(viewMat, float4(wp, 1.0f)).z;
	float nearP = max(fb[fo + 12u].w, 0.05f);
	uint vBase = gtid * 4u;
	uint tBase = gtid * 2u;

	if (!alive || viewZ <= nearP * 0.6f) {
		[unroll]
		for (uint c = 0u; c < 4u; ++c) {
			MicroDropletVertOut vo;
			vo.clipPos = float4(2.0f, 2.0f, 0.0f, 1.0f);
			vo.localP = float2(0.0f, 0.0f);
			vo.worldPos = wp;
			vo.colorAlpha = float4(0.0f, 0.0f, 0.0f, 0.0f);
			vo.qRightViewZ = float4(1.0f, 0.0f, 0.0f, 1.0f);
			vo.qUpSunTrans = float4(0.0f, 1.0f, 0.0f, 1.0f);
			verts[vBase + c] = vo;
		}
		tris[tBase + 0u] = uint3(vBase + 0u, vBase + 1u, vBase + 2u);
		tris[tBase + 1u] = uint3(vBase + 1u, vBase + 3u, vBase + 2u);
		return;
	}

	// Screen-space pixel radius clamping guarantees fine crisp droplets at any distance
	float sizeScale = max(fb[fo + 15u].w, 0.05f);
	float radius = max(baseSize * sizeScale, 0.004f);
	float minPx = max(fb[fo + 13u].w, 0.8f);
	float maxPx = max(fb[fo + 14u].w, minPx);
	float projY = max(abs(vp[1][1]), 0.5f);
	float worldPerPx = (2.0f * viewZ) / max(float(max(1u, u3.x)) * projY, 1.0f);
	radius = clamp(radius, minPx * worldPerPx, maxPx * worldPerPx);

	float3 camRight = fb[fo + 13u].xyz;
	float3 camUp = fb[fo + 14u].xyz;
	float3 axisU = camRight;
	float3 axisV = camUp;
	float stretchU = 1.0f;
	float stretchV = 1.0f;

	float2 vScr = float2(dot(vel, camRight), dot(vel, camUp));
	float vLen = length(vScr);
	float stretchMul = max(fb[fo + 17u].w, 0.0f);
	if (vLen > 0.25f && stretchMul > 0.01f) {
		float2 d = vScr / vLen;
		axisU = camRight * d.x + camUp * d.y;
		axisV = -camRight * d.y + camUp * d.x;
		bool sparkMode = (flags & 4u) != 0u;
		float maxStretch = sparkMode ? 4.2f : 3.35f;
		stretchU = 1.0f + min(vLen * stretchMul, maxStretch - 1.0f);
		stretchV = max(0.40f, 1.0f / sqrt(stretchU));
	}

	// Opt-in 1-ray-per-droplet hardware Inline RayQuery sun shadow
	float sunTrans = 1.0f;
	if ((flags & 8u) != 0u && u1.w != 0u && u2.z > 0u && u2.y != 0u) {
		StructuredBuffer<LightData> lights = ResourceDescriptorHeap[u2.y];
		LightData sunLd = lights[0u];
		if (sunLd.colorType.w < 0.5f && sunLd.directionIntensity.w > 1e-4f) {
			float3 sunDir = normalize(sunLd.directionIntensity.xyz);
			RaytracingAccelerationStructure tlas = ResourceDescriptorHeap[NonUniformResourceIndex(u1.w)];
			RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH | RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> rq;
			RayDesc ray;
			ray.Origin = wp + sunDir * 0.06f;
			ray.Direction = sunDir;
			ray.TMin = 0.015f;
			ray.TMax = 120.0f;
			rq.TraceRayInline(tlas, 0u, 0xFFu, ray);
			rq.Proceed();
			if (rq.CommittedStatus() == COMMITTED_TRIANGLE_HIT) {
				sunTrans = 1.0f - saturate(fb[fo + 18u].w);
			}
		}
	}

	float3 col = lerp(fb[fo + 16u].rgb, fb[fo + 17u].rgb, lifeFrac) * lerp(float3(1.0f, 1.0f, 1.0f), tint, 0.35f);
	float env = smoothstep(0.0f, 0.08f, lifeFrac) * smoothstep(1.0f, 0.65f, lifeFrac);
	float alpha = saturate(fb[fo + 16u].w * env * (0.65f + 0.35f * seed01));

	static const float2 kCorners[4] = {
		float2(-1.0f, -1.0f), float2(1.0f, -1.0f), float2(-1.0f, 1.0f), float2(1.0f, 1.0f),
	};

	[unroll]
	for (uint c = 0u; c < 4u; ++c) {
		float2 corner = kCorners[c];
		float3 cw = wp + (axisU * (corner.x * stretchU) + axisV * (corner.y * stretchV)) * radius;
		MicroDropletVertOut vo;
		vo.clipPos = mul(vp, float4(cw, 1.0f));
		vo.localP = corner;
		vo.worldPos = cw;
		vo.colorAlpha = float4(col, alpha);
		vo.qRightViewZ = float4(axisU, viewZ);
		vo.qUpSunTrans = float4(axisV, sunTrans);
		verts[vBase + c] = vo;
	}
	tris[tBase + 0u] = uint3(vBase + 0u, vBase + 1u, vBase + 2u);
	tris[tBase + 1u] = uint3(vBase + 1u, vBase + 3u, vBase + 2u);
}
`;

/**
 * Full-resolution Pixel Shader (`ps_6_6`): crisp circular droplet normal + Schlick Fresnel +
 * Dual-Lobe Mie sun glint (water mode) OR incandescent spark core (spark mode), occluded by Reversed-Z scene depth.
 * @type {string}
 */
export const MICRO_DROPLET_PS_HLSL = `${MICRO_DROPLET_COMMON}

struct MicroDropletVertOut {
	float4 clipPos : SV_Position;
	float2 localP : TEXCOORD0;
	float3 worldPos : TEXCOORD1;
	float4 colorAlpha : TEXCOORD2;
	float4 qRightViewZ : TEXCOORD3;
	float4 qUpSunTrans : TEXCOORD4;
};

float4 PSMain(MicroDropletVertOut inp) : SV_Target0 {
	if (inp.colorAlpha.a <= 0.004f) discard;
	float r2 = dot(inp.localP, inp.localP);
	if (r2 >= 1.0f) discard;

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint fo = u3.y;
	uint flags = u0.w;
	bool reversedZ = (flags & 2u) != 0u;
	bool sparkMode = (flags & 4u) != 0u;

	// Crisp Reversed-Z scene depth occlusion
	if (u2.x != 0u) {
		Texture2D<float> depthTex = ResourceDescriptorHeap[u2.x];
		int2 px = clamp(int2(inp.clipPos.xy), int2(0, 0), int2(max(1u, u2.w) - 1u, max(1u, u3.x) - 1u));
		float rawD = depthTex.Load(int3(px, 0));
		bool hasScene = reversedZ ? (rawD > 1e-6f) : (rawD < 0.999999f);
		if (hasScene) {
			float4x4 invVp = transpose(float4x4(fb[fo + 4u], fb[fo + 5u], fb[fo + 6u], fb[fo + 7u]));
			float4x4 viewMat = transpose(float4x4(fb[fo + 8u], fb[fo + 9u], fb[fo + 10u], fb[fo + 11u]));
			float2 uv = (float2(px) + 0.5f) / float2(max(1u, u2.w), max(1u, u3.x));
			float sceneVz = LinearViewZMD(uv, rawD, invVp, viewMat);
			if (sceneVz < inp.qRightViewZ.w - 0.03f) discard;
		}
	}

	float edgeAa = smoothstep(1.0f, 0.42f, r2);
	float additiveW = saturate(fb[fo + 18u].y);
	float3 premultRgb = float3(0.0f, 0.0f, 0.0f);
	float finalAlpha = 0.0f;

	if (sparkMode) {
		// Hot incandescent core-to-halo micro-spark
		float core = exp(-r2 * 4.2f);
		float emissive = max(fb[fo + 18u].x, 1.0f);
		finalAlpha = saturate(edgeAa * inp.colorAlpha.a);
		float3 hotColor = lerp(inp.colorAlpha.rgb, float3(1.0f, 0.97f, 0.85f), core * 0.65f);
		premultRgb = hotColor * (core * emissive * finalAlpha);
	} else {
		// Photorealistic translucent water spray & glistening mist (soft Gaussian body + crisp refractive specular sparkle)
		// Eliminates hard opaque "styrofoam bead" outlines while building luminous aerated surf foam where dense.
		float3 camPos = fb[fo + 12u].xyz;
		float3 V = normalize(camPos - inp.worldPos);
		float3 qRight = normalize(inp.qRightViewZ.xyz);
		float3 qUp = normalize(inp.qUpSunTrans.xyz);
		float3 qFront = normalize(cross(qRight, qUp));
		if (dot(qFront, V) < 0.0f) qFront = -qFront;

		float nz = sqrt(max(0.04f, 1.0f - r2));
		float3 N = normalize(qRight * inp.localP.x - qUp * inp.localP.y + qFront * nz);
		float sunTrans = inp.qUpSunTrans.w;

		// Soft feathery glassy droplet body (clear liquid transmission + bright specular glints; never chalky white snow!)
		float softBody = exp(-r2 * 3.5f) * (1.0f - r2);
		float ndv = saturate(dot(N, V));
		float rimGlass = pow(1.0f - ndv, 2.2f);
		float3 skyBounce = SampleHemisphereLightMD(u2.y, N) + fb[fo + 15u].rgb * 0.45f + float3(0.12f, 0.22f, 0.29f);
		float3 diffuseWater = skyBounce * (0.48f + 0.38f * rimGlass);
		float3 specSparkle = float3(0.0f, 0.0f, 0.0f);

		uint lightCount = min(u2.z, 8u);
		float glintScale = max(fb[fo + 18u].z, 0.2f);
		if (lightCount > 0u && u2.y != 0u) {
			StructuredBuffer<LightData> lights = ResourceDescriptorHeap[u2.y];
			[loop]
			for (uint li = 0u; li < lightCount; ++li) {
				LightData ld = lights[li];
				float3 L;
				float atten = EvaluateLightAttenMD(ld, inp.worldPos, L);
				if (atten <= 1e-4f) continue;
				float sMul = (li == 0u && ld.colorType.w < 0.5f) ? sunTrans : 1.0f;
				float3 rawRad = ld.colorType.rgb * (atten * sMul);
				// Achromatic Mie water scatter: neutralize heavy yellow sun tint so foam stays crisp aqua-white, not beige
				float luma = dot(rawRad, float3(0.2126f, 0.7152f, 0.0722f));
				float3 cleanRad = lerp(rawRad, float3(luma, luma, luma), 0.70f);
				float cosTheta = dot(-V, L);
				float mie = min(HgPhaseMD(cosTheta, 0.74f) * 0.72f + HgPhaseMD(cosTheta, -0.20f) * 0.28f, 0.75f);
				float wrap = saturate(dot(N, L) * 0.4f + 0.6f);
				diffuseWater += cleanRad * (wrap * 0.16f + mie * 0.68f);

				// Razor-sharp diamond caustic glint concentrated on the sunward droplet highlight
				float3 H = normalize(L + V);
				float glint = pow(saturate(dot(N, H)), 128.0f) * (3.6f * glintScale);
				specSparkle += lerp(cleanRad, rawRad, 0.25f) * glint;
			}
		}

		// Sheer glassy opacity (0.10..0.28) keeps isolated drops translucent while overlapping crash zones build luminous foam
		finalAlpha = saturate(softBody * inp.colorAlpha.a * (0.24f + 0.18f * rimGlass));
		if (finalAlpha <= 0.002f) discard;
		premultRgb = (inp.colorAlpha.rgb * diffuseWater) * finalAlpha + specSparkle * (softBody * inp.colorAlpha.a * 0.28f);
	}

	float effAlpha = finalAlpha * (1.0f - additiveW);
	if (effAlpha < 0.0015f) {
		if (dot(premultRgb, float3(1.0f, 1.0f, 1.0f)) <= 1e-5f) discard;
		effAlpha = 0.0015f;
	}
	float3 encodedRgb = min(premultRgb / effAlpha, float3(48000.0f, 48000.0f, 48000.0f));
	return float4(encodedRgb, saturate(effAlpha));
}
`;
