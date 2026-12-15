cmake_minimum_required(VERSION 3.16)
project(tdocut_core_engine VERSION 1.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(tdocut_core_engine SHARED
  tdocut_core_engine.cpp
  tdocut_core_engine.hpp
)

target_include_directories(tdocut_core_engine PUBLIC
  ${CMAKE_CURRENT_SOURCE_DIR}
)

add_executable(tdocut_cpp_selftest
  tdocut_cpp_selftest.cpp
  tdocut_core_engine.cpp
  tdocut_core_engine.hpp
)

target_include_directories(tdocut_cpp_selftest PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}
)

if (MSVC)
  target_compile_options(tdocut_core_engine PRIVATE /W4 /O2)
  target_compile_options(tdocut_cpp_selftest PRIVATE /W4 /O2)
else()
  target_compile_options(tdocut_core_engine PRIVATE -Wall -Wextra -Wpedantic -O3)
  target_compile_options(tdocut_cpp_selftest PRIVATE -Wall -Wextra -Wpedantic -O3)
endif()

enable_testing()
add_test(NAME tdocut_cpp_selftest COMMAND tdocut_cpp_selftest)
