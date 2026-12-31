/**
 * HLSL SM 6.6 Bindless Simulate Compute Shader for `GpuParticleSolver`.
 */
import { PARTICLE_SOLVER_COMMON } from './GpuParticleCommonShaders.mjs';

/**
 * Builds the fused `SimulateCS` HLSL source with Jolt moving-body momentum transfer,
 * opt-in hardware `Inline RayQuery` 3D collision, GPU EventBus publishing, aux attributes,
 * and optional compile-time `customSimulateHlsl` hook.
 * @param {string} [customSimulateHlsl=''] - Optional HLSL snippet modifying `pos`, `vel`, `p`.
 * @returns {string} Complete HLSL shader source.
 */
export function buildParticleSimulateHlsl( customSimulateHlsl = '' ) {

	return `${PARTICLE_SOLVER_COMMON}

[numthreads(64, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint tid = dtid.x;
	RWStructuredBuffer<uint> counter = ResourceDescriptorHeap[u1.y];
	uint aliveCur = counter[1];
	if (tid >= aliveCur) return;

	StructuredBuffer<uint> aliveListIn = ResourceDescriptorHeap[u0.w];
	uint pIdx = aliveListIn[tid];

	RWStructuredBuffer<GpuParticle> particles = ResourceDescriptorHeap[u0.y];
	GpuParticle p = particles[pIdx];

	GpuParticleAux aux;
	aux.prevPosDrag = float4(p.posAge.xyz, 1.0f);
	aux.meta = float4(p.geomParams.w, 0.0f, 0.0f, 0.0f);
	bool hasAux = (u10.w != 0u && u8.x != 0u);
	if (hasAux) {
		RWStructuredBuffer<GpuParticleAux> auxBuf = ResourceDescriptorHeap[u8.x];
		aux = auxBuf[pIdx];
	}

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	float dt = clamp(fb[12].x, 0.0001f, 0.05f);
	float elapsed = fb[12].y;
	uint fFlags = u2.z;

	p.posAge.w += dt;
	if (p.velLife.w <= 0.0f || p.posAge.w >= p.velLife.w) {
		if ((fFlags & (1u << 15u)) != 0u) {
			float3 dir = length(p.velLife.xyz) > 1e-4f ? normalize(p.velLife.xyz) : float3(0.0f, 1.0f, 0.0f);
			PublishParticleEvent(p.posAge.xyz, 2u, p.velLife.xyz, p.geomParams.x, dir);
		}
		p.velLife.w = 0.0f;
		particles[pIdx] = p;
		uint deadSlot;
		InterlockedAdd(counter[0], 1u, deadSlot);
		if (deadSlot < u1.w) {
			RWStructuredBuffer<uint> deadList = ResourceDescriptorHeap[u0.z];
			deadList[deadSlot] = pIdx;
		}
		return;
	}

	float3 pos = p.posAge.xyz;
	float3 vel = p.velLife.xyz;
	float3 prevPos = pos;

	// 1. Analytic Forces
	if ((fFlags & (1u << 0u)) != 0u) {
		vel += fb[20].xyz * dt;
	}
	if ((fFlags & (1u << 2u)) != 0u) {
		float3 wind = fb[21].xyz;
		vel += (wind - vel) * saturate(0.85f * dt);
	}
	if ((fFlags & (1u << 3u)) != 0u) {
		float freq = max(fb[22].x, 0.05f);
		float scroll = fb[22].y;
		float3 curl = CurlNoise3D(pos * freq + float3(0.0f, -elapsed * scroll, elapsed * scroll * 0.35f));
		vel += curl * (fb[21].w * dt);
	}
	if ((fFlags & (1u << 4u)) != 0u) {
		float3 center = fb[24].xyz;
		float3 axis = length(fb[23].xyz) > 1e-5f ? normalize(fb[23].xyz) : float3(0.0f, 1.0f, 0.0f);
		float3 rel = pos - center;
		float3 tang = cross(axis, rel);
		float dist = max(length(rel), 0.25f);
		vel += (tang / (dist * dist + 0.5f)) * (fb[22].z * dt);
	}
	if ((fFlags & (1u << 5u)) != 0u) {
		float3 toAttr = fb[24].xyz - pos;
		float d2 = dot(toAttr, toAttr) + 0.25f;
		vel += normalize(toAttr + float3(1e-5f, 0.0f, 0.0f)) * ((fb[22].w / d2) * dt);
	}

	// 2. External 3D Velocity Fields
	if ((fFlags & (1u << 6u)) != 0u && u5.z != 0u && u5.y != 0u) {
		float4 gDens, gVel;
		if (SampleSparseGasFields(pos, fb, u5.z, u5.x, u5.y, gDens, gVel)) {
			float couple = saturate(fb[30].w * dt);
			vel = lerp(vel, gVel.xyz, couple);
			if ((fFlags & (1u << 12u)) != 0u) {
				p.colorTint.a = max(p.colorTint.a * (1.0f - 0.15f * dt), saturate(0.45f + gDens.x * 1.15f));
			}
		}
	}
	if ((fFlags & (1u << 7u)) != 0u && u4.w != 0u) {
		float3 bMin = fb[31].xyz;
		float3 bMax = fb[32].xyz;
		float3 uvw = (pos - bMin) / max(bMax - bMin, float3(1e-4f, 1e-4f, 1e-4f));
		if (all(uvw >= 0.0f) && all(uvw <= 1.0f)) {
			Texture3D<float4> v3d = ResourceDescriptorHeap[u4.w];
			float3 fVel = v3d.SampleLevel(g_LinearClamp, uvw, 0.0f).xyz;
			vel = lerp(vel, fVel, saturate(fb[31].w * dt));
		}
	}

	if ((fFlags & (1u << 1u)) != 0u) {
		vel *= exp(-max(fb[20].w * aux.prevPosDrag.w, 0.0f) * dt);
	}

	${customSimulateHlsl}

	float3 nextPos = pos + vel * dt;
	bool collided = false;
	float3 hitNormal = float3(0.0f, 1.0f, 0.0f);
	float impactSpeed = 0.0f;
	float restitution = clamp(fb[24].w, 0.0f, 1.0f);
	float friction = clamp(fb[25].x, 0.0f, 1.0f);

	// 3. Analytic Ground Plane Collision
	if ((fFlags & (1u << 10u)) != 0u) {
		float groundY = fb[23].w;
		float r = p.geomParams.x * 0.5f;
		if (nextPos.y < groundY + r) {
			nextPos.y = groundY + r;
			if (vel.y < 0.0f) {
				impactSpeed = max(impactSpeed, -vel.y);
				vel.y = -vel.y * restitution;
				vel.xz *= (1.0f - friction * 0.5f);
			}
			hitNormal = float3(0.0f, 1.0f, 0.0f);
			collided = true;
		}
	}

	// 4. Jolt Rigid-Body SDF Collisions WITH Moving-Body Momentum Transfer (c2.xyz = bodyVel, c2.w = bodyRest)
	if ((fFlags & (1u << 9u)) != 0u && u3.w > 0u && u3.z != 0u) {
		StructuredBuffer<float4> colliders = ResourceDescriptorHeap[u3.z];
		float pr = max(p.geomParams.x * 0.5f, 0.015f);
		[loop]
		for (uint ci = 0u; ci < u3.w; ++ci) {
			float4 c0 = colliders[ci * 4u + 0u]; // center.xyz, type (0=sphere, 1=box)
			float4 c1 = colliders[ci * 4u + 1u]; // halfExtents.xyz, radius
			float4 c2 = colliders[ci * 4u + 2u]; // linearVelocity.xyz, bodyRestitution
			float4 c3 = colliders[ci * 4u + 3u]; // quat.xyzw
			float3 bodyVel = c2.xyz;
			float effRest = clamp(max(restitution, c2.w), 0.0f, 1.0f);
			float3 rel = nextPos - c0.xyz;
			if (c0.w < 0.5f) {
				float dist = length(rel);
				float minR = c1.w + pr;
				if (dist < minR) {
					float3 n = dist > 1e-5f ? (rel / dist) : float3(0.0f, 1.0f, 0.0f);
					nextPos = c0.xyz + n * minR;
					float3 relV = vel - bodyVel;
					float vn = dot(relV, n);
					if (vn < 0.0f) {
						impactSpeed = max(impactSpeed, -vn);
						float3 vt = relV - n * vn;
						vel = bodyVel + vt * (1.0f - friction * 0.45f) - n * (vn * effRest);
					}
					hitNormal = n;
					collided = true;
				}
			} else {
				float3 localP = QuatRotateInvP(c3, rel);
				float3 he = c1.xyz + pr;
				float3 q = abs(localP) - he;
				if (q.x < 0.0f && q.y < 0.0f && q.z < 0.0f) {
					float3 localN = float3(0.0f, 1.0f, 0.0f);
					if (q.x > q.y && q.x > q.z) {
						float s = (localP.x >= 0.0f) ? 1.0f : -1.0f;
						localP.x = s * he.x;
						localN = float3(s, 0.0f, 0.0f);
					} else if (q.y > q.z) {
						float s = (localP.y >= 0.0f) ? 1.0f : -1.0f;
						localP.y = s * he.y;
						localN = float3(0.0f, s, 0.0f);
					} else {
						float s = (localP.z >= 0.0f) ? 1.0f : -1.0f;
						localP.z = s * he.z;
						localN = float3(0.0f, 0.0f, s);
					}
					nextPos = c0.xyz + QuatRotateP(c3, localP);
					float3 worldN = normalize(QuatRotateP(c3, localN));
					float3 relV = vel - bodyVel;
					float vn = dot(relV, worldN);
					if (vn < 0.0f) {
						impactSpeed = max(impactSpeed, -vn);
						float3 vt = relV - worldN * vn;
						vel = bodyVel + vt * (1.0f - friction * 0.45f) - worldN * (vn * effRest);
					}
					hitNormal = worldN;
					collided = true;
				}
			}
		}
	}

	// 5. Opt-in Hardware DXR Inline RayQuery 360-degree 3D Triangle Collision (zero depth artifacts!)
	if ((fFlags & (1u << 13u)) != 0u && u8.y != 0u) {
		float3 delta = nextPos - pos;
		float moveLen = length(delta);
		if (moveLen > 1e-4f) {
			RaytracingAccelerationStructure tlas = ResourceDescriptorHeap[u8.y];
			float3 rDir = delta / moveLen;
			float pr = max(p.geomParams.x * 0.35f, 0.02f);
			RayDesc ray;
			ray.Origin = pos;
			ray.Direction = rDir;
			ray.TMin = 0.001f;
			ray.TMax = moveLen + pr;

			RayQuery<RAY_FLAG_FORCE_OPAQUE> rq;
			rq.TraceRayInline(tlas, RAY_FLAG_FORCE_OPAQUE, 0xFFu, ray);
			rq.Proceed();
			if (rq.CommittedStatus() == COMMITTED_TRIANGLE_HIT) {
				float hitT = rq.CommittedRayT();
				float3 hitP = pos + rDir * hitT;
				// Reconstruct analytic triangle plane normal via 2 micro-offset probe rays
				float3 tAxis, bAxis;
				BuildOrthoBasis(rDir, tAxis, bAxis);
				float eps = 0.018f;
				float3 surfN = -rDir;

				RayDesc rA = ray;
				rA.Origin = pos + tAxis * eps;
				rA.TMax = hitT + 0.15f;
				RayQuery<RAY_FLAG_FORCE_OPAQUE> rqA;
				rqA.TraceRayInline(tlas, RAY_FLAG_FORCE_OPAQUE, 0xFFu, rA);
				rqA.Proceed();

				RayDesc rB = ray;
				rB.Origin = pos + bAxis * eps;
				rB.TMax = hitT + 0.15f;
				RayQuery<RAY_FLAG_FORCE_OPAQUE> rqB;
				rqB.TraceRayInline(tlas, RAY_FLAG_FORCE_OPAQUE, 0xFFu, rB);
				rqB.Proceed();

				if (rqA.CommittedStatus() == COMMITTED_TRIANGLE_HIT && rqB.CommittedStatus() == COMMITTED_TRIANGLE_HIT) {
					float3 pA = rA.Origin + rDir * rqA.CommittedRayT();
					float3 pB = rB.Origin + rDir * rqB.CommittedRayT();
					float3 cr = cross(pA - hitP, pB - hitP);
					float cLen = length(cr);
					if (cLen > 1e-6f) {
						surfN = cr / cLen;
						if (dot(surfN, rDir) > 0.0f) surfN = -surfN;
					}
				}
				float vn = dot(vel, surfN);
				if (vn < 0.0f) {
					impactSpeed = max(impactSpeed, -vn);
					nextPos = hitP + surfN * (pr + 0.008f);
					float3 vt = vel - surfN * vn;
					vel = vt * (1.0f - friction * 0.45f) - surfN * (vn * restitution);
					hitNormal = surfN;
					collided = true;
				}
			}
		}
	}

	// 6. Screen-Space Reversed-Z Depth Buffer Collision (fallback/complement when RayQuery is off)
	if (!collided && (fFlags & (1u << 8u)) != 0u && u3.x != 0u) {
		float4x4 vp = transpose(float4x4(fb[0], fb[1], fb[2], fb[3]));
		float4 clip = mul(vp, float4(nextPos, 1.0f));
		if (clip.w > 0.05f) {
			float3 ndc = clip.xyz / clip.w;
			float2 uv = float2(ndc.x * 0.5f + 0.5f, 0.5f - ndc.y * 0.5f);
			if (all(uv > 0.005f) && all(uv < 0.995f)) {
				int w = max(1, int(fb[12].z));
				int h = max(1, int(fb[12].w));
				int2 px = clamp(int2(uv * float2(w, h)), int2(1, 1), int2(w - 2, h - 2));
				Texture2D<float> depthTex = ResourceDescriptorHeap[u3.x];
				float sDepth = depthTex.Load(int3(px, 0));
				bool reversedZ = (u7.y & 1u) != 0u;
				bool hasSurf = reversedZ ? (sDepth > 1e-6f) : (sDepth < 0.999999f);
				if (hasSurf) {
					float4x4 invVp = transpose(float4x4(fb[4], fb[5], fb[6], fb[7]));
					float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
					float3 surfW = ReconstructWorldPosFromDepth(uv, sDepth, invVp);
					float surfVz = -mul(viewMat, float4(surfW, 1.0f)).z;
					float partVz = -mul(viewMat, float4(nextPos, 1.0f)).z;
					float depthPen = partVz - surfVz;
					float thickness = max(fb[25].y, 0.25f);
					if (depthPen > 0.0f && depthPen < thickness) {
						float3 surfN = float3(0.0f, 1.0f, 0.0f);
						if ((u7.y & 2u) != 0u && u3.y != 0u) {
							Texture2D<float4> gNormTex = ResourceDescriptorHeap[u3.y];
							surfN = DecodeOctNormal(gNormTex.Load(int3(px, 0)).xy);
						} else {
							float dR = depthTex.Load(int3(px + int2(1, 0), 0));
							float dU = depthTex.Load(int3(px + int2(0, -1), 0));
							float2 invRes = 1.0f / float2(w, h);
							float3 pR = ReconstructWorldPosFromDepth(uv + float2(invRes.x, 0.0f), dR, invVp);
							float3 pU = ReconstructWorldPosFromDepth(uv + float2(0.0f, -invRes.y), dU, invVp);
							float3 cr = cross(pR - surfW, pU - surfW);
							float cLen = length(cr);
							if (cLen > 1e-6f) surfN = cr / cLen;
							float3 toCam = normalize(ReconstructWorldPosFromDepth(float2(0.5f, 0.5f), reversedZ ? 1.0f : 0.0f, invVp) - surfW);
							if (dot(surfN, toCam) < 0.0f) surfN = -surfN;
						}
						float vn = dot(vel, surfN);
						if (vn < 0.0f) {
							impactSpeed = max(impactSpeed, -vn);
							nextPos = surfW + surfN * max(p.geomParams.x * 0.35f, 0.025f);
							float3 vt = vel - surfN * vn;
							vel = vt * (1.0f - friction * 0.5f) - surfN * (vn * restitution);
							hitNormal = surfN;
							collided = true;
						}
					}
				}
			}
		}
	}

	// 7. GPU EventBus Publishing (Collision / Location)
	if (collided) {
		float minEvSpd = max(fb[33].y, 0.5f);
		if ((fFlags & (1u << 14u)) != 0u && impactSpeed >= minEvSpd && aux.meta.y < 1.5f) {
			PublishParticleEvent(nextPos, 1u, vel, p.geomParams.x, hitNormal);
		}
		aux.meta.y += 1.0f;
	} else if ((fFlags & (1u << 16u)) != 0u) {
		uint div = max(u10.z, 8u);
		if (((pIdx + u2.y) % div) == 0u) {
			float3 dir = length(vel) > 1e-4f ? normalize(vel) : float3(0.0f, 1.0f, 0.0f);
			PublishParticleEvent(nextPos, 3u, vel, p.geomParams.x, dir);
		}
	}

	if (collided && (fFlags & (1u << 11u)) != 0u) {
		p.velLife.w = 0.0f;
		particles[pIdx] = p;
		uint deadSlot;
		InterlockedAdd(counter[0], 1u, deadSlot);
		if (deadSlot < u1.w) {
			RWStructuredBuffer<uint> deadList = ResourceDescriptorHeap[u0.z];
			deadList[deadSlot] = pIdx;
		}
		return;
	}

	p.posAge.xyz = nextPos;
	p.velLife.xyz = vel;
	p.geomParams.y += p.geomParams.z * dt;
	particles[pIdx] = p;

	if (hasAux) {
		aux.prevPosDrag.xyz = prevPos;
		RWStructuredBuffer<GpuParticleAux> auxBuf = ResourceDescriptorHeap[u8.x];
		auxBuf[pIdx] = aux;
	}

	uint nextSlot;
	InterlockedAdd(counter[2], 1u, nextSlot);
	if (nextSlot < u1.w) {
		RWStructuredBuffer<uint> aliveNext = ResourceDescriptorHeap[u1.x];
		aliveNext[nextSlot] = pIdx;
	}
}
`;

}

