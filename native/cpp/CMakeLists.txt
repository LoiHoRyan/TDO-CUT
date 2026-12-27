cmake_minimum_required(VERSION 3.16)
project(tdocut_core_engine VERSION 1.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(tdocut_core_engine SHARED
  tdocut_core_engine.cpp
  tdocut_core_engine.hpp
  tdocut_audio_dsp.hpp
  tdocut_lut_loader.hpp
  tdocut_timecode.hpp
  tdocut_keyframe_math.hpp
  tdocut_transition_blend.hpp
  tdocut_chroma_key.hpp
  tdocut_color_spaces.hpp
  tdocut_waveform_peaks.hpp
  tdocut_video_scopes.hpp
  tdocut_vfx_composite.hpp
)

target_include_directories(tdocut_core_engine PUBLIC
  ${CMAKE_CURRENT_SOURCE_DIR}
)

add_executable(tdocut_cpp_selftest
  tdocut_cpp_selftest.cpp
  tdocut_core_engine.cpp
  tdocut_core_engine.hpp
  tdocut_audio_dsp.hpp
  tdocut_lut_loader.hpp
  tdocut_timecode.hpp
  tdocut_keyframe_math.hpp
  tdocut_transition_blend.hpp
  tdocut_chroma_key.hpp
  tdocut_color_spaces.hpp
  tdocut_waveform_peaks.hpp
  tdocut_video_scopes.hpp
  tdocut_vfx_composite.hpp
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

if (WIN32 AND MINGW)
  set_target_properties(tdocut_core_engine PROPERTIES PREFIX "" IMPORT_PREFIX "")
  target_link_options(tdocut_core_engine PRIVATE -static -static-libgcc -static-libstdc++ $<$<CONFIG:Release>:-s>)
  target_link_options(tdocut_cpp_selftest PRIVATE -static -static-libgcc -static-libstdc++ $<$<CONFIG:Release>:-s>)
endif()

enable_testing()
add_test(NAME tdocut_cpp_selftest COMMAND tdocut_cpp_selftest)
