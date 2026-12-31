/**
 * HLSL SM 6.6 Bindless compute shaders for GPU Position-Based Fluids (PBF).
 *
 * Mathematical formulation follows Macklin & Mueller (SIGGRAPH 2013) and NVIDIA PhysX PBD/PBF (BSD-3-Clause):
 *   - Poly6 density kernel, Spiky gradient kernel, artificial tensile pressure s_corr
 *   - O(N) GPU spatial hash grid with atomic cell counting & bucket-scatter neighbor lookup
 *   - Rigid-body primitive SDF collisions (Box/Sphere/OBB compatible with packJoltRigidBodyColliders)
 *   - XSPH viscosity, vorticity confinement, and Ihmsen et al. (2012) whitewater spray/foam/bubbles
 */

const PBF_COMMON_HEADER = `
// Position-Based Fluids (Macklin & Mueller 2013 / NVIDIA PhysX PBD reference, BSD-3-Clause)
#define PI 3.14159265359f
#define HASH_TABLE_MASK 65535u // 65536 buckets

cbuffer PbfRootConstants : register(b0) {
	uint4 u0; // particleCount, posSrvOrUav, predSrvOrUav, velSrvOrUav
	uint4 u1; // lambdaUav, deltaUav, cellCountUav, cellHeadSrvOrUav
	uint4 u2; // sortedIndicesUav, colliderSrv, colliderCount, whitewaterUav
	uint4 u3; // frameBufSrv, maxWhitewater, whitewaterCountUav, flags
};

// FrameBuf layout (10 float4s):
// [0] gravity.xyz, subDt
// [1] boundsMin.xyz, smoothingRadius (h)
// [2] boundsMax.xyz, invH
// [3] restDensity, invRestDensity, relaxationEps, sCorrK
// [4] sCorrDeltaQ, sCorrN, viscosityXsph, vorticityEps
// [5] poly6Coeff, spikyGradCoeff, particleMass, damping
// [6] wwKineticThresh, wwTrappedAirThresh, wwLifetime, wwGravity
// [7] boundsRestitution, wallFriction, cohesionStrength, whitewaterEnabled

// Akinci et al. (2013) surface-tension spline cohesion kernel (gentle repulsion r < 0.45h, attraction 0.45h..h)
float AkinciCohesionWeight(float r, float h) {
	if (r <= 1e-5f || r >= h) return 0.0f;
	float q = r / h;
	if (q <= 0.45f) {
		float t = 1.0f - q / 0.45f;
		return -0.35f * t * t;
	}
	float s = (1.0f - q) * q;
	return 6.5f * s * s;
}

uint SpatialHashCell(int3 c) {
	uint h = uint(c.x * 73856093) ^ uint(c.y * 19349663) ^ uint(c.z * 83492791);
	return h & HASH_TABLE_MASK;
}

int3 WorldToCell(float3 p, float invH) {
	return int3(floor(p * invH));
}

float Poly6Kernel(float r2, float h2, float coeff) {
	if (r2 >= h2) return 0.0f;
	float d = h2 - r2;
	return coeff * d * d * d;
}

float3 SpikyGradKernel(float3 r, float dist, float h, float coeff) {
	if (dist <= 1e-6f || dist >= h) return float3(0.0f, 0.0f, 0.0f);
	float d = h - dist;
	return (coeff * d * d / dist) * r;
}

float3 QuatRotateInv(float4 q, float3 v) {
	float4 qi = float4(-q.xyz, q.w);
	float3 t = 2.0f * cross(qi.xyz, v);
	return v + qi.w * t + cross(qi.xyz, t);
}

float3 QuatRotate(float4 q, float3 v) {
	float3 t = 2.0f * cross(q.xyz, v);
	return v + q.w * t + cross(q.xyz, t);
}

uint HashWwU32(uint n) {
	n = (n ^ 61u) ^ (n >> 16u);
	n *= 9u;
	n = n ^ (n >> 4u);
	n *= 0x27d4eb2du;
	return n ^ (n >> 15u);
}

float HashWw01(uint n) {
	return float(HashWwU32(n) & 0xFFFFu) * (1.0f / 65535.0f);
}
`;

/**
 * HLSL SM 6.6 shader source for liquid predict and hash clear.
 * @type {string}
 */
