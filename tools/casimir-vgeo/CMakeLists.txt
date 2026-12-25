cmake_minimum_required(VERSION 3.20)
project(casimir_vgeo VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

file(GLOB MESHOPT_SOURCES "${CMAKE_CURRENT_SOURCE_DIR}/third_party/meshoptimizer/src/*.cpp")

add_library(meshoptimizer_static STATIC ${MESHOPT_SOURCES})
target_include_directories(meshoptimizer_static PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/third_party/meshoptimizer/src")

add_executable(casimir-vgeo
  src/main.cpp
  src/mesh_importer.cpp
  src/cvg_builder.cpp
  src/cvg_verifier.cpp
)
target_link_libraries(casimir-vgeo PRIVATE meshoptimizer_static)
target_include_directories(casimir-vgeo PRIVATE
  "${CMAKE_CURRENT_SOURCE_DIR}/src"
  "${CMAKE_CURRENT_SOURCE_DIR}/third_party/meshoptimizer"
  "${CMAKE_CURRENT_SOURCE_DIR}/third_party/cgltf"
)
if(MSVC)
  target_compile_options(casimir-vgeo PRIVATE /W4 /WX /O2 /EHsc /utf-8)
else()
  target_compile_options(casimir-vgeo PRIVATE -Wall -Wextra -Werror -O3)
endif()
