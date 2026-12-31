/**
 * HLSL SM 6.6 Bindless Compute Shaders for wave-size-agnostic 8-bit `DeviceRadixSort`.
 *
 * Algorithm ported from `b0nes164/GPUSorting` (`DeviceRadixSort`, MIT License):
 *   SPDX-FileCopyrightText: Copyright (c) 2023 Thomas Smith
 *   SPDX-License-Identifier: MIT
 *
 * Uses deadlock-free Reduce-Then-Scan (zero forward-progress assumptions across AMD/NVIDIA/Intel DX12)
 * with Wave-Level Multi-Split (`WaveActiveBallot`) stable scatter and indirect GPU count support.
 * For 16-bit quantized particle depth keys, only 2 passes (`bitShift = 0, 8`) execute.
 */

const RADIX_COMMON_HLSL = `
// Ported from b0nes164/GPUSorting DeviceRadixSort (MIT License) for Casimir Bindless SM 6.6 D3D12.
#define RADIX_BINS 256u
#define RADIX_THREADS 256u
#define RADIX_KEYS_PER_THREAD 4u
#define RADIX_BLOCK_SIZE 1024u // 256 * 4

cbuffer RadixRootConstants : register(b0) {
	uint4 u0; // keysInSrv, keysOutUav, valsInSrv, valsOutUav
	uint4 u1; // globalHistUav, passHistUav, stateBufUav, indirectArgsUav
	uint4 u2; // bitShift, passIndex, maxElements, maxBlocks
	uint4 u3; // countBufSrv, countOffsetU32, flags (bit0=indirectCount, bit1=descending, bit2=sortValues), directCount
};

// stateBuf layout (4 uints):
// [0] elementCount (clamped <= maxElements)
// [1] numBlocks    ((elementCount + 1023) / 1024)
// [2] reserved
// [3] reserved

uint TransformSortKey(uint rawKey, uint flags) {
	return ((flags & 2u) != 0u) ? (~rawKey) : rawKey;
}

uint4 ComputeWaveLtMask(uint lane) {
	uint4 mask = uint4(0u, 0u, 0u, 0u);
	if (lane < 32u) {
		mask.x = (1u << lane) - 1u;
	} else if (lane < 64u) {
		mask.x = 0xFFFFFFFFu;
		mask.y = (1u << (lane - 32u)) - 1u;
	} else if (lane < 96u) {
		mask.x = 0xFFFFFFFFu;
		mask.y = 0xFFFFFFFFu;
		mask.z = (1u << (lane - 64u)) - 1u;
	} else {
		mask.x = 0xFFFFFFFFu;
		mask.y = 0xFFFFFFFFu;
		mask.z = 0xFFFFFFFFu;
		mask.w = (1u << (lane - 96u)) - 1u;
	}
	return mask;
}

uint CountBitsU4(uint4 v) {
	return countbits(v.x) + countbits(v.y) + countbits(v.z) + countbits(v.w);
}
`;

/**
 * Prepares GPU sort state, clears global histograms for all passes, and builds indirect dispatch args.
 * @type {string}
 */
export const RADIX_INIT_ARGS_HLSL = `${RADIX_COMMON_HLSL}

[numthreads(256, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint idx = dtid.x;
	RWStructuredBuffer<uint> globalHist = ResourceDescriptorHeap[u1.x];
	if (idx < 1024u) {
		globalHist[idx] = 0u;
	}
	if (idx == 0u) {
		uint count = u3.w;
		if ((u3.z & 1u) != 0u && u3.x != 0u) {
			StructuredBuffer<uint> countBuf = ResourceDescriptorHeap[u3.x];
			count = countBuf[u3.y];
		}
		count = min(count, u2.z);
		uint numBlocks = (count + (RADIX_BLOCK_SIZE - 1u)) / RADIX_BLOCK_SIZE;
		numBlocks = min(numBlocks, u2.w);

		RWStructuredBuffer<uint> stateBuf = ResourceDescriptorHeap[u1.z];
		stateBuf[0] = count;
		stateBuf[1] = numBlocks;
		stateBuf[2] = 0u;
		stateBuf[3] = 0u;

		RWStructuredBuffer<uint> argsBuf = ResourceDescriptorHeap[u1.w];
		argsBuf[0] = numBlocks;
		argsBuf[1] = 1u;
		argsBuf[2] = 1u;
		argsBuf[3] = 0u;
	}
}
`;

/**
 * Computes per-threadblock 256-bin histograms (`passHist`) and atomic global bin totals (`globalHist`).
 * @type {string}
 */
