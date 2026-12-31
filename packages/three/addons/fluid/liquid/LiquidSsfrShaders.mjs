/**
 * Native D3D12 Mesh Shader + Compute Shaders (ms_6_6 / ps_6_6 / cs_6_6) for
 * Screen-Space Fluid Rendering (SSFR) with Narrow-Range Bilateral Depth Filtering
 * (Truong & Yuksel 2018 / NVIDIA Flow EllipsoidRasterSmooth reference, BSD-3-Clause).
 */

const SSFR_COMMON = `
SamplerState g_LinearClamp : register(s1);

cbuffer SsfrRootConstants : register(b0) {
	uint4 u0; // width, height, particleCount, positionsSrv
	uint4 u1; // frameBufSrv, fluidDepthSrv, thicknessSrv, sceneColorSrv
	uint4 u2; // sceneDepthSrv, outColorUav, envSrv, flags (bit0=reversedZ, bit1=hasEnvCube, bit2=horizontalPass, bit3=hasVelocities)
	uint4 u3; // filterOutUav, filterRadius, velocitiesSrv, _
};

// FrameBuf layout (24 float4s):
// [0..3]   viewProj
// [4..7]   invViewProj
// [8..11]  viewMatrix
// [12]     camPos.xyz, particleRadius
// [13]     camRight.xyz, ior
// [14]     camUp.xyz, roughness
// [15]     absorption.rgb, thicknessScale
// [16]     scatterColor.rgb, envIntensity
// [17]     sunDir.xyz, sunIntensity
// [18]     sunColor.rgb, refractionStrength
// [19..22] projMatrix (D3D12 Reversed-Z / Forward-Z clip projection)
// [23]     elapsedTime, _, _, _
`;

/**
 * Mesh Shader (ms_6_6): emits 16 screen-aligned particle sphere billboards (64v / 32t) per workgroup
 * directly from any `StructuredBuffer<float4>` positions buffer (zero vertex-buffer setup).
 * @type {string}
 */
