import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  FileText,
  FolderOpen,
  HelpCircle,
  Home,
  Info,
  Keyboard,
  Loader2,
  Maximize2,
  Minus,
  Moon,
  Play,
  Plus,
  Scale,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { sendDesktopHostCommand } from '../lib/apiBase';
import type { AppLanguage, StudioThemeMode } from '../utils/timelineEngine';

interface DesktopFramelessTitleBarProps {
  themeMode: StudioThemeMode;
  language: AppLanguage;
  activeView: 'home' | 'workstation' | 'pyqt_source' | 'admin';
  projectName: string;
  onChangeProjectName: (name: string) => void;
  statusToast?: string | null;
  isSyncingProjects: boolean;
  isAuthenticated: boolean;
  isAiDirectorOpen?: boolean;
  hasProjects?: boolean;
  appVersion?: string;
  availableUpdateVersion?: string | null;
  onOpenUpdatePrompt?: () => void;
  authNavbarNode?: React.ReactNode;
  onGoHome: () => void;
  onOpenEditor?: () => void;
  onNewProject: () => void;
  onImportMedia: () => void;
  onSaveProject: () => void;
  onExportVideo: () => void;
  onUndo: () => void;
  onToggleTheme: () => void;
  onToggleAiDirector?: () => void;
  onOpenMatrixBatch?: () => void;
  onOpenProjectDetails?: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  onOpenLegalPage: (page: 'terms' | 'privacy' | 'licenses') => void;
}

type DesktopMenuId = 'file' | 'edit' | 'view' | 'help' | null;

