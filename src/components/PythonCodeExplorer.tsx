import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Check,
  Download,
  FileCode2,
  FolderTree,
  FileJson,
  PackageCheck,
  Cpu,
  Layers,
  Sparkles,
  Search,
  X,
} from 'lucide-react';
import { ARCHITECTURE_DIAGRAM, PYTHON_MODULES } from '../data/pythonSourceCode';
import requirementsTxtSrc from '../../python_src/requirements.txt?raw';

interface PythonCodeExplorerProps {
  capcutDraftJson: Record<string, unknown>;
  ffmpegCommandPreview: string;
}

const REQUIREMENTS_TXT = requirementsTxtSrc;

export const PythonCodeExplorer: React.FC<PythonCodeExplorerProps> = ({
  capcutDraftJson,
  ffmpegCommandPreview,
}) => {
  const [activeTab, setActiveTab] = useState<
    | 'cpp_core_engine'
    | 'cs_hybrid_bridge'
    | 'cs_program'
    | 'ffmpeg_engine'
    | 'test_ffmpeg_engine'
    | 'ui_main_window'
    | 'timeline_widget'
    | 'requirements'
    | 'architecture'
    | 'capcut_json'
  >('cpp_core_engine');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadedAll, setDownloadedAll] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMatchesOnly, setFilterMatchesOnly] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const downloadTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (downloadTimerRef.current !== null) window.clearTimeout(downloadTimerRef.current);
    };
  }, []);

  const getActiveContent = (): { filename: string; content: string } => {
    if (activeTab === 'requirements') {
      return {
        filename: 'requirements.txt',
        content: REQUIREMENTS_TXT,
      };
    }
    if (activeTab === 'architecture') {
      return {
        filename: 'TDO_CUT_Hybrid_Architecture.txt',
        content: `${ARCHITECTURE_DIAGRAM}\n\n# Lệnh FFmpeg Smart Matrix Render mẫu:\n${ffmpegCommandPreview}`,
      };
    }
    if (activeTab === 'capcut_json') {
      return {
        filename: 'tdo_project.json',
        content: JSON.stringify(capcutDraftJson, null, 2),
      };
    }
    const found = PYTHON_MODULES.find((m) => m.id === activeTab) || PYTHON_MODULES[0];
    return {
      filename: found.filename,
      content: found.code,
    };
  };

  const { filename, content } = getActiveContent();
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const contentLines = content.split(/\r?\n/);
  const matchLineCount = normalizedQuery
    ? contentLines.filter((l) => l.toLowerCase().includes(normalizedQuery)).length
    : 0;

  const scheduleCopiedReset = (id: string, delayMs: number) => {
    setCopiedId(id);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedId(null);
      copyTimerRef.current = null;
    }, delayMs);
  };

  const copyTextToClipboard = (text: string, badgeId: string, delayMs: number) => {
    if (!navigator.clipboard?.writeText) return;
    navigator.clipboard
      .writeText(text)
      .then(() => scheduleCopiedReset(badgeId, delayMs))
      .catch(() => {});
  };

  const handleCopy = () => {
    copyTextToClipboard(content, activeTab, 1800);
  };

  const triggerDownload = (fname: string, text: string) => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadSingle = () => {
    triggerDownload(filename, content);
  };

  const handleDownloadAllBundle = () => {
    const filesMap: Record<string, string> = {
      'requirements.txt': REQUIREMENTS_TXT,
      'tdo_project.json': JSON.stringify(capcutDraftJson, null, 2),
    };
    for (const m of PYTHON_MODULES) {
      filesMap[m.filename] = m.code;
    }
    const unpackerScript = [
      '#!/usr/bin/env python3',
      '"""TDOCUT Hybrid Native Workspace Unpacker (C++ / C# / Python / Project JSON)."""',
      'import base64',
      'import json',
      'from pathlib import Path',
      '',
      `PAYLOAD_B64 = ${JSON.stringify(
        btoa(unescape(encodeURIComponent(JSON.stringify(filesMap))))
      )}`,
      '',
      'def main():',
      '    out_dir = Path("./tdo_cut_native")',
      '    out_dir.mkdir(parents=True, exist_ok=True)',
      '    files = json.loads(base64.b64decode(PAYLOAD_B64).decode("utf-8"))',
      '    for fname, body in files.items():',
      '        target = out_dir / fname',
      '        target.write_text(body, encoding="utf-8")',
      '        print(f"Wrote {target}")',
      '',
      'if __name__ == "__main__":',
      '    main()',
    ].join('\n');

    triggerDownload('unpack_tdo_cut_native.py', unpackerScript);
    setDownloadedAll(true);
    if (downloadTimerRef.current !== null) window.clearTimeout(downloadTimerRef.current);
    downloadTimerRef.current = window.setTimeout(() => {
      setDownloadedAll(false);
      downloadTimerRef.current = null;
    }, 2500);
  };

  return (
    <section
      aria-label="Kiến trúc Hybrid TDOCUT (C++ Core, TS/C# UI, Python AI)"
      className="flex flex-col flex-1 bg-[#18181C] border border-[#2B2B30] rounded overflow-hidden"
    >
      {/* 3-Tier TDOCUT Hybrid Architecture Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 p-3 bg-[#141418] border-b border-[#2B2B30] text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('cpp_core_engine')}
          className={`text-left p-2.5 rounded border cursor-pointer transition-colors ${
            activeTab === 'cpp_core_engine'
              ? 'bg-[#00CAE0]/10 border-[#00CAE0] text-white'
              : 'bg-[#1D1D24] border-[#2E2E38] text-[#D4D4D8] hover:border-[#00CAE0]/50'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="font-bold text-[#00CAE0] flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5" />
              <span>1. C++ (Core Engine Hiệu năng)</span>
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#00CAE0]/20 text-[#00CAE0]">
              GPU / CPU Native
            </span>
          </div>
          <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
            Xử lý render video, effects, filters, giải mã/mã hóa phần cứng (NVENC/AMF/QSV) và suy luận AI thời gian thực 60 FPS không giật lag.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('cs_hybrid_bridge')}
          className={`text-left p-2.5 rounded border cursor-pointer transition-colors ${
            activeTab === 'cs_hybrid_bridge' || activeTab === 'cs_program'
              ? 'bg-[#00CAE0]/10 border-[#00CAE0] text-white'
              : 'bg-[#1D1D24] border-[#2E2E38] text-[#D4D4D8] hover:border-[#00CAE0]/50'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="font-bold text-sky-400 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              <span>2. JS/TS &amp; C# / Swift (Giao diện UI)</span>
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
              Web-Native + OS
            </span>
          </div>
          <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
            Kết hợp TypeScript/HTML/CSS với C#/.NET (Windows) hoặc Objective-C/Swift (macOS) để dựng nút bấm, thanh Multi-Track Timeline và menu mượt mà.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ffmpeg_engine')}
          className={`text-left p-2.5 rounded border cursor-pointer transition-colors ${
            activeTab === 'ffmpeg_engine' ||
            activeTab === 'ui_main_window' ||
            activeTab === 'timeline_widget' ||
            activeTab === 'test_ffmpeg_engine'
              ? 'bg-[#00CAE0]/10 border-[#00CAE0] text-white'
              : 'bg-[#1D1D24] border-[#2E2E38] text-[#D4D4D8] hover:border-[#00CAE0]/50'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="font-bold text-amber-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>3. Python (Trí tuệ nhân tạo - AI)</span>
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
              Deep Learning
            </span>
          </div>
          <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
            Huấn luyện &amp; vận hành các mô hình Deep Learning: Tự động tạo phụ đề (Auto Captions), Tách nền AI (Auto Cutout), Đọc văn bản (TTS) &amp; FFmpeg.
          </p>
        </button>
      </div>

      {/* Header Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#1F1F24] border-b border-[#2B2B30]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('cpp_core_engine')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'cpp_core_engine'
                ? 'bg-[#00CAE0] text-[#0B0E11]'
                : 'bg-[#28282E] text-[#D4D4D8] hover:text-white'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>tdocut_core_engine.cpp (C++)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('cs_hybrid_bridge')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'cs_hybrid_bridge'
                ? 'bg-[#00CAE0] text-[#0B0E11]'
                : 'bg-[#28282E] text-[#D4D4D8] hover:text-white'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>HybridUiBridge.cs (C#)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('cs_program')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'cs_program'
                ? 'bg-[#00CAE0] text-[#0B0E11]'
                : 'bg-[#28282E] text-[#D4D4D8] hover:text-white'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>Program.cs (CLI)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ffmpeg_engine')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'ffmpeg_engine'
                ? 'bg-[#00CAE0] text-[#0B0E11]'
                : 'bg-[#28282E] text-[#D4D4D8] hover:text-white'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>ffmpeg_engine.py (Python AI)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('test_ffmpeg_engine')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'test_ffmpeg_engine'
                ? 'bg-[#00CAE0] text-[#0B0E11]'
                : 'bg-[#28282E] text-[#D4D4D8] hover:text-white'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>test_ffmpeg_engine.py</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ui_main_window')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'ui_main_window'
                ? 'bg-[#00CAE0] text-[#0B0E11]'
                : 'bg-[#28282E] text-[#D4D4D8] hover:text-white'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>ui_main_window.py</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('timeline_widget')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'timeline_widget'
                ? 'bg-[#00CAE0] text-[#0B0E11]'
                : 'bg-[#28282E] text-[#D4D4D8] hover:text-white'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>timeline_widget.py</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('architecture')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'architecture'
                ? 'bg-[#00CAE0] text-[#0B0E11]'
                : 'bg-[#28282E] text-[#D4D4D8] hover:text-white'
            }`}
          >
            <FolderTree className="w-3.5 h-3.5" />
            <span>Sơ đồ Kiến trúc Hybrid</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('capcut_json')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'capcut_json'
                ? 'bg-[#00CAE0] text-[#0B0E11]'
                : 'bg-[#28282E] text-[#D4D4D8] hover:text-white'
            }`}
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>tdo_project.json</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('requirements')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'requirements'
                ? 'bg-[#00CAE0] text-[#0B0E11]'
                : 'bg-[#28282E] text-[#D4D4D8] hover:text-white'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span>requirements.txt</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm trong mã nguồn..."
              className="pl-7 pr-6 py-1 text-xs bg-[#121318] border border-[#323C54] rounded text-white placeholder-[#71717A] w-44 focus:outline-none focus:border-[#00CAE0]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setFilterMatchesOnly(false);
                }}
                className="absolute right-1.5 text-[#71717A] hover:text-white cursor-pointer"
                aria-label="Xóa tìm kiếm"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          {normalizedQuery && (
            <button
              type="button"
              onClick={() => setFilterMatchesOnly((f) => !f)}
              title="Bật/tắt lọc chỉ hiện dòng khớp"
              className={`px-2 py-1 text-[11px] font-mono rounded border cursor-pointer ${
                filterMatchesOnly
                  ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                  : 'bg-[#181920] border-[#323C54] text-[#9CA3AF]'
              }`}
            >
              {matchLineCount} khớp
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              copyTextToClipboard('dotnet run --project native/csharp/TdoCutHost.csproj -- --self-test', 'cli_cs', 1600);
            }}
            title="Sao chép lệnh test C# .NET Host"
            className="px-2 py-1 text-[10.5px] font-mono bg-[#181920] hover:bg-[#232634] text-sky-300 border border-[#323C54] rounded cursor-pointer"
          >
            {copiedId === 'cli_cs' ? 'Đã chép lệnh C#!' : '$ dotnet --self-test'}
          </button>

          <button
            type="button"
            onClick={() => {
              copyTextToClipboard('python -m unittest python_src/test_ffmpeg_engine.py', 'cli_py', 1600);
            }}
            title="Sao chép lệnh test Python FFmpeg Engine"
            className="px-2 py-1 text-[10.5px] font-mono bg-[#181920] hover:bg-[#232634] text-amber-300 border border-[#323C54] rounded cursor-pointer"
          >
            {copiedId === 'cli_py' ? 'Đã chép lệnh Py!' : '$ python unittest'}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#202636] hover:bg-[#2B3347] text-white border border-[#323C54] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedId === activeTab ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#00D2B4]" />
                <span>Đã sao chép</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Sao chép</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadSingle}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#25252B] hover:bg-[#32323A] text-white border border-[#383842] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Tải {filename}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadAllBundle}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#00CAE0] hover:bg-[#00F5D4] text-[#090D14] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{downloadedAll ? 'Đã tải trọn bộ mã nguồn!' : 'Tải trọn bộ Source Code'}</span>
          </button>
        </div>
      </div>

      {/* Code Viewport (always dark IDE theme for syntax & line-number contrast) */}
      <div data-keep-dark="true" className="flex-1 overflow-auto p-4 bg-[#0B0D13]">
        {normalizedQuery ? (
          <pre className="text-xs font-mono leading-relaxed text-[#E2E8F0]">
            {contentLines
              .map((line, idx) => ({ line, idx }))
              .filter((row) => !filterMatchesOnly || row.line.toLowerCase().includes(normalizedQuery))
              .map((row) => {
                const isHit = row.line.toLowerCase().includes(normalizedQuery);
                return (
                  <div
                    key={row.idx}
                    className={`flex gap-3 px-1.5 rounded-xs ${
                      isHit ? 'bg-[#00CAE0]/15 border-l-2 border-[#00CAE0] text-white' : ''
                    }`}
                  >
                    <span className="w-10 text-right select-none text-[#52525B] shrink-0">
                      {row.idx + 1}
                    </span>
                    <span className="whitespace-pre">{row.line}</span>
                  </div>
                );
              })}
          </pre>
        ) : (
          <pre className="text-xs font-mono leading-relaxed text-[#E2E8F0] select-all">
            <code>{content}</code>
          </pre>
        )}
      </div>
    </section>
  );
};

