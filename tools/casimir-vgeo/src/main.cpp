// casimir-vgeo — Native C++ offline virtual geometry CLI for Casimir SDK.
// Commands:
//   casimir-vgeo build <input> --out <output.cvg> [options]
//   casimir-vgeo bench-gen --tris <N> --out <output.cvg> [options]
//   casimir-vgeo inspect <file.cvg> [--json]
//   casimir-vgeo verify <file.cvg> [--dstorage-dir <dir>] [--json]
//
// License: MIT OR Apache-2.0
#include "cvg_builder.h"
#include "cvg_verifier.h"
#include "mesh_importer.h"

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>

namespace {

void PrintUsage() {
  std::printf(
      "casimir-vgeo v1.0 (Casimir Virtual Geometry Offline CLI)\n"
      "Usage:\n"
      "  casimir-vgeo build <input.(glb|gltf|obj|ply)> --out <output.cvg> [options]\n"
      "  casimir-vgeo bench-gen --tris <count> [--materials <count>] --out <output.cvg> [options]\n"
      "  casimir-vgeo inspect <file.cvg> [--json]\n"
      "  casimir-vgeo verify <file.cvg> [--dstorage-dir <dir>] [--json]\n"
      "\nOptions:\n"
      "  --page-size <bytes|64k|128k>     Target page size (default: 64k)\n"
      "  --compress <auto|gdeflate|none>  Page compression codec (default: auto)\n"
      "  --proxy-tris <count>             Target proxy BLAS triangles (default: 32000)\n"
      "  --threads <count>                Worker thread count (default: 4)\n"
      "  --dstorage-dir <path>            Optional directory containing dstorage.dll\n"
      "  --verify                         Verify output .cvg immediately after build\n"
      "  --json                           Emit machine-readable JSON summary\n");
}

uint32_t ParseByteSize(const std::string& raw) {
  if (raw.empty()) return cvg::kCvgDefaultPageSize;
  char tail = raw.back();
  uint32_t mult = 1u;
  std::string num = raw;
  if (tail == 'k' || tail == 'K') { mult = 1024u; num.pop_back(); }
  else if (tail == 'm' || tail == 'M') { mult = 1024u * 1024u; num.pop_back(); }
  const unsigned long v = std::strtoul(num.c_str(), nullptr, 10);
  return v > 0ul ? static_cast<uint32_t>(v) * mult : cvg::kCvgDefaultPageSize;
}

void PrintBuildReport(const cvg::BuildReport& r, bool json, const cvg::VerifyReport* vr) {
  const double ratio = r.uncompressedPageBytes > 0u
                           ? (static_cast<double>(r.compressedPageBytes) /
                              static_cast<double>(r.uncompressedPageBytes))
                           : 1.0;
  if (json) {
    std::printf(
        "{\"ok\":%s,\"sourceTriangles\":%llu,\"sourceVertices\":%llu,"
        "\"totalClusters\":%u,\"totalGroups\":%u,\"bvhNodes\":%u,\"bvhLevels\":%u,"
        "\"rootPages\":%u,\"streamingPages\":%u,\"gdeflatePages\":%u,\"rawPages\":%u,"
        "\"proxyVertices\":%u,\"proxyTriangles\":%u,"
        "\"uncompressedPageBytes\":%llu,\"compressedPageBytes\":%llu,"
        "\"compressionRatio\":%.4f,\"outputFileBytes\":%llu,\"buildMs\":%.2f"
        ",\"verified\":%s}\n",
        r.ok ? "true" : "false",
        static_cast<unsigned long long>(r.sourceTriangles),
        static_cast<unsigned long long>(r.sourceVertices),
        r.totalClusters, r.totalGroups, r.bvhNodes, r.bvhLevels,
        r.rootPages, r.streamingPages, r.gdeflatePages, r.rawPages,
        r.proxyVertices, r.proxyTriangles,
        static_cast<unsigned long long>(r.uncompressedPageBytes),
        static_cast<unsigned long long>(r.compressedPageBytes),
        ratio,
        static_cast<unsigned long long>(r.outputFileBytes),
        r.buildMs,
        vr ? (vr->ok ? "true" : "false") : "null");
  } else {
    std::printf(
        "[casimir-vgeo] BUILD %s in %.1f ms\n"
        "  Source:   %llu tris, %llu verts\n"
        "  DAG/BVH:  %u clusters, %u groups, %u BVH nodes (%u levels)\n"
        "  Pages:    %u root + %u streaming (gdeflate=%u, raw=%u, ratio=%.2f%%)\n"
        "  Proxy:    %u verts, %u tris (48B interleaved DXR BLAS ready)\n"
        "  Output:   %.2f MB (%llu bytes)\n",
        r.ok ? "OK" : "FAIL", r.buildMs,
        static_cast<unsigned long long>(r.sourceTriangles),
        static_cast<unsigned long long>(r.sourceVertices),
        r.totalClusters, r.totalGroups, r.bvhNodes, r.bvhLevels,
        r.rootPages, r.streamingPages, r.gdeflatePages, r.rawPages,
        ratio * 100.0,
        r.proxyVertices, r.proxyTriangles,
        static_cast<double>(r.outputFileBytes) / (1024.0 * 1024.0),
        static_cast<unsigned long long>(r.outputFileBytes));
    if (vr) {
      std::printf("  Verify:   %s (pages=%u, gdeflate=%u, clusters=%u, tris=%llu)\n",
                  vr->ok ? "PASS" : "FAIL", vr->verifiedPages, vr->verifiedGDeflatePages,
                  vr->verifiedClusters,
                  static_cast<unsigned long long>(vr->verifiedTriangles));
    }
  }
}

void PrintVerifyReport(const cvg::VerifyReport& v, bool json) {
  const auto& h = v.header;
  if (json) {
    std::printf(
        "{\"ok\":%s,\"version\":%u,\"featureFlags\":%u,\"fileBytes\":%llu,"
        "\"sourceTriangles\":%llu,\"totalClusters\":%u,\"totalGroups\":%u,"
        "\"bvhNodes\":%u,\"bvhLevels\":%u,\"rootPages\":%u,\"streamingPages\":%u,"
        "\"materialSlots\":%u,\"proxyVertices\":%u,\"proxyTriangles\":%u,"
        "\"verifiedPages\":%u,\"verifiedGDeflatePages\":%u,"
        "\"verifiedClusters\":%u,\"verifiedTriangles\":%llu,\"errorCount\":%zu}\n",
        v.ok ? "true" : "false", h.version, h.featureFlags,
        static_cast<unsigned long long>(v.fileBytes),
        static_cast<unsigned long long>(h.sourceTriangleCount),
        h.totalClusterCount, h.totalGroupCount, h.bvhNodeCount, h.bvhLevelCount,
        h.rootPageCount, h.streamingPageCount, h.materialSlotCount,
        h.proxyVertexCount, h.proxyIndexCount / 3u,
        v.verifiedPages, v.verifiedGDeflatePages, v.verifiedClusters,
        static_cast<unsigned long long>(v.verifiedTriangles), v.errors.size());
  } else {
    std::printf(
        "[casimir-vgeo] VERIFY %s (%llu bytes)\n"
        "  Header:   v%u flags=0x%08X sourceTris=%llu clusters=%u groups=%u bvh=%u(%u lvls)\n"
        "  Pages:    %u root + %u streaming (verified=%u, gdeflate=%u)\n"
        "  Checked:  %u clusters, %llu tris, errors=%zu\n",
        v.ok ? "PASS" : "FAIL", static_cast<unsigned long long>(v.fileBytes),
        h.version, h.featureFlags,
        static_cast<unsigned long long>(h.sourceTriangleCount),
        h.totalClusterCount, h.totalGroupCount, h.bvhNodeCount, h.bvhLevelCount,
        h.rootPageCount, h.streamingPageCount, v.verifiedPages, v.verifiedGDeflatePages,
        v.verifiedClusters, static_cast<unsigned long long>(v.verifiedTriangles),
        v.errors.size());
    for (const auto& e : v.errors) {
      std::fprintf(stderr, "  ERROR: %s\n", e.c_str());
    }
  }
}

} // namespace

