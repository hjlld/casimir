// Multi-format mesh importer implementation: glTF 2.0 / GLB (cgltf), OBJ, PLY,
// and deterministic procedural high-poly benchmark scene generator.
// License: MIT OR Apache-2.0
#include "mesh_importer.h"

#define CGLTF_IMPLEMENTATION
#if defined(_MSC_VER)
#pragma warning(push)
#pragma warning(disable : 4100 4244 4267 4456 4996)
#endif
#include "../third_party/cgltf/cgltf.h"
#if defined(_MSC_VER)
#pragma warning(pop)
#endif

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <sstream>
#include <unordered_map>

namespace cvg {
namespace {

std::string LowerExtension(const std::string& path) {
  const size_t dot = path.find_last_of('.');
  if (dot == std::string::npos) return {};
  std::string ext = path.substr(dot);
  for (char& c : ext) {
    if (c >= 'A' && c <= 'Z') c = static_cast<char>(c - 'A' + 'a');
  }
  return ext;
}

void ComputeMissingNormals(SourceSubmesh& sub) {
  std::vector<float> accum(sub.vertices.size() * 3u, 0.0f);
  for (size_t i = 0; i + 2u < sub.indices.size(); i += 3u) {
    const uint32_t i0 = sub.indices[i];
    const uint32_t i1 = sub.indices[i + 1u];
    const uint32_t i2 = sub.indices[i + 2u];
    if (i0 >= sub.vertices.size() || i1 >= sub.vertices.size() ||
        i2 >= sub.vertices.size()) {
      continue;
    }
    const auto& a = sub.vertices[i0];
    const auto& b = sub.vertices[i1];
    const auto& c = sub.vertices[i2];
    const float e1x = b.px - a.px, e1y = b.py - a.py, e1z = b.pz - a.pz;
    const float e2x = c.px - a.px, e2y = c.py - a.py, e2z = c.pz - a.pz;
    const float nx = e1y * e2z - e1z * e2y;
    const float ny = e1z * e2x - e1x * e2z;
    const float nz = e1x * e2y - e1y * e2x;
    for (uint32_t idx : {i0, i1, i2}) {
      accum[idx * 3u + 0u] += nx;
      accum[idx * 3u + 1u] += ny;
      accum[idx * 3u + 2u] += nz;
    }
  }
  for (size_t v = 0; v < sub.vertices.size(); ++v) {
    const float x = accum[v * 3u + 0u];
    const float y = accum[v * 3u + 1u];
    const float z = accum[v * 3u + 2u];
    const float len = std::sqrt(x * x + y * y + z * z);
    if (len > 1e-8f) {
      sub.vertices[v].nx = x / len;
      sub.vertices[v].ny = y / len;
      sub.vertices[v].nz = z / len;
    } else {
      sub.vertices[v].nx = 0.0f;
      sub.vertices[v].ny = 1.0f;
      sub.vertices[v].nz = 0.0f;
    }
  }
}

void TransformPoint(const float m[16], float x, float y, float z,
                    float& ox, float& oy, float& oz) {
  ox = m[0] * x + m[4] * y + m[8] * z + m[12];
  oy = m[1] * x + m[5] * y + m[9] * z + m[13];
  oz = m[2] * x + m[6] * y + m[10] * z + m[14];
}

void TransformNormal(const float m[16], float nx, float ny, float nz,
                     float& ox, float& oy, float& oz) {
  // Cofactor matrix of upper-left 3x3 handles non-uniform scaling properly.
  const float c00 = m[5] * m[10] - m[6] * m[9];
  const float c01 = m[6] * m[8] - m[4] * m[10];
  const float c02 = m[4] * m[9] - m[5] * m[8];
  const float c10 = m[9] * m[2] - m[10] * m[1];
  const float c11 = m[10] * m[0] - m[8] * m[2];
  const float c12 = m[8] * m[1] - m[9] * m[0];
  const float c20 = m[1] * m[6] - m[2] * m[5];
  const float c21 = m[2] * m[4] - m[0] * m[6];
  const float c22 = m[0] * m[5] - m[1] * m[4];
  const float rx = c00 * nx + c10 * ny + c20 * nz;
  const float ry = c01 * nx + c11 * ny + c21 * nz;
  const float rz = c02 * nx + c12 * ny + c22 * nz;
  const float len = std::sqrt(rx * rx + ry * ry + rz * rz);
  if (len > 1e-8f) {
    ox = rx / len;
    oy = ry / len;
    oz = rz / len;
  } else {
    ox = 0.0f;
    oy = 1.0f;
    oz = 0.0f;
  }
}

bool ImportGltf(const std::string& filePath,
                SourceScene& outScene,
                std::string& outError) {
  cgltf_options options{};
  cgltf_data* data = nullptr;
  cgltf_result res = cgltf_parse_file(&options, filePath.c_str(), &data);
  if (res != cgltf_result_success || !data) {
    outError = "cgltf_parse_file failed for " + filePath;
    return false;
  }
  res = cgltf_load_buffers(&options, data, filePath.c_str());
  if (res != cgltf_result_success) {
    cgltf_free(data);
    outError = "cgltf_load_buffers failed for " + filePath;
    return false;
  }

  outScene.materials.clear();
  if (data->materials_count == 0u) {
    outScene.materials.push_back({"default", CVG_ALPHA_OPAQUE, 0.5f, false});
  } else {
    outScene.materials.reserve(data->materials_count);
    for (cgltf_size i = 0; i < data->materials_count; ++i) {
      const cgltf_material& m = data->materials[i];
      SourceMaterial sm{};
      sm.name = m.name ? std::string(m.name) : ("material_" + std::to_string(i));
      sm.alphaMode = m.alpha_mode == cgltf_alpha_mode_mask ? CVG_ALPHA_MASK
                     : m.alpha_mode == cgltf_alpha_mode_blend ? CVG_ALPHA_BLEND
                     : CVG_ALPHA_OPAQUE;
      sm.alphaCutoff = m.alpha_cutoff;
      sm.doubleSided = m.double_sided != 0;
      outScene.materials.push_back(std::move(sm));
    }
  }

  // Group primitives by material slot so multi-mesh scenes compact cleanly.
  std::unordered_map<uint32_t, size_t> matToSubmesh;
  auto getSubmesh = [&](uint32_t matSlot) -> SourceSubmesh& {
    auto it = matToSubmesh.find(matSlot);
    if (it != matToSubmesh.end()) return outScene.submeshes[it->second];
    const size_t idx = outScene.submeshes.size();
    matToSubmesh[matSlot] = idx;
    outScene.submeshes.push_back(SourceSubmesh{matSlot, {}, {}});
    return outScene.submeshes[idx];
  };

  auto appendPrimitive = [&](const cgltf_primitive& prim, const float worldMat[16]) {
    if (prim.type != cgltf_primitive_type_triangles) return;
    const cgltf_accessor* posAcc = nullptr;
    const cgltf_accessor* normAcc = nullptr;
    const cgltf_accessor* uvAcc = nullptr;
    const cgltf_accessor* jointsAcc = nullptr;
    const cgltf_accessor* weightsAcc = nullptr;
    for (cgltf_size a = 0; a < prim.attributes_count; ++a) {
      const auto& attr = prim.attributes[a];
      if (attr.type == cgltf_attribute_type_position) posAcc = attr.data;
      else if (attr.type == cgltf_attribute_type_normal) normAcc = attr.data;
      else if (attr.type == cgltf_attribute_type_texcoord && attr.index == 0) {
        uvAcc = attr.data;
      } else if (attr.type == cgltf_attribute_type_joints && attr.index == 0) {
        jointsAcc = attr.data;
      } else if (attr.type == cgltf_attribute_type_weights && attr.index == 0) {
        weightsAcc = attr.data;
      }
    }
    if (!posAcc || posAcc->count == 0u) return;

    uint32_t matSlot = 0u;
    if (prim.material && data->materials) {
      matSlot = static_cast<uint32_t>(prim.material - data->materials);
    }
    SourceSubmesh& sub = getSubmesh(matSlot);
    const uint32_t baseVertex = static_cast<uint32_t>(sub.vertices.size());
    sub.vertices.resize(baseVertex + posAcc->count);

    for (cgltf_size v = 0; v < posAcc->count; ++v) {
      float p[3] = {0.0f, 0.0f, 0.0f};
      cgltf_accessor_read_float(posAcc, v, p, 3);
      SourceVertex sv{};
      TransformPoint(worldMat, p[0], p[1], p[2], sv.px, sv.py, sv.pz);
      if (normAcc && v < normAcc->count) {
        float n[3] = {0.0f, 1.0f, 0.0f};
        cgltf_accessor_read_float(normAcc, v, n, 3);
        TransformNormal(worldMat, n[0], n[1], n[2], sv.nx, sv.ny, sv.nz);
      }
      if (uvAcc && v < uvAcc->count) {
        float uv[2] = {0.0f, 0.0f};
        cgltf_accessor_read_float(uvAcc, v, uv, 2);
        sv.u = uv[0];
        sv.v = uv[1];
        outScene.hasUv0 = true;
      }
      if (jointsAcc && weightsAcc && v < jointsAcc->count && v < weightsAcc->count) {
        cgltf_uint j[4] = {0u, 0u, 0u, 0u};
        float w[4] = {1.0f, 0.0f, 0.0f, 0.0f};
        cgltf_accessor_read_uint(jointsAcc, v, j, 4);
        cgltf_accessor_read_float(weightsAcc, v, w, 4);
        float sum = 0.0f;
        for (int k = 0; k < 4; ++k) {
          w[k] = std::max(0.0f, w[k]);
          sum += w[k];
          sv.joints[k] = static_cast<uint16_t>(std::min<cgltf_uint>(j[k], 65535u));
          if (w[k] > 0.0f) outScene.boneCount = std::max(outScene.boneCount, static_cast<uint32_t>(sv.joints[k]) + 1u);
        }
        if (sum > 1e-6f) {
          for (int k = 0; k < 4; ++k) sv.weights[k] = w[k] / sum;
        }
        outScene.hasSkinning = true;
      }
      sub.vertices[baseVertex + v] = sv;
    }

    // Check negative determinant to preserve CCW winding when mirrored.
    const float det =
        worldMat[0] * (worldMat[5] * worldMat[10] - worldMat[6] * worldMat[9]) -
        worldMat[4] * (worldMat[1] * worldMat[10] - worldMat[2] * worldMat[9]) +
        worldMat[8] * (worldMat[1] * worldMat[6] - worldMat[2] * worldMat[5]);
    const bool flipWinding = det < 0.0f;

    if (prim.indices && prim.indices->count >= 3u) {
      const size_t triCount = prim.indices->count / 3u;
      sub.indices.reserve(sub.indices.size() + triCount * 3u);
      for (size_t t = 0; t < triCount; ++t) {
        const uint32_t i0 = baseVertex + static_cast<uint32_t>(cgltf_accessor_read_index(prim.indices, t * 3u + 0u));
        const uint32_t i1 = baseVertex + static_cast<uint32_t>(cgltf_accessor_read_index(prim.indices, t * 3u + 1u));
        const uint32_t i2 = baseVertex + static_cast<uint32_t>(cgltf_accessor_read_index(prim.indices, t * 3u + 2u));
        sub.indices.push_back(i0);
        sub.indices.push_back(flipWinding ? i2 : i1);
        sub.indices.push_back(flipWinding ? i1 : i2);
      }
    } else {
      const size_t triCount = posAcc->count / 3u;
      sub.indices.reserve(sub.indices.size() + triCount * 3u);
      for (size_t t = 0; t < triCount; ++t) {
        const uint32_t i0 = baseVertex + static_cast<uint32_t>(t * 3u + 0u);
        const uint32_t i1 = baseVertex + static_cast<uint32_t>(t * 3u + 1u);
        const uint32_t i2 = baseVertex + static_cast<uint32_t>(t * 3u + 2u);
        sub.indices.push_back(i0);
        sub.indices.push_back(flipWinding ? i2 : i1);
        sub.indices.push_back(flipWinding ? i1 : i2);
      }
    }
    if (!normAcc) {
      ComputeMissingNormals(sub);
    }
  };

  if (data->nodes_count > 0u) {
    for (cgltf_size n = 0; n < data->nodes_count; ++n) {
      const cgltf_node& node = data->nodes[n];
      if (!node.mesh) continue;
      float worldMat[16]{};
      cgltf_node_transform_world(&node, worldMat);
      for (cgltf_size p = 0; p < node.mesh->primitives_count; ++p) {
        appendPrimitive(node.mesh->primitives[p], worldMat);
      }
    }
  } else {
    const float identity[16] = {
        1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1};
    for (cgltf_size m = 0; m < data->meshes_count; ++m) {
      for (cgltf_size p = 0; p < data->meshes[m].primitives_count; ++p) {
        appendPrimitive(data->meshes[m].primitives[p], identity);
      }
    }
  }

  cgltf_free(data);
  if (outScene.submeshes.empty()) {
    outError = "glTF contains no triangle primitives: " + filePath;
    return false;
  }
  return true;
}

inline const char* SkipWs(const char* p) {
  while (*p == ' ' || *p == '\t') ++p;
  return p;
}

inline int32_t ParseFastInt(const char*& p) {
  int32_t sign = 1;
  if (*p == '-') { sign = -1; ++p; }
  else if (*p == '+') { ++p; }
  int32_t val = 0;
  while (*p >= '0' && *p <= '9') {
    val = val * 10 + (*p - '0');
    ++p;
  }
  return sign * val;
}

inline float ParseFastFloat(const char*& p) {
  p = SkipWs(p);
  char* end = nullptr;
  const float v = std::strtof(p, &end);
  if (end && end != p) p = end;
  return v;
}

bool ImportObj(const std::string& filePath,
               SourceScene& outScene,
               std::string& outError) {
  FILE* fp = nullptr;
#if defined(_MSC_VER)
  fopen_s(&fp, filePath.c_str(), "rb");
#else
  fp = std::fopen(filePath.c_str(), "rb");
#endif
  if (!fp) {
    outError = "Failed to open OBJ file: " + filePath;
    return false;
  }
  std::vector<char> ioBuf(4u * 1024u * 1024u);
  std::setvbuf(fp, ioBuf.data(), _IOFBF, ioBuf.size());

  std::vector<float> pos;
  std::vector<float> norm;
  std::vector<float> uv;
  outScene.materials.clear();
  outScene.materials.push_back({"default", CVG_ALPHA_OPAQUE, 0.5f, false});
  std::unordered_map<std::string, uint32_t> matNameMap{{"default", 0u}};
  uint32_t currentMat = 0u;
  outScene.submeshes.clear();
  outScene.submeshes.resize(1);
  outScene.submeshes[0].materialSlot = 0u;
  bool anyNormal = false;

  char lineBuf[4096];
  std::vector<SourceVertex> faceVerts;
  faceVerts.reserve(16);

  while (std::fgets(lineBuf, sizeof(lineBuf), fp)) {
    const char* p = SkipWs(lineBuf);
    if (*p == '\0' || *p == '#' || *p == '\r' || *p == '\n') continue;

    if (p[0] == 'v' && (p[1] == ' ' || p[1] == '\t')) {
      p += 2;
      const float x = ParseFastFloat(p);
      const float y = ParseFastFloat(p);
      const float z = ParseFastFloat(p);
      pos.push_back(x); pos.push_back(y); pos.push_back(z);
    } else if (p[0] == 'v' && p[1] == 'n' && (p[2] == ' ' || p[2] == '\t')) {
      p += 3;
      const float x = ParseFastFloat(p);
      const float y = ParseFastFloat(p);
      const float z = ParseFastFloat(p);
      norm.push_back(x); norm.push_back(y); norm.push_back(z);
      anyNormal = true;
    } else if (p[0] == 'v' && p[1] == 't' && (p[2] == ' ' || p[2] == '\t')) {
      p += 3;
      const float u = ParseFastFloat(p);
      const float v = ParseFastFloat(p);
      uv.push_back(u); uv.push_back(v);
      outScene.hasUv0 = true;
    } else if (p[0] == 'f' && (p[1] == ' ' || p[1] == '\t')) {
      p += 2;
      faceVerts.clear();
      const int32_t pCount = static_cast<int32_t>(pos.size() / 3u);
      const int32_t tCount = static_cast<int32_t>(uv.size() / 2u);
      const int32_t nCount = static_cast<int32_t>(norm.size() / 3u);

      while (true) {
        p = SkipWs(p);
        if (*p == '\0' || *p == '\r' || *p == '\n') break;
        int32_t pi = ParseFastInt(p);
        int32_t ti = 0;
        int32_t ni = 0;
        if (*p == '/') {
          ++p;
          if (*p != '/' && *p != ' ' && *p != '\t' && *p != '\r' && *p != '\n' && *p != '\0') {
            ti = ParseFastInt(p);
          }
          if (*p == '/') {
            ++p;
            if (*p != ' ' && *p != '\t' && *p != '\r' && *p != '\n' && *p != '\0') {
              ni = ParseFastInt(p);
            }
          }
        }
        while (*p != '\0' && *p != ' ' && *p != '\t' && *p != '\r' && *p != '\n') ++p;

        pi = pi < 0 ? (pCount + pi) : (pi - 1);
        ti = ti == 0 ? -1 : (ti < 0 ? (tCount + ti) : (ti - 1));
        ni = ni == 0 ? -1 : (ni < 0 ? (nCount + ni) : (ni - 1));
        if (pi < 0 || pi >= pCount) continue;

        SourceVertex sv{};
        sv.px = pos[static_cast<size_t>(pi) * 3u + 0u];
        sv.py = pos[static_cast<size_t>(pi) * 3u + 1u];
        sv.pz = pos[static_cast<size_t>(pi) * 3u + 2u];
        if (ni >= 0 && ni < nCount) {
          sv.nx = norm[static_cast<size_t>(ni) * 3u + 0u];
          sv.ny = norm[static_cast<size_t>(ni) * 3u + 1u];
          sv.nz = norm[static_cast<size_t>(ni) * 3u + 2u];
        }
        if (ti >= 0 && ti < tCount) {
          sv.u = uv[static_cast<size_t>(ti) * 2u + 0u];
          sv.v = uv[static_cast<size_t>(ti) * 2u + 1u];
        }
        faceVerts.push_back(sv);
      }

      if (faceVerts.size() >= 3u) {
        auto& sub = outScene.submeshes[currentMat];
        const uint32_t base = static_cast<uint32_t>(sub.vertices.size());
        for (const auto& sv : faceVerts) sub.vertices.push_back(sv);
        for (size_t k = 1u; k + 1u < faceVerts.size(); ++k) {
          sub.indices.push_back(base);
          sub.indices.push_back(base + static_cast<uint32_t>(k));
          sub.indices.push_back(base + static_cast<uint32_t>(k + 1u));
        }
      }
    } else if (std::strncmp(p, "usemtl", 6) == 0 && (p[6] == ' ' || p[6] == '\t')) {
      p = SkipWs(p + 6);
      const char* end = p;
      while (*end != '\0' && *end != ' ' && *end != '\t' && *end != '\r' && *end != '\n') ++end;
      std::string name(p, static_cast<size_t>(end - p));
      if (!name.empty()) {
        auto it = matNameMap.find(name);
        if (it == matNameMap.end()) {
          currentMat = static_cast<uint32_t>(outScene.materials.size());
          matNameMap[name] = currentMat;
          outScene.materials.push_back({name, CVG_ALPHA_OPAQUE, 0.5f, false});
          outScene.submeshes.push_back(SourceSubmesh{currentMat, {}, {}});
        } else {
          currentMat = it->second;
        }
      }
    }
  }
  std::fclose(fp);

  outScene.submeshes.erase(
      std::remove_if(outScene.submeshes.begin(), outScene.submeshes.end(),
                     [](const SourceSubmesh& s) { return s.indices.size() < 3u; }),
      outScene.submeshes.end());
  if (outScene.submeshes.empty()) {
    outError = "OBJ contains no triangles: " + filePath;
    return false;
  }
  // Compact unused default material if all geometry used explicit usemtl slots.
  if (outScene.materials.size() > 1u && outScene.submeshes[0].materialSlot > 0u) {
    std::vector<SourceMaterial> compactMats;
    for (auto& sub : outScene.submeshes) {
      const uint32_t newSlot = static_cast<uint32_t>(compactMats.size());
      compactMats.push_back(outScene.materials[sub.materialSlot]);
      sub.materialSlot = newSlot;
    }
    outScene.materials = std::move(compactMats);
  }
  if (!anyNormal) {
    for (auto& sub : outScene.submeshes) ComputeMissingNormals(sub);
  }
  return true;
}

bool ImportPly(const std::string& filePath,
               SourceScene& outScene,
               std::string& outError) {
  std::ifstream in(filePath, std::ios::binary);
  if (!in) {
    outError = "Failed to open PLY file: " + filePath;
    return false;
  }
  std::string line;
  if (!std::getline(in, line) || line.rfind("ply", 0) != 0) {
    outError = "Invalid PLY magic header: " + filePath;
    return false;
  }
  bool binaryLe = false;
  size_t vertCount = 0u;
  size_t faceCount = 0u;
  enum class Section { None, Vertex, Face };
  Section sec = Section::None;
  struct Prop { std::string name; std::string type; };
  std::vector<Prop> vertProps;
  while (std::getline(in, line)) {
    if (!line.empty() && line.back() == '\r') line.pop_back();
    if (line == "end_header") break;
    std::istringstream iss(line);
    std::string tok;
    iss >> tok;
    if (tok == "format") {
      std::string fmt;
      iss >> fmt;
      if (fmt == "binary_little_endian") binaryLe = true;
      else if (fmt != "ascii") {
        outError = "Unsupported PLY format: " + fmt;
        return false;
      }
    } else if (tok == "element") {
      std::string elem;
      size_t count = 0u;
      iss >> elem >> count;
      if (elem == "vertex") { sec = Section::Vertex; vertCount = count; }
      else if (elem == "face") { sec = Section::Face; faceCount = count; }
      else { sec = Section::None; }
    } else if (tok == "property" && sec == Section::Vertex) {
      std::string type, name;
      iss >> type >> name;
      vertProps.push_back({name, type});
    }
  }
  if (vertCount == 0u || faceCount == 0u) {
    outError = "PLY missing vertices or faces: " + filePath;
    return false;
  }

  outScene.materials = {{"default", CVG_ALPHA_OPAQUE, 0.5f, false}};
  outScene.submeshes.assign(1u, SourceSubmesh{0u, {}, {}});
  SourceSubmesh& sub = outScene.submeshes[0];
  sub.vertices.resize(vertCount);
  sub.indices.reserve(faceCount * 3u);
  bool hasNormals = false;

  auto propSize = [](const std::string& t) -> size_t {
    if (t == "double" || t == "float64") return 8u;
    if (t == "float" || t == "float32" || t == "int" || t == "int32" || t == "uint" || t == "uint32") return 4u;
    if (t == "short" || t == "int16" || t == "ushort" || t == "uint16") return 2u;
    return 1u;
  };

  if (!binaryLe) {
    for (size_t v = 0; v < vertCount; ++v) {
      SourceVertex sv{};
      for (const auto& p : vertProps) {
        double val = 0.0;
        in >> val;
        if (p.name == "x") sv.px = static_cast<float>(val);
        else if (p.name == "y") sv.py = static_cast<float>(val);
        else if (p.name == "z") sv.pz = static_cast<float>(val);
        else if (p.name == "nx") { sv.nx = static_cast<float>(val); hasNormals = true; }
        else if (p.name == "ny") { sv.ny = static_cast<float>(val); hasNormals = true; }
        else if (p.name == "nz") { sv.nz = static_cast<float>(val); hasNormals = true; }
        else if (p.name == "u" || p.name == "s") { sv.u = static_cast<float>(val); outScene.hasUv0 = true; }
        else if (p.name == "v" || p.name == "t") { sv.v = static_cast<float>(val); outScene.hasUv0 = true; }
      }
      sub.vertices[v] = sv;
    }
    for (size_t f = 0; f < faceCount; ++f) {
      uint32_t n = 0u;
      in >> n;
      std::vector<uint32_t> idx(n);
      for (uint32_t k = 0; k < n; ++k) in >> idx[k];
      for (uint32_t k = 1u; k + 1u < n; ++k) {
        sub.indices.push_back(idx[0]);
        sub.indices.push_back(idx[k]);
        sub.indices.push_back(idx[k + 1u]);
      }
    }
  } else {
    for (size_t v = 0; v < vertCount; ++v) {
      SourceVertex sv{};
      for (const auto& p : vertProps) {
        const size_t sz = propSize(p.type);
        uint8_t buf[8]{};
        in.read(reinterpret_cast<char*>(buf), static_cast<std::streamsize>(sz));
        float fval = 0.0f;
        if (p.type == "float" || p.type == "float32") {
          std::memcpy(&fval, buf, 4u);
        } else if (p.type == "double" || p.type == "float64") {
          double dv = 0.0;
          std::memcpy(&dv, buf, 8u);
          fval = static_cast<float>(dv);
        }
        if (p.name == "x") sv.px = fval;
        else if (p.name == "y") sv.py = fval;
        else if (p.name == "z") sv.pz = fval;
        else if (p.name == "nx") { sv.nx = fval; hasNormals = true; }
        else if (p.name == "ny") { sv.ny = fval; hasNormals = true; }
        else if (p.name == "nz") { sv.nz = fval; hasNormals = true; }
        else if (p.name == "u" || p.name == "s") { sv.u = fval; outScene.hasUv0 = true; }
        else if (p.name == "v" || p.name == "t") { sv.v = fval; outScene.hasUv0 = true; }
      }
      sub.vertices[v] = sv;
    }
    for (size_t f = 0; f < faceCount; ++f) {
      uint8_t n = 0u;
      in.read(reinterpret_cast<char*>(&n), 1);
      std::vector<uint32_t> idx(n);
      in.read(reinterpret_cast<char*>(idx.data()), static_cast<std::streamsize>(n * 4u));
      for (uint32_t k = 1u; k + 1u < n; ++k) {
        sub.indices.push_back(idx[0]);
        sub.indices.push_back(idx[k]);
        sub.indices.push_back(idx[k + 1u]);
      }
    }
  }
  if (!hasNormals) ComputeMissingNormals(sub);
  return !sub.indices.empty();
}

} // namespace

bool ImportMeshFile(const std::string& filePath,
                    SourceScene& outScene,
                    std::string& outError) {
  const std::string ext = LowerExtension(filePath);
  if (ext == ".gltf" || ext == ".glb") {
    return ImportGltf(filePath, outScene, outError);
  }
  if (ext == ".obj") {
    return ImportObj(filePath, outScene, outError);
  }
  if (ext == ".ply") {
    return ImportPly(filePath, outScene, outError);
  }
  outError = "Unsupported input format '" + ext + "' (supported: .glb, .gltf, .obj, .ply)";
  return false;
}

bool GenerateProceduralScene(uint32_t targetTriangles,
                             uint32_t materialCount,
                             SourceScene& outScene,
                             bool skinned,
                             uint32_t boneCount) {
  const uint32_t mats = std::max(1u, std::min(16u, materialCount));
  const uint32_t trisPerMat = std::max(256u, targetTriangles / mats);
  // Each subdivided displaced terrain/torus patch has 2 * seg * seg triangles.
  const uint32_t seg = std::max(12u, static_cast<uint32_t>(std::sqrt(static_cast<double>(trisPerMat) * 0.5)));
  const uint32_t safeBones = skinned ? std::max(2u, std::min(256u, boneCount)) : 0u;

  outScene.materials.clear();
  outScene.submeshes.clear();
  outScene.hasUv0 = true;
  outScene.hasSkinning = skinned;
  outScene.boneCount = safeBones;

  constexpr float kTwoPi = 6.28318530718f;
  for (uint32_t m = 0; m < mats; ++m) {
    outScene.materials.push_back(
        {"proc_mat_" + std::to_string(m), CVG_ALPHA_OPAQUE, 0.5f, false});
    SourceSubmesh sub{};
    sub.materialSlot = m;
    const uint32_t cols = seg + 1u;
    const uint32_t rows = seg + 1u;
    sub.vertices.resize(static_cast<size_t>(cols) * rows);
    sub.indices.reserve(static_cast<size_t>(seg) * seg * 6u);

    const float offsetX = static_cast<float>(m % 4u) * 6.0f;
    const float offsetZ = static_cast<float>(m / 4u) * 6.0f;
    for (uint32_t y = 0; y < rows; ++y) {
      const float v = static_cast<float>(y) / static_cast<float>(seg);
      const float phi = (y == seg) ? 0.0f : (v * kTwoPi);
      for (uint32_t x = 0; x < cols; ++x) {
        const float u = static_cast<float>(x) / static_cast<float>(seg);
        const float theta = (x == seg) ? 0.0f : (u * kTwoPi);
        const float rMinor = 0.65f + 0.12f * std::sin(theta * 5.0f + phi * 3.0f);
        const float rMajor = 1.85f;
        const float cosP = std::cos(phi);
        const float sinP = std::sin(phi);
        const float cosT = std::cos(theta);
        const float sinT = std::sin(theta);
        const float rr = rMajor + rMinor * cosP;
        SourceVertex sv{};
        sv.px = offsetX + rr * cosT;
        sv.py = rMinor * sinP;
        sv.pz = offsetZ + rr * sinT;
        sv.nx = cosP * cosT;
        sv.ny = sinP;
        sv.nz = cosP * sinT;
        sv.u = u * 4.0f;
        sv.v = v * 4.0f;
        if (skinned) {
          const float bonePhase = 0.5f - 0.5f * cosP;
          const float bonePos = bonePhase * static_cast<float>(safeBones - 1u);
          const uint32_t b0 = std::min(safeBones - 1u, static_cast<uint32_t>(std::floor(bonePos)));
          const uint32_t b1 = std::min(safeBones - 1u, b0 + 1u);
          const float t = bonePos - static_cast<float>(b0);
          sv.joints[0] = static_cast<uint16_t>(b0);
          sv.joints[1] = static_cast<uint16_t>(b1);
          sv.joints[2] = static_cast<uint16_t>(b0 > 0u ? b0 - 1u : b0);
          sv.joints[3] = static_cast<uint16_t>(b1 + 1u < safeBones ? b1 + 1u : b1);
          sv.weights[0] = (1.0f - t) * 0.85f;
          sv.weights[1] = t * 0.85f;
          sv.weights[2] = 0.075f;
          sv.weights[3] = 0.075f;
        }
        sub.vertices[static_cast<size_t>(y) * cols + x] = sv;
      }
    }
    for (uint32_t y = 0; y < seg; ++y) {
      for (uint32_t x = 0; x < seg; ++x) {
        const uint32_t a = y * cols + x;
        const uint32_t b = a + 1u;
        const uint32_t c = (y + 1u) * cols + x;
        const uint32_t d = c + 1u;
        // CCW winding
        sub.indices.push_back(a); sub.indices.push_back(c); sub.indices.push_back(b);
        sub.indices.push_back(b); sub.indices.push_back(c); sub.indices.push_back(d);
      }
    }
    outScene.submeshes.push_back(std::move(sub));
  }
  return true;
}

} // namespace cvg