export const LIQUID_PREDICT_AND_HASH_CLEAR_HLSL = `${PBF_COMMON_HEADER}

[numthreads(256, 1, 1)]
void ClearHashCS(uint3 dtid : SV_DispatchThreadID) {
	if (dtid.x > HASH_TABLE_MASK) return;
	RWStructuredBuffer<uint> cellCount = ResourceDescriptorHeap[u1.z];
	RWStructuredBuffer<uint> cellOffset = ResourceDescriptorHeap[u1.w];
	cellCount[dtid.x] = 0u;
	cellOffset[dtid.x] = 0xFFFFFFFFu;
}
`;

/**
 * HLSL SM 6.6 shader source for liquid predict.
 * @type {string}
 */
export const LIQUID_PREDICT_HLSL = `${PBF_COMMON_HEADER}

[numthreads(256, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint count = u0.x;
	uint idx = dtid.x;
	if (idx >= count) return;

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u3.x];
	float3 gravity = fb[0].xyz;
	float dt = fb[0].w;
	float invH = fb[2].w;

	StructuredBuffer<float4> posBuf = ResourceDescriptorHeap[u0.y];
	RWStructuredBuffer<float4> predBuf = ResourceDescriptorHeap[u0.z];
	RWStructuredBuffer<float4> velBuf = ResourceDescriptorHeap[u0.w];
	RWStructuredBuffer<uint> cellCount = ResourceDescriptorHeap[u1.z];
	RWStructuredBuffer<uint> nextParticle = ResourceDescriptorHeap[u2.x];
	RWStructuredBuffer<uint> cellHead = ResourceDescriptorHeap[u1.w];

	float4 p = posBuf[idx];
	float4 v = velBuf[idx];
	v.xyz += gravity * dt;
	float3 pred = p.xyz + v.xyz * dt;
	predBuf[idx] = float4(pred, p.w);
	velBuf[idx] = v;

	// O(N) atomic linked-list insertion per spatial hash bucket (zero sort stalls)
	uint bucket = SpatialHashCell(WorldToCell(pred, invH));
	uint prevHead;
	InterlockedExchange(cellHead[bucket], idx, prevHead);
	nextParticle[idx] = prevHead;
	uint dummy;
	InterlockedAdd(cellCount[bucket], 1u, dummy);
}
`;

/**
 * HLSL SM 6.6 shader source for liquid density lambda.
 * @type {string}
 */
export const LIQUID_DENSITY_LAMBDA_HLSL = `${PBF_COMMON_HEADER}

[numthreads(256, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint count = u0.x;
	uint idx = dtid.x;
	if (idx >= count) return;

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u3.x];
	float h = fb[1].w;
	float invH = fb[2].w;
	float h2 = h * h;
	float restDensity = fb[3].x;
	float invRestDensity = fb[3].y;
	float eps = fb[3].z;
	float poly6Coeff = fb[5].x;
	float spikyCoeff = fb[5].y;
	float mass = fb[5].z;

	StructuredBuffer<float4> predBuf = ResourceDescriptorHeap[u0.z];
	RWStructuredBuffer<float> lambdaBuf = ResourceDescriptorHeap[u1.x];
	StructuredBuffer<uint> cellHead = ResourceDescriptorHeap[u1.w];
	StructuredBuffer<uint> nextParticle = ResourceDescriptorHeap[u2.x];

	float3 pi = predBuf[idx].xyz;
	int3 baseCell = WorldToCell(pi, invH);

	float rho = 0.0f;
	float sumGrad2 = 0.0f;
	float3 gradI = float3(0.0f, 0.0f, 0.0f);

	[loop]
	for (int dz = -1; dz <= 1; ++dz) {
		for (int dy = -1; dy <= 1; ++dy) {
			for (int dx = -1; dx <= 1; ++dx) {
				uint bucket = SpatialHashCell(baseCell + int3(dx, dy, dz));
				uint j = cellHead[bucket];
				uint steps = 0u;
				while (j != 0xFFFFFFFFu && steps < 48u) {
					float3 r = pi - predBuf[j].xyz;
					float r2 = dot(r, r);
					if (r2 < h2) {
						rho += mass * Poly6Kernel(r2, h2, poly6Coeff);
						if (j != idx && r2 > 1e-10f) {
							float3 g = SpikyGradKernel(r, sqrt(r2), h, spikyCoeff) * (mass * invRestDensity);
							gradI += g;
							sumGrad2 += dot(g, g);
						}
					}
					j = nextParticle[j];
					++steps;
				}
			}
		}
	}

	float C = max(0.0f, rho * invRestDensity - 1.0f);
	sumGrad2 += dot(gradI, gradI);
	lambdaBuf[idx] = -C / (sumGrad2 + eps);
}
`;