int main(int argc, char** argv) {
  if (argc < 2) {
    PrintUsage();
    return 1;
  }
  const std::string cmd = argv[1];
  if (cmd == "--help" || cmd == "-h") {
    PrintUsage();
    return 0;
  }

  std::string inputPath;
  std::string outputPath;
  cvg::BuildOptions opts{};
  uint32_t benchTris = 100000u;
  uint32_t benchMats = 2u;
  bool benchSkinned = false;
  uint32_t benchBones = 16u;
  bool verifyAfter = false;
  bool jsonOutput = false;

  for (int i = 2; i < argc; ++i) {
    const std::string a = argv[i];
    auto nextArg = [&]() -> std::string {
      return (i + 1 < argc) ? std::string(argv[++i]) : std::string();
    };
    if (a == "--out" || a == "-o") outputPath = nextArg();
    else if (a == "--page-size") opts.pageSizeBytes = ParseByteSize(nextArg());
    else if (a == "--proxy-tris") opts.proxyTargetTriangles = static_cast<uint32_t>(std::strtoul(nextArg().c_str(), nullptr, 10));
    else if (a == "--threads") opts.threads = static_cast<uint32_t>(std::strtoul(nextArg().c_str(), nullptr, 10));
    else if (a == "--dstorage-dir") opts.dstorageDllDir = nextArg();
    else if (a == "--tris") benchTris = static_cast<uint32_t>(std::strtoul(nextArg().c_str(), nullptr, 10));
    else if (a == "--materials") benchMats = static_cast<uint32_t>(std::strtoul(nextArg().c_str(), nullptr, 10));
    else if (a == "--skinned") benchSkinned = true;
    else if (a == "--bones") benchBones = static_cast<uint32_t>(std::strtoul(nextArg().c_str(), nullptr, 10));
    else if (a == "--compress") {
      const std::string c = nextArg();
      if (c == "gdeflate") opts.compression = cvg::CompressionMode::GDeflate;
      else if (c == "none" || c == "raw") opts.compression = cvg::CompressionMode::None;
      else opts.compression = cvg::CompressionMode::Auto;
    } else if (a == "--verify") verifyAfter = true;
    else if (a == "--json") jsonOutput = true;
    else if (a[0] != '-' && inputPath.empty()) inputPath = a;
  }

  if (cmd == "build" || cmd == "bench-gen") {
    if (outputPath.empty()) {
      std::fprintf(stderr, "Missing required --out <output.cvg>\n");
      return 2;
    }
    cvg::SourceScene scene{};
    std::string err;
    if (cmd == "build") {
      if (inputPath.empty()) {
        std::fprintf(stderr, "Missing input mesh file path\n");
        return 2;
      }
      if (!cvg::ImportMeshFile(inputPath, scene, err)) {
        std::fprintf(stderr, "Import failed: %s\n", err.c_str());
        return 3;
      }
    } else {
      cvg::GenerateProceduralScene(benchTris, benchMats, scene, benchSkinned, benchBones);
    }

    cvg::BuildReport report{};
    if (!cvg::BuildCvgFile(scene, outputPath, opts, report)) {
      std::fprintf(stderr, "Build failed: %s\n", report.error.c_str());
      return 4;
    }

    cvg::VerifyReport vr{};
    if (verifyAfter) {
      if (!cvg::VerifyCvgFile(outputPath, opts.dstorageDllDir, vr)) {
        PrintBuildReport(report, jsonOutput, &vr);
        for (const auto& e : vr.errors) std::fprintf(stderr, "VERIFY ERROR: %s\n", e.c_str());
        return 5;
      }
    }
    PrintBuildReport(report, jsonOutput, verifyAfter ? &vr : nullptr);
    return 0;
  }

  if (cmd == "verify" || cmd == "inspect") {
    if (inputPath.empty()) {
      std::fprintf(stderr, "Missing .cvg file path\n");
      return 2;
    }
    cvg::VerifyReport vr{};
    const bool ok = cvg::VerifyCvgFile(inputPath, opts.dstorageDllDir, vr);
    PrintVerifyReport(vr, jsonOutput);
    return ok ? 0 : 5;
  }

  PrintUsage();
  return 1;
}