export const LIQUID_PARTICLE_SPHERE_MS_HLSL = `${SSFR_COMMON}

struct ParticleVertOut {
	float4 clipPos : SV_Position;
	float2 quadUv : TEXCOORD0;
	float3 viewPos : TEXCOORD1;
	float2 radBulk : TEXCOORD2; // x = effective radius, y = bulk density factor [0=spray, 1=bulk]
};

float Hash11(uint n) {
	n = (n ^ 61u) ^ (n >> 16u);
	n *= 9u;
	n = n ^ (n >> 4u);
	n *= 0x27d4eb2du;
	n = n ^ (n >> 15u);
	return float(n & 0xFFFFu) * (1.0f / 65535.0f);
}

[numthreads(16, 1, 1)]
[outputtopology("triangle")]
void MSMain(
	uint gtid : SV_GroupThreadID,
	uint gid : SV_GroupID,
	out vertices ParticleVertOut verts[64],
	out indices uint3 tris[32]) {

	uint baseP = gid * 16u;
	uint activeCount = (baseP < u0.z) ? min(16u, u0.z - baseP) : 0u;
	SetMeshOutputCounts(activeCount * 4u, activeCount * 2u);
	if (gtid >= activeCount) return;

	uint pid = baseP + gtid;
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u1.x];
	StructuredBuffer<float4> posBuf = ResourceDescriptorHeap[u0.w];

	float4x4 vp = transpose(float4x4(fb[0], fb[1], fb[2], fb[3]));
	float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
	float3 camRight = fb[13].xyz;
	float3 camUp = fb[14].xyz;
	float pRad = fb[12].w;

	// Density-adaptive organic droplet sizing + velocity-aligned anisotropic ellipsoid stretching
	float bulk = 1.0f;
	float3 axisU = camRight;
	float3 axisV = camUp;
	float stretchU = 1.0f;
	float stretchV = 1.0f;
	float radius = pRad * 1.72f;

	if ((u2.w & 8u) != 0u && u3.z != 0u) {
		StructuredBuffer<float4> velBuf = ResourceDescriptorHeap[u3.z];
		float4 velData = velBuf[pid];
		float neigh = velData.w;
		bulk = smoothstep(2.0f, 14.0f, neigh);
		float rnd = Hash11(pid);
		// Fine, varied organic spray droplets when airborne; seamless overlapping sheet in bulk fluid
		float sprayScale = 0.24f + 0.44f * (rnd * rnd);
		float bulkScale = 1.62f + 0.16f * rnd;
		radius = pRad * lerp(sprayScale, bulkScale, bulk);

		float2 vScreen = float2(dot(velData.xyz, camRight), dot(velData.xyz, camUp));
		float vLen = length(vScreen);
		if (vLen > 0.35f) {
			float2 dir = vScreen / vLen;
			axisU = camRight * dir.x + camUp * dir.y;
			axisV = -camRight * dir.y + camUp * dir.x;
			float aniso = 1.0f + min(vLen * 0.15f, 1.45f) * (1.0f - bulk * 0.78f);
			stretchU = aniso;
			stretchV = 1.0f / sqrt(aniso);
		}
	}

	float3 wp = posBuf[pid].xyz;
	float3 vpCenter = mul(viewMat, float4(wp, 1.0f)).xyz;

	static const float2 kCorners[4] = {
		float2(-1.0f, -1.0f),
		float2( 1.0f, -1.0f),
		float2(-1.0f,  1.0f),
		float2( 1.0f,  1.0f),
	};

	uint vBase = gtid * 4u;
	[unroll]
	for (uint c = 0u; c < 4u; ++c) {
		float2 uv = kCorners[c];
		float3 cornerWorld = wp + (axisU * (uv.x * stretchU) + axisV * (uv.y * stretchV)) * radius;
		ParticleVertOut vo;
		vo.clipPos = mul(vp, float4(cornerWorld, 1.0f));
		vo.quadUv = uv;
		vo.viewPos = vpCenter;
		vo.radBulk = float2(radius, bulk);
		verts[vBase + c] = vo;
	}

	uint tBase = gtid * 2u;
	// Strict CCW front-facing triangles
	tris[tBase + 0u] = uint3(vBase + 0u, vBase + 1u, vBase + 2u);
	tris[tBase + 1u] = uint3(vBase + 1u, vBase + 3u, vBase + 2u);
}
`;

/**
 * HLSL SM 6.6 shader source for liquid depth ps.
 * @type {string}
 */
export const LIQUID_DEPTH_PS_HLSL = `${SSFR_COMMON}

struct ParticleVertOut {
	float4 clipPos : SV_Position;
	float2 quadUv : TEXCOORD0;
	float3 viewPos : TEXCOORD1;
	float2 radBulk : TEXCOORD2;
};

struct DepthPsOut {
	float color : SV_Target0;
	float depth : SV_Depth;
};

DepthPsOut PSMain(ParticleVertOut inp) {
	float r2 = dot(inp.quadUv, inp.quadUv);
	if (r2 > 1.0f) discard;
	float nz = sqrt(max(0.0f, 1.0f - r2));
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u1.x];
	float4x4 projMat = transpose(float4x4(fb[19], fb[20], fb[21], fb[22]));
	float rad = inp.radBulk.x;
	// Exact true-sphere view-space position & full 32-bit R32F depth (zero Z-fighting & zero 16-bit normal banding)
	float3 sphereView = float3(
		inp.viewPos.x + inp.quadUv.x * rad,
		inp.viewPos.y + inp.quadUv.y * rad,
		inp.viewPos.z + nz * rad);
	float4 clip = mul(projMat, float4(sphereView, 1.0f));
	float viewDepth = max(0.001f, -sphereView.z);
	DepthPsOut o;
	o.color = viewDepth;
	o.depth = saturate(clip.z / max(abs(clip.w), 1e-6f));
	return o;
}
`;

/**
 * HLSL SM 6.6 shader source for liquid thickness ps.
 * @type {string}
 */