export const RADIX_UPSWEEP_HLSL = `${RADIX_COMMON_HLSL}

groupshared uint s_localHist[RADIX_BINS];

[numthreads(RADIX_THREADS, 1, 1)]
void CSMain(uint3 gtid3 : SV_GroupThreadID, uint3 gid3 : SV_GroupID) {
	uint gtid = gtid3.x;
	uint gid = gid3.x;

	StructuredBuffer<uint> stateBuf = ResourceDescriptorHeap[u1.z];
	uint count = stateBuf[0];
	uint numBlocks = stateBuf[1];
	if (gid >= numBlocks) return;

	s_localHist[gtid] = 0u;
	GroupMemoryBarrierWithGroupSync();

	StructuredBuffer<uint> keysIn = ResourceDescriptorHeap[u0.x];
	uint bitShift = u2.x;
	uint flags = u3.z;
	uint blockBase = gid * RADIX_BLOCK_SIZE;

	[unroll]
	for (uint k = 0u; k < RADIX_KEYS_PER_THREAD; ++k) {
		uint idx = blockBase + k * RADIX_THREADS + gtid;
		if (idx < count) {
			uint key = TransformSortKey(keysIn[idx], flags);
			uint digit = (key >> bitShift) & 255u;
			uint dummy;
			InterlockedAdd(s_localHist[digit], 1u, dummy);
		}
	}
	GroupMemoryBarrierWithGroupSync();

	uint binCount = s_localHist[gtid];
	RWStructuredBuffer<uint> passHist = ResourceDescriptorHeap[u1.y];
	passHist[gtid * u2.w + gid] = binCount;

	if (binCount > 0u) {
		RWStructuredBuffer<uint> globalHist = ResourceDescriptorHeap[u1.x];
		uint dummy;
		InterlockedAdd(globalHist[u2.y * RADIX_BINS + gtid], binCount, dummy);
	}
}
`;

/**
 * Exclusive prefix sum of the 256-entry global histogram for the current radix pass.
 * @type {string}
 */
export const RADIX_GLOBAL_SCAN_HLSL = `${RADIX_COMMON_HLSL}

groupshared uint s_scan[RADIX_BINS];

[numthreads(RADIX_BINS, 1, 1)]
void CSMain(uint3 gtid3 : SV_GroupThreadID) {
	uint gtid = gtid3.x;
	RWStructuredBuffer<uint> globalHist = ResourceDescriptorHeap[u1.x];
	uint baseOff = u2.y * RADIX_BINS;
	uint val = globalHist[baseOff + gtid];
	s_scan[gtid] = val;
	GroupMemoryBarrierWithGroupSync();

	[unroll]
	for (uint stride = 1u; stride < RADIX_BINS; stride <<= 1u) {
		uint addVal = (gtid >= stride) ? s_scan[gtid - stride] : 0u;
		GroupMemoryBarrierWithGroupSync();
		s_scan[gtid] += addVal;
		GroupMemoryBarrierWithGroupSync();
	}

	uint exclusive = (gtid > 0u) ? s_scan[gtid - 1u] : 0u;
	globalHist[baseOff + gtid] = exclusive;
}
`;

/**
 * Exclusive prefix sum across threadblocks per digit bin, adding the global bin base offset.
 * Dispatched as `(256, 1, 1)` workgroups (one workgroup per bin).
 * @type {string}
 */
export const RADIX_PASS_SCAN_HLSL = `${RADIX_COMMON_HLSL}

groupshared uint s_tile[RADIX_THREADS];

[numthreads(RADIX_THREADS, 1, 1)]
void CSMain(uint3 gtid3 : SV_GroupThreadID, uint3 gid3 : SV_GroupID) {
	uint gtid = gtid3.x;
	uint bin = gid3.x;

	StructuredBuffer<uint> stateBuf = ResourceDescriptorHeap[u1.z];
	uint numBlocks = stateBuf[1];
	if (numBlocks == 0u) return;

	StructuredBuffer<uint> globalHist = ResourceDescriptorHeap[u1.x];
	RWStructuredBuffer<uint> passHist = ResourceDescriptorHeap[u1.y];
	uint runningBase = globalHist[u2.y * RADIX_BINS + bin];
	uint binRowBase = bin * u2.w;

	for (uint tileBase = 0u; tileBase < numBlocks; tileBase += RADIX_THREADS) {
		uint bIdx = tileBase + gtid;
		uint val = (bIdx < numBlocks) ? passHist[binRowBase + bIdx] : 0u;
		s_tile[gtid] = val;
		GroupMemoryBarrierWithGroupSync();

		[unroll]
		for (uint stride = 1u; stride < RADIX_THREADS; stride <<= 1u) {
			uint addVal = (gtid >= stride) ? s_tile[gtid - stride] : 0u;
			GroupMemoryBarrierWithGroupSync();
			s_tile[gtid] += addVal;
			GroupMemoryBarrierWithGroupSync();
		}

		uint excl = (gtid > 0u) ? s_tile[gtid - 1u] : 0u;
		if (bIdx < numBlocks) {
			passHist[binRowBase + bIdx] = runningBase + excl;
		}
		runningBase += s_tile[RADIX_THREADS - 1u];
		GroupMemoryBarrierWithGroupSync();
	}
}
`;

