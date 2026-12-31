/**
 * HLSL SM 6.6 Bindless Compute + Mesh + Pixel Shaders for GPU Ribbon Trails (`GpuRibbonTrail` & `GpuRibbonPass`).
 *
 * - Supports both CPU Anchor-Driven ribbons AND zero-copy `GpuParticleSolver`-linked ribbons
 *   (automatically resets strand history on particle death/respawn to eliminate teleport streaks).
 * - Renders camera-facing mitered ribbon strips in `ms_6_6` (up to 32 nodes = 64 verts / 62 tris per workgroup)
 *   with width tapering, Soft Particle depth fade, live scene lighting, and FP16 Premultiplied Alpha.
 */

const RIBBON_COMMON = `
#define PI 3.14159265359f

SamplerState g_LinearWrap : register(s0);
SamplerState g_LinearClamp : register(s1);

struct GpuParticle {
	float4 posAge;
	float4 velLife;
	float4 geomParams;
	float4 colorTint;
};

struct RibbonNode {
	float4 posWidth;   // xyz = world position, w = ribbon half-width
	float4 colorAlpha; // rgb = linear tint, a = base opacity
	float4 velAge;     // xyz = drift velocity, w = node age
};

struct RibbonHead {
	uint headIdx;
	uint count;
	uint prevParticleAgeBits;
	uint activeFlag;
};

struct LightData {
	float4 positionRange;
	float4 directionIntensity;
	float4 colorType;
	float4 spot;
};

cbuffer RibbonRootConstants : register(b0) {
	uint4 u0; // frameBufSrv, headsUavOrSrv, nodesUavOrSrv, anchorOrParticleSrv
	uint4 u1; // maxRibbons, segmentsPerRibbon, modeFlags (bit0=particleLinked, bit1=reversedZ, bit2=hasTex, bit3=lit), particleStride
	uint4 u2; // texSrv, sceneDepthSrv, lightsBufSrv, lightCount
	uint4 u3; // renderW, renderH, maxParticlePool, _
};

// FrameBuf layout (18 float4s = 288 bytes):
// [0..3]   viewProj (col-major)
// [4..7]   invViewProj (col-major)
// [8..11]  viewMatrix (col-major)
// [12]     camPos.xyz, dt
// [13]     driftVel.xyz, minSegmentLength
// [14]     colorStart.rgb, baseWidth
// [15]     colorEnd.rgb, maxNodeAge
// [16]     emissiveScale, opacity, additiveWeight, softFadeDistance
// [17]     ambientColor.rgb, uvScrollSpeed / timeSeconds
`;

/**
 * Resets all ribbon head states to empty.
 * @type {string}
 */
export const RIBBON_RESET_HLSL = `${RIBBON_COMMON}

[numthreads(64, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	if (dtid.x >= u1.x) return;
	RWStructuredBuffer<RibbonHead> heads = ResourceDescriptorHeap[u0.y];
	RibbonHead h;
	h.headIdx = 0u;
	h.count = 0u;
	h.prevParticleAgeBits = 0u;
	h.activeFlag = 0u;
	heads[dtid.x] = h;
}
`;

/**
 * Advances ribbon ring buffers from either CPU anchors or linked `GpuParticleSolver` particles.
 * @type {string}
 */
