cmake_minimum_required(VERSION 3.16)
project(tdocut_core_engine VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(tdocut_core_engine SHARED
  tdocut_core_engine.cpp
)

add_executable(tdocut_cpp_selftest
  tdocut_cpp_selftest.cpp
  tdocut_core_engine.cpp
)

if (MSVC)
  target_compile_options(tdocut_core_engine PRIVATE /W4 /O2)
  target_compile_options(tdocut_cpp_selftest PRIVATE /W4 /O2)
else()
  target_compile_options(tdocut_core_engine PRIVATE -Wall -Wextra -O3)
  target_compile_options(tdocut_cpp_selftest PRIVATE -Wall -Wextra -O3)
endif()