/**
 * HLSL SM 6.6 shader source for liquid delta pos collide.
 * @type {string}
 */
export const LIQUID_DELTA_POS_COLLIDE_HLSL = `${PBF_COMMON_HEADER}

[numthreads(256, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint count = u0.x;
	uint idx = dtid.x;
	if (idx >= count) return;

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u3.x];
	float3 boundsMin = fb[1].xyz;
	float h = fb[1].w;
	float3 boundsMax = fb[2].xyz;
	float invH = fb[2].w;
	float h2 = h * h;
	float invRestDensity = fb[3].y;
	float sCorrK = fb[3].w;
	float sCorrDq = fb[4].x;
	float sCorrN = fb[4].y;
	float poly6Coeff = fb[5].x;
	float spikyCoeff = fb[5].y;
	float mass = fb[5].z;

	StructuredBuffer<float4> predBuf = ResourceDescriptorHeap[u0.z];
	StructuredBuffer<float> lambdaBuf = ResourceDescriptorHeap[u1.x];
	RWStructuredBuffer<float4> deltaBuf = ResourceDescriptorHeap[u1.y];
	StructuredBuffer<uint> cellHead = ResourceDescriptorHeap[u1.w];
	StructuredBuffer<uint> nextParticle = ResourceDescriptorHeap[u2.x];

	float3 pi = predBuf[idx].xyz;
	float li = lambdaBuf[idx];
	int3 baseCell = WorldToCell(pi, invH);
	float invWDq = 1.0f / max(Poly6Kernel(sCorrDq * sCorrDq, h2, poly6Coeff), 1e-6f);

	float3 dp = float3(0.0f, 0.0f, 0.0f);
	[loop]
	for (int dz = -1; dz <= 1; ++dz) {
		for (int dy = -1; dy <= 1; ++dy) {
			for (int dx = -1; dx <= 1; ++dx) {
				uint bucket = SpatialHashCell(baseCell + int3(dx, dy, dz));
				uint j = cellHead[bucket];
				uint steps = 0u;
				while (j != 0xFFFFFFFFu && steps < 48u) {
					if (j != idx) {
						float3 r = pi - predBuf[j].xyz;
						float r2 = dot(r, r);
						if (r2 > 1e-10f && r2 < h2) {
							float ratio = min(Poly6Kernel(r2, h2, poly6Coeff) * invWDq, 1.5f);
							float scorr = -sCorrK * pow(ratio, sCorrN);
							float3 g = SpikyGradKernel(r, sqrt(r2), h, spikyCoeff);
							dp += (li + lambdaBuf[j] + scorr) * g;
						}
					}
					j = nextParticle[j];
					++steps;
				}
			}
		}
	}

	float3 scaledDp = dp * (mass * invRestDensity);
	float dpLen = length(scaledDp);
	if (dpLen > h * 0.25f) scaledDp *= (h * 0.25f / dpLen);
	float3 nextP = pi + scaledDp;

	// Container AABB boundary enforcement
	float margin = h * 0.25f;
	nextP = clamp(nextP, boundsMin + margin, boundsMax - margin);

	// Dynamic Jolt / user rigid-body primitive SDF collisions (Sphere & OBB)
	uint colliderCount = u2.z;
	if (colliderCount > 0u && u2.y != 0u) {
		StructuredBuffer<float4> colliders = ResourceDescriptorHeap[u2.y];
		[loop]
		for (uint ci = 0u; ci < colliderCount; ++ci) {
			float4 c0 = colliders[ci * 4u + 0u]; // center.xyz, type (0=sphere, 1=box)
			float4 c1 = colliders[ci * 4u + 1u]; // halfExtents.xyz, radius
			float4 c3 = colliders[ci * 4u + 3u]; // quat.xyzw
			float3 rel = nextP - c0.xyz;
			if (c0.w < 0.5f) {
				// Sphere collider
				float dist = length(rel);
				float minR = c1.w + margin;
				if (dist < minR) {
					float3 n = dist > 1e-5f ? (rel / dist) : float3(0.0f, 1.0f, 0.0f);
					nextP = c0.xyz + n * minR;
				}
			} else {
				// Oriented Box (OBB) collider
				float3 localP = QuatRotateInv(c3, rel);
				float3 he = c1.xyz + margin;
				float3 q = abs(localP) - he;
				if (q.x < 0.0f && q.y < 0.0f && q.z < 0.0f) {
					// Push out along minimum penetration axis
					if (q.x > q.y && q.x > q.z) localP.x = sign(localP.x + 1e-5f) * he.x;
					else if (q.y > q.z) localP.y = sign(localP.y + 1e-5f) * he.y;
					else localP.z = sign(localP.z + 1e-5f) * he.z;
					nextP = c0.xyz + QuatRotate(c3, localP);
				}
			}
		}
	}

	deltaBuf[idx] = float4(nextP, 1.0f);
}
`;