export const RIBBON_STEP_HLSL = `${RIBBON_COMMON}

[numthreads(64, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint rid = dtid.x;
	if (rid >= u1.x) return;

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	RWStructuredBuffer<RibbonHead> heads = ResourceDescriptorHeap[u0.y];
	RWStructuredBuffer<RibbonNode> nodes = ResourceDescriptorHeap[u0.z];

	uint segs = clamp(u1.y, 4u, 32u);
	uint baseNode = rid * segs;
	float dt = clamp(fb[12].w, 0.0005f, 0.05f);
	float3 driftVel = fb[13].xyz;
	float minSegLen = max(fb[13].w, 0.005f);
	float baseWidth = max(fb[14].w, 0.002f);
	float maxAge = max(fb[15].w, 0.05f);

	RibbonHead h = heads[rid];
	bool particleMode = (u1.z & 1u) != 0u;

	float3 tipPos = float3(0.0f, 0.0f, 0.0f);
	float tipWidth = baseWidth;
	float3 tipColor = fb[14].rgb;
	float tipAlpha = fb[16].y;
	bool tipAlive = false;
	bool resetStrand = false;

	if (particleMode) {
		uint pIdx = rid * max(1u, u1.w);
		if (pIdx < u3.z && u0.w != 0u) {
			StructuredBuffer<GpuParticle> pool = ResourceDescriptorHeap[u0.w];
			GpuParticle p = pool[pIdx];
			float pAge = p.posAge.w;
			float pLife = p.velLife.w;
			float prevAge = asfloat(h.prevParticleAgeBits);
			if (pLife > 0.01f && pAge < pLife) {
				if (h.activeFlag == 0u || pAge + 0.002f < prevAge) {
					resetStrand = true;
				}
				tipPos = p.posAge.xyz;
				tipWidth = max(p.geomParams.x * baseWidth, 0.003f);
				tipColor = p.colorTint.rgb * fb[14].rgb;
				tipAlpha = saturate(p.colorTint.a * fb[16].y);
				h.prevParticleAgeBits = asuint(pAge);
				tipAlive = true;
			} else {
				resetStrand = true;
				h.prevParticleAgeBits = 0u;
			}
		}
	} else if (u0.w != 0u) {
		StructuredBuffer<float4> anchors = ResourceDescriptorHeap[u0.w];
		float4 a0 = anchors[rid * 2u + 0u]; // pos.xyz, width
		float4 a1 = anchors[rid * 2u + 1u]; // color.rgb, activeFlag (>0 active, <0 reset)
		if (a1.w > 0.5f) {
			tipPos = a0.xyz;
			tipWidth = (a0.w > 0.0f) ? a0.w : baseWidth;
			tipColor = a1.rgb;
			tipAlpha = fb[16].y;
			tipAlive = true;
			if (h.activeFlag == 0u) resetStrand = true;
		} else {
			resetStrand = (a1.w < -0.5f);
		}
	}

	if (resetStrand) {
		h.headIdx = 0u;
		h.count = 0u;
	}

	// Age & gently drift existing ribbon nodes
	uint curCount = min(h.count, segs);
	for (uint i = 0u; i < curCount; ++i) {
		uint slot = (h.headIdx + segs - i) % segs;
		RibbonNode n = nodes[baseNode + slot];
		n.velAge.w += dt;
		if (i > 0u) {
			n.posWidth.xyz += (n.velAge.xyz + driftVel) * dt;
		}
		nodes[baseNode + slot] = n;
	}

	// Prune expired tail nodes
	while (h.count > 0u) {
		uint tailSlot = (h.headIdx + segs - (h.count - 1u)) % segs;
		if (nodes[baseNode + tailSlot].velAge.w > maxAge) {
			h.count -= 1u;
		} else {
			break;
		}
	}

	if (tipAlive) {
		if (h.count == 0u) {
			h.headIdx = 0u;
			h.count = 1u;
			RibbonNode headN;
			headN.posWidth = float4(tipPos, tipWidth);
			headN.colorAlpha = float4(tipColor, tipAlpha);
			headN.velAge = float4(0.0f, 0.0f, 0.0f, 0.0f);
			nodes[baseNode + 0u] = headN;
		} else {
			RibbonNode prevHead = nodes[baseNode + h.headIdx];
			float dist = length(tipPos - prevHead.posWidth.xyz);
			if (dist > 6.0f) {
				// Safeguard against sudden teleports
				h.headIdx = 0u;
				h.count = 1u;
				RibbonNode headN;
				headN.posWidth = float4(tipPos, tipWidth);
				headN.colorAlpha = float4(tipColor, tipAlpha);
				headN.velAge = float4(0.0f, 0.0f, 0.0f, 0.0f);
				nodes[baseNode + 0u] = headN;
			} else if (dist >= minSegLen) {
				h.headIdx = (h.headIdx + 1u) % segs;
				h.count = min(h.count + 1u, segs);
				RibbonNode headN;
				headN.posWidth = float4(tipPos, tipWidth);
				headN.colorAlpha = float4(tipColor, tipAlpha);
				headN.velAge = float4(0.0f, 0.0f, 0.0f, 0.0f);
				nodes[baseNode + h.headIdx] = headN;
			} else {
				// Keep head glued smoothly to live tip between discrete segment emissions
				prevHead.posWidth = float4(tipPos, tipWidth);
				prevHead.colorAlpha = float4(tipColor, tipAlpha);
				prevHead.velAge.w = 0.0f;
				nodes[baseNode + h.headIdx] = prevHead;
			}
		}
		h.activeFlag = 1u;
	} else {
		h.activeFlag = 0u;
	}

	heads[rid] = h;
}
`;

