// Offline .cvg v1 builder implementation:
//   1. Welds source vertices per material submesh (meshoptimizer)
//   2. Builds watertight Cluster LOD DAG via clusterlod.h (64v / 124t)
//   3. Builds 8-way per-level spatial BVH forest via clodBuildHierarchy
//   4. Packs Group-atomic 64KB Root + Streaming Pages with bit-exact global grid
//   5. Extracts watertight 48-byte interleaved Proxy Mesh for DXR 1.1 BLAS
//   6. Compresses pages with DirectStorage GDeflate (when available/requested)
//
// License: MIT OR Apache-2.0
#include "cvg_builder.h"
#include "gdeflate_codec.h"

#include "../third_party/meshoptimizer/src/meshoptimizer.h"

#define CLUSTERLOD_IMPLEMENTATION
#if defined(_MSC_VER)
#pragma warning(push)
#pragma warning(disable : 4100 4127 4244 4267 4456 4458)
#endif
#include "../third_party/meshoptimizer/clusterlod.h"
#if defined(_MSC_VER)
#pragma warning(pop)
#endif

#include <algorithm>
#include <atomic>
#include <cfloat>
#include <chrono>
#include <cmath>
#include <cstring>
#include <fstream>
#include <limits>
#include <thread>
#include <vector>