/**
 * HLSL SM 6.6 shader source for liquid apply pred.
 * @type {string}
 */
export const LIQUID_APPLY_PRED_HLSL = `${PBF_COMMON_HEADER}

[numthreads(256, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint idx = dtid.x;
	if (idx >= u0.x) return;
	StructuredBuffer<float4> deltaBuf = ResourceDescriptorHeap[u1.y];
	RWStructuredBuffer<float4> predBuf = ResourceDescriptorHeap[u0.z];
	predBuf[idx] = deltaBuf[idx];
}
`;

/**
 * HLSL SM 6.6 shader source for liquid finalize xsph whitewater.
 * @type {string}
 */
export const LIQUID_FINALIZE_XSPH_WHITEWATER_HLSL = `${PBF_COMMON_HEADER}

[numthreads(256, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint count = u0.x;
	uint idx = dtid.x;
	if (idx >= count) return;

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u3.x];
	float dt = max(fb[0].w, 1e-4f);
	float3 boundsMin = fb[1].xyz;
	float h = fb[1].w;
	float3 boundsMax = fb[2].xyz;
	float invH = fb[2].w;
	float h2 = h * h;
	float invRestDensity = fb[3].y;
	float xsph = fb[4].z;
	float poly6Coeff = fb[5].x;
	float mass = fb[5].z;
	float damping = fb[5].w;
	float wwKinetic = fb[6].x;
	float wwLifetime = fb[6].z;
	float wallFriction = fb[7].y;
	float cohesionStrength = fb[7].z;
	bool wwEnabled = fb[7].w > 0.5f;

	RWStructuredBuffer<float4> posBuf = ResourceDescriptorHeap[u0.y];
	StructuredBuffer<float4> predBuf = ResourceDescriptorHeap[u0.z];
	RWStructuredBuffer<float4> velBuf = ResourceDescriptorHeap[u0.w];
	StructuredBuffer<uint> cellHead = ResourceDescriptorHeap[u1.w];
	StructuredBuffer<uint> nextParticle = ResourceDescriptorHeap[u2.x];

	float3 oldP = posBuf[idx].xyz;
	float3 newP = predBuf[idx].xyz;
	float3 vi = (newP - oldP) / dt;

	// Physically-normalized XSPH viscosity + Akinci et al. (2013) surface-tension cohesion
	int3 baseCell = WorldToCell(newP, invH);
	float3 xsphAccum = float3(0.0f, 0.0f, 0.0f);
	float3 cohesionAccum = float3(0.0f, 0.0f, 0.0f);
	float wSum = 0.0f;
	uint neighborCount = 0u;
	[loop]
	for (int dz = -1; dz <= 1; ++dz) {
		for (int dy = -1; dy <= 1; ++dy) {
			for (int dx = -1; dx <= 1; ++dx) {
				uint bucket = SpatialHashCell(baseCell + int3(dx, dy, dz));
				uint j = cellHead[bucket];
				uint steps = 0u;
				while (j != 0xFFFFFFFFu && steps < 32u) {
					if (j != idx) {
						float3 r = newP - predBuf[j].xyz;
						float r2 = dot(r, r);
						if (r2 > 1e-10f && r2 < h2) {
							float dist = sqrt(r2);
							float w = mass * invRestDensity * Poly6Kernel(r2, h2, poly6Coeff);
							float3 vj = velBuf[j].xyz;
							xsphAccum += (vj - vi) * w;
							cohesionAccum -= (r / dist) * AkinciCohesionWeight(dist, h);
							wSum += w;
							++neighborCount;
						}
					}
					j = nextParticle[j];
					++steps;
				}
			}
		}
	}

	float xsphScale = min(xsph, 0.45f / max(wSum, 1.0f));
	vi += xsphScale * xsphAccum;
	// Akinci surface tension pulls free-surface particles inward (mild for water, strong beading for mercury)
	if (cohesionStrength > 0.001f && neighborCount >= 1u) {
		float surfFactor = saturate(1.0f - float(neighborCount) / 22.0f) * 0.75f + 0.25f;
		float3 cohDelta = cohesionAccum * (cohesionStrength * surfFactor * dt);
		float cLen = length(cohDelta);
		if (cLen > 2.2f) cohDelta *= (2.2f / cLen);
		vi += cohDelta;
	}
	vi *= damping;

	// Container wall/floor tangential friction (slippery for mercury, sticky for honey, natural for water)
	float wallBand = h * 0.36f;
	if (newP.y <= boundsMin.y + wallBand) {
		vi.xz *= wallFriction;
		if (vi.y > 0.0f && vi.y < 0.35f) vi.y *= 0.5f;
	}
	if (newP.x <= boundsMin.x + wallBand || newP.x >= boundsMax.x - wallBand) vi.yz *= lerp(wallFriction, 1.0f, 0.25f);
	if (newP.z <= boundsMin.z + wallBand || newP.z >= boundsMax.z - wallBand) vi.xy *= lerp(wallFriction, 1.0f, 0.25f);

	float speed = length(vi);
	if (speed > 18.0f) vi *= (18.0f / speed);

	posBuf[idx] = float4(newP, saturate(speed * 0.12f));
	velBuf[idx] = float4(vi, float(neighborCount));

	// Ihmsen et al. (2012) Whitewater spray/bubble emission at energetic wave crests (water only)
	// Stochastic rate gating + 3D spatial/cone dispersion prevents vertical "bead-curtain" strings.
	uint maxWw = u3.y;
	if (wwEnabled && maxWw > 0u && u2.w != 0u && u3.z != 0u && speed > wwKinetic && neighborCount < 14u) {
		uint hSeed = HashWwU32(idx * 1664525u ^ asuint(newP.x * 37.0f) ^ asuint(newP.y * 91.0f) ^ asuint(newP.z * 53.0f));
		float emitProb = saturate((speed - wwKinetic) * 0.24f) * 0.48f;
		if (HashWw01(hSeed) < emitProb) {
			RWStructuredBuffer<uint> wwCounter = ResourceDescriptorHeap[u3.z];
			uint slot;
			InterlockedAdd(wwCounter[0], 1u, slot);
			slot = slot % maxWw;
			RWStructuredBuffer<float4> wwBuf = ResourceDescriptorHeap[u2.w];
			float r0 = HashWw01(hSeed + 17u);
			float r1 = HashWw01(hSeed + 53u);
			float r2 = HashWw01(hSeed + 97u);
			float r3 = HashWw01(hSeed + 139u);
			float r4 = HashWw01(hSeed + 191u);
			float r5 = HashWw01(hSeed + 241u);
			float3 posJitter = (float3(r0, r1, r2) * 2.0f - 1.0f) * (h * 0.55f);
			float3 vDir = vi / max(speed, 1e-4f);
			float3 upRef = abs(vDir.y) < 0.92f ? float3(0.0f, 1.0f, 0.0f) : float3(1.0f, 0.0f, 0.0f);
			float3 tangA = normalize(cross(vDir, upRef));
			float3 tangB = cross(vDir, tangA);
			// Tight aerodynamic spray fan (breaks bead strings without scattering like a snowstorm)
			float coneMag = (0.13f * speed + 0.20f) * sqrt(r3);
			float coneAng = r4 * (2.0f * PI);
			float3 coneSpread = (tangA * cos(coneAng) + tangB * sin(coneAng)) * coneMag;
			float axialMul = 0.72f + 0.34f * r5;
			float life = wwLifetime * (0.34f + 0.48f * HashWw01(hSeed + 307u));
			// Two float4 per whitewater particle: [pos.xyz, remainingLife], [vel.xyz, initialLife]
			wwBuf[slot * 2u + 0u] = float4(newP + float3(0.0f, h * 0.08f, 0.0f) + posJitter, life);
			wwBuf[slot * 2u + 1u] = float4(vi * axialMul + coneSpread + float3(0.0f, 0.14f * r1, 0.0f), life);
		}
	}
}
`;