export const LIQUID_THICKNESS_PS_HLSL = `${SSFR_COMMON}

struct ParticleVertOut {
	float4 clipPos : SV_Position;
	float2 quadUv : TEXCOORD0;
	float3 viewPos : TEXCOORD1;
	float2 radBulk : TEXCOORD2;
};

float4 PSMain(ParticleVertOut inp) : SV_Target0 {
	float r2 = dot(inp.quadUv, inp.quadUv);
	if (r2 > 1.0f) discard;
	float nz = sqrt(max(0.0f, 1.0f - r2));
	float thickness = nz * inp.radBulk.x * lerp(0.55f, 1.35f, inp.radBulk.y);
	return float4(thickness, inp.radBulk.y * 0.25f, thickness, 1.0f);
}
`;

/**
 * Separable Narrow-Range Bilateral Depth Filter (Truong & Yuksel 2018):
 * smooths particle bumps while preserving crisp silhouettes between foreground & background droplets.
 * @type {string}
 */
export const LIQUID_NARROW_RANGE_FILTER_CS_HLSL = `${SSFR_COMMON}

[numthreads(8, 8, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint w = u0.x;
	uint h = u0.y;
	if (dtid.x >= w || dtid.y >= h) return;

	Texture2D<float> inDepth = ResourceDescriptorHeap[u1.y];
	RWTexture2D<float> outDepth = ResourceDescriptorHeap[u3.x];
	float d0 = inDepth.Load(int3(dtid.xy, 0));
	if (d0 <= 1e-4f || d0 > 1e4f) {
		outDepth[dtid.xy] = d0;
		return;
	}

	bool horizontal = (u2.w & 4u) != 0u;
	int radius = int(min(u3.y, 12u));
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u1.x];
	float pRad = max(fb[12].w, 0.02f);
	float rangeThreshold = max(pRad * 4.5f, d0 * 0.055f);
	float sigmaSpatial = max(float(radius) * 0.7f, 1.5f);
	float inv2Sig2 = 1.0f / (2.0f * sigmaSpatial * sigmaSpatial);

	float lower = d0 - rangeThreshold;
	float upper = d0 + rangeThreshold;
	float sum = d0;
	float wSum = 1.0f;

	[loop]
	for (int i = -radius; i <= radius; ++i) {
		if (i == 0) continue;
		int2 offset = horizontal ? int2(i, 0) : int2(0, i);
		int2 sc = clamp(int2(dtid.xy) + offset, int2(0, 0), int2(int(w) - 1, int(h) - 1));
		float d = inDepth.Load(int3(sc, 0));
		if (d <= 1e-4f || d > 1e4f) continue;
		if (d > upper * 1.15f) continue;
		float clampedD = clamp(d, lower, upper);
		float diff = (d - d0) / max(rangeThreshold, 1e-4f);
		float wr = exp(-0.42f * diff * diff);
		float ws = exp(-float(i * i) * inv2Sig2) * wr;
		sum += clampedD * ws;
		wSum += ws;
	}

	outDepth[dtid.xy] = sum / max(wSum, 1e-5f);
}
`;

/**
 * Reconstructs world-space surface normals from narrow-range smoothed depth, applies Beer-Lambert
 * thickness absorption, background refraction, Fresnel IBL/sky reflection, and solar specular.
 * @type {string}
 */