export const DesktopFramelessTitleBar: React.FC<DesktopFramelessTitleBarProps> = ({
  themeMode,
  language,
  activeView,
  projectName,
  onChangeProjectName,
  statusToast,
  isSyncingProjects,
  isAuthenticated,
  isAiDirectorOpen = false,
  hasProjects = false,
  appVersion = '1.0.0',
  availableUpdateVersion = null,
  onOpenUpdatePrompt,
  authNavbarNode,
  onGoHome,
  onOpenEditor,
  onNewProject,
  onImportMedia,
  onSaveProject,
  onExportVideo,
  onUndo,
  onToggleTheme,
  onToggleAiDirector,
  onOpenMatrixBatch,
  onOpenProjectDetails,
  onOpenSettings,
  onOpenShortcuts,
  onOpenLegalPage,
}) => {
  const isEn = language === 'en';
  const isLight = themeMode === 'light';
  const [openMenu, setOpenMenu] = useState<DesktopMenuId>(null);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onWebViewMessage = (event: any) => {
      const data = event?.data;
      if (data && typeof data === 'object' && data.type === 'window-state') {
        setIsMaximized(Boolean(data.maximized));
      }
    };
    const wv = (window as unknown as { chrome?: { webview?: any } }).chrome?.webview;
    wv?.addEventListener?.('message', onWebViewMessage);
    return () => {
      wv?.removeEventListener?.('message', onWebViewMessage);
    };
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const close = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [openMenu]);

  const noDragStyle = { WebkitAppRegion: 'no-drag' } as React.CSSProperties;
  const dragStyle = { WebkitAppRegion: 'drag' } as React.CSSProperties;

  const menuItemCls = `w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-3 cursor-pointer transition-colors ${
    isLight
      ? 'text-[#0F172A] hover:bg-[#F1F5F9]'
      : 'text-[#E4E4E7] hover:bg-[#1E222E] hover:text-white'
  }`;

  const dropdownBoxCls = `absolute left-0 top-8 w-56 rounded-lg border shadow-2xl py-1 z-[200] ${
    isLight
      ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
      : 'bg-[#151720] border-[#2A2E3D] text-[#E4E4E7]'
  }`;

  const menuBtnCls = (id: DesktopMenuId) =>
    `px-2 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
      openMenu === id
        ? isLight
          ? 'bg-[#E2E8F0] text-[#0F172A]'
          : 'bg-[#222634] text-white'
        : isLight
        ? 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
        : 'text-[#A1A1AA] hover:text-white hover:bg-[#1B1E29]'
    }`;

  return (
    <div
      data-testid="desktop-frameless-titlebar"
      className={`h-10 w-full max-w-full overflow-visible shrink-0 flex items-center justify-between pl-2.5 pr-0 border-b select-none z-[120] ${
        isLight
          ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
          : 'bg-[#0C0D12] border-[#1D202A] text-[#E4E4E7]'
      }`}
    >
      {/* Left: Crisp Logo + Native Menu Bar + Project Name */}
      <div className="flex items-center gap-2 min-w-0" style={noDragStyle}>
        <button
          type="button"
          onClick={onGoHome}
          title="TDOCUT Studio"
          className="flex items-center gap-1.5 pr-1 cursor-pointer shrink-0"
        >
          <img
            src="/assets/logo.png"
            alt="TDOCUT"
            className="w-5 h-5 rounded object-contain bg-white p-0.5 shrink-0"
          />
          <span className={`font-extrabold text-xs tracking-tight ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
            TDOCUT
          </span>
        </button>

        {/* Native-Style Top Menus: File / Edit / View / Help */}
        <div ref={menuContainerRef} className="hidden sm:flex items-center gap-0.5 relative">
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'file' ? null : 'file'))}
              className={menuBtnCls('file')}
            >
              {isEn ? 'File' : 'Tệp'}
            </button>
            {openMenu === 'file' && (
              <div className={dropdownBoxCls}>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onGoHome();
                  }}
                  className={menuItemCls}
                >
                  <span className="flex items-center gap-2">
                    <Home className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Home Hub' : 'Trang chủ'}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onNewProject();
                  }}
                  className={menuItemCls}
                >
                  <span className="flex items-center gap-2">
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isEn ? 'New Project' : 'Dự án mới'}</span>
                  </span>
                  <span className="text-[10px] opacity-60 font-mono">Ctrl+N</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onImportMedia();
                  }}
                  className={menuItemCls}
                >
                  <span className="flex items-center gap-2">
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Import Media' : 'Nhập phương tiện'}</span>
                  </span>
                  <span className="text-[10px] opacity-60 font-mono">Ctrl+I</span>
                </button>
                {(activeView === 'workstation' || activeView === 'pyqt_source') && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onSaveProject();
                      }}
                      className={menuItemCls}
                    >
                      <span className="flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Save Project (.tdocut.json)' : 'Lưu dự án (.tdocut.json)'}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onExportVideo();
                      }}
                      className={menuItemCls}
                    >
                      <span className="flex items-center gap-2">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Export Video' : 'Xuất Video'}</span>
                      </span>
                      <span className="text-[10px] opacity-60 font-mono">Ctrl+E</span>
                    </button>
                    {onOpenMatrixBatch && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onOpenMatrixBatch();
                        }}
                        className={menuItemCls}
                      >
                        <span className="flex items-center gap-2">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Matrix Batch Generator' : 'Công cụ AI hàng loạt'}</span>
                        </span>
                      </button>
                    )}
                    {onOpenProjectDetails && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onOpenProjectDetails();
                        }}
                        className={menuItemCls}
                      >
                        <span className="flex items-center gap-2">
                          <Info className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Project Info' : 'Chi tiết dự án'}</span>
                        </span>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'edit' ? null : 'edit'))}
              className={menuBtnCls('edit')}
            >
              {isEn ? 'Edit' : 'Chỉnh sửa'}
            </button>
            {openMenu === 'edit' && (
              <div className={dropdownBoxCls}>
                <button
                  type="button"
                  disabled={activeView !== 'workstation' && activeView !== 'pyqt_source'}
                  onClick={() => {
                    setOpenMenu(null);
                    onUndo();
                  }}
                  className={`${menuItemCls} disabled:opacity-40 disabled:cursor-not-allowed`}
                >
                  <span className="flex items-center gap-2">
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Undo' : 'Hoàn tác'}</span>
                  </span>
                  <span className="text-[10px] opacity-60 font-mono">Ctrl+Z</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenSettings();
                  }}
                  className={menuItemCls}
                >
                  <span className="flex items-center gap-2">
                    <Settings className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Preferences & Language' : 'Cài đặt & Ngôn ngữ'}</span>
                  </span>
                </button>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'view' ? null : 'view'))}
              className={menuBtnCls('view')}
            >
              {isEn ? 'View' : 'Hiển thị'}
            </button>
            {openMenu === 'view' && (
              <div className={dropdownBoxCls}>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onToggleTheme();
                  }}
                  className={menuItemCls}
                >
                  <span className="flex items-center gap-2">
                    {isLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                    <span>
                      {isLight
                        ? isEn
                          ? 'Switch to Dark Mode'
                          : 'Chuyển sang Giao diện Tối'
                        : isEn
                        ? 'Switch to Light Mode'
                        : 'Chuyển sang Giao diện Sáng'}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    sendDesktopHostCommand('window-maximize');
                  }}
                  className={menuItemCls}
                >
                  <span className="flex items-center gap-2">
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Toggle Maximize' : 'Phóng to / Thu nhỏ'}</span>
                  </span>
                </button>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'help' ? null : 'help'))}
              className={menuBtnCls('help')}
            >
              {isEn ? 'Help' : 'Trợ giúp'}
            </button>
            {openMenu === 'help' && (
              <div className={dropdownBoxCls}>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenShortcuts();
                  }}
                  className={menuItemCls}
                >
                  <span className="flex items-center gap-2">
                    <Keyboard className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Keyboard Shortcuts' : 'Phím tắt'}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenLegalPage('terms');
                  }}
                  className={menuItemCls}
                >
                  <span className="flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Terms of Service' : 'Điều khoản dịch vụ'}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenLegalPage('privacy');
                  }}
                  className={menuItemCls}
                >
                  <span className="flex items-center gap-2">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Privacy Policy' : 'Chính sách bảo mật'}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenLegalPage('licenses');
                  }}
                  className={menuItemCls}
                >
                  <span className="flex items-center gap-2">
                    <Scale className="w-3.5 h-3.5" />
                    <span>{isEn ? 'EULA & Licenses' : 'EULA & Giấy phép'}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenSettings();
                  }}
                  className={menuItemCls}
                >
                  <span className="flex items-center gap-2">
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>{isEn ? `About TDOCUT (v${appVersion})` : `Giới thiệu TDOCUT (v${appVersion})`}</span>
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Inline Editable Project Name & Toast inside Editor */}
        {(activeView === 'workstation' || activeView === 'pyqt_source') && (
          <div className="flex items-center gap-1.5 pl-2 border-l border-[#232735]/40 min-w-0">
            {isEditingTitle ? (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  autoFocus
                  value={projectName}
                  onChange={(e) => onChangeProjectName(e.target.value)}
                  onBlur={() => setIsEditingTitle(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setIsEditingTitle(false);
                  }}
                  className={`px-2 py-0.5 text-[11px] rounded border w-36 ${
                    isLight
                      ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#141720] border-[#2E3446] text-white'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setIsEditingTitle(false)}
                  className="p-0.5 text-[#00CAE0] cursor-pointer"
                >
                  <Check className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingTitle(true)}
                title={isEn ? 'Click to rename project' : 'Bấm để đổi tên dự án'}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold truncate max-w-[170px] cursor-pointer ${
                  isLight ? 'hover:bg-[#E2E8F0] text-[#0F172A]' : 'hover:bg-[#1B1E28] text-[#D4D4D8]'
                }`}
              >
                <span data-testid="top-header-project-title">
                  {projectName || (isEn ? 'Untitled Project' : 'Dự án mới')}
                </span>
              </button>
            )}
            {statusToast && (
              <span
                className={`hidden xl:inline-block px-2 py-0.5 text-[10px] font-medium border rounded truncate max-w-[240px] ${
                  isLight
                    ? 'bg-[#ECFEFF] text-[#0F766E] border-[#A5F3FC]'
                    : 'bg-[#1A1C24] text-[#D4D4D8] border-[#2B2E3C]'
                }`}
              >
                {statusToast}
              </span>
            )}
          </div>
        )}
        {activeView === 'admin' && (
          <span className="px-2 py-0.5 rounded bg-[#00CAE0]/15 text-[#00CAE0] border border-[#00CAE0]/30 text-[10px] font-bold uppercase tracking-wider">
            Admin
          </span>
        )}
      </div>

      {/* Middle Drag Area */}
      <div
        style={dragStyle}
        onMouseDown={(e) => {
          if (e.button !== 0 || e.detail >= 2) return;
          const startX = e.clientX;
          const startY = e.clientY;
          let started = false;
          const cleanup = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', cleanup);
          };
          const onMove = (ev: MouseEvent) => {
            if (started || (ev.buttons & 1) === 0) {
              cleanup();
              return;
            }
            if (Math.hypot(ev.clientX - startX, ev.clientY - startY) >= 4) {
              started = true;
              cleanup();
              sendDesktopHostCommand('start-drag');
            }
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', cleanup);
        }}
        onDoubleClick={() => sendDesktopHostCommand('window-maximize')}
        className="flex-1 h-full min-w-[24px]"
        aria-hidden="true"
      />

      {/* Right: Update Pill + Cloud Sync + Unified Workspace Actions + Account + Native Windows Caption Controls */}
      <div className="flex items-center h-full gap-1 shrink-0" style={noDragStyle}>
        {availableUpdateVersion && onOpenUpdatePrompt && (
          <button
            type="button"
            onClick={onOpenUpdatePrompt}
            title={
              isEn
                ? `New version TDOCUT v${availableUpdateVersion} available — Click to view update`
                : `Có phiên bản mới TDOCUT v${availableUpdateVersion} — Bấm để cập nhật`
            }
            className={`hidden md:flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-semibold cursor-pointer transition-colors ${
              isLight
                ? 'bg-emerald-100 hover:bg-emerald-200 border-emerald-300 text-emerald-800'
                : 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-500/45 text-emerald-300'
            }`}
          >
            <Download className={`w-3 h-3 ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`} />
            <span>v{availableUpdateVersion}</span>
          </button>
        )}
        <div
          className={`hidden lg:flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-medium ${
            isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'
          }`}
          title={
            isSyncingProjects
              ? isEn
                ? 'Syncing projects with Neon Cloud'
                : 'Đang đồng bộ dự án với Neon DB'
              : isEn
              ? 'Local Windows Storage (%UserProfile%\\Videos\\TDOCUT) — Manual Cloud Sync'
              : 'Lưu cục bộ trên máy (%UserProfile%\\Videos\\TDOCUT) — Chỉ đồng bộ Cloud khi bấm nút'
          }
        >
          {isSyncingProjects ? (
            <>
              <Loader2 className="w-3 h-3 animate-spin text-[#00CAE0]" />
              <span>{isEn ? 'Syncing' : 'Đang đồng bộ'}</span>
            </>
          ) : (
            <>
              <Cloud className="w-3 h-3 text-emerald-400" />
              <span>
                {isEn
                  ? isAuthenticated
                    ? 'Local First'
                    : 'Local'
                  : isAuthenticated
                  ? 'Lưu trên máy'
                  : 'Cục bộ'}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isEn ? 'Switch Dark / Light Theme' : 'Đổi giao diện Sáng / Tối'}
          title={isEn ? 'Switch Dark / Light Theme' : 'Đổi giao diện Sáng / Tối'}
          className={`p-1.5 rounded border cursor-pointer transition-colors ${
            isLight
              ? 'bg-white hover:bg-[#E2E8F0] text-[#334155] border-[#CBD5E1]'
              : 'bg-[#171922] hover:bg-[#222532] text-[#D1D5DB] border-[#292D3A]'
          }`}
        >
          {isLight ? <Sun className="w-3.5 h-3.5 text-amber-500" /> : <Moon className="w-3.5 h-3.5 text-[#00CAE0]" />}
        </button>

        {(activeView === 'workstation' || activeView === 'pyqt_source') && (
          <button
            type="button"
            onClick={onOpenShortcuts}
            title={isEn ? 'Keyboard Shortcuts' : 'Phím tắt'}
            aria-label={isEn ? 'Keyboard Shortcuts' : 'Phím tắt'}
            className={`hidden md:flex p-1.5 rounded border cursor-pointer transition-colors ${
              isLight
                ? 'bg-white hover:bg-[#E2E8F0] text-[#334155] border-[#CBD5E1]'
                : 'bg-[#171922] hover:bg-[#222532] text-[#D1D5DB] border-[#292D3A]'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
          </button>
        )}

        {activeView !== 'admin' && (
          <button
            type="button"
            onClick={onOpenSettings}
            title={isEn ? 'Settings' : 'Cài đặt hệ thống'}
            aria-label={isEn ? 'Settings' : 'Cài đặt hệ thống'}
            className={`p-1.5 rounded border cursor-pointer transition-colors ${
              isLight
                ? 'bg-white hover:bg-[#E2E8F0] text-[#334155] border-[#CBD5E1]'
                : 'bg-[#171922] hover:bg-[#222532] text-[#D1D5DB] border-[#292D3A]'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        )}

        {authNavbarNode && <div className="px-0.5">{authNavbarNode}</div>}

        {activeView === 'home' && onOpenEditor && (
          <button
            type="button"
            onClick={hasProjects ? onOpenEditor : onNewProject}
            className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] rounded cursor-pointer transition-colors shadow-xs"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>{isEn ? 'Open Editor' : 'Mở trình dựng'}</span>
          </button>
        )}

        {(activeView === 'workstation' || activeView === 'pyqt_source') && (
          <>
            {onToggleAiDirector && (
              <button
                type="button"
                onClick={onToggleAiDirector}
                title="TDOCUT AI"
                className={`flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer transition-colors ${
                  isAiDirectorOpen
                    ? isLight
                      ? 'bg-[#00CAE0] border-[#00B4CC] text-[#071013]'
                      : 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                    : isLight
                    ? 'bg-white hover:bg-[#E2E8F0] text-[#0F172A] border-[#CBD5E1]'
                    : 'bg-[#171922] hover:bg-[#222532] text-[#E4E4E7] border-[#292D3A]'
                }`}
              >
                <Bot className="w-3.5 h-3.5 text-[#00CAE0]" />
                <span className="hidden sm:inline">TDOCUT AI</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSaveProject}
              title={isEn ? 'Save Project (.tdocut.json)' : 'Lưu dự án (.tdocut.json)'}
              className={`hidden md:flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer transition-colors ${
                isLight
                  ? 'bg-white hover:bg-[#E2E8F0] text-[#0F172A] border-[#CBD5E1]'
                  : 'bg-[#171922] hover:bg-[#222532] text-[#E4E4E7] border-[#292D3A]'
              }`}
            >
              <Download className="w-3 h-3 text-[#00CAE0]" />
              <span>{isEn ? 'Save' : 'Lưu'}</span>
            </button>
            <button
              type="button"
              onClick={onExportVideo}
              className="flex items-center gap-1 px-3 py-1 text-[11px] font-bold bg-[#00CAE0] hover:bg-[#00D8EE] active:bg-[#00B8CE] text-[#071013] rounded cursor-pointer transition-colors shadow-xs"
            >
              <Upload className="w-3 h-3" />
              <span>{isEn ? 'Export' : 'Xuất'}</span>
            </button>
          </>
        )}

        {activeView === 'admin' && (
          <button
            type="button"
            onClick={onGoHome}
            className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer transition-colors ${
              isLight
                ? 'bg-white hover:bg-[#E2E8F0] text-[#0F172A] border-[#CBD5E1]'
                : 'bg-[#181B24] hover:bg-[#232734] text-white border-[#2D3142]'
            }`}
          >
            <Home className="w-3 h-3 text-[#00CAE0]" />
            <span>{isEn ? 'Home' : 'Trang chủ'}</span>
          </button>
        )}

        {/* Standard Windows Caption Buttons */}
        <div className="flex items-center h-full">
          <button
            type="button"
            onClick={() => sendDesktopHostCommand('window-minimize')}
            aria-label={isEn ? 'Minimize' : 'Thu nhỏ'}
            className={`w-11 h-full flex items-center justify-center cursor-pointer transition-colors ${
              isLight ? 'hover:bg-[#E2E8F0] text-[#334155]' : 'hover:bg-white/10 text-[#D4D4D8]'
            }`}
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => sendDesktopHostCommand('window-maximize')}
            aria-label={isMaximized ? (isEn ? 'Restore' : 'Khôi phục') : isEn ? 'Maximize' : 'Phóng to'}
            className={`w-11 h-full flex items-center justify-center cursor-pointer transition-colors ${
              isLight ? 'hover:bg-[#E2E8F0] text-[#334155]' : 'hover:bg-white/10 text-[#D4D4D8]'
            }`}
          >
            {isMaximized ? (
              <Copy className="w-3 h-3" />
            ) : (
              <Square className="w-3 h-3" />
            )}
          </button>
          <button
            type="button"
            onClick={() => sendDesktopHostCommand('window-close')}
            aria-label={isEn ? 'Close' : 'Đóng'}
            className={`w-11 h-full flex items-center justify-center cursor-pointer transition-colors hover:bg-[#DC2626] hover:text-white ${
              isLight ? 'text-[#334155]' : 'text-[#D4D4D8]'
            }`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