/**
 * Mesh Shader (`ms_6_6`): renders one camera-facing mitered ribbon strip per workgroup
 * with on-chip 2x Catmull-Rom cubic spline subdivision (up to 32 output nodes = 64 verts / 62 tris),
 * producing silky-smooth curved trails even from fast-moving anchors or curling sparks.
 * @type {string}
 */
export const RIBBON_STRIP_MS_HLSL = `${RIBBON_COMMON}

struct RibbonVertOut {
	float4 clipPos : SV_Position;
	float2 uv : TEXCOORD0;
	float3 worldPos : TEXCOORD1;
	float4 colorAlpha : TEXCOORD2;
	float viewZ : TEXCOORD3;
};

float3 CatmullRomPos(float3 p0, float3 p1, float3 p2, float3 p3, float t) {
	float t2 = t * t;
	float t3 = t2 * t;
	return 0.5f * (
		(2.0f * p1) +
		(-p0 + p2) * t +
		(2.0f * p0 - 5.0f * p1 + 4.0f * p2 - p3) * t2 +
		(-p0 + 3.0f * p1 - 3.0f * p2 + p3) * t3
	);
}

float3 CatmullRomDeriv(float3 p0, float3 p1, float3 p2, float3 p3, float t) {
	float t2 = t * t;
	return 0.5f * (
		(-p0 + p2) +
		2.0f * (2.0f * p0 - 5.0f * p1 + 4.0f * p2 - p3) * t +
		3.0f * (-p0 + 3.0f * p1 - 3.0f * p2 + p3) * t2
	);
}

[numthreads(32, 1, 1)]
[outputtopology("triangle")]
void MSMain(
	uint gtid : SV_GroupThreadID,
	uint gid : SV_GroupID,
	out vertices RibbonVertOut verts[64],
	out indices uint3 tris[62]) {

	uint rid = gid;
	uint segs = clamp(u1.y, 4u, 32u);
	StructuredBuffer<RibbonHead> heads = ResourceDescriptorHeap[u0.y];
	uint safeRid = min(rid, max(u1.x, 1u) - 1u);
	RibbonHead h = heads[safeRid];
	uint inRange = select(rid < u1.x, 1u, 0u);
	uint nodeCount = min(h.count, segs) * inRange;
	uint hasStrip = select(nodeCount >= 2u, 1u, 0u);
	uint subNodes = min(32u, (max(nodeCount, 2u) - 1u) * 2u + 1u);
	uint outNodes = hasStrip * subNodes;
	uint vertCount = outNodes * 2u;
	uint triCount = hasStrip * ((max(outNodes, 1u) - 1u) * 2u);
	SetMeshOutputCounts(vertCount, triCount);
	if (hasStrip == 0u || gtid >= outNodes) return;

	StructuredBuffer<RibbonNode> nodes = ResourceDescriptorHeap[u0.z];
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint baseNode = rid * segs;

	float u = float(gtid) / float(max(1u, outNodes - 1u));
	float fSeg = u * float(nodeCount - 1u);
	uint i1 = min(uint(floor(fSeg)), nodeCount - 1u);
	uint i2 = min(i1 + 1u, nodeCount - 1u);
	uint i0 = (i1 > 0u) ? (i1 - 1u) : 0u;
	uint i3 = min(i2 + 1u, nodeCount - 1u);
	float t = saturate(fSeg - float(i1));

	uint s0 = (h.headIdx + segs - i0) % segs;
	uint s1 = (h.headIdx + segs - i1) % segs;
	uint s2 = (h.headIdx + segs - i2) % segs;
	uint s3 = (h.headIdx + segs - i3) % segs;

	RibbonNode n0 = nodes[baseNode + s0];
	RibbonNode n1 = nodes[baseNode + s1];
	RibbonNode n2 = nodes[baseNode + s2];
	RibbonNode n3 = nodes[baseNode + s3];

	float3 pCur = CatmullRomPos(n0.posWidth.xyz, n1.posWidth.xyz, n2.posWidth.xyz, n3.posWidth.xyz, t);
	float3 deriv = -CatmullRomDeriv(n0.posWidth.xyz, n1.posWidth.xyz, n2.posWidth.xyz, n3.posWidth.xyz, t);
	float dLen = length(deriv);
	float3 fallbackT = n1.posWidth.xyz - n2.posWidth.xyz;
	float fLen = length(fallbackT);
	float3 tangent = (dLen > 1e-5f) ? (deriv / dLen) : ((fLen > 1e-5f) ? (fallbackT / fLen) : float3(0.0f, 1.0f, 0.0f));

	float3 camPos = fb[12].xyz;
	float3 toCam = normalize(camPos - pCur);
	float3 side = cross(tangent, toCam);
	float sLen = length(side);
	side = (sLen > 1e-5f) ? (side / sLen) : float3(1.0f, 0.0f, 0.0f);

	float interpWidth = lerp(n1.posWidth.w, n2.posWidth.w, t);
	float interpAge = lerp(n1.velAge.w, n2.velAge.w, t);
	float4 interpColorA = lerp(n1.colorAlpha, n2.colorAlpha, t);

	float maxAge = max(fb[15].w, 0.05f);
	float ageFade = saturate(1.0f - interpAge / maxAge);
	float taper = sin(saturate(1.0f - u * 0.92f) * (PI * 0.5f)) * (0.25f + 0.75f * ageFade);
	float halfW = max(interpWidth * taper, 0.001f);

	float3 col = lerp(interpColorA.rgb, fb[15].rgb, u);
	float alpha = saturate(interpColorA.a * (1.0f - u) * ageFade);

	float4x4 vp = transpose(float4x4(fb[0], fb[1], fb[2], fb[3]));
	float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
	float vz = max(0.02f, -mul(viewMat, float4(pCur, 1.0f)).z);

	float3 pL = pCur - side * halfW;
	float3 pR = pCur + side * halfW;

	RibbonVertOut vL;
	vL.clipPos = mul(vp, float4(pL, 1.0f));
	vL.uv = float2(u, 0.0f);
	vL.worldPos = pL;
	vL.colorAlpha = float4(col, alpha);
	vL.viewZ = vz;

	RibbonVertOut vR;
	vR.clipPos = mul(vp, float4(pR, 1.0f));
	vR.uv = float2(u, 1.0f);
	vR.worldPos = pR;
	vR.colorAlpha = float4(col, alpha);
	vR.viewZ = vz;

	verts[gtid * 2u + 0u] = vL;
	verts[gtid * 2u + 1u] = vR;

	if (gtid + 1u < outNodes) {
		uint v0 = gtid * 2u;
		tris[gtid * 2u + 0u] = uint3(v0 + 0u, v0 + 1u, v0 + 2u);
		tris[gtid * 2u + 1u] = uint3(v0 + 1u, v0 + 3u, v0 + 2u);
	}
}
`;

