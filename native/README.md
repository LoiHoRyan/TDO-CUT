# TDO CUT Native Modules (C++20 + C# .NET)

These native sources mirror TDO CUT Web Studio's color LUT, chroma key, scene histogram, and batch FFmpeg command pipeline for local Windows/macOS/Linux desktop tooling. They are intentionally excluded from Vite/Vercel builds so cloud deployments remain zero-dependency.

## 1. Build C++20 Core Engine (`tdocut_core_engine`)

Exports ABI functions including `CoreEngine_DetectSceneCutHistogram`, `CoreEngine_ApplyChromaKeyRgba`, `CoreEngine_ParseCubeLut`, `CoreEngine_ApplyCubeLutRgba`, `CoreEngine_ApplyBiquadEq3Band`, `CoreEngine_ComputeStabilizeZoom`, `CoreEngine_ComputeMotifMetrics`, `CoreEngine_ComputeLufsGainScalar`, `CoreEngine_AlignSfxStartToImpact`, `CoreEngine_ApplyDeterministicGrain`, `CoreEngine_ApplyAlphaEdgeFeather`, and `CoreEngine_ComputeClipHash64`.

```bash
cmake -S native/cpp -B native/cpp/build
cmake --build native/cpp/build --config Release
```

## 2. Build & Run C# .NET P/Invoke Host (`TdoCutHost`)

```bash
dotnet build native/csharp/TdoCutHost.csproj
dotnet run --project native/csharp/TdoCutHost.csproj -- --self-test
dotnet run --project native/csharp/TdoCutHost.csproj -- --probe-native
dotnet run --project native/csharp/TdoCutHost.csproj -- --validate path/to/project.json
dotnet run --project native/csharp/TdoCutHost.csproj -- --export-edl path/to/project.json 30
dotnet run --project native/csharp/TdoCutHost.csproj -- --chapters path/to/project.json
dotnet run --project native/csharp/TdoCutHost.csproj -- --diff before.json after.json
dotnet run --project native/csharp/TdoCutHost.csproj -- --balance-captions "Long Vietnamese sentence to split neatly"
dotnet run --project native/csharp/TdoCutHost.csproj -- --ffprobe media.mp4
```