namespace cvg {
namespace {

struct Int3 {
  int32_t x, y, z;
};

inline int16_t FloatToSnorm16(float v) {
  const float clamped = std::max(-1.0f, std::min(1.0f, v));
  return static_cast<int16_t>(std::lround(clamped * 32767.0f));
}

inline void EncodeOctNormal(float nx, float ny, float nz,
                            int16_t& outX, int16_t& outY) {
  const float len = std::sqrt(nx * nx + ny * ny + nz * nz);
  if (len > 1e-8f) {
    nx /= len; ny /= len; nz /= len;
  } else {
    nx = 0.0f; ny = 1.0f; nz = 0.0f;
  }
  const float l1 = std::fabs(nx) + std::fabs(ny) + std::fabs(nz);
  float ox = nx / l1;
  float oy = ny / l1;
  if (nz < 0.0f) {
    const float sx = ox >= 0.0f ? 1.0f : -1.0f;
    const float sy = oy >= 0.0f ? 1.0f : -1.0f;
    const float rx = (1.0f - std::fabs(oy)) * sx;
    const float ry = (1.0f - std::fabs(ox)) * sy;
    ox = rx;
    oy = ry;
  }
  outX = FloatToSnorm16(ox);
  outY = FloatToSnorm16(oy);
}

inline Int3 QuantizeToGlobalGrid(float px, float py, float pz,
                                 const float origin[3],
                                 float invStep) {
  auto q = [&](float v, float o) -> int32_t {
    const double scaled = std::round(static_cast<double>(v - o) * invStep);
    const double clamped = std::max(0.0, std::min(static_cast<double>(kCvgGlobalQuantMax), scaled));
    return static_cast<int32_t>(clamped);
  };
  return {q(px, origin[0]), q(py, origin[1]), q(pz, origin[2])};
}

struct BuiltCluster {
  CvgClusterDesc desc{};
  std::vector<SourceVertex> vertices;
  std::vector<Int3> gridPositions;
  std::vector<uint32_t> packedTriangles;
};

struct BuiltGroup {
  CvgGroupDesc desc{};
  clodGroup clod{};
  std::vector<BuiltCluster> clusters;
  bool isRoot = false;
  uint32_t estimatedBytes = 0u;
};

uint32_t EstimateGroupBytes(const BuiltGroup& g, bool floatPos, bool hasSkinning) {
  uint32_t total = 0u;
  const uint32_t posStride = floatPos ? sizeof(CvgFloatPos) : sizeof(CvgQuantPos);
  const uint32_t skinVertStride = hasSkinning ? sizeof(CvgPackedSkinVertex) : 0u;
  const uint32_t skinClusterStride = hasSkinning ? sizeof(CvgClusterSkinBounds) : 0u;
  for (const auto& c : g.clusters) {
    total += sizeof(CvgClusterDesc) + skinClusterStride;
    total += static_cast<uint32_t>(c.vertices.size()) * (posStride + sizeof(CvgPackedAttr) + skinVertStride);
    total += static_cast<uint32_t>(c.packedTriangles.size()) * sizeof(uint32_t);
  }
  return total;
}

inline CvgPackedSkinVertex PackSkinVertex(const SourceVertex& sv) {
  // Sort top-4 weights descending and quantize so uint8 weights sum to exact 255.
  int order[4] = {0, 1, 2, 3};
  for (int i = 0; i < 4; ++i) {
    for (int j = i + 1; j < 4; ++j) {
      if (sv.weights[order[j]] > sv.weights[order[i]]) std::swap(order[i], order[j]);
    }
  }
  float wf[4] = {0.0f, 0.0f, 0.0f, 0.0f};
  uint16_t jf[4] = {0u, 0u, 0u, 0u};
  float sum = 0.0f;
  for (int i = 0; i < 4; ++i) {
    wf[i] = std::max(0.0f, sv.weights[order[i]]);
    jf[i] = sv.joints[order[i]];
    sum += wf[i];
  }
  CvgPackedSkinVertex out{};
  if (sum <= 1e-6f) {
    out.joints[0] = jf[0];
    out.weights[0] = 255u;
    return out;
  }
  uint32_t qsum = 0u;
  for (int i = 0; i < 4; ++i) {
    out.joints[i] = jf[i];
    const uint32_t q = static_cast<uint32_t>(std::lround((wf[i] / sum) * 255.0f));
    out.weights[i] = static_cast<uint8_t>(std::min<uint32_t>(255u, q));
    qsum += out.weights[i];
  }
  const int diff = 255 - static_cast<int>(qsum);
  out.weights[0] = static_cast<uint8_t>(std::max(0, std::min(255, static_cast<int>(out.weights[0]) + diff)));
  return out;
}

inline CvgClusterSkinBounds ComputeClusterSkinBounds(const BuiltCluster& c) {
  std::vector<std::pair<uint16_t, float>> boneTotals;
  float maxDist = c.desc.boundsRadius;
  for (const auto& sv : c.vertices) {
    const float dx = sv.px - c.desc.boundsCenter[0];
    const float dy = sv.py - c.desc.boundsCenter[1];
    const float dz = sv.pz - c.desc.boundsCenter[2];
    maxDist = std::max(maxDist, std::sqrt(dx * dx + dy * dy + dz * dz));
    for (int k = 0; k < 4; ++k) {
      if (sv.weights[k] <= 1e-4f) continue;
      bool found = false;
      for (auto& bt : boneTotals) {
        if (bt.first == sv.joints[k]) {
          bt.second += sv.weights[k];
          found = true;
          break;
        }
      }
      if (!found) boneTotals.emplace_back(sv.joints[k], sv.weights[k]);
    }
  }
  std::sort(boneTotals.begin(), boneTotals.end(),
            [](const auto& a, const auto& b) { return a.second > b.second; });
  CvgClusterSkinBounds sb{};
  const size_t uniqueCount = boneTotals.size();
  const size_t storeCount = std::min<size_t>(4u, uniqueCount);
  sb.boneCount = static_cast<uint16_t>(std::max<size_t>(1u, storeCount));
  if (uniqueCount > 4u) sb.boneCount |= 0x8000u;
  for (size_t i = 0; i < storeCount; ++i) sb.boneIndices[i] = boneTotals[i].first;
  sb.maxBoneRadius = maxDist;
  return sb;
}

bool PackPageBinary(uint32_t pageId,
                    bool isRootPage,
                    bool hasSkinning,
                    const std::vector<uint32_t>& groupIndices,
                    std::vector<BuiltGroup>& allGroups,
                    const float globalOrigin[3],
                    float quantStep,
                    std::vector<uint8_t>& outBytes,
                    CvgPageDirEntry& outDir) {
  Int3 minG{std::numeric_limits<int32_t>::max(),
            std::numeric_limits<int32_t>::max(),
            std::numeric_limits<int32_t>::max()};
  Int3 maxG{std::numeric_limits<int32_t>::min(),
            std::numeric_limits<int32_t>::min(),
            std::numeric_limits<int32_t>::min()};

  uint32_t totalClusters = 0u;
  uint32_t totalVertices = 0u;
  uint32_t totalTriangles = 0u;
  bool anyMasked = false;

  for (uint32_t gi : groupIndices) {
    const BuiltGroup& g = allGroups[gi];
    if ((g.desc.flags & CVG_GROUP_ALPHA_MASKED) != 0u) anyMasked = true;
    for (const auto& c : g.clusters) {
      ++totalClusters;
      totalVertices += static_cast<uint32_t>(c.vertices.size());
      totalTriangles += static_cast<uint32_t>(c.packedTriangles.size());
      for (const Int3& gp : c.gridPositions) {
        minG.x = std::min(minG.x, gp.x);
        minG.y = std::min(minG.y, gp.y);
        minG.z = std::min(minG.z, gp.z);
        maxG.x = std::max(maxG.x, gp.x);
        maxG.y = std::max(maxG.y, gp.y);
        maxG.z = std::max(maxG.z, gp.z);
      }
    }
  }
  if (totalClusters == 0u) return false;

  const bool useFloatPos =
      (maxG.x - minG.x) > 65535 ||
      (maxG.y - minG.y) > 65535 ||
      (maxG.z - minG.z) > 65535;
  const uint32_t posStride = useFloatPos ? sizeof(CvgFloatPos) : sizeof(CvgQuantPos);

  const uint32_t clustersOffset = AlignUp32(sizeof(CvgPageHeader), 16u);
  const uint32_t positionsOffset =
      AlignUp32(clustersOffset + totalClusters * sizeof(CvgClusterDesc), 16u);
  const uint32_t attributesOffset =
      AlignUp32(positionsOffset + totalVertices * posStride, 16u);
  const uint32_t trianglesOffset =
      AlignUp32(attributesOffset + totalVertices * sizeof(CvgPackedAttr), 16u);
  const uint32_t trianglesEnd =
      AlignUp32(trianglesOffset + totalTriangles * sizeof(uint32_t), 16u);
  const uint32_t skinningOffset = hasSkinning ? trianglesEnd : 0u;
  const uint32_t totalBytes = hasSkinning
      ? AlignUp32(skinningOffset +
                  totalClusters * sizeof(CvgClusterSkinBounds) +
                  totalVertices * sizeof(CvgPackedSkinVertex), 16u)
      : trianglesEnd;

  outBytes.assign(totalBytes, 0u);
  CvgPageHeader header{};
  header.magic = kCvgPageMagic;
  header.pageId = pageId;
  header.clusterCount = totalClusters;
  header.groupCount = static_cast<uint32_t>(groupIndices.size());
  header.pageFlags = (isRootPage ? CVG_PAGE_IS_ROOT : 0u) |
                     (hasSkinning ? CVG_PAGE_HAS_SKINNING : 0u) |
                     (useFloatPos ? CVG_PAGE_FLOAT_POS : 0u) |
                     (anyMasked ? CVG_PAGE_ALPHA_MASKED : 0u);
  header.clustersOffset = clustersOffset;
  header.positionsOffset = positionsOffset;
  header.attributesOffset = attributesOffset;
  header.trianglesOffset = trianglesOffset;
  header.skinningOffset = skinningOffset;
  header.totalVertexCount = totalVertices;
  header.totalTriangleCount = totalTriangles;
  header.pageGridBase[0] = minG.x;
  header.pageGridBase[1] = minG.y;
  header.pageGridBase[2] = minG.z;
  std::memcpy(outBytes.data(), &header, sizeof(header));

  auto* dstClusters = reinterpret_cast<CvgClusterDesc*>(outBytes.data() + clustersOffset);
  auto* dstAttrs = reinterpret_cast<CvgPackedAttr*>(outBytes.data() + attributesOffset);
  auto* dstTris = reinterpret_cast<uint32_t*>(outBytes.data() + trianglesOffset);
  auto* dstSkinBounds = hasSkinning
      ? reinterpret_cast<CvgClusterSkinBounds*>(outBytes.data() + skinningOffset)
      : nullptr;
  auto* dstSkinVerts = hasSkinning
      ? reinterpret_cast<CvgPackedSkinVertex*>(outBytes.data() + skinningOffset +
                                               totalClusters * sizeof(CvgClusterSkinBounds))
      : nullptr;
  uint8_t* dstPosRaw = outBytes.data() + positionsOffset;

  uint32_t clusterCursor = 0u;
  uint32_t vertexCursor = 0u;
  uint32_t triangleCursor = 0u;

  for (uint32_t gi : groupIndices) {
    BuiltGroup& g = allGroups[gi];
    g.desc.pageId = pageId;
    g.desc.localClusterStart = clusterCursor;
    g.desc.clusterCount = static_cast<uint32_t>(g.clusters.size());

    for (const auto& c : g.clusters) {
      CvgClusterDesc cd = c.desc;
      cd.groupIndex = gi;
      cd.vertexCount = static_cast<uint32_t>(c.vertices.size());
      cd.triangleCount = static_cast<uint32_t>(c.packedTriangles.size());
      cd.vertexStart = vertexCursor;
      cd.triangleStart = triangleCursor;
      if (hasSkinning) {
        dstSkinBounds[clusterCursor] = ComputeClusterSkinBounds(c);
      }
      dstClusters[clusterCursor++] = cd;

      for (size_t v = 0; v < c.vertices.size(); ++v) {
        const SourceVertex& sv = c.vertices[v];
        const Int3& gp = c.gridPositions[v];
        if (useFloatPos) {
          CvgFloatPos fp{};
          // Reconstruct from exact global grid so float pages stay bit-exact
          // with quantized uint16 streaming pages across boundaries!
          fp.x = globalOrigin[0] + static_cast<float>(gp.x) * quantStep;
          fp.y = globalOrigin[1] + static_cast<float>(gp.y) * quantStep;
          fp.z = globalOrigin[2] + static_cast<float>(gp.z) * quantStep;
          std::memcpy(dstPosRaw + (vertexCursor + v) * sizeof(CvgFloatPos),
                      &fp, sizeof(fp));
        } else {
          CvgQuantPos qp{};
          qp.x = static_cast<uint16_t>(gp.x - minG.x);
          qp.y = static_cast<uint16_t>(gp.y - minG.y);
          qp.z = static_cast<uint16_t>(gp.z - minG.z);
          qp.pad = 0u;
          std::memcpy(dstPosRaw + (vertexCursor + v) * sizeof(CvgQuantPos),
                      &qp, sizeof(qp));
        }
        CvgPackedAttr pa{};
        EncodeOctNormal(sv.nx, sv.ny, sv.nz, pa.octNormalX, pa.octNormalY);
        pa.uvHalfX = meshopt_quantizeHalf(sv.u);
        pa.uvHalfY = meshopt_quantizeHalf(sv.v);
        dstAttrs[vertexCursor + v] = pa;
        if (hasSkinning) {
          dstSkinVerts[vertexCursor + v] = PackSkinVertex(sv);
        }
      }
      for (size_t t = 0; t < c.packedTriangles.size(); ++t) {
        dstTris[triangleCursor + t] = c.packedTriangles[t];
      }
      vertexCursor += cd.vertexCount;
      triangleCursor += cd.triangleCount;
    }
  }

  outDir = {};
  outDir.uncompressedSize = totalBytes;
  outDir.compressedSize = totalBytes;
  outDir.compressionCodec = CVG_CODEC_RAW;
  outDir.pageFlags = static_cast<uint16_t>(header.pageFlags);
  outDir.groupStart = groupIndices.front();
  outDir.groupCount = static_cast<uint32_t>(groupIndices.size());
  outDir.clusterCount = totalClusters;
  return true;
}

} // namespace

bool BuildCvgFile(const SourceScene& scene,
                  const std::string& outputPath,
                  const BuildOptions& options,
                  BuildReport& outReport) {
  const auto t0 = std::chrono::steady_clock::now();
  outReport = {};

  if (scene.submeshes.empty()) {
    outReport.error = "SourceScene has no submeshes";
    return false;
  }

  // 1. Compute global scene bounds and 24-bit uniform quantization grid.
  float boundsMin[3] = {FLT_MAX, FLT_MAX, FLT_MAX};
  float boundsMax[3] = {-FLT_MAX, -FLT_MAX, -FLT_MAX};
  uint64_t sourceTris = 0u;
  uint64_t sourceVerts = 0u;
  for (const auto& sub : scene.submeshes) {
    sourceTris += sub.indices.size() / 3u;
    sourceVerts += sub.vertices.size();
    for (const auto& v : sub.vertices) {
      boundsMin[0] = std::min(boundsMin[0], v.px);
      boundsMin[1] = std::min(boundsMin[1], v.py);
      boundsMin[2] = std::min(boundsMin[2], v.pz);
      boundsMax[0] = std::max(boundsMax[0], v.px);
      boundsMax[1] = std::max(boundsMax[1], v.py);
      boundsMax[2] = std::max(boundsMax[2], v.pz);
    }
  }
  if (sourceTris == 0u || sourceVerts == 0u) {
    outReport.error = "SourceScene has zero triangles or vertices";
    return false;
  }
  const float extentX = std::max(1e-5f, boundsMax[0] - boundsMin[0]);
  const float extentY = std::max(1e-5f, boundsMax[1] - boundsMin[1]);
  const float extentZ = std::max(1e-5f, boundsMax[2] - boundsMin[2]);
  const float maxExtent = std::max(extentX, std::max(extentY, extentZ));
  const float quantStep = maxExtent / static_cast<float>(kCvgGlobalQuantMax);
  const float invQuantStep = 1.0f / quantStep;

  // 2. Run clusterlod.h per material submesh (in parallel across submeshes),
  //    then merge unified DAG groups and Proxy BLAS mesh deterministically.
  struct SubmeshResult {
    std::vector<BuiltGroup> groups;
    std::vector<CvgProxyVertex> proxyVertices;
    std::vector<uint32_t> proxyIndices;
    uint32_t clusterCount = 0u;
    uint32_t maxDepth = 0u;
    bool anyMasked = false;
  };

  clodConfig cfg = clodDefaultConfig(kCvgMaxClusterTriangles);
  cfg.max_vertices = kCvgMaxClusterVertices;
  cfg.max_triangles = kCvgMaxClusterTriangles;
  cfg.min_triangles = std::min<size_t>(32u, kCvgMaxClusterTriangles / 4u);

  std::vector<SubmeshResult> subResults(scene.submeshes.size());
  auto processSubmesh = [&](size_t sIdx) {
    const auto& sub = scene.submeshes[sIdx];
    auto& out = subResults[sIdx];
    if (sub.indices.size() < 3u || sub.vertices.empty()) return;

    std::vector<uint32_t> remap(sub.vertices.size());
    const size_t uniqueVerts = meshopt_generateVertexRemap(
        remap.data(), sub.indices.data(), sub.indices.size(),
        sub.vertices.data(), sub.vertices.size(), sizeof(SourceVertex));
    std::vector<SourceVertex> weldedVerts(uniqueVerts);
    std::vector<uint32_t> weldedIndices(sub.indices.size());
    meshopt_remapVertexBuffer(weldedVerts.data(), sub.vertices.data(),
                              sub.vertices.size(), sizeof(SourceVertex), remap.data());
    meshopt_remapIndexBuffer(weldedIndices.data(), sub.indices.data(),
                             sub.indices.size(), remap.data());

    const uint32_t matSlot = sub.materialSlot < scene.materials.size()
                                 ? sub.materialSlot : 0u;
    const SourceMaterial& mat = scene.materials[matSlot];
    const bool matMasked = mat.alphaMode == CVG_ALPHA_MASK;
    const bool matDoubleSided = mat.doubleSided;
    if (matMasked) out.anyMasked = true;

    const bool hasSkin = scene.hasSkinning;
    const size_t attrCount = hasSkin ? 9u : 5u;
    std::vector<float> attrs(uniqueVerts * attrCount);
    for (size_t v = 0; v < uniqueVerts; ++v) {
      attrs[v * attrCount + 0u] = weldedVerts[v].nx;
      attrs[v * attrCount + 1u] = weldedVerts[v].ny;
      attrs[v * attrCount + 2u] = weldedVerts[v].nz;
      attrs[v * attrCount + 3u] = weldedVerts[v].u;
      attrs[v * attrCount + 4u] = weldedVerts[v].v;
      if (hasSkin) {
        attrs[v * attrCount + 5u] = weldedVerts[v].weights[0];
        attrs[v * attrCount + 6u] = weldedVerts[v].weights[1];
        attrs[v * attrCount + 7u] = weldedVerts[v].weights[2];
        attrs[v * attrCount + 8u] = weldedVerts[v].weights[3];
      }
    }
    static constexpr float kAttrWeights[9] = {0.5f, 0.5f, 0.5f, 0.25f, 0.25f, 2.0f, 2.0f, 2.0f, 2.0f};

    clodMesh cmesh{};
    cmesh.indices = weldedIndices.data();
    cmesh.index_count = weldedIndices.size();
    cmesh.vertex_count = uniqueVerts;
    cmesh.vertex_positions = &weldedVerts[0].px;
    cmesh.vertex_positions_stride = sizeof(SourceVertex);
    cmesh.vertex_attributes = attrs.data();
    cmesh.vertex_attributes_stride = sizeof(float) * attrCount;
    cmesh.attribute_weights = kAttrWeights;
    cmesh.attribute_count = attrCount;

    std::vector<unsigned int> localVerts(kCvgMaxClusterVertices);
    std::vector<unsigned char> localTris(kCvgMaxClusterTriangles * 3u);

    clodBuild(cfg, cmesh, [&](clodGroup group, const clodCluster* clusters, size_t count) -> int {
      const int32_t localGroupId = static_cast<int32_t>(out.groups.size());
      BuiltGroup bg{};
      bg.clod = group;
      bg.desc.simplifiedCenter[0] = group.simplified.center[0];
      bg.desc.simplifiedCenter[1] = group.simplified.center[1];
      bg.desc.simplifiedCenter[2] = group.simplified.center[2];
      bg.desc.simplifiedRadius = group.simplified.radius;
      bg.desc.simplifiedError = group.simplified.error;
      bg.desc.depth = static_cast<uint32_t>(std::max(0, group.depth));
      bg.desc.materialSlot = matSlot;
      bg.isRoot = !std::isfinite(group.simplified.error) ||
                  group.simplified.error >= FLT_MAX * 0.5f;
      bg.desc.flags = (bg.isRoot ? CVG_GROUP_IS_ROOT : 0u) |
                      (hasSkin ? CVG_GROUP_HAS_SKINNING : 0u) |
                      (matMasked ? CVG_GROUP_ALPHA_MASKED : 0u);
      out.maxDepth = std::max(out.maxDepth, bg.desc.depth);

      bg.clusters.reserve(count);
      for (size_t ci = 0; ci < count; ++ci) {
        const clodCluster& cl = clusters[ci];
        if (cl.index_count < 3u) continue;
        const size_t triCount = cl.index_count / 3u;
        if (triCount > kCvgMaxClusterTriangles) continue;
        const size_t vCount = clodLocalIndices(
            localVerts.data(), localTris.data(), cl.indices, cl.index_count);
        if (vCount == 0u || vCount > kCvgMaxClusterVertices) continue;

        BuiltCluster bc{};
        const meshopt_Bounds mb = meshopt_computeClusterBounds(
            cl.indices, cl.index_count, &weldedVerts[0].px, uniqueVerts,
            sizeof(SourceVertex));
        bc.desc.boundsCenter[0] = mb.center[0];
        bc.desc.boundsCenter[1] = mb.center[1];
        bc.desc.boundsCenter[2] = mb.center[2];
        bc.desc.boundsRadius = mb.radius;
        bc.desc.coneAxis[0] = mb.cone_axis[0];
        bc.desc.coneAxis[1] = mb.cone_axis[1];
        bc.desc.coneAxis[2] = mb.cone_axis[2];
        bc.desc.coneCutoff = mb.cone_cutoff;
        bc.desc.refinedGroup = cl.refined; // rebased during merge
        bc.desc.groupIndex = static_cast<uint32_t>(localGroupId);
        bc.desc.materialSlot = matSlot;
        bc.desc.flags = (matMasked ? CVG_CLUSTER_ALPHA_MASKED : 0u) |
                        (hasSkin ? CVG_CLUSTER_HAS_SKINNING : 0u) |
                        (matDoubleSided ? CVG_CLUSTER_DOUBLE_SIDED : 0u);

        bc.vertices.resize(vCount);
        bc.gridPositions.resize(vCount);
        for (size_t vi = 0; vi < vCount; ++vi) {
          const SourceVertex& sv = weldedVerts[localVerts[vi]];
          bc.vertices[vi] = sv;
          bc.gridPositions[vi] = QuantizeToGlobalGrid(
              sv.px, sv.py, sv.pz, boundsMin, invQuantStep);
        }
        bc.packedTriangles.resize(triCount);
        for (size_t ti = 0; ti < triCount; ++ti) {
          const uint32_t a = localTris[ti * 3u + 0u];
          const uint32_t b = localTris[ti * 3u + 1u];
          const uint32_t c = localTris[ti * 3u + 2u];
          bc.packedTriangles[ti] = a | (b << 8u) | (c << 16u);
        }
        bg.clusters.push_back(std::move(bc));
        ++out.clusterCount;
      }

      bg.estimatedBytes = EstimateGroupBytes(bg, true, hasSkin) + 64u;
      out.groups.push_back(std::move(bg));
      return localGroupId;
    });

    const double share = static_cast<double>(weldedIndices.size() / 3u) /
                         static_cast<double>(sourceTris);
    const size_t targetProxyTris = std::max<size_t>(
        16u, static_cast<size_t>(std::llround(share * options.proxyTargetTriangles)));
    const size_t targetProxyIndices = std::min(weldedIndices.size(), targetProxyTris * 3u);
    std::vector<uint32_t> simpIdx(weldedIndices.size());
    float simpErr = 0.0f;
    size_t simpCount = weldedIndices.size();
    if (targetProxyIndices < weldedIndices.size()) {
      simpCount = meshopt_simplify(
          simpIdx.data(), weldedIndices.data(), weldedIndices.size(),
          &weldedVerts[0].px, uniqueVerts, sizeof(SourceVertex),
          targetProxyIndices, 0.05f, 0u, &simpErr);
      if (simpCount == 0u || simpCount > targetProxyIndices * 2u) {
        simpCount = meshopt_simplifySloppy(
            simpIdx.data(), weldedIndices.data(), weldedIndices.size(),
            &weldedVerts[0].px, uniqueVerts, sizeof(SourceVertex),
            targetProxyIndices, 1.0f, &simpErr);
      }
      simpIdx.resize(simpCount);
    } else {
      simpIdx = weldedIndices;
    }
    if (!simpIdx.empty()) {
      std::vector<uint32_t> usedRemap(uniqueVerts, UINT32_MAX);
      for (uint32_t idx : simpIdx) {
        if (usedRemap[idx] == UINT32_MAX) {
          usedRemap[idx] = static_cast<uint32_t>(out.proxyVertices.size());
          const SourceVertex& sv = weldedVerts[idx];
          CvgProxyVertex pv{};
          pv.position[0] = sv.px; pv.position[1] = sv.py; pv.position[2] = sv.pz; pv.position[3] = 1.0f;
          pv.normal[0] = sv.nx;   pv.normal[1] = sv.ny;   pv.normal[2] = sv.nz;   pv.normal[3] = 0.0f;
          pv.uv[0] = sv.u;        pv.uv[1] = sv.v;        pv.uv[2] = static_cast<float>(matSlot); pv.uv[3] = 0.0f;
          out.proxyVertices.push_back(pv);
        }
        out.proxyIndices.push_back(usedRemap[idx]);
      }
    }
  };

  const uint32_t workerCount = std::max(1u, std::min<uint32_t>(
      std::max(1u, options.threads), static_cast<uint32_t>(scene.submeshes.size())));
  if (workerCount <= 1u) {
    for (size_t s = 0; s < scene.submeshes.size(); ++s) processSubmesh(s);
  } else {
    std::atomic<size_t> nextSub{0u};
    std::vector<std::thread> workers;
    workers.reserve(workerCount);
    for (uint32_t t = 0; t < workerCount; ++t) {
      workers.emplace_back([&]() {
        for (;;) {
          const size_t idx = nextSub.fetch_add(1u);
          if (idx >= scene.submeshes.size()) break;
          processSubmesh(idx);
        }
      });
    }
    for (auto& w : workers) w.join();
  }

  std::vector<BuiltGroup> allGroups;
  std::vector<CvgProxyVertex> proxyVertices;
  std::vector<uint32_t> proxyIndices;
  uint32_t totalClusters = 0u;
  uint32_t maxDepth = 0u;
  bool anyMasked = false;
  for (auto& sr : subResults) {
    const int32_t groupBase = static_cast<int32_t>(allGroups.size());
    for (auto& bg : sr.groups) {
      for (auto& bc : bg.clusters) {
        if (bc.desc.refinedGroup >= 0) bc.desc.refinedGroup += groupBase;
        bc.desc.groupIndex += static_cast<uint32_t>(groupBase);
      }
      allGroups.push_back(std::move(bg));
    }
    const uint32_t proxyVBase = static_cast<uint32_t>(proxyVertices.size());
    proxyVertices.insert(proxyVertices.end(), sr.proxyVertices.begin(), sr.proxyVertices.end());
    for (uint32_t idx : sr.proxyIndices) proxyIndices.push_back(proxyVBase + idx);
    totalClusters += sr.clusterCount;
    maxDepth = std::max(maxDepth, sr.maxDepth);
    anyMasked = anyMasked || sr.anyMasked;
  }

  if (allGroups.empty() || totalClusters == 0u) {
    outReport.error = "clodBuild produced zero groups or clusters";
    return false;
  }

  // 3. Build 8-way per-level spatial BVH hierarchy over all clodGroups.
  const uint32_t levelCount = maxDepth + 1u;
  std::vector<clodGroup> clodGroups(allGroups.size());
  for (size_t i = 0; i < allGroups.size(); ++i) {
    clodGroups[i] = allGroups[i].clod;
  }
  const size_t bvhBound = clodBuildHierarchyBound(clodGroups.size(), 8u, levelCount);
  std::vector<clodNode> rawNodes(bvhBound);
  const size_t bvhCount = clodBuildHierarchy(
      rawNodes.data(), clodGroups.data(), clodGroups.size(), 8u, levelCount);
  rawNodes.resize(bvhCount);

  std::vector<CvgBvhNode> bvhNodes(bvhCount);
  for (size_t i = 0; i < bvhCount; ++i) {
    const clodNode& n = rawNodes[i];
    CvgBvhNode out{};
    out.center[0] = n.bounds.center[0];
    out.center[1] = n.bounds.center[1];
    out.center[2] = n.bounds.center[2];
    out.radius = n.bounds.radius;
    out.error = n.bounds.error;
    out.groupIndex = n.group;
    out.childOffset = n.child_offset;
    out.childCount = n.child_count;
    out.level = (n.group >= 0 && static_cast<size_t>(n.group) < allGroups.size())
                    ? allGroups[n.group].desc.depth
                    : (i < levelCount ? static_cast<uint32_t>(i) : 0u);
    bvhNodes[i] = out;
  }

  // 4. Pack Group-atomic Root Pages (coarsest terminal groups) and Streaming Pages.
  const uint32_t pageBudget = std::max(16384u, options.pageSizeBytes);
  std::vector<uint32_t> rootGroupIds;
  std::vector<uint32_t> streamingGroupIds;
  for (uint32_t gi = 0; gi < static_cast<uint32_t>(allGroups.size()); ++gi) {
    if (allGroups[gi].clusters.empty()) continue;
    if (allGroups[gi].isRoot) rootGroupIds.push_back(gi);
    else streamingGroupIds.push_back(gi);
  }
  // Ensure at least one root group exists even for tiny single-cluster meshes.
  if (rootGroupIds.empty() && !streamingGroupIds.empty()) {
    rootGroupIds.push_back(streamingGroupIds.back());
    allGroups[rootGroupIds.back()].isRoot = true;
    allGroups[rootGroupIds.back()].desc.flags |= CVG_GROUP_IS_ROOT;
    streamingGroupIds.pop_back();
  }

  // Sort streaming groups by depth descending (coarser first) then spatially by center.
  std::sort(streamingGroupIds.begin(), streamingGroupIds.end(),
            [&](uint32_t a, uint32_t b) {
              if (allGroups[a].desc.depth != allGroups[b].desc.depth) {
                return allGroups[a].desc.depth > allGroups[b].desc.depth;
              }
              return a < b;
            });

  struct PackedPage {
    bool isRoot = false;
    CvgPageDirEntry dir{};
    std::vector<uint8_t> rawBytes;
    std::vector<uint8_t> diskBytes;
  };
  std::vector<PackedPage> pages;
  auto emitPageBatches = [&](const std::vector<uint32_t>& ids, bool isRoot) {
    std::vector<uint32_t> currentBatch;
    uint32_t batchBytes = sizeof(CvgPageHeader) + 64u;
    uint32_t batchDepth = UINT32_MAX;
    for (uint32_t gi : ids) {
      const uint32_t gBytes = allGroups[gi].estimatedBytes;
      const uint32_t gDepth = allGroups[gi].desc.depth;
      const bool depthChanged = !isRoot && batchDepth != UINT32_MAX && gDepth != batchDepth;
      if (!currentBatch.empty() && (depthChanged || batchBytes + gBytes > pageBudget)) {
        PackedPage pp{};
        pp.isRoot = isRoot;
        const uint32_t pageId = static_cast<uint32_t>(pages.size());
        if (PackPageBinary(pageId, isRoot, scene.hasSkinning, currentBatch, allGroups,
                           boundsMin, quantStep, pp.rawBytes, pp.dir)) {
          pages.push_back(std::move(pp));
        }
        currentBatch.clear();
        batchBytes = sizeof(CvgPageHeader) + 64u;
      }
      currentBatch.push_back(gi);
      batchBytes += gBytes;
      batchDepth = gDepth;
    }
    if (!currentBatch.empty()) {
      PackedPage pp{};
      pp.isRoot = isRoot;
      const uint32_t pageId = static_cast<uint32_t>(pages.size());
      if (PackPageBinary(pageId, isRoot, scene.hasSkinning, currentBatch, allGroups,
                         boundsMin, quantStep, pp.rawBytes, pp.dir)) {
        pages.push_back(std::move(pp));
      }
    }
  };
  emitPageBatches(rootGroupIds, true);
  const uint32_t rootPageCount = static_cast<uint32_t>(pages.size());
  emitPageBatches(streamingGroupIds, false);
  const uint32_t streamingPageCount = static_cast<uint32_t>(pages.size()) - rootPageCount;

  // 5. Optional DirectStorage GDeflate compression per page (parallelized).
  GDeflateCodec codec;
  bool useGDeflate = false;
  if (options.compression != CompressionMode::None) {
    useGDeflate = codec.Initialize(std::max(1u, options.threads), options.dstorageDllDir);
    if (!useGDeflate && options.compression == CompressionMode::GDeflate) {
      outReport.error = "Requested GDeflate compression unavailable: " + codec.LastError();
      return false;
    }
  }

  auto compressPage = [&](size_t idx) {
    auto& pp = pages[idx];
    std::vector<uint8_t> comp;
    if (useGDeflate &&
        codec.Compress(pp.rawBytes.data(), pp.rawBytes.size(), comp, 0) &&
        comp.size() < pp.rawBytes.size()) {
      pp.diskBytes = std::move(comp);
      pp.dir.compressedSize = static_cast<uint32_t>(pp.diskBytes.size());
      pp.dir.compressionCodec = CVG_CODEC_GDEFLATE;
    } else {
      pp.diskBytes = pp.rawBytes;
      pp.dir.compressedSize = static_cast<uint32_t>(pp.diskBytes.size());
      pp.dir.compressionCodec = CVG_CODEC_RAW;
    }
  };
  const uint32_t compWorkers = useGDeflate
      ? std::max(1u, std::min<uint32_t>(std::max(1u, options.threads), static_cast<uint32_t>(pages.size())))
      : 1u;
  if (compWorkers <= 1u) {
    for (size_t i = 0; i < pages.size(); ++i) compressPage(i);
  } else {
    std::atomic<size_t> nextPage{0u};
    std::vector<std::thread> workers;
    workers.reserve(compWorkers);
    for (uint32_t t = 0; t < compWorkers; ++t) {
      workers.emplace_back([&]() {
        for (;;) {
          const size_t idx = nextPage.fetch_add(1u);
          if (idx >= pages.size()) break;
          compressPage(idx);
        }
      });
    }
    for (auto& w : workers) w.join();
  }

  uint32_t maxPageUncompressed = 0u;
  uint32_t gdeflatePages = 0u;
  uint32_t rawPages = 0u;
  uint64_t totalUncompPageBytes = 0u;
  uint64_t totalCompPageBytes = 0u;
  for (const auto& pp : pages) {
    maxPageUncompressed = std::max(maxPageUncompressed, pp.dir.uncompressedSize);
    totalUncompPageBytes += pp.dir.uncompressedSize;
    totalCompPageBytes += pp.dir.compressedSize;
    if (pp.dir.compressionCodec == CVG_CODEC_GDEFLATE) ++gdeflatePages;
    else ++rawPages;
  }

  // 6. Prepare resident tables (GroupTable, MaterialTable, PageDirectory).
  std::vector<CvgGroupDesc> groupTable(allGroups.size());
  for (size_t i = 0; i < allGroups.size(); ++i) {
    groupTable[i] = allGroups[i].desc;
  }

  std::vector<CvgMaterialSlot> matTable(scene.materials.size());
  for (size_t i = 0; i < scene.materials.size(); ++i) {
    CvgMaterialSlot ms{};
    const auto& src = scene.materials[i];
    const size_t copyLen = std::min<size_t>(sizeof(ms.name) - 1u, src.name.size());
    std::memcpy(ms.name, src.name.data(), copyLen);
    ms.name[copyLen] = '\0';
    ms.nameHash = Fnv1a32(ms.name);
    ms.alphaMode = src.alphaMode;
    ms.alphaCutoff = src.alphaCutoff;
    ms.flags = src.doubleSided ? 1u : 0u;
    matTable[i] = ms;
  }

  // 7. Compute 4KB-aligned section offsets & populate CvgFileHeader.
  CvgFileHeader header{};
  header.magic = kCvgFileMagic;
  header.version = kCvgVersion;
  header.featureFlags =
      (scene.hasUv0 ? CVG_FEAT_HAS_UV0 : 0u) |
      (scene.hasSkinning ? CVG_FEAT_HAS_SKINNING : 0u) |
      (anyMasked ? CVG_FEAT_HAS_ALPHA_MASKED : 0u) |
      (!proxyVertices.empty() && !proxyIndices.empty() ? CVG_FEAT_HAS_PROXY_MESH : 0u) |
      (gdeflatePages > 0u ? CVG_FEAT_GDEFLATE_PAGES : 0u);
  header.pageSizeBytes = pageBudget;
  header.sourceTriangleCount = sourceTris;
  header.sourceVertexCount = sourceVerts;
  header.totalClusterCount = totalClusters;
  header.totalGroupCount = static_cast<uint32_t>(groupTable.size());
  header.bvhNodeCount = static_cast<uint32_t>(bvhNodes.size());
  header.bvhLevelCount = levelCount;
  header.rootPageCount = rootPageCount;
  header.streamingPageCount = streamingPageCount;
  header.materialSlotCount = static_cast<uint32_t>(matTable.size());
  header.maxPageUncompressed = maxPageUncompressed;
  header.proxyVertexCount = static_cast<uint32_t>(proxyVertices.size());
  header.proxyIndexCount = static_cast<uint32_t>(proxyIndices.size());
  header.quantGridBits = 24u;
  header.boundsMin[0] = boundsMin[0];
  header.boundsMin[1] = boundsMin[1];
  header.boundsMin[2] = boundsMin[2];
  header.quantStep = quantStep;
  header.boundsMax[0] = boundsMax[0];
  header.boundsMax[1] = boundsMax[1];
  header.boundsMax[2] = boundsMax[2];
  header.boundsCenter[0] = 0.5f * (boundsMin[0] + boundsMax[0]);
  header.boundsCenter[1] = 0.5f * (boundsMin[1] + boundsMax[1]);
  header.boundsCenter[2] = 0.5f * (boundsMin[2] + boundsMax[2]);
  header.boundsRadius = 0.5f * std::sqrt(
      extentX * extentX + extentY * extentY + extentZ * extentZ);

  uint64_t cursor = AlignUp64(sizeof(CvgFileHeader), kCvgDiskAlignment);
  auto placeSection = [&](CvgSectionSpan& span, uint64_t sizeBytes) {
    span.offset = cursor;
    span.sizeBytes = sizeBytes;
    cursor = AlignUp64(cursor + sizeBytes, kCvgDiskAlignment);
  };

  placeSection(header.bvhSection, bvhNodes.size() * sizeof(CvgBvhNode));
  placeSection(header.groupTableSection, groupTable.size() * sizeof(CvgGroupDesc));
  placeSection(header.pageDirectorySection, pages.size() * sizeof(CvgPageDirEntry));
  placeSection(header.materialTableSection, matTable.size() * sizeof(CvgMaterialSlot));
  const uint64_t proxyBytes = proxyVertices.size() * sizeof(CvgProxyVertex) +
                              proxyIndices.size() * sizeof(uint32_t);
  placeSection(header.proxyMeshSection, proxyBytes);

  // Place each Root Page at a 4KB-aligned offset for DirectStorage NVMe DMA.
  header.rootPagesSection.offset = cursor;
  for (uint32_t i = 0; i < rootPageCount; ++i) {
    pages[i].dir.fileOffset = cursor;
    cursor = AlignUp64(cursor + pages[i].diskBytes.size(), kCvgDiskAlignment);
  }
  header.rootPagesSection.sizeBytes = cursor - header.rootPagesSection.offset;

  // Place each Streaming Page at a 4KB-aligned offset.
  header.streamingPagesSection.offset = cursor;
  for (uint32_t i = rootPageCount; i < pages.size(); ++i) {
    pages[i].dir.fileOffset = cursor;
    cursor = AlignUp64(cursor + pages[i].diskBytes.size(), kCvgDiskAlignment);
  }
  header.streamingPagesSection.sizeBytes = cursor - header.streamingPagesSection.offset;

  std::vector<CvgPageDirEntry> pageDir(pages.size());
  for (size_t i = 0; i < pages.size(); ++i) {
    pageDir[i] = pages[i].dir;
  }

  header.headerCrc32 = 0u;
  header.headerCrc32 = ComputeCrc32(&header, sizeof(header));

  // 8. Write single contiguous .cvg binary file.
  std::ofstream out(outputPath, std::ios::binary | std::ios::trunc);
  if (!out) {
    outReport.error = "Failed to open output file for writing: " + outputPath;
    return false;
  }
  std::vector<uint8_t> padBuf(kCvgDiskAlignment, 0u);
  uint64_t written = 0u;
  auto writeAt = [&](uint64_t targetOffset, const void* data, uint64_t bytes) -> bool {
    if (targetOffset < written) return false;
    while (written < targetOffset) {
      const uint64_t chunk = std::min<uint64_t>(kCvgDiskAlignment, targetOffset - written);
      out.write(reinterpret_cast<const char*>(padBuf.data()), static_cast<std::streamsize>(chunk));
      written += chunk;
    }
    if (bytes > 0u) {
      out.write(reinterpret_cast<const char*>(data), static_cast<std::streamsize>(bytes));
      written += bytes;
    }
    return out.good();
  };

  bool writeOk =
      writeAt(0u, &header, sizeof(header)) &&
      writeAt(header.bvhSection.offset, bvhNodes.data(), header.bvhSection.sizeBytes) &&
      writeAt(header.groupTableSection.offset, groupTable.data(), header.groupTableSection.sizeBytes) &&
      writeAt(header.pageDirectorySection.offset, pageDir.data(), header.pageDirectorySection.sizeBytes) &&
      writeAt(header.materialTableSection.offset, matTable.data(), header.materialTableSection.sizeBytes);

  if (writeOk && proxyBytes > 0u) {
    writeOk = writeAt(header.proxyMeshSection.offset, proxyVertices.data(),
                      proxyVertices.size() * sizeof(CvgProxyVertex)) &&
              writeAt(header.proxyMeshSection.offset + proxyVertices.size() * sizeof(CvgProxyVertex),
                      proxyIndices.data(), proxyIndices.size() * sizeof(uint32_t));
  }
  for (size_t i = 0; writeOk && i < pages.size(); ++i) {
    writeOk = writeAt(pages[i].dir.fileOffset, pages[i].diskBytes.data(),
                      pages[i].diskBytes.size());
  }
  if (writeOk && written < cursor) {
    writeOk = writeAt(cursor, nullptr, 0u);
  }
  out.close();
  if (!writeOk) {
    outReport.error = "I/O error while writing .cvg file: " + outputPath;
    return false;
  }

  const auto t1 = std::chrono::steady_clock::now();
  outReport.ok = true;
  outReport.sourceTriangles = sourceTris;
  outReport.sourceVertices = sourceVerts;
  outReport.totalClusters = totalClusters;
  outReport.totalGroups = static_cast<uint32_t>(groupTable.size());
  outReport.bvhNodes = static_cast<uint32_t>(bvhNodes.size());
  outReport.bvhLevels = levelCount;
  outReport.rootPages = rootPageCount;
  outReport.streamingPages = streamingPageCount;
  outReport.gdeflatePages = gdeflatePages;
  outReport.rawPages = rawPages;
  outReport.proxyVertices = static_cast<uint32_t>(proxyVertices.size());
  outReport.proxyTriangles = static_cast<uint32_t>(proxyIndices.size() / 3u);
  outReport.uncompressedPageBytes = totalUncompPageBytes;
  outReport.compressedPageBytes = totalCompPageBytes;
  outReport.outputFileBytes = cursor;
  outReport.buildMs = std::chrono::duration<double, std::milli>(t1 - t0).count();
  return true;
}

} // namespace cvg