/**
 * Pixel Shader (`ps_6_6`): smooth ribbon edge falloff, optional scrolling trail texture,
 * Soft Particle Reversed-Z depth fade, optional scene lighting, and FP16 Premultiplied Alpha output.
 * @type {string}
 */
export const RIBBON_STRIP_PS_HLSL = `${RIBBON_COMMON}

struct RibbonVertOut {
	float4 clipPos : SV_Position;
	float2 uv : TEXCOORD0;
	float3 worldPos : TEXCOORD1;
	float4 colorAlpha : TEXCOORD2;
	float viewZ : TEXCOORD3;
};

float4 PSMain(RibbonVertOut inp) : SV_Target0 {
	if (inp.colorAlpha.a <= 0.002f) discard;
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];

	float crossDist = abs(inp.uv.y * 2.0f - 1.0f);
	float coreProfile = saturate(1.0f - crossDist * crossDist);
	float4 texVal = float4(1.0f, 1.0f, 1.0f, coreProfile);

	if ((u1.z & 4u) != 0u && u2.x != 0u) {
		Texture2D<float4> t = ResourceDescriptorHeap[u2.x];
		float2 suv = float2(inp.uv.x - fb[17].w, inp.uv.y);
		texVal = t.Sample(g_LinearWrap, suv);
		texVal.a *= coreProfile;
	}

	float finalAlpha = saturate(inp.colorAlpha.a * texVal.a);
	if (finalAlpha <= 0.002f) discard;

	// Soft particle Reversed-Z scene depth occlusion & fade
	if (u2.y != 0u) {
		Texture2D<float> depthTex = ResourceDescriptorHeap[u2.y];
		int2 px = clamp(int2(inp.clipPos.xy), int2(0, 0), int2(max(1u, u3.x) - 1u, max(1u, u3.y) - 1u));
		float rawD = depthTex.Load(int3(px, 0));
		bool reversedZ = (u1.z & 2u) != 0u;
		bool hasScene = reversedZ ? (rawD > 1e-6f) : (rawD < 0.999999f);
		if (hasScene) {
			float4x4 invVp = transpose(float4x4(fb[4], fb[5], fb[6], fb[7]));
			float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
			float2 uv = (float2(px) + 0.5f) / float2(max(1u, u3.x), max(1u, u3.y));
			float4 clip = float4(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f, rawD, 1.0f);
			float4 sw = mul(invVp, clip);
			float sceneVz = max(0.001f, -mul(viewMat, float4(sw.xyz / max(abs(sw.w), 1e-6f), 1.0f)).z);
			float diff = sceneVz - inp.viewZ;
			if (diff <= -0.02f) discard;
			float fadeDist = max(fb[16].w, 0.02f);
			finalAlpha *= saturate((diff + 0.02f) / fadeDist);
			if (finalAlpha <= 0.002f) discard;
		}
	}

	float3 col = inp.colorAlpha.rgb * texVal.rgb;
	if ((u1.z & 8u) != 0u && u2.z != 0u) {
		float3 accum = fb[17].rgb;
		StructuredBuffer<LightData> lights = ResourceDescriptorHeap[u2.z];
		uint lCount = min(u2.w, 8u);
		[loop]
		for (uint i = 0u; i < lCount; ++i) {
			LightData ld = lights[i];
			float atten = max(ld.directionIntensity.w, 0.0f);
			if (ld.colorType.w > 0.5f) {
				float3 toL = ld.positionRange.xyz - inp.worldPos;
				atten /= max(dot(toL, toL), 0.12f);
			}
			accum += ld.colorType.rgb * (atten * 0.45f);
		}
		col *= accum;
	}

	float emissiveScale = max(fb[16].x, 0.0f);
	float additiveW = saturate(fb[16].z);
	float3 premultRgb = col * finalAlpha * (1.0f + emissiveScale);
	float effAlpha = finalAlpha * (1.0f - additiveW);
	if (effAlpha < 0.0015f) effAlpha = 0.0015f;
	float3 encodedRgb = min(premultRgb / effAlpha, float3(48000.0f, 48000.0f, 48000.0f));
	return float4(encodedRgb, saturate(effAlpha));
}
`;