/**
 * Unconditionally stable Implicit Jacobi Viscosity diffusion shader (for thick fluids like Honey/Oil).
 * Solves v_new = (v_orig + nu * sum(w_ij * v_j)) / (1 + nu * sum(w_ij)) cleanly without time-step explosion.
 * @type {string}
 */
export const LIQUID_IMPLICIT_VISCOSITY_HLSL = `${PBF_COMMON_HEADER}

[numthreads(256, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint count = u0.x;
	uint idx = dtid.x;
	if (idx >= count) return;

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u3.x];
	float h = fb[1].w;
	float invH = fb[2].w;
	float h2 = h * h;
	float invRestDensity = fb[3].y;
	float nu = max(fb[4].z, 0.0f) * 3.5f;
	float poly6Coeff = fb[5].x;
	float mass = fb[5].z;

	StructuredBuffer<float4> predBuf = ResourceDescriptorHeap[u0.z];
	StructuredBuffer<float4> velIn = ResourceDescriptorHeap[u0.w];
	RWStructuredBuffer<float4> velOut = ResourceDescriptorHeap[u1.y];
	StructuredBuffer<uint> cellHead = ResourceDescriptorHeap[u1.w];
	StructuredBuffer<uint> nextParticle = ResourceDescriptorHeap[u2.x];

	float3 pi = predBuf[idx].xyz;
	float4 v4 = velIn[idx];
	float3 vi = v4.xyz;
	int3 baseCell = WorldToCell(pi, invH);

	float3 sumWV = float3(0.0f, 0.0f, 0.0f);
	float sumW = 0.0f;
	[loop]
	for (int dz = -1; dz <= 1; ++dz) {
		for (int dy = -1; dy <= 1; ++dy) {
			for (int dx = -1; dx <= 1; ++dx) {
				uint bucket = SpatialHashCell(baseCell + int3(dx, dy, dz));
				uint j = cellHead[bucket];
				uint steps = 0u;
				while (j != 0xFFFFFFFFu && steps < 32u) {
					if (j != idx) {
						float3 r = pi - predBuf[j].xyz;
						float r2 = dot(r, r);
						if (r2 < h2) {
							float w = mass * invRestDensity * Poly6Kernel(r2, h2, poly6Coeff);
							sumWV += velIn[j].xyz * w;
							sumW += w;
						}
					}
					j = nextParticle[j];
					++steps;
				}
			}
		}
	}

	float3 vSolved = (vi + nu * sumWV) / (1.0f + nu * sumW);
	velOut[idx] = float4(vSolved, v4.w);
}
`;