export const LIQUID_SSFR_COMPOSITE_CS_HLSL = `${SSFR_COMMON}

float3 ReconstructWorld(float2 uv, float depth, float4x4 invVp) {
	float2 ndc = float2(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f);
	float4 wp = mul(invVp, float4(ndc, depth, 1.0f));
	return wp.xyz / max(abs(wp.w), 1e-6f);
}

float2 Hash22(float2 p) {
	float3 p3 = frac(float3(p.xyx) * float3(0.1031f, 0.1030f, 0.0973f));
	p3 += dot(p3, p3.yzx + 33.33f);
	return frac((p3.xx + p3.yz) * p3.zy);
}

float VoronoiCaustic(float2 p, float t) {
	float2 n = floor(p);
	float2 f = frac(p);
	float md = 8.0f;
	float md2 = 8.0f;
	[unroll]
	for (int j = -1; j <= 1; ++j) {
		[unroll]
		for (int i = -1; i <= 1; ++i) {
			float2 g = float2(float(i), float(j));
			float2 o = Hash22(n + g);
			o = 0.5f + 0.42f * sin(t * 1.4f + 6.2831f * o);
			float2 r = g + o - f;
			float d = dot(r, r);
			if (d < md) { md2 = md; md = d; }
			else if (d < md2) { md2 = d; }
		}
	}
	float edge = sqrt(md2) - sqrt(md);
	return pow(saturate(1.0f - edge * 2.6f), 4.0f);
}

[numthreads(8, 8, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint w = u0.x;
	uint h = u0.y;
	if (dtid.x >= w || dtid.y >= h) return;

	Texture2D<float> fluidDepthTex = ResourceDescriptorHeap[u1.y];
	Texture2D<float4> thickTex = ResourceDescriptorHeap[u1.z];
	Texture2D<float4> sceneColorTex = ResourceDescriptorHeap[u1.w];
	Texture2D<float> sceneDepthTex = ResourceDescriptorHeap[u2.x];
	RWTexture2D<float4> outColor = ResourceDescriptorHeap[u2.y];

	float4 base = sceneColorTex.Load(int3(dtid.xy, 0));
	float linD = fluidDepthTex.Load(int3(dtid.xy, 0));
	if (linD <= 1e-4f || linD > 1e4f) {
		outColor[dtid.xy] = base;
		return;
	}

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u1.x];
	float4x4 invVp = transpose(float4x4(fb[4], fb[5], fb[6], fb[7]));
	float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
	float3 camPos = fb[12].xyz;
	float3 camRight = fb[13].xyz;
	float ior = fb[13].w;
	float3 camUp = fb[14].xyz;
	float roughness = max(fb[14].w, 0.02f);
	float3 absorption = fb[15].rgb;
	float thickScale = fb[15].w;
	float3 scatterCol = fb[16].rgb;
	float envIntensity = fb[16].w;
	float3 sunDir = normalize(fb[17].xyz);
	float sunIntensity = fb[17].w;
	float3 sunColor = fb[18].rgb;
	float refrStrength = fb[18].w;
	float elapsedTime = fb[23].x;

	bool reversedZ = (u2.w & 1u) != 0u;
	bool hasEnvCube = (u2.w & 2u) != 0u && u2.z != 0u;

	float2 invSize = 1.0f / float2(float(w), float(h));
	float2 uv = (float2(dtid.xy) + 0.5f) * invSize;
	float3 camFwd = normalize(cross(camUp, camRight));

	// Reconstruct world-space ray and view-space Z accurately
	float3 farW = ReconstructWorld(uv, reversedZ ? 0.001f : 0.999f, invVp);
	float3 rayDir = normalize(farW - camPos);
	float rayCosFwd = max(dot(rayDir, camFwd), 0.1f);

	// Compare view-space Z against opaque scene depth (VG + standard meshes)
	float sDepth = sceneDepthTex.Load(int3(dtid.xy, 0));
	bool hasScene = reversedZ ? (sDepth > 1e-6f) : (sDepth < 0.999999f);
	float3 sceneW = float3(0.0f, 0.0f, 0.0f);
	if (hasScene) {
		sceneW = ReconstructWorld(uv, sDepth, invVp);
		float sceneViewZ = -mul(viewMat, float4(sceneW, 1.0f)).z;
		if (linD > sceneViewZ + 0.015f) {
			outColor[dtid.xy] = base;
			return;
		}
	}

	// Exact 3D world-space position reconstruction from 32-bit R32F depth for mirror-smooth liquid normals
	float3 posC = camPos + rayDir * (linD / rayCosFwd);
	int2 p = int2(dtid.xy);
	float dL = fluidDepthTex.Load(int3(max(0, p.x - 1), p.y, 0));
	float dR = fluidDepthTex.Load(int3(min(int(w) - 1, p.x + 1), p.y, 0));
	float dU = fluidDepthTex.Load(int3(p.x, max(0, p.y - 1), 0));
	float dD = fluidDepthTex.Load(int3(p.x, min(int(h) - 1, p.y + 1), 0));

	float3 rdL = normalize(ReconstructWorld(uv - float2(invSize.x, 0.0f), reversedZ ? 0.001f : 0.999f, invVp) - camPos);
	float3 rdR = normalize(ReconstructWorld(uv + float2(invSize.x, 0.0f), reversedZ ? 0.001f : 0.999f, invVp) - camPos);
	float3 rdU = normalize(ReconstructWorld(uv - float2(0.0f, invSize.y), reversedZ ? 0.001f : 0.999f, invVp) - camPos);
	float3 rdD = normalize(ReconstructWorld(uv + float2(0.0f, invSize.y), reversedZ ? 0.001f : 0.999f, invVp) - camPos);

	float3 posL = camPos + rdL * (dL / max(dot(rdL, camFwd), 0.1f));
	float3 posR = camPos + rdR * (dR / max(dot(rdR, camFwd), 0.1f));
	float3 posU = camPos + rdU * (dU / max(dot(rdU, camFwd), 0.1f));
	float3 posD = camPos + rdD * (dD / max(dot(rdD, camFwd), 0.1f));

	float edgeThresh = max(fb[12].w * 3.5f, linD * 0.045f);
	bool okL = dL > 1e-4f && abs(dL - linD) < edgeThresh;
	bool okR = dR > 1e-4f && abs(dR - linD) < edgeThresh;
	bool okU = dU > 1e-4f && abs(dU - linD) < edgeThresh;
	bool okD = dD > 1e-4f && abs(dD - linD) < edgeThresh;

	float3 ddx = (okL && okR) ? (posR - posL) * 0.5f
		: (okR ? (posR - posC) : (okL ? (posC - posL) : camRight * 0.01f));
	float3 ddy = (okU && okD) ? (posD - posU) * 0.5f
		: (okD ? (posD - posC) : (okU ? (posC - posU) : -camUp * 0.01f));

	float3 N = normalize(cross(ddy, ddx));
	float3 V = -rayDir;
	if (dot(N, V) < 0.0f) N = -N;
	// Soften extreme grazing normals on thin silhouette edges to remove individual-sphere outline halos
	float ndv = saturate(dot(N, V));
	if (!(okL && okR && okU && okD)) {
		N = normalize(lerp(N, normalize(V + float3(0.0f, 0.35f, 0.0f)), 0.32f));
		ndv = saturate(dot(N, V));
	}

	float rawThick = thickTex.Load(int3(dtid.xy, 0)).x * thickScale;
	// Soft logarithmic optical depth keeps deep water luminous & glassy instead of turning opaque/milky
	float thickness = max(0.04f, log(1.0f + rawThick * 1.45f) * 1.65f);
	float2 refrDir = float2(dot(N, camRight), -dot(N, camUp)) * refrStrength * min(thickness, 1.6f);
	// Subtle chromatic dispersion across R/G/B refraction rays for crystal-clear optical glass/water
	float2 uvR = clamp(uv + refrDir * 0.96f, float2(0.001f, 0.001f), float2(0.999f, 0.999f));
	float2 uvG = clamp(uv + refrDir * 1.00f, float2(0.001f, 0.001f), float2(0.999f, 0.999f));
	float2 uvB = clamp(uv + refrDir * 1.04f, float2(0.001f, 0.001f), float2(0.999f, 0.999f));
	float3 bgColor = float3(
		sceneColorTex.SampleLevel(g_LinearClamp, uvR, 0.0f).r,
		sceneColorTex.SampleLevel(g_LinearClamp, uvG, 0.0f).g,
		sceneColorTex.SampleLevel(g_LinearClamp, uvB, 0.0f).b);

	// Project animated Voronoi underwater caustics onto upward-facing submerged floors & obstacles (zero vertical wall streaks)
	if (hasScene && ior < 2.0f) {
		float sDepthR = sceneDepthTex.Load(int3(min(int(w) - 1, p.x + 1), p.y, 0));
		float sDepthD = sceneDepthTex.Load(int3(p.x, min(int(h) - 1, p.y + 1), 0));
		float3 swR = ReconstructWorld(uv + float2(invSize.x, 0.0f), sDepthR, invVp);
		float3 swD = ReconstructWorld(uv + float2(0.0f, invSize.y), sDepthD, invVp);
		float3 sceneN = normalize(cross(swD - sceneW, swR - sceneW));
		float floorMask = smoothstep(0.35f, 0.78f, abs(sceneN.y));
		float2 cUv = sceneW.xz * 1.75f + N.xz * 0.45f;
		float c1 = VoronoiCaustic(cUv, elapsedTime);
		float c2 = VoronoiCaustic(cUv * 1.65f + float2(3.7f, -2.1f), elapsedTime * 1.25f);
		float caustic = (c1 * 0.65f + c2 * 0.55f) * floorMask * saturate(thickness * 1.35f) * exp(-thickness * 0.25f);
		bgColor += sunColor * caustic * 0.62f * exp(-absorption * 0.4f);
	}

	float3 transmittance = exp(-absorption * thickness * 1.05f);
	float3 bodyTint = scatterCol * (0.35f + 0.65f * saturate(dot(N, sunDir) * 0.5f + 0.5f)) * envIntensity;
	float3 refracted = lerp(bodyTint, bgColor, transmittance);

	// True Conductor Fresnel for metallic liquids (ior > 2.0, e.g. Liquid Mercury) vs Dielectric Fresnel for water/honey
	bool isMetal = (ior > 2.0f);
	// High-contrast 360-degree HDR studio environment reflection (crisp studio softboxes + bright chrome sky band for metals)
	float3 R = reflect(-V, N);
	float3 reflCol;
	if (hasEnvCube) {
		TextureCube<float4> envCube = ResourceDescriptorHeap[u2.z];
		reflCol = envCube.SampleLevel(g_LinearClamp, R, roughness * 4.0f).rgb * envIntensity;
	} else {
		float3 studioDark = isMetal
			? lerp(float3(0.14f, 0.17f, 0.22f), float3(0.55f, 0.64f, 0.76f), saturate(R.y * 0.75f + 0.42f))
			: lerp(float3(0.025f, 0.038f, 0.055f), float3(0.09f, 0.14f, 0.22f), saturate(R.y + 0.35f));
		float horizonBand = exp(-pow(abs(R.y - 0.04f) * (isMetal ? 5.5f : 9.0f), 2.0f)) * (isMetal ? 0.85f : 0.38f);
		float softboxA = smoothstep(0.52f, 0.78f, R.y) * smoothstep(0.58f, 0.16f, abs(R.x - 0.24f));
		float softboxB = smoothstep(0.22f, 0.55f, R.y) * smoothstep(0.38f, 0.08f, abs(R.x + 0.58f)) * smoothstep(-0.25f, 0.45f, R.z);
		float warmRim = smoothstep(0.14f, 0.48f, R.y) * smoothstep(0.38f, 0.08f, abs(R.z + 0.70f));
		reflCol = (studioDark + float3(0.45f, 0.58f, 0.72f) * horizonBand) * envIntensity;
		reflCol += float3(1.55f, 1.52f, 1.48f) * softboxA + float3(0.70f, 0.90f, 1.25f) * softboxB + float3(1.35f, 0.88f, 0.50f) * warmRim * 0.85f;
		reflCol += sunColor * pow(saturate(dot(R, sunDir)), 96.0f) * 2.8f;
	}

	float f0Diel = pow((1.0f - ior) / (1.0f + ior), 2.0f);
	float3 F0 = isMetal ? saturate(scatterCol * 1.15f) : float3(f0Diel, f0Diel, f0Diel);
	float3 fresnel = F0 + (1.0f - F0) * pow(1.0f - ndv, isMetal ? 4.0f : 4.8f);

	float3 H = normalize(sunDir + V);
	float specExp = clamp(2.0f / max(roughness * roughness, 0.0015f), 42.0f, 640.0f);
	float spec = min(pow(saturate(dot(N, H)), specExp) * 1.35f, 2.5f);
	float3 baseMix = isMetal ? (reflCol * fresnel) : lerp(refracted, reflCol, saturate(fresnel));
	float3 finalRgb = baseMix + sunColor * sunIntensity * spec * (isMetal ? 0.65f : 0.48f);
	outColor[dtid.xy] = float4(clamp(finalRgb, 0.0f, 4.0f), 1.0f);
}
`;