/**
 * Stable wave-size-agnostic Downsweep scatter using Wave-Level Multi-Split (`WaveActiveBallot`).
 * Preserves exact input order for equal radix digits across coalesced 256-wide rounds.
 * @type {string}
 */
export const RADIX_DOWNSWEEP_HLSL = `${RADIX_COMMON_HLSL}

// Supports wave sizes down to 16 (256 / 16 = 16 waves): 16 * 256 * 4 = 16 KB + 1 KB = 17 KB groupshared.
#define MAX_WAVES_PER_GROUP 16u

groupshared uint s_binBase[RADIX_BINS];
groupshared uint s_waveCounts[MAX_WAVES_PER_GROUP][RADIX_BINS];

[numthreads(RADIX_THREADS, 1, 1)]
void CSMain(uint3 gtid3 : SV_GroupThreadID, uint3 gid3 : SV_GroupID) {
	uint gtid = gtid3.x;
	uint gid = gid3.x;

	StructuredBuffer<uint> stateBuf = ResourceDescriptorHeap[u1.z];
	uint count = stateBuf[0];
	uint numBlocks = stateBuf[1];
	if (gid >= numBlocks) return;

	StructuredBuffer<uint> passHist = ResourceDescriptorHeap[u1.y];
	s_binBase[gtid] = passHist[gtid * u2.w + gid];

	StructuredBuffer<uint> keysIn = ResourceDescriptorHeap[u0.x];
	RWStructuredBuffer<uint> keysOut = ResourceDescriptorHeap[u0.y];
	bool sortValues = (u3.z & 4u) != 0u;
	uint bitShift = u2.x;
	uint flags = u3.z;
	uint blockBase = gid * RADIX_BLOCK_SIZE;

	uint waveSize = max(WaveGetLaneCount(), 16u);
	uint numWaves = min((RADIX_THREADS + waveSize - 1u) / waveSize, MAX_WAVES_PER_GROUP);
	uint lane = WaveGetLaneIndex();
	uint waveId = gtid / waveSize;
	uint4 ltMask = ComputeWaveLtMask(lane);

	[unroll]
	for (uint k = 0u; k < RADIX_KEYS_PER_THREAD; ++k) {
		for (uint w = 0u; w < numWaves; ++w) {
			s_waveCounts[w][gtid] = 0u;
		}
		GroupMemoryBarrierWithGroupSync();

		uint idx = blockBase + k * RADIX_THREADS + gtid;
		bool valid = (idx < count);
		uint rawKey = valid ? keysIn[idx] : 0u;
		uint digit = valid ? ((TransformSortKey(rawKey, flags) >> bitShift) & 255u) : 0u;

		uint4 validMask = WaveActiveBallot(valid);
		uint4 eqMask = validMask;
		[unroll]
		for (uint b = 0u; b < 8u; ++b) {
			bool bitSet = ((digit >> b) & 1u) != 0u;
			uint4 ballot = WaveActiveBallot(bitSet);
			eqMask &= bitSet ? ballot : ~ballot;
		}

		uint peerRank = valid ? CountBitsU4(eqMask & ltMask) : 0u;
		uint wavePeerTotal = valid ? CountBitsU4(eqMask) : 0u;
		if (valid && peerRank == 0u && waveId < MAX_WAVES_PER_GROUP) {
			s_waveCounts[waveId][digit] = wavePeerTotal;
		}
		GroupMemoryBarrierWithGroupSync();

		// Exclusive prefix sum across waves for bin = gtid, advancing s_binBase for next round.
		uint waveRunning = 0u;
		for (uint w2 = 0u; w2 < numWaves; ++w2) {
			uint c = s_waveCounts[w2][gtid];
			s_waveCounts[w2][gtid] = waveRunning;
			waveRunning += c;
		}
		uint roundBase = s_binBase[gtid];
		GroupMemoryBarrierWithGroupSync();

		if (valid) {
			uint dst = s_binBase[digit] + s_waveCounts[waveId][digit] + peerRank;
			keysOut[dst] = rawKey;
			if (sortValues) {
				StructuredBuffer<uint> valsIn = ResourceDescriptorHeap[u0.z];
				RWStructuredBuffer<uint> valsOut = ResourceDescriptorHeap[u0.w];
				valsOut[dst] = valsIn[idx];
			}
		}
		GroupMemoryBarrierWithGroupSync();
		s_binBase[gtid] = roundBase + waveRunning;
		GroupMemoryBarrierWithGroupSync();
	}
}
`;
