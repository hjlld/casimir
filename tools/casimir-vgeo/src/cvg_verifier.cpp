// Structural, alignment, DAG acyclicity, and GDeflate round-trip verifier for .cvg v1.
// License: MIT OR Apache-2.0
#include "cvg_verifier.h"
#include "gdeflate_codec.h"

#include <cmath>
#include <cstring>
#include <fstream>
#include <vector>

namespace cvg {

bool VerifyCvgFile(const std::string& filePath,
                   const std::string& dstorageDllDir,
                   VerifyReport& outReport) {
  outReport = {};
  auto fail = [&](const std::string& msg) -> bool {
    outReport.errors.push_back(msg);
    outReport.ok = false;
    return false;
  };

  std::ifstream in(filePath, std::ios::binary | std::ios::ate);
  if (!in) return fail("Failed to open .cvg file: " + filePath);
  const std::streamoff endPos = in.tellg();
  if (endPos < static_cast<std::streamoff>(sizeof(CvgFileHeader))) {
    return fail("File smaller than CvgFileHeader (256 bytes)");
  }
  outReport.fileBytes = static_cast<uint64_t>(endPos);
  in.seekg(0, std::ios::beg);

  CvgFileHeader h{};
  in.read(reinterpret_cast<char*>(&h), sizeof(h));
  if (!in) return fail("Failed reading CvgFileHeader");
  outReport.header = h;

  if (h.magic != kCvgFileMagic) return fail("Invalid .cvg magic");
  if (h.version != kCvgVersion) return fail("Unsupported .cvg version");

  CvgFileHeader crcCopy = h;
  crcCopy.headerCrc32 = 0u;
  const uint32_t calcCrc = ComputeCrc32(&crcCopy, sizeof(crcCopy));
  if (calcCrc != h.headerCrc32) return fail("Header CRC32 mismatch");

  if (h.quantGridBits != 24u || !(h.quantStep > 0.0f) || !std::isfinite(h.quantStep)) {
    return fail("Invalid global quantization parameters");
  }

  auto checkSpan = [&](const char* name, const CvgSectionSpan& s, uint64_t expectedMin) -> bool {
    if ((s.offset % kCvgDiskAlignment) != 0u) {
      outReport.errors.push_back(std::string(name) + " is not 4KB aligned");
      return false;
    }
    if (s.offset + s.sizeBytes > outReport.fileBytes) {
      outReport.errors.push_back(std::string(name) + " exceeds file size");
      return false;
    }
    if (s.sizeBytes < expectedMin) {
      outReport.errors.push_back(std::string(name) + " smaller than expected");
      return false;
    }
    return true;
  };

  const uint32_t totalPages = h.rootPageCount + h.streamingPageCount;
  if (!checkSpan("bvhSection", h.bvhSection, uint64_t{h.bvhNodeCount} * sizeof(CvgBvhNode)) ||
      !checkSpan("groupTableSection", h.groupTableSection, uint64_t{h.totalGroupCount} * sizeof(CvgGroupDesc)) ||
      !checkSpan("pageDirectorySection", h.pageDirectorySection, uint64_t{totalPages} * sizeof(CvgPageDirEntry)) ||
      !checkSpan("materialTableSection", h.materialTableSection, uint64_t{h.materialSlotCount} * sizeof(CvgMaterialSlot))) {
    return false;
  }

  // Read BVH, GroupTable, PageDirectory.
  std::vector<CvgBvhNode> bvh(h.bvhNodeCount);
  in.seekg(static_cast<std::streamoff>(h.bvhSection.offset), std::ios::beg);
  in.read(reinterpret_cast<char*>(bvh.data()), static_cast<std::streamsize>(bvh.size() * sizeof(CvgBvhNode)));

  std::vector<CvgGroupDesc> groups(h.totalGroupCount);
  in.seekg(static_cast<std::streamoff>(h.groupTableSection.offset), std::ios::beg);
  in.read(reinterpret_cast<char*>(groups.data()), static_cast<std::streamsize>(groups.size() * sizeof(CvgGroupDesc)));

  std::vector<CvgPageDirEntry> pageDir(totalPages);
  in.seekg(static_cast<std::streamoff>(h.pageDirectorySection.offset), std::ios::beg);
  in.read(reinterpret_cast<char*>(pageDir.data()), static_cast<std::streamsize>(pageDir.size() * sizeof(CvgPageDirEntry)));

  // Verify BVH integrity.
  for (size_t i = 0; i < bvh.size(); ++i) {
    const auto& n = bvh[i];
    if (n.groupIndex >= 0) {
      if (static_cast<uint32_t>(n.groupIndex) >= h.totalGroupCount) {
        return fail("BVH leaf references out-of-range groupIndex");
      }
    } else if (n.childCount > 0u) {
      if (static_cast<uint64_t>(n.childOffset) + n.childCount > bvh.size()) {
        return fail("BVH internal node children exceed bvhNodeCount");
      }
    }
  }

  // Verify GroupTable references.
  for (size_t gi = 0; gi < groups.size(); ++gi) {
    const auto& g = groups[gi];
    if (g.pageId >= totalPages) return fail("Group references out-of-range pageId");
    if (g.materialSlot >= h.materialSlotCount) return fail("Group references invalid materialSlot");
    if ((g.flags & CVG_GROUP_IS_ROOT) != 0u && g.pageId >= h.rootPageCount) {
      return fail("Root group placed outside rootPageCount range");
    }
  }

  // Verify Proxy Mesh if present.
  if ((h.featureFlags & CVG_FEAT_HAS_PROXY_MESH) != 0u) {
    const uint64_t needBytes = uint64_t{h.proxyVertexCount} * sizeof(CvgProxyVertex) +
                               uint64_t{h.proxyIndexCount} * sizeof(uint32_t);
    if (!checkSpan("proxyMeshSection", h.proxyMeshSection, needBytes)) return false;
    std::vector<uint32_t> proxyIdx(h.proxyIndexCount);
    in.seekg(static_cast<std::streamoff>(
                 h.proxyMeshSection.offset + uint64_t{h.proxyVertexCount} * sizeof(CvgProxyVertex)),
             std::ios::beg);
    in.read(reinterpret_cast<char*>(proxyIdx.data()),
            static_cast<std::streamsize>(proxyIdx.size() * sizeof(uint32_t)));
    for (uint32_t idx : proxyIdx) {
      if (idx >= h.proxyVertexCount) return fail("Proxy mesh index out of bounds");
    }
  }

  // Verify every page (4KB alignment, optional GDeflate round-trip, internal cluster/triangle integrity).
  GDeflateCodec codec;
  bool codecInited = false;
  for (uint32_t pi = 0; pi < totalPages; ++pi) {
    const auto& pe = pageDir[pi];
    if ((pe.fileOffset % kCvgDiskAlignment) != 0u) {
      return fail("Page " + std::to_string(pi) + " is not 4KB aligned");
    }
    if (pe.fileOffset + pe.compressedSize > outReport.fileBytes) {
      return fail("Page " + std::to_string(pi) + " exceeds file bounds");
    }
    if (pe.uncompressedSize < sizeof(CvgPageHeader)) {
      return fail("Page " + std::to_string(pi) + " uncompressedSize too small");
    }

    std::vector<uint8_t> disk(pe.compressedSize);
    in.seekg(static_cast<std::streamoff>(pe.fileOffset), std::ios::beg);
    in.read(reinterpret_cast<char*>(disk.data()), static_cast<std::streamsize>(disk.size()));

    std::vector<uint8_t> pageBytes;
    if (pe.compressionCodec == CVG_CODEC_GDEFLATE) {
      if (!codecInited) {
        codec.Initialize(2u, dstorageDllDir);
        codecInited = true;
      }
      if (!codec.Available()) {
        return fail("Page uses GDeflate but dstorage.dll is unavailable for verification");
      }
      pageBytes.resize(pe.uncompressedSize);
      if (!codec.Decompress(disk.data(), disk.size(), pageBytes.data(), pageBytes.size())) {
        return fail("GDeflate decompression failed on page " + std::to_string(pi));
      }
      ++outReport.verifiedGDeflatePages;
    } else if (pe.compressionCodec == CVG_CODEC_RAW) {
      if (pe.compressedSize != pe.uncompressedSize) {
        return fail("Raw page size mismatch on page " + std::to_string(pi));
      }
      pageBytes = std::move(disk);
    } else {
      return fail("Unknown compressionCodec on page " + std::to_string(pi));
    }

    CvgPageHeader ph{};
    std::memcpy(&ph, pageBytes.data(), sizeof(ph));
    if (ph.magic != kCvgPageMagic) return fail("Invalid CvgPageHeader magic on page " + std::to_string(pi));
    if (ph.pageId != pi) return fail("PageId mismatch inside page " + std::to_string(pi));
    if (ph.clusterCount != pe.clusterCount) return fail("ClusterCount mismatch on page " + std::to_string(pi));

    const bool floatPos = (ph.pageFlags & CVG_PAGE_FLOAT_POS) != 0u;
    const uint32_t posStride = floatPos ? sizeof(CvgFloatPos) : sizeof(CvgQuantPos);
    if (ph.clustersOffset + uint64_t{ph.clusterCount} * sizeof(CvgClusterDesc) > pageBytes.size() ||
        ph.positionsOffset + uint64_t{ph.totalVertexCount} * posStride > pageBytes.size() ||
        ph.attributesOffset + uint64_t{ph.totalVertexCount} * sizeof(CvgPackedAttr) > pageBytes.size() ||
        ph.trianglesOffset + uint64_t{ph.totalTriangleCount} * sizeof(uint32_t) > pageBytes.size()) {
      return fail("Page internal stream exceeds uncompressed page size on page " + std::to_string(pi));
    }

    const bool hasSkin = (h.featureFlags & CVG_FEAT_HAS_SKINNING) != 0u;
    if (hasSkin) {
      const uint64_t skinBytes = uint64_t{ph.clusterCount} * sizeof(CvgClusterSkinBounds) +
                                 uint64_t{ph.totalVertexCount} * sizeof(CvgPackedSkinVertex);
      if (ph.skinningOffset == 0u || ph.skinningOffset + skinBytes > pageBytes.size()) {
        return fail("Skinned page missing or truncated skinning section on page " + std::to_string(pi));
      }
      const auto* skinVerts = reinterpret_cast<const CvgPackedSkinVertex*>(
          pageBytes.data() + ph.skinningOffset + uint64_t{ph.clusterCount} * sizeof(CvgClusterSkinBounds));
      for (uint32_t vi = 0; vi < ph.totalVertexCount; ++vi) {
        const uint32_t wsum = static_cast<uint32_t>(skinVerts[vi].weights[0]) +
                              static_cast<uint32_t>(skinVerts[vi].weights[1]) +
                              static_cast<uint32_t>(skinVerts[vi].weights[2]) +
                              static_cast<uint32_t>(skinVerts[vi].weights[3]);
        if (wsum != 255u) {
          return fail("Skinned vertex quantized weights do not sum to 255 on page " + std::to_string(pi));
        }
      }
    } else if (ph.skinningOffset != 0u) {
      return fail("Static page unexpectedly carries non-zero skinningOffset on page " + std::to_string(pi));
    }

    const auto* clusters = reinterpret_cast<const CvgClusterDesc*>(pageBytes.data() + ph.clustersOffset);
    const auto* tris = reinterpret_cast<const uint32_t*>(pageBytes.data() + ph.trianglesOffset);
    for (uint32_t ci = 0; ci < ph.clusterCount; ++ci) {
      const auto& c = clusters[ci];
      if (c.vertexCount == 0u || c.vertexCount > kCvgMaxClusterVertices ||
          c.triangleCount == 0u || c.triangleCount > kCvgMaxClusterTriangles) {
        return fail("Cluster vertex/triangle count out of 64v/124t bounds");
      }
      if (c.vertexStart + c.vertexCount > ph.totalVertexCount ||
          c.triangleStart + c.triangleCount > ph.totalTriangleCount) {
        return fail("Cluster stream span exceeds page totals");
      }
      if (c.groupIndex >= h.totalGroupCount) {
        return fail("Cluster groupIndex out of range");
      }
      // Verify DAG acyclicity & monotonic error: refinedGroup must be a finer group with lower depth.
      if (c.refinedGroup >= 0) {
        if (static_cast<uint32_t>(c.refinedGroup) >= h.totalGroupCount) {
          return fail("Cluster refinedGroup out of range");
        }
        if (static_cast<uint32_t>(c.refinedGroup) == c.groupIndex) {
          return fail("Cluster DAG cycle detected (refinedGroup == groupIndex)");
        }
        if (groups[c.refinedGroup].depth >= groups[c.groupIndex].depth) {
          return fail("Cluster DAG depth violation (refinedGroup.depth >= group.depth)");
        }
      }
      for (uint32_t ti = 0; ti < c.triangleCount; ++ti) {
        const uint32_t packed = tris[c.triangleStart + ti];
        const uint32_t a = packed & 0xFFu;
        const uint32_t b = (packed >> 8u) & 0xFFu;
        const uint32_t d = (packed >> 16u) & 0xFFu;
        if (a >= c.vertexCount || b >= c.vertexCount || d >= c.vertexCount) {
          return fail("Local triangle index exceeds cluster vertexCount");
        }
      }
      outReport.verifiedTriangles += c.triangleCount;
      ++outReport.verifiedClusters;
    }
    ++outReport.verifiedPages;
  }

  if (outReport.verifiedClusters != h.totalClusterCount) {
    return fail("Total cluster count across pages does not match header");
  }
  outReport.ok = outReport.errors.empty();
  return outReport.ok;
}

} // namespace cvg
