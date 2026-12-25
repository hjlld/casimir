// Multi-format mesh importer for casimir-vgeo (glTF/GLB, OBJ, PLY, procedural).
// License: MIT OR Apache-2.0
#pragma once

#include "cvg_format.h"

#include <cstdint>
#include <string>
#include <vector>

namespace cvg {

struct SourceVertex {
  float px = 0.0f, py = 0.0f, pz = 0.0f;
  float nx = 0.0f, ny = 1.0f, nz = 0.0f;
  float u = 0.0f, v = 0.0f;
  uint16_t joints[4] = {0u, 0u, 0u, 0u};
  float weights[4] = {1.0f, 0.0f, 0.0f, 0.0f};
};

struct SourceMaterial {
  std::string name;
  uint32_t alphaMode = CVG_ALPHA_OPAQUE;
  float alphaCutoff = 0.5f;
  bool doubleSided = false;
};

struct SourceSubmesh {
  uint32_t materialSlot = 0u;
  std::vector<SourceVertex> vertices;
  std::vector<uint32_t> indices;
};

struct SourceScene {
  std::vector<SourceMaterial> materials;
  std::vector<SourceSubmesh> submeshes;
  bool hasUv0 = false;
  bool hasSkinning = false;
  uint32_t boneCount = 0u;
};

bool ImportMeshFile(const std::string& filePath,
                    SourceScene& outScene,
                    std::string& outError);

// Generates a deterministic multi-material high-poly procedural UV sphere/terrain
// mesh (static or multi-bone skinned) for benchmarking and automated CI verification.
bool GenerateProceduralScene(uint32_t targetTriangles,
                             uint32_t materialCount,
                             SourceScene& outScene,
                             bool skinned = false,
                             uint32_t boneCount = 16u);

} // namespace cvg