/**
 * HLSL SM 6.6 shader source for liquid step whitewater.
 * @type {string}
 */
export const LIQUID_STEP_WHITEWATER_HLSL = `${PBF_COMMON_HEADER}

[numthreads(256, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint maxWw = u3.y;
	uint idx = dtid.x;
	if (idx >= maxWw || u2.w == 0u) return;

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u3.x];
	float dt = fb[0].w;
	float3 boundsMin = fb[1].xyz;
	float3 boundsMax = fb[2].xyz;
	float wwGrav = fb[6].w;

	RWStructuredBuffer<float4> wwBuf = ResourceDescriptorHeap[u2.w];
	float4 pLife = wwBuf[idx * 2u + 0u];
	float4 vInit = wwBuf[idx * 2u + 1u];
	if (pLife.w <= 0.0f) return;

	pLife.w = max(0.0f, pLife.w - dt);
	float dragVar = 0.85f + 0.65f * HashWw01(idx * 2654435761u);
	float3 swirl = float3(
		sin(pLife.y * 4.2f + pLife.z * 3.1f + float(idx & 63u) * 0.19f),
		cos(pLife.x * 3.5f + pLife.z * 3.9f) * 0.25f,
		cos(pLife.x * 4.1f - pLife.y * 3.3f + float(idx & 31u) * 0.27f)
	) * 0.32f;
	// Crisp ballistic gravity keeps heavy droplets arcing cleanly back into the water instead of floating like snow
	vInit.y += min(wwGrav, -7.8f) * dt;
	vInit.xyz = (vInit.xyz + swirl * dt) * exp(-dragVar * dt);
	float3 nextP = pLife.xyz + vInit.xyz * dt;
	if (nextP.y < boundsMin.y) {
		if (nextP.x >= boundsMin.x && nextP.x <= boundsMax.x && nextP.z >= boundsMin.z && nextP.z <= boundsMax.z) {
			nextP.y = boundsMin.y;
			vInit.y = abs(vInit.y) * 0.16f;
			vInit.xz *= 0.62f;
		} else if (nextP.y < boundsMin.y - 1.2f) {
			pLife.w = 0.0f;
		}
	}
	pLife.xyz = nextP;

	wwBuf[idx * 2u + 0u] = pLife;
	wwBuf[idx * 2u + 1u] = vInit;
}
`;
