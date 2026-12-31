import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Plus,
  Video,
  FileText,
  Mic,
  Scissors,
  Layers,
  Folder,
  Search,
  LayoutGrid,
  List,
  LayoutTemplate,
  Trash2,
  Settings,
  Cloud,
  MoreHorizontal,
  Copy,
  Edit3,
  X,
  CheckCircle2,
  Cpu,
  HardDrive,
  Globe,
  Activity,
  Keyboard,
  Play,
  Sun,
  Moon,
  UploadCloud,
  Upload,
  Image as ImageIcon,
  Download,
  Star,
  AlertCircle,
  Loader2,
  LogOut,
  RefreshCw,
  Shield,
  ShieldCheck,
  Crown,
  KeyRound,
  Users,
  FolderKanban,
  Server,
  UserCheck,
  Lock,
  Info,
  Scale,
} from 'lucide-react';
import {
  AdminTeamPermissionsPanel,
  getAdminPermissionLabel,
} from './AdminTeamPermissionsPanel';
import {
  SubProjectItem,
  AppLanguage,
  StudioThemeMode,
  getFlagGraphicDataUrl,
  getDefaultWorkspaceProjectsDir,
  getProjectInstallDir,
  setProjectInstallDir,
  serializeTdoCutProject,
  computeActiveTimelineDurationSec,
  formatHumanDuration,
} from '../utils/timelineEngine';
import {
  getLocalCacheStats,
  getAllProjects,
  getBrowserStorageEstimate,
  pruneOrphanedMediaBlobs,
  clearMediaBlobCache,
  clearBrowserOriginCacheStorage,
  getPostgresDbStatus,
  getPostgresAdminOverview,
  syncLocalProjectsToPostgres,
  deleteProjectPermanently,
  saveProject,
  loadStudioSetting,
  saveStudioSetting,
  resetPostgresAvailability,
  getFullAdminDashboard,
  readCachedAdminDashboard,
  writeCachedAdminDashboard,
  verifyCoAdminOtp,
  confirmPrimaryTransferOtp,
  cancelPendingAdminAction,
  adminPurgeStaleProjects,
  adminDeleteProject,
  adminToggleVerifyUser,
  adminRevokeUserSessions,
  type AdminAccessInfo,
  type FullAdminDashboardResponse,
  type PendingAdminActionItem,
  type DbAdminOverviewResponse,
  type DbStatusResponse,
} from '../utils/projectDatabase';
import {
  COVER_FONTS,
  COVER_LAYOUTS,
  COVER_PALETTES,
  renderEditorialCoverDataUrl,
  resolveCoverLayout,
  resolveCoverPalette,
  type CoverFontId,
  type CoverLayoutId,
} from '../utils/editorialDesigns';
import {
  probeLocalDesktopCapabilities,
  type DesktopUpdateDownloadState,
  type LocalDesktopCapabilities,
} from '../utils/localDesktopEngine';
import type { DesktopUpdateCheckResult } from '../utils/desktopReleaseManifest';
import { isAllowedDesktopUpdateUrl } from '../utils/desktopReleaseManifest';
import { isDesktopAppShell, sendDesktopHostCommand } from '../lib/apiBase';
import {
  DEFAULT_SHORTCUT_CATALOG,
  formatShortcutCombo,
  type ShortcutPlatform,
} from '../utils/shortcutRegistry';

export type HomeQuickToolId =
  | 'long_to_shorts'
  | 'script_to_video'
  | 'tts_ai'
  | 'auto_cutout'
  | 'batch_edit';

export interface HomeTemplateSceneSlot {
  titleVi: string;
  titleEn: string;
  hintVi: string;
  hintEn: string;
  durationSec: number;
  transition?: string;
}

export interface HomeTemplatePreset {
  id: string;
  titleVi: string;
  titleEn: string;
  name?: string;
  categoryVi: string;
  categoryEn: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  durationSec: number;
  clipsCount: number;
  gradient: string;
  badgeText: string;
  layoutId: CoverLayoutId;
  paletteId: string;
  eyebrowVi: string;
  eyebrowEn: string;
  lowerThirdVi: string;
  lowerThirdEn: string;
  scenes: HomeTemplateSceneSlot[];
  sfxCues?: Array<{ presetId: string; offsetSec: number; label: string }>;
  effect?: any;
  filter?: any;
  transition?: any;
}

const STUDIO_TEMPLATES: HomeTemplatePreset[] = [
  {
    id: 'tpl-vlog-cinema',
    titleVi: 'Nhật Ký Du Lịch 24H · Film 35mm',
    titleEn: '24H Travel Diary · 35mm Film',
    categoryVi: 'Vlog / Cinema 16:9',
    categoryEn: 'Vlog / Cinema 16:9',
    aspectRatio: '16:9',
    durationSec: 20,
    clipsCount: 4,
    gradient: 'linear-gradient(135deg, #EFECE4 0%, #9A3412 100%)',
    badgeText: '35MM VLOG',
    layoutId: 'film_minimal',
    paletteId: 'warm_cream',
    eyebrowVi: 'HÀNH TRÌNH · 24 GIỜ',
    eyebrowEn: 'TRAVEL DIARY · 24H',
    lowerThirdVi: 'Quay tại Đà Lạt · Màu Kodak 2383',
    lowerThirdEn: 'Shot on Location · Kodak 2383 Grade',
    scenes: [
      { titleVi: '01 · Mở Đầu & Tiêu Đề', titleEn: '01 · Title Card', hintVi: 'Thay bằng cảnh mở đầu toàn cảnh 4s', hintEn: 'Replace with establishing wide shot', durationSec: 4, transition: 'none' },
      { titleVi: '02 · Điểm Đến Chính', titleEn: '02 · Destination', hintVi: 'Chèn cảnh di chuyển hoặc đường phố', hintEn: 'Insert street or arrival B-roll', durationSec: 6, transition: 'cross_dissolve' },
      { titleVi: '03 · Khoảnh Khắc Cận Cảnh', titleEn: '03 · Close-up Moments', hintVi: 'Chèn cảnh cà phê, ẩm thực hoặc chi tiết', hintEn: 'Insert coffee, food, or detail clips', durationSec: 6, transition: 'cross_dissolve' },
      { titleVi: '04 · Kết & Lời Nhắn', titleEn: '04 · Closing Note', hintVi: 'Chèn cảnh hoàng hôn hoặc outro kênh', hintEn: 'Insert sunset shot or channel outro', durationSec: 4, transition: 'fade_black' },
    ],
    sfxCues: [{ presetId: 'sfx-whoosh', offsetSec: 3.7, label: 'Chuyển cảnh 1' }],
    effect: 'cinema_bars',
    filter: 'kodak_2383',
    transition: 'cross_dissolve',
  },
  {
    id: 'tpl-tiktok-hook',
    titleVi: 'Shorts / Reels Bắt Hook Băng Dán 3 Giây',
    titleEn: 'Shorts / Reels 3s Tape Hook',
    categoryVi: 'TikTok / Reels 9:16',
    categoryEn: 'TikTok / Reels 9:16',
    aspectRatio: '9:16',
    durationSec: 15,
    clipsCount: 4,
    gradient: 'linear-gradient(135deg, #FACC15 0%, #141519 100%)',
    badgeText: 'HOOK 3S',
    layoutId: 'shorts_hook',
    paletteId: 'sun_yellow',
    eyebrowVi: 'MẸO DỰNG VIDEO DỌC',
    eyebrowEn: 'VERTICAL EDIT TIP',
    lowerThirdVi: 'Lưu lại để áp dụng ngay cho video sau',
    lowerThirdEn: 'Save this structure for your next Short',
    scenes: [
      { titleVi: '01 · Hook Câu Hỏi (3s)', titleEn: '01 · 3s Pattern Interrupt', hintVi: 'Cận mặt nói câu mở đầu gây tò mò', hintEn: 'Close-up opening hook statement', durationSec: 3, transition: 'none' },
      { titleVi: '02 · Vấn Đề Thực Tế', titleEn: '02 · The Problem', hintVi: 'Đưa ví dụ lỗi người xem hay gặp', hintEn: 'Show common mistake or issue', durationSec: 4, transition: 'zoom_in' },
      { titleVi: '03 · Cách Khắc Phục', titleEn: '03 · The Solution', hintVi: 'Quay màn hình hoặc thao tác trực tiếp', hintEn: 'Screen demo or direct solution', durationSec: 5, transition: 'whip_pan' },
      { titleVi: '04 · Kết Quả & Follow', titleEn: '04 · Result & CTA', hintVi: 'Hiển thị kết quả trước/sau + kêu gọi', hintEn: 'Before/After result + follow CTA', durationSec: 3, transition: 'zoom_in' },
    ],
    sfxCues: [
      { presetId: 'sfx-pop', offsetSec: 0.1, label: 'Hook Pop' },
      { presetId: 'sfx-whoosh', offsetSec: 6.7, label: 'Whip Whoosh' },
    ],
    effect: 'none',
    filter: 'vivid',
    transition: 'zoom_in',
  },
  {
    id: 'tpl-podcast-shorts',
    titleVi: 'Podcast Tạp Chí · Trích Dẫn Góc Nhìn',
    titleEn: 'Editorial Podcast · Quote Highlight',
    categoryVi: 'Podcast 9:16',
    categoryEn: 'Podcast 9:16',
    aspectRatio: '9:16',
    durationSec: 24,
    clipsCount: 3,
    gradient: 'linear-gradient(135deg, #F8F5EE 0%, #DC2626 100%)',
    badgeText: 'PODCAST',
    layoutId: 'split_editorial',
    paletteId: 'editorial_paper',
    eyebrowVi: 'TẬP #18 · GÓC NHÌN SÁNG TẠO',
    eyebrowEn: 'EP #18 · CREATOR MINDSET',
    lowerThirdVi: 'Host: Minh Quân · Khách mời: Lan Anh',
    lowerThirdEn: 'Host: Minh Quan · Guest: Lan Anh',
    scenes: [
      { titleVi: '01 · Đặt Vấn Đề Tập Mới', titleEn: '01 · Episode Setup', hintVi: 'Góc quay host giới thiệu chủ đề', hintEn: 'Host camera introducing the topic', durationSec: 7, transition: 'none' },
      { titleVi: '02 · Câu Nói Đắt Giá', titleEn: '02 · Key Takeaway Quote', hintVi: 'Góc khách mời chia sẻ quan điểm chính', hintEn: 'Guest reaction & core quote clip', durationSec: 11, transition: 'slide_left' },
      { titleVi: '03 · Câu Hỏi Thảo Luận', titleEn: '03 · Discussion Prompt', hintVi: 'Cảnh kết gợi mở bình luận bên dưới', hintEn: 'Closing prompt for viewer comments', durationSec: 6, transition: 'cross_dissolve' },
    ],
    sfxCues: [{ presetId: 'sfx-chime', offsetSec: 7.0, label: 'Quote Accent' }],
    effect: 'none',
    filter: 'kodak_2383',
    transition: 'slide_left',
  },
  {
    id: 'tpl-review-vs',
    titleVi: 'Review Công Nghệ & So Sánh Thực Tế (VS)',
    titleEn: 'Tech Review & Real Comparison (VS)',
    categoryVi: 'YouTube 16:9',
    categoryEn: 'YouTube 16:9',
    aspectRatio: '16:9',
    durationSec: 20,
    clipsCount: 4,
    gradient: 'linear-gradient(135deg, #0F1B2D 0%, #F59E0B 100%)',
    badgeText: 'REVIEW VS',
    layoutId: 'versus_split',
    paletteId: 'navy_gold',
    eyebrowVi: 'ĐÁNH GIÁ SAU 30 NGÀY',
    eyebrowEn: '30-DAY HANDS-ON TEST',
    lowerThirdVi: 'Kiểm tra pin, màn hình & hiệu năng thực tế',
    lowerThirdEn: 'Real-world battery, display & benchmark test',
    scenes: [
      { titleVi: '01 · Mở Hộp & Cảm Nhận', titleEn: '01 · First Impressions', hintVi: 'Cảnh mở hộp hoặc giới thiệu 2 máy', hintEn: 'Unboxing or dual product intro', durationSec: 4, transition: 'none' },
      { titleVi: '02 · Điểm Mạnh Vượt Trội', titleEn: '02 · Key Strengths', hintVi: 'Cận cảnh chi tiết thiết kế, màn hình', hintEn: 'Close-up build & display B-roll', durationSec: 6, transition: 'slide_left' },
      { titleVi: '03 · So Sánh A vs B', titleEn: '03 · Side-by-Side Test', hintVi: 'Đo tốc độ, camera hoặc benchmark', hintEn: 'Camera & speed side-by-side clip', durationSec: 6, transition: 'whip_pan' },
      { titleVi: '04 · Chấm Điểm & Kết Luận', titleEn: '04 · Final Verdict', hintVi: 'Nói trực diện kết luận nên mua mẫu nào', hintEn: 'Direct verdict & buying advice', durationSec: 4, transition: 'cross_dissolve' },
    ],
    sfxCues: [{ presetId: 'sfx-impact', offsetSec: 9.8, label: 'VS Drop' }],
    effect: 'none',
    filter: 'teal_orange',
    transition: 'slide_left',
  },
  {
    id: 'tpl-yt-outro',
    titleVi: 'Bản Tin Nhanh 60s & Lower-Third Chuẩn Studio',
    titleEn: '60s Fast News & Studio Lower-Third',
    categoryVi: 'YouTube 16:9',
    categoryEn: 'YouTube 16:9',
    aspectRatio: '16:9',
    durationSec: 18,
    clipsCount: 3,
    gradient: 'linear-gradient(135deg, #1C0D12 0%, #DC2626 100%)',
    badgeText: 'TIN NÓNG',
    layoutId: 'creator_bold',
    paletteId: 'crimson_news',
    eyebrowVi: 'BẢN TIN CẬP NHẬT',
    eyebrowEn: 'NEWS BRIEFING',
    lowerThirdVi: 'Tổng hợp thông tin chính xác · Cập nhật hôm nay',
    lowerThirdEn: 'Verified summary · Today briefing',
    scenes: [
      { titleVi: '01 · Tiêu Điểm Chính', titleEn: '01 · Top Headline', hintVi: 'Giới thiệu sự kiện nổi bật nhất', hintEn: 'Lead headline announcement clip', durationSec: 5, transition: 'none' },
      { titleVi: '02 · Số Liệu & Diễn Biến', titleEn: '02 · Facts & Context', hintVi: 'Chèn ảnh chụp số liệu / tư liệu', hintEn: 'Insert charts or footage', durationSec: 8, transition: 'slide_left' },
      { titleVi: '03 · Nhận Định & Đăng Ký', titleEn: '03 · Takeaway & Subscribe', hintVi: 'Tóm tắt điểm chốt + nhắc đăng ký kênh', hintEn: 'Closing summary + channel CTA', durationSec: 5, transition: 'cross_dissolve' },
    ],
    sfxCues: [{ presetId: 'sfx-whoosh', offsetSec: 4.8, label: 'News Swipe' }],
    effect: 'none',
    filter: 'imax_hdr',
    transition: 'slide_left',
  },
  {
    id: 'tpl-flash-sale',
    titleVi: 'Giới Thiệu Sản Phẩm & Ưu Đãi Thương Mại 1:1',
    titleEn: 'Product Spotlight & Promo Card 1:1',
    categoryVi: 'Quảng cáo 1:1',
    categoryEn: 'Promo Ads 1:1',
    aspectRatio: '1:1',
    durationSec: 12,
    clipsCount: 4,
    gradient: 'linear-gradient(135deg, #16191F 0%, #00CAE0 100%)',
    badgeText: 'GIẢM -50%',
    layoutId: 'tutorial_card',
    paletteId: 'mint_charcoal',
    eyebrowVi: 'ƯU ĐÃI CUỐI TUẦN',
    eyebrowEn: 'WEEKEND PROMO',
    lowerThirdVi: 'Miễn phí giao hàng toàn quốc · Bảo hành 12 tháng',
    lowerThirdEn: 'Free shipping · 12-month warranty included',
    scenes: [
      { titleVi: '01 · Nỗi Đau Thường Gặp', titleEn: '01 · Customer Pain Point', hintVi: 'Tình huống bất tiện trước khi dùng sản phẩm', hintEn: 'Before-scenario clip', durationSec: 3, transition: 'none' },
      { titleVi: '02 · Sản Phẩm Giải Quyết', titleEn: '02 · Product Hero Shot', hintVi: 'Quay sản phẩm rõ nét ở ánh sáng tốt', hintEn: 'Clean product hero footage', durationSec: 3, transition: 'zoom_in' },
      { titleVi: '03 · Điểm Khác Biệt', titleEn: '03 · Key Features', hintVi: 'Thử độ bền hoặc tính năng chính', hintEn: 'Feature demonstration clip', durationSec: 3, transition: 'slide_left' },
      { titleVi: '04 · Giá Ưu Đãi & Đặt Hàng', titleEn: '04 · Offer & Order CTA', hintVi: 'Hiện bảng giá ưu đãi + hướng dẫn mua', hintEn: 'Price offer + order instructions', durationSec: 3, transition: 'white_flash' },
    ],
    sfxCues: [{ presetId: 'sfx-pop', offsetSec: 6.0, label: 'Offer Pop' }],
    effect: 'none',
    filter: 'vivid',
    transition: 'zoom_in',
  },
];

interface HomeLauncherViewProps {
  projects: SubProjectItem[];
  activeProjectName: string;
  onOpenProject: (project: SubProjectItem) => void;
  onCreateNewProject: () => void;
  onRenameProject: (id: string, newName: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => Promise<void> | void;
  onRestoreProject: (id: string) => Promise<void> | void;
  onPermanentDeleteProject?: (id: string) => Promise<void> | void;
  onEmptyTrash?: () => Promise<void> | void;
  onStartRecordScreen: () => void;
  onOpenMatrixBatch: () => void;
  onOpenSettings: () => void;
  onBackToEditor: () => void;
  onOpenQuickTool?: (toolId: HomeQuickToolId) => void;
  onUseTemplatePreset?: (template: HomeTemplatePreset) => void;
  onSetCurrentProjectCover?: (coverDataUrl: string) => void;
  onCaptureProjectFrame?: () => string | null;
  onApplyPosterDesign?: (poster: {
    headline: string;
    subheadline?: string;
    eyebrow?: string;
    badgeText?: string;
    ratio: '16:9' | '9:16' | '1:1';
    gradient: string;
    layoutId?: CoverLayoutId;
    paletteId?: string;
    fontId?: CoverFontId;
    coverDataUrl?: string;
    cleanBackdropDataUrl?: string;
  }) => void;
  onBackupProjectsJson?: () => void;
  onImportProjectFile?: () => void;
  storageStats?: {
    usageMb: number;
    quotaMb?: number;
    usagePercent?: number;
    mediaBlobCount?: number;
    estimatedMb?: number;
  };
  onSyncProjectToCloud?: (
    project: SubProjectItem
  ) => Promise<{ ok: boolean; message?: string }> | void;
  onPullProjectsFromCloud?: () => Promise<number | void>;
  autoCloudBackup?: boolean;
  onAutoCloudBackupChange?: (enabled: boolean) => void;
  authUserId?: string | null;
  language?: AppLanguage;
  onChangeLanguage?: (lang: AppLanguage) => void;
  themeMode?: StudioThemeMode;
  onToggleTheme?: () => void;
  authNavbarNode?: React.ReactNode;
  isAuthenticated?: boolean;
  isAdmin?: boolean;
  adminAccess?: AdminAccessInfo | null;
  pendingAdminActionsForMe?: PendingAdminActionItem[];
  currentAuthUser?: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    image?: string | null;
  } | null;
  initialAdminUrlAction?: {
    acceptInvite?: string;
    confirmTransfer?: string;
    side?: 'source' | 'target';
    otp?: string;
  } | null;
  onRefreshAdminAccess?: () => Promise<void> | void;
  isSyncingProjects?: boolean;
  isDesktopApp?: boolean;
  onRequireAuth?: () => void;
  onOpenAdmin?: () => void;
  onOpenLegalPage?: (page: 'terms' | 'privacy' | 'licenses') => void;
  onCacheCleared?: () => void;
}

export const HomeLauncherView: React.FC<HomeLauncherViewProps> = ({
  projects,
  activeProjectName,
  onOpenProject,
  onCreateNewProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onRestoreProject,
  onPermanentDeleteProject,
  onEmptyTrash,
  onStartRecordScreen,
  onOpenMatrixBatch,
  onOpenSettings,
  onBackToEditor,
  onOpenQuickTool,
  onUseTemplatePreset,
  onSetCurrentProjectCover,
  onCaptureProjectFrame,
  onApplyPosterDesign,
  onBackupProjectsJson,
  onImportProjectFile,
  storageStats: storageStatsProp,
  onSyncProjectToCloud,
  onPullProjectsFromCloud,
  autoCloudBackup: autoCloudBackupProp,
  onAutoCloudBackupChange,
  authUserId = null,
  language = 'en',
  onChangeLanguage,
  themeMode = 'dark',
  onToggleTheme,
  authNavbarNode,
  isAuthenticated = false,
  isAdmin = false,
  adminAccess = null,
  pendingAdminActionsForMe = [],
  currentAuthUser = null,
  initialAdminUrlAction = null,
  onRefreshAdminAccess,
  isSyncingProjects = false,
  isDesktopApp = false,
  onRequireAuth,
  onOpenAdmin,
  onOpenLegalPage,
  onCacheCleared,
}) => {
  const isEn = language === 'en';
  const [navTab, setNavTab] = useState<
    'home' | 'templates' | 'spaces' | 'ai_design' | 'trash' | 'admin_hub' | 'admin_team'
  >('home');
  const [adminHubData, setAdminHubData] = useState<FullAdminDashboardResponse | null>(() =>
    authUserId ? readCachedAdminDashboard(authUserId) : null
  );
  const [adminHubLoading, setAdminHubLoading] = useState(false);
  const [adminHubError, setAdminHubError] = useState<string | null>(null);
  const [adminHubSubTab, setAdminHubSubTab] = useState<'overview' | 'users' | 'projects' | 'system'>('overview');
  const [adminHubUserQuery, setAdminHubUserQuery] = useState('');
  const [adminHubProjectQuery, setAdminHubProjectQuery] = useState('');
  const [adminHubProjectFilter, setAdminHubProjectFilter] = useState<'all' | 'active' | 'stale'>('all');
  const [adminHubBusyUserId, setAdminHubBusyUserId] = useState<string | null>(null);
  const [adminHubDeletingProjectId, setAdminHubDeletingProjectId] = useState<string | null>(null);
  const [adminHubConfirmDeleteId, setAdminHubConfirmDeleteId] = useState<string | null>(null);
  const [homePendingOtps, setHomePendingOtps] = useState<Record<string, string>>({});
  const [homePendingBusyId, setHomePendingBusyId] = useState<string | null>(null);
  const [homePendingFeedback, setHomePendingFeedback] = useState<{ text: string; isError: boolean } | null>(null);
  const [adminPurgeBusy, setAdminPurgeBusy] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favoriteProjectIds, setFavoriteProjectIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('tdo_cut_fav_projects_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  useEffect(() => {
    try {
      localStorage.setItem('tdo_cut_fav_projects_v1', JSON.stringify(favoriteProjectIds));
    } catch {}
  }, [favoriteProjectIds]);
  const toggleFavoriteProject = (projId: string) => {
    setFavoriteProjectIds((prev) =>
      prev.includes(projId) ? prev.filter((id) => id !== projId) : [...prev, projId]
    );
  };
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const renameHandledRef = useRef<boolean>(false);
  const [renameVal, setRenameVal] = useState('');
  const cloudSpaceStorageKey = authUserId
    ? `tdo_cut_cloud_spaces_v1:${authUserId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`
    : 'tdo_cut_cloud_spaces_v1:guest';
  const [cloudSyncedIds, setCloudSyncedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(cloudSpaceStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed?.syncedIds)) return parsed.syncedIds;
      }
    } catch {}
    return [];
  });
  const [hasPrunedTelemetryOverride, setHasPrunedTelemetryOverride] = useState(false);
  useEffect(() => {
    setHasPrunedTelemetryOverride(false);
  }, [storageStatsProp?.usageMb, storageStatsProp?.mediaBlobCount, storageStatsProp?.estimatedMb]);

  const formatCardDate = (iso?: string): string => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(isEn ? 'en-US' : 'vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };
  const [internalAutoCloudBackup, setInternalAutoCloudBackup] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(cloudSpaceStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed?.autoCloudBackup === 'boolean') return parsed.autoCloudBackup;
      }
    } catch {}
    return true;
  });
  const autoCloudBackup =
    typeof autoCloudBackupProp === 'boolean' ? autoCloudBackupProp : internalAutoCloudBackup;
  useEffect(() => {
    try {
      const saved = localStorage.getItem(cloudSpaceStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        setCloudSyncedIds(Array.isArray(parsed?.syncedIds) ? parsed.syncedIds : []);
        if (typeof parsed?.autoCloudBackup === 'boolean') {
          setInternalAutoCloudBackup(parsed.autoCloudBackup);
        }
      } else {
        setCloudSyncedIds([]);
      }
    } catch {
      setCloudSyncedIds([]);
    }
  }, [cloudSpaceStorageKey]);
  useEffect(() => {
    try {
      localStorage.setItem(
        cloudSpaceStorageKey,
        JSON.stringify({ syncedIds: cloudSyncedIds, autoCloudBackup })
      );
    } catch {}
  }, [cloudSpaceStorageKey, cloudSyncedIds, autoCloudBackup]);
  const coverDraftStorageKey = authUserId
    ? `tdocut_cover_draft_v1:${authUserId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`
    : 'tdocut_cover_draft_v1:guest';
  const [coverDraftHydrated, setCoverDraftHydrated] = useState(false);
  const [coverLayoutId, setCoverLayoutId] = useState<CoverLayoutId>('creator_bold');
  const [coverPaletteId, setCoverPaletteId] = useState<string>('sun_yellow');
  const [coverFontId, setCoverFontId] = useState<CoverFontId>('oswald');
  const [coverEyebrow, setCoverEyebrow] = useState<string>(
    isEn ? '30-DAY HANDS-ON TEST' : 'TRẢI NGHIỆM 30 NGÀY'
  );
  const [posterHeadline, setPosterHeadline] = useState(
    isEn ? 'UPGRADE OR KEEP IT?' : 'CẦN NÂNG CẤP HAY GIỮ NGUYÊN?'
  );
  const [coverSubheadline, setCoverSubheadline] = useState<string>(
    isEn ? 'Real pros & cons from everyday creator use' : 'Đánh giá ưu nhược điểm thực tế từ góc nhìn người dùng'
  );
  const [coverBadgeText, setCoverBadgeText] = useState<string>('REVIEW 2026');
  const [coverPhotoScrim, setCoverPhotoScrim] = useState<number>(42);
  const [coverPhotoDataUrl, setCoverPhotoDataUrl] = useState<string | null>(null);
  const [coverPhotoElement, setCoverPhotoElement] = useState<{
    element: HTMLImageElement;
    width: number;
    height: number;
  } | null>(null);
  const coverPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [debouncedPosterHeadline, setDebouncedPosterHeadline] = useState(posterHeadline);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedPosterHeadline(posterHeadline);
    }, 140);
    return () => window.clearTimeout(timer);
  }, [posterHeadline]);
  const [posterRatio, setPosterRatio] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  useEffect(() => {
    let active = true;
    const applyDraft = (raw: any) => {
      if (!raw || typeof raw !== 'object') return;
      if (typeof raw.layoutId === 'string') setCoverLayoutId(raw.layoutId as CoverLayoutId);
      if (typeof raw.paletteId === 'string') setCoverPaletteId(raw.paletteId);
      if (typeof raw.fontId === 'string') setCoverFontId(raw.fontId as CoverFontId);
      if (raw.ratio === '16:9' || raw.ratio === '9:16' || raw.ratio === '1:1') setPosterRatio(raw.ratio);
      if (typeof raw.eyebrow === 'string') setCoverEyebrow(raw.eyebrow);
      if (typeof raw.headline === 'string') setPosterHeadline(raw.headline);
      if (typeof raw.subheadline === 'string') setCoverSubheadline(raw.subheadline);
      if (typeof raw.badgeText === 'string') setCoverBadgeText(raw.badgeText);
      if (typeof raw.photoScrim === 'number' && Number.isFinite(raw.photoScrim)) {
        setCoverPhotoScrim(Math.max(0, Math.min(85, raw.photoScrim)));
      }
      if (typeof raw.photoDataUrl === 'string' && raw.photoDataUrl.startsWith('data:image/')) {
        setCoverPhotoDataUrl(raw.photoDataUrl);
      }
    };
    try {
      const localRaw = localStorage.getItem(coverDraftStorageKey);
      if (localRaw) applyDraft(JSON.parse(localRaw));
    } catch {}
    if (isAuthenticated) {
      loadStudioSetting<Record<string, unknown>>('cover_studio_draft')
        .then((remote) => {
          if (active && remote) applyDraft(remote);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setCoverDraftHydrated(true);
        });
    } else {
      setCoverDraftHydrated(true);
    }
    return () => {
      active = false;
    };
  }, [coverDraftStorageKey, isAuthenticated]);
  useEffect(() => {
    if (!coverDraftHydrated) return;
    const payload = {
      layoutId: coverLayoutId,
      paletteId: coverPaletteId,
      fontId: coverFontId,
      ratio: posterRatio,
      eyebrow: coverEyebrow,
      headline: posterHeadline,
      subheadline: coverSubheadline,
      badgeText: coverBadgeText,
      photoScrim: coverPhotoScrim,
      ...(coverPhotoDataUrl && coverPhotoDataUrl.length <= 260_000
        ? { photoDataUrl: coverPhotoDataUrl }
        : {}),
    };
    try {
      localStorage.setItem(coverDraftStorageKey, JSON.stringify(payload));
    } catch {}
    if (!isAuthenticated || navTab !== 'ai_design') return;
    const timer = window.setTimeout(() => {
      void saveStudioSetting('cover_studio_draft', payload).catch(() => {});
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    coverDraftHydrated,
    coverDraftStorageKey,
    isAuthenticated,
    navTab,
    coverLayoutId,
    coverPaletteId,
    coverFontId,
    posterRatio,
    coverEyebrow,
    posterHeadline,
    coverSubheadline,
    coverBadgeText,
    coverPhotoScrim,
    coverPhotoDataUrl,
  ]);
  useEffect(() => {
    if (!coverPhotoDataUrl) {
      setCoverPhotoElement(null);
      return;
    }
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (active && img.naturalWidth > 0 && img.naturalHeight > 0) {
        setCoverPhotoElement({ element: img, width: img.naturalWidth, height: img.naturalHeight });
      }
    };
    img.onerror = () => {
      if (active) setCoverPhotoElement(null);
    };
    img.src = coverPhotoDataUrl;
    return () => {
      active = false;
    };
  }, [coverPhotoDataUrl]);
  const [internalStorageStats, setInternalStorageStats] = useState<{
    usageMb: number;
    quotaMb: number;
    usagePercent: number;
    mediaBlobCount: number;
    estimatedMb: number;
  }>({ usageMb: 0, quotaMb: 0, usagePercent: 0, mediaBlobCount: 0, estimatedMb: 0 });
  const [pruneNotice, setPruneNotice] = useState<string | null>(null);
  const [dbStatus, setDbStatus] = useState<DbStatusResponse | null>(null);
  const [dbOverview, setDbOverview] = useState<DbAdminOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [syncingDb, setSyncingDb] = useState(false);
  const [pullingCloudDb, setPullingCloudDb] = useState(false);
  const [backingUpCloudDb, setBackingUpCloudDb] = useState(false);
  const [pruningMediaCache, setPruningMediaCache] = useState(false);
  const [clearingAiCache, setClearingAiCache] = useState(false);
  const [deletingDbProjectId, setDeletingDbProjectId] = useState<string | null>(null);
  const [confirmDeleteDbId, setConfirmDeleteDbId] = useState<string | null>(null);
  const [dbSyncBanner, setDbSyncBanner] = useState<string | null>(null);
  const [syncingProjectId, setSyncingProjectId] = useState<string | null>(null);
  const [projectSyncErrors, setProjectSyncErrors] = useState<Record<string, string>>({});
  const [cloudNotice, setCloudNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const lastAutoSyncKeyRef = useRef<string>('');
  const telemetryReqIdRef = useRef(0);
  const telemetryScopeRef = useRef({ navTab, isAuthenticated, isAdmin, authUserId });
  telemetryScopeRef.current = { navTab, isAuthenticated, isAdmin, authUserId };

  const refreshStorageTelemetry = async (showBanner: boolean = false) => {
    const reqId = ++telemetryReqIdRef.current;
    const { navTab: startTab, isAuthenticated: startAuth, isAdmin: startAdmin, authUserId: startUid } =
      telemetryScopeRef.current;
    const wantsFullOverview = startTab === 'spaces' && startAuth && startAdmin;
    if (wantsFullOverview) setLoadingOverview(true);
    const bannerLabel = isEn
      ? 'Refreshing Neon DB stats & storage telemetry...'
      : 'Đang làm mới dữ liệu & thống kê từ Neon PostgreSQL...';
    if (showBanner || wantsFullOverview) {
      setDbSyncBanner(bannerLabel);
    }
    try {
      const [est, idb, pg] = await Promise.all([
        getBrowserStorageEstimate(),
        getLocalCacheStats(),
        (wantsFullOverview ? getPostgresAdminOverview() : getPostgresDbStatus()).catch(() => null),
      ]);
      if (telemetryReqIdRef.current !== reqId) return;
      const curScope = telemetryScopeRef.current;
      const stillValidOverview =
        wantsFullOverview &&
        curScope.navTab === 'spaces' &&
        curScope.isAuthenticated &&
        curScope.isAdmin &&
        curScope.authUserId === startUid;
      setInternalStorageStats({
        usageMb: est.usageMb,
        quotaMb: est.quotaMb,
        usagePercent: est.usagePercent,
        mediaBlobCount: idb.mediaBlobCount,
        estimatedMb: idb.estimatedMb,
      });
      if (pg) {
        setDbStatus(pg);
        if (stillValidOverview && pg.overview) {
          setDbOverview(pg.overview);
        } else {
          setDbOverview(null);
        }
      }
    } finally {
      if (telemetryReqIdRef.current === reqId) {
        if (wantsFullOverview) setLoadingOverview(false);
        setDbSyncBanner((cur) => (cur === bannerLabel ? null : cur));
      }
    }
  };

  useEffect(() => {
    if (!isAuthenticated || !isAdmin) {
      setDbOverview(null);
      setAdminHubData(null);
      if (navTab === 'admin_hub' || navTab === 'admin_team') {
        setNavTab('home');
      }
    }
    if (!isAuthenticated) {
      setCloudSyncedIds([]);
      setCloudNotice(null);
    }
    void refreshStorageTelemetry();
  }, [navTab, projects.length, isAuthenticated, isAdmin]);

  const adminHubReqIdRef = useRef(0);
  const isEnRef = useRef(isEn);
  isEnRef.current = isEn;
  const onPullProjectsFromCloudRef = useRef(onPullProjectsFromCloud);
  onPullProjectsFromCloudRef.current = onPullProjectsFromCloud;

  useEffect(() => {
    adminHubReqIdRef.current += 1;
  }, [authUserId, isAuthenticated, isAdmin]);

  const loadAdminHubData = async () => {
    if (!isAuthenticated || !isAdmin) return;
    const reqId = ++adminHubReqIdRef.current;
    setAdminHubLoading(true);
    setAdminHubError(null);
    const bannerText = isEn
      ? 'Syncing Admin Dashboard records from Neon DB...'
      : 'Đang tải danh sách người dùng, dự án và nhật ký từ Neon DB...';
    setDbSyncBanner(bannerText);
    try {
      const res = await getFullAdminDashboard();
      if (adminHubReqIdRef.current !== reqId) return;
      if (!res.ok) {
        setAdminHubError(res.error || (isEn ? 'Could not load Admin overview.' : 'Không thể tải dữ liệu Admin.'));
      } else {
        setAdminHubData(res);
        writeCachedAdminDashboard(authUserId, res);
      }
    } catch (err) {
      if (adminHubReqIdRef.current !== reqId) return;
      setAdminHubError(err instanceof Error ? err.message : (isEn ? 'Could not load Admin overview.' : 'Không thể tải dữ liệu Admin.'));
    } finally {
      if (adminHubReqIdRef.current === reqId) {
        setAdminHubLoading(false);
      }
      setDbSyncBanner((cur) => (cur === bannerText ? null : cur));
    }
  };

  useEffect(() => {
    if (isAuthenticated && isAdmin && (navTab === 'admin_hub' || navTab === 'admin_team')) {
      void loadAdminHubData();
    }
  }, [navTab, isAuthenticated, isAdmin, authUserId]);

  useEffect(() => {
    if (!initialAdminUrlAction?.otp) return;
    const id = initialAdminUrlAction.acceptInvite || initialAdminUrlAction.confirmTransfer;
    if (id) {
      setHomePendingOtps((prev) => ({ ...prev, [id]: initialAdminUrlAction.otp! }));
    }
  }, [initialAdminUrlAction?.acceptInvite, initialAdminUrlAction?.confirmTransfer, initialAdminUrlAction?.otp]);

  useEffect(() => {
    if (!openMenuId && !renamingId) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target;
      if (target instanceof Element && target.closest('[data-project-menu-root]')) {
        return;
      }
      setOpenMenuId(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpenMenuId(null);
        setRenamingId(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [openMenuId, renamingId]);

  const storageStats = useMemo(
    () => ({
      usageMb: hasPrunedTelemetryOverride
        ? internalStorageStats.usageMb
        : storageStatsProp?.usageMb ?? internalStorageStats.usageMb,
      quotaMb: hasPrunedTelemetryOverride
        ? internalStorageStats.quotaMb
        : storageStatsProp?.quotaMb ?? internalStorageStats.quotaMb,
      usagePercent: hasPrunedTelemetryOverride
        ? internalStorageStats.usagePercent
        : storageStatsProp?.usagePercent ?? internalStorageStats.usagePercent,
      mediaBlobCount: hasPrunedTelemetryOverride
        ? internalStorageStats.mediaBlobCount
        : storageStatsProp?.mediaBlobCount ?? internalStorageStats.mediaBlobCount,
      estimatedMb: hasPrunedTelemetryOverride
        ? internalStorageStats.estimatedMb
        : storageStatsProp?.estimatedMb ?? internalStorageStats.estimatedMb,
    }),
    [storageStatsProp, internalStorageStats, hasPrunedTelemetryOverride]
  );

  const livePosterUrl = useMemo(() => {
    if (navTab !== 'ai_design') return '';
    return renderEditorialCoverDataUrl(
      {
        layoutId: coverLayoutId,
        paletteId: coverPaletteId,
        fontId: coverFontId,
        aspectRatio: posterRatio,
        eyebrow: coverEyebrow,
        headline: debouncedPosterHeadline || 'TDOCUT STUDIO',
        subheadline: coverSubheadline,
        badgeText: coverBadgeText,
        photoScrimOpacity: coverPhotoScrim / 100,
        includeText: true,
      },
      coverPhotoElement
    );
  }, [
    navTab,
    coverLayoutId,
    coverPaletteId,
    coverFontId,
    posterRatio,
    coverEyebrow,
    debouncedPosterHeadline,
    coverSubheadline,
    coverBadgeText,
    coverPhotoScrim,
    coverPhotoElement,
  ]);
  const templateCardThumbs = useMemo(() => {
    if (navTab !== 'templates') return {} as Record<string, string>;
    const map: Record<string, string> = {};
    for (const tpl of STUDIO_TEMPLATES) {
      map[tpl.id] = renderEditorialCoverDataUrl({
        layoutId: tpl.layoutId,
        paletteId: tpl.paletteId,
        fontId: tpl.layoutId === 'film_minimal' ? 'serif' : tpl.layoutId === 'versus_split' ? 'montserrat' : 'vietnam',
        aspectRatio: tpl.aspectRatio,
        eyebrow: isEn ? tpl.eyebrowEn : tpl.eyebrowVi,
        headline: isEn ? tpl.titleEn : tpl.titleVi,
        subheadline: isEn ? tpl.lowerThirdEn : tpl.lowerThirdVi,
        badgeText: tpl.badgeText,
        includeText: true,
      });
    }
    return map;
  }, [navTab, isEn]);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [busyProjectActions, setBusyProjectActions] = useState<
    Record<string, 'trashing' | 'deleting' | 'restoring'>
  >({});
  const [isEmptyingTrash, setIsEmptyingTrash] = useState(false);
  const [projectActionBanner, setProjectActionBanner] = useState<string | null>(null);
  const [templateCat, setTemplateCat] = useState<'all' | 'tiktok' | 'youtube' | 'vlog' | 'ads'>('all');
  const trashCount = projects.filter((p) => Boolean(p.isDeletedInTrash)).length;

  const runProjectActionWithStatus = async (
    projectId: string,
    kind: 'trashing' | 'deleting' | 'restoring',
    bannerLabel: string,
    fn: () => Promise<void> | void
  ) => {
    setBusyProjectActions((prev) => ({ ...prev, [projectId]: kind }));
    setProjectActionBanner(bannerLabel);
    try {
      await Promise.resolve(fn());
    } finally {
      setBusyProjectActions((prev) => {
        const next = { ...prev };
        delete next[projectId];
        return next;
      });
      setProjectActionBanner((cur) => (cur === bannerLabel ? null : cur));
    }
  };

  const runRestoreAllTrashAction = async () => {
    if (visibleProjects.length === 0 || isEmptyingTrash) return;
    const bannerLabel = isEn
      ? `Restoring ${visibleProjects.length} project(s) from Trash...`
      : `Đang khôi phục ${visibleProjects.length} dự án từ Thùng rác...`;
    setIsEmptyingTrash(true);
    setProjectActionBanner(bannerLabel);
    try {
      await Promise.allSettled(visibleProjects.map((vp) => Promise.resolve(onRestoreProject(vp.id))));
      setConfirmEmptyTrash(false);
    } finally {
      setIsEmptyingTrash(false);
      setProjectActionBanner((cur) => (cur === bannerLabel ? null : cur));
    }
  };

  const runEmptyTrashWithStatus = async () => {
    if (!onEmptyTrash || isEmptyingTrash) return;
    const bannerLabel = isEn
      ? `Permanently deleting ${trashCount} project(s) in Trash...`
      : `Đang xóa vĩnh viễn ${trashCount} dự án trong Thùng rác...`;
    setIsEmptyingTrash(true);
    setProjectActionBanner(bannerLabel);
    try {
      await Promise.resolve(onEmptyTrash());
      setConfirmEmptyTrash(false);
    } finally {
      setIsEmptyingTrash(false);
      setProjectActionBanner((cur) => (cur === bannerLabel ? null : cur));
    }
  };

  const visibleProjects = projects.filter((p) => {
    const inTrash = Boolean(p.isDeletedInTrash);
    if (navTab === 'trash' && !inTrash) return false;
    if (navTab !== 'trash' && inTrash) return false;
    if (navTab !== 'trash' && favoritesOnly && !favoriteProjectIds.includes(p.id)) return false;
    if (!searchText.trim()) return true;
    return p.name.toLowerCase().includes(searchText.trim().toLowerCase());
  });

  const activeProjectsList = projects.filter((p) => !p.isDeletedInTrash);
  const activeCloudSyncedCount = activeProjectsList.filter((p) => cloudSyncedIds.includes(p.id)).length;
  const projectByteFallbackMb = useMemo(() => {
    if (activeProjectsList.length === 0) return 0;
    try {
      const jsonStr = JSON.stringify(activeProjectsList);
      const byteLen =
        typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(jsonStr).length : jsonStr.length;
      return Number(Math.max(0.001, byteLen / (1024 * 1024)).toFixed(3));
    } catch {
      return 0;
    }
  }, [activeProjectsList]);
  const hasRealMediaBlobs = (storageStats.mediaBlobCount ?? 0) > 0;
  const studioUsedMb =
    hasRealMediaBlobs || (storageStats.estimatedMb ?? 0) > 0
      ? Number((storageStats.estimatedMb ?? 0).toFixed(3))
      : projectByteFallbackMb;
  const formatStorageSize = (mb: number) => {
    if (!Number.isFinite(mb) || mb <= 0) return '0 KB';
    if (mb < 1) return `${Math.max(1, Math.round(mb * 1024))} KB`;
    if (mb < 1024) return `${mb.toFixed(1)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
  };
  const cloudUsedLabel = formatStorageSize(studioUsedMb);
  const cloudQuotaMb = storageStats.quotaMb > 0 ? storageStats.quotaMb : 1024;
  const cloudQuotaLabel =
    cloudQuotaMb >= 1024 ? `${(cloudQuotaMb / 1024).toFixed(1)} GB` : `${Math.round(cloudQuotaMb)} MB`;
  const cloudUsedPct =
    studioUsedMb <= 0
      ? 0
      : Math.min(100, Math.max(1, Math.round((studioUsedMb / Math.max(1, cloudQuotaMb)) * 100)));
  const originBrowserUsedLabel =
    storageStats.usageMb > 0 ? formatStorageSize(storageStats.usageMb) : cloudUsedLabel;

  const autoSyncKey = activeProjectsList.map((p) => `${p.id}:${p.clips.length}`).join('|');

  useEffect(() => {
    if (!isAuthenticated || isDesktopApp || !autoCloudBackup || !dbStatus?.connected || !autoSyncKey || isSyncingProjects) return;
    if (lastAutoSyncKeyRef.current === autoSyncKey) return;
    lastAutoSyncKeyRef.current = autoSyncKey;
    const syncedSnapshotIds = activeProjectsList.map((p) => p.id);
    let cancelled = false;
    const autoBanner = isEnRef.current
      ? 'Auto-syncing your projects with Neon PostgreSQL...'
      : 'Đang tự động đồng bộ dự án với Neon PostgreSQL...';
    setDbSyncBanner(autoBanner);
    void syncLocalProjectsToPostgres()
      .then((res) => {
        if (cancelled) return;
        if (res.failed === 0 && (res.uploaded > 0 || res.skipped > 0)) {
          setCloudSyncedIds((prev) => Array.from(new Set([...prev, ...syncedSnapshotIds])));
          if (res.uploaded > 0) {
            void onPullProjectsFromCloudRef.current?.();
          }
          setPruneNotice(
            isEnRef.current
              ? `Auto-synced ${res.uploaded} project(s) (${res.skipped} up to date).`
              : `Tự động đồng bộ ${res.uploaded} dự án (${res.skipped} bản đã khớp).`
          );
        } else if (res.failed > 0) {
          setPruneNotice(
            isEnRef.current
              ? `Partial sync: ${res.uploaded} uploaded, ${res.skipped} up to date, ${res.failed} failed.`
              : `Đồng bộ một phần: ${res.uploaded} đã tải lên, ${res.skipped} khớp, ${res.failed} lỗi.`
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        setDbSyncBanner((cur) => (cur === autoBanner ? null : cur));
      });
    return () => {
      cancelled = true;
      if (lastAutoSyncKeyRef.current === autoSyncKey) {
        lastAutoSyncKeyRef.current = '';
      }
      setDbSyncBanner((cur) => (cur === autoBanner ? null : cur));
    };
  }, [isAuthenticated, isDesktopApp, autoCloudBackup, dbStatus?.connected, autoSyncKey, isSyncingProjects]);

  const handleSyncSingleProject = async (proj: SubProjectItem) => {
    if (syncingProjectId === proj.id) return;
    setSyncingProjectId(proj.id);
    const singleBanner = isEn
      ? `Syncing "${proj.name}" to Neon PostgreSQL...`
      : `Đang đồng bộ dự án "${proj.name}" lên Neon PostgreSQL...`;
    setDbSyncBanner(singleBanner);
    setProjectSyncErrors((prev) => {
      const next = { ...prev };
      delete next[proj.id];
      return next;
    });

    try {
      if (onSyncProjectToCloud) {
        const customRes = await onSyncProjectToCloud(proj);
        if (customRes && !customRes.ok) {
          const msg =
            customRes.message ||
            (isEn ? 'Cloud sync failed.' : 'Đồng bộ đám mây thất bại.');
          setCloudSyncedIds((prev) => prev.filter((id) => id !== proj.id));
          setProjectSyncErrors((prev) => ({ ...prev, [proj.id]: msg }));
          setCloudNotice({ ok: false, text: `${proj.name}: ${msg}` });
          return;
        }
        setCloudSyncedIds((prev) => (prev.includes(proj.id) ? prev : [...prev, proj.id]));
        setCloudNotice({
          ok: true,
          text: isEn
            ? `Synced "${proj.name}" to Cloud Space.`
            : `Đã tải "${proj.name}" lên Cloud Space.`,
        });
        return;
      }

      const durationSec = computeActiveTimelineDurationSec(proj.clips);
      const now = new Date().toISOString();
      const payload = {
        id: proj.id,
        name: proj.name,
        createdAt: proj.createdAt || now,
        updatedAt: now,
        aspectRatio: proj.aspectRatio || '16:9',
        durationSec,
        clips: proj.clips,
        isDeletedInTrash: Boolean(proj.isDeletedInTrash),
        version: 1,
      };
      const saveOutcome = await saveProject(payload, { manualSync: true });
      if (saveOutcome.cloudSynced) {
        setCloudSyncedIds((prev) => (prev.includes(proj.id) ? prev : [...prev, proj.id]));
        setCloudNotice({
          ok: true,
          text: isEn
            ? `Synced "${proj.name}" to Cloud Space.`
            : `Đã tải "${proj.name}" lên Cloud Space thành công.`,
        });
      } else {
        const errMsg =
          saveOutcome.error ||
          (isEn
            ? 'Cloud DB unconfigured or offline (saved locally in IndexedDB).'
            : 'Chưa kết nối Cloud DB (đã lưu an toàn vào IndexedDB cục bộ).');
        setCloudSyncedIds((prev) => prev.filter((id) => id !== proj.id));
        setProjectSyncErrors((prev) => ({ ...prev, [proj.id]: errMsg }));
        setCloudNotice({ ok: false, text: `${proj.name}: ${errMsg}` });
      }
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : isEn
          ? 'Network error during Cloud sync.'
          : 'Lỗi kết nối khi đồng bộ Cloud.';
      setCloudSyncedIds((prev) => prev.filter((id) => id !== proj.id));
      setProjectSyncErrors((prev) => ({ ...prev, [proj.id]: errMsg }));
      setCloudNotice({ ok: false, text: `${proj.name}: ${errMsg}` });
    } finally {
      setSyncingProjectId(null);
      setDbSyncBanner((cur) => (cur === singleBanner ? null : cur));
    }
  };

  const handleQuickToolClick = (toolId: HomeQuickToolId) => {
    if (onOpenQuickTool) {
      onOpenQuickTool(toolId);
      return;
    }
    if (toolId === 'long_to_shorts' || toolId === 'batch_edit') {
      onOpenMatrixBatch();
    } else {
      onBackToEditor();
    }
  };

  const handleApplyTemplate = (tpl: HomeTemplatePreset) => {
    if (onUseTemplatePreset) {
      onUseTemplatePreset(tpl);
    } else {
      onCreateNewProject();
    }
  };

  return (
    <div className={`flex flex-col md:flex-row flex-1 min-h-0 h-full overflow-hidden select-none relative ${
      themeMode === 'light' ? 'bg-[#F1F5F9] text-[#0F172A]' : 'bg-[#0F1014] text-[#E4E4E7]'
    }`}>
      {/* Left Navigation Sidebar (TDOCUT Studio Hub) - hidden on mobile screens, shown on desktop */}
      <aside className={`hidden md:flex w-56 p-3 flex-col justify-between shrink-0 border-r ${
        themeMode === 'light'
          ? 'bg-[#FFFFFF] border-[#E2E8F0] text-[#0F172A]'
          : 'bg-[#14151A] border-[#262730] text-[#E4E4E7]'
      }`}>
        <div className="space-y-4">
          {/* Account & TDOCUT Brand Card (Web only — Desktop removes redundant sidebar logo & create button) */}
          {!isDesktopApp && (
            <div className={`p-3 rounded-xl space-y-2.5 border ${
              themeMode === 'light'
                ? 'bg-[#F8FAFC] border-[#E2E8F0]'
                : 'bg-[#181A22] border-[#272A36]'
            }`}>
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/logo.png"
                  alt="TDOCUT Logo"
                  className="w-8 h-8 rounded-lg object-contain bg-white p-0.5 shadow-xs shrink-0"
                />
                <div className="min-w-0">
                  <div className={`text-xs font-semibold tracking-tight truncate ${
                    themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
                  }`}>TDOCUT Studio</div>
                  <div className={`text-[10px] ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>Web Studio</div>
                </div>
              </div>
              <div className={`w-full py-1.5 px-2 rounded-lg text-[10.5px] flex items-center justify-center gap-1.5 border ${
                themeMode === 'light'
                  ? 'bg-[#F1F5F9] border-[#CBD5E1] text-[#334155]'
                  : 'bg-[#101218] border-white/5 text-[#9CA3AF]'
              }`}>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#00CAE0] shrink-0" />
                <span className="truncate">
                  {isEn ? 'Studio Edition Activated' : 'Phiên bản Studio Pro'}
                </span>
              </div>
            </div>
          )}

          {/* Navigation Links */}
          <nav
            aria-label={isEn ? 'Launcher Navigation' : 'Điều hướng trang chủ'}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
              const btns = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
              const idx = btns.indexOf(document.activeElement as HTMLButtonElement);
              if (idx === -1 || btns.length === 0) return;
              e.preventDefault();
              e.stopPropagation();
              const nextIdx =
                e.key === 'ArrowDown'
                  ? (idx + 1) % btns.length
                  : (idx - 1 + btns.length) % btns.length;
              btns[nextIdx]?.focus();
            }}
            className="space-y-1 text-xs"
          >
            {(
              [
                { id: 'home', label: isEn ? 'Home' : 'Trang chủ', icon: LayoutGrid },
                { id: 'templates', label: isEn ? 'Templates' : 'Mẫu dự án', icon: LayoutTemplate },
                { id: 'spaces', label: isEn ? 'Cloud Storage' : 'Bộ nhớ đám mây', icon: Cloud },
                { id: 'ai_design', label: isEn ? 'Cover Design' : 'Thiết kế ảnh bìa', icon: ImageIcon },
                { id: 'trash', label: isEn ? 'Trash' : 'Thùng rác', icon: Trash2 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = navTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  aria-label={item.label}
                  onClick={() => setNavTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors cursor-pointer ${
                    active
                      ? themeMode === 'light'
                        ? 'bg-[#00CAE0]/15 text-[#0E7490] font-semibold border border-[#00CAE0]/40'
                        : 'bg-[#00CAE0]/15 text-[#00CAE0] font-medium border border-[#00CAE0]/30'
                      : themeMode === 'light'
                      ? 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
                      : 'text-[#A1A1AA] hover:text-white hover:bg-[#1E2028]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {item.id === 'trash' && trashCount > 0 && (
                    <span className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] font-bold ${
                      themeMode === 'light' ? 'bg-rose-100 text-rose-700' : 'bg-rose-500/20 text-rose-400'
                    }`}>
                      {trashCount}
                    </span>
                  )}
                </button>
              );
            })}

            {isAuthenticated && isAdmin && (
              <>
                <div
                  className={`pt-2.5 pb-1 px-2 text-[10px] font-bold uppercase tracking-wider ${
                    themeMode === 'light' ? 'text-[#64748B]' : 'text-[#6B7280]'
                  }`}
                >
                  {isEn ? 'Administration' : 'Quản trị Admin'}
                </div>
                {(
                  [
                    {
                      id: 'admin_hub' as const,
                      label: isEn ? 'Admin Overview' : 'Trung tâm Admin',
                      icon: ShieldCheck,
                    },
                    {
                      id: 'admin_team' as const,
                      label: isEn ? 'Roles & Ownership' : 'Phân quyền Admin',
                      icon: Crown,
                    },
                  ]
                ).map((item) => {
                  const Icon = item.icon;
                  const active = navTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      aria-label={item.label}
                      onClick={() => setNavTab(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors cursor-pointer ${
                        active
                          ? themeMode === 'light'
                            ? 'bg-[#00CAE0]/15 text-[#0E7490] font-semibold border border-[#00CAE0]/40'
                            : 'bg-[#00CAE0]/15 text-[#00CAE0] font-medium border border-[#00CAE0]/30'
                          : themeMode === 'light'
                          ? 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
                          : 'text-[#A1A1AA] hover:text-white hover:bg-[#1E2028]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0 text-[#00CAE0]" />
                      <span className="truncate flex-1 text-left">{item.label}</span>
                    </button>
                  );
                })}
              </>
            )}
          </nav>
        </div>

        {/* Cloud Space Quota Footer */}
        <div
          title={
            isEn
              ? `TDOCUT Projects & Media: ${cloudUsedLabel} (${storageStats.mediaBlobCount ?? 0} cached media files) · Browser origin cache: ${originBrowserUsedLabel} / ${cloudQuotaLabel}`
              : `Dữ liệu dự án & media TDOCUT: ${cloudUsedLabel} (${storageStats.mediaBlobCount ?? 0} tệp media) · Cache trình duyệt: ${originBrowserUsedLabel} / ${cloudQuotaLabel}`
          }
          className={`p-3 rounded-xl space-y-2 text-[11px] border ${
          themeMode === 'light'
            ? 'bg-[#F8FAFC] border-[#E2E8F0]'
            : 'bg-[#181A22] border-[#272A36]'
        }`}>
          <div className={`flex items-center justify-between ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
            <span className="font-normal">{isEn ? 'Storage Used' : 'Bộ nhớ đã dùng'}</span>
            <span className={`font-mono text-[10.5px] ${themeMode === 'light' ? 'text-[#0E7490] font-semibold' : 'text-[#00CAE0]'}`}>
              {cloudUsedLabel} / {cloudQuotaLabel}
            </span>
          </div>
          <div className={`w-full h-1 rounded-full overflow-hidden ${
            themeMode === 'light' ? 'bg-[#E2E8F0]' : 'bg-[#101218]'
          }`}>
            <div style={{ width: `${cloudUsedPct}%` }} className="h-full bg-[#00CAE0]" />
          </div>
          {activeProjectName && activeProjectsList.length > 0 && (
            <button
              type="button"
              onClick={onBackToEditor}
              className={`w-full mt-1.5 py-1.5 font-medium rounded-lg text-xs transition-colors cursor-pointer text-center ${
                themeMode === 'light'
                  ? 'bg-[#E2E8F0] hover:bg-[#CBD5E1] text-[#0F172A]'
                  : 'bg-[#222530] hover:bg-[#2B2F3D] text-[#E4E4E7] hover:text-white'
              }`}
            >
              {isEn ? `Editor: ${activeProjectName}` : `Trình dựng: ${activeProjectName}`}
            </button>
          )}
        </div>
      </aside>

      {/* Center & Right Launcher Area (Flex column with permanently fixed bottom navigation on mobile) */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full overflow-hidden relative">
        {/* Scrollable Launcher Content (min-h-full flex-col keeps Legal Footer pinned cleanly at bottom) */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 sm:p-4 md:p-6 pb-4">
          <div className="min-h-full flex flex-col">
            <div className="flex-1 space-y-4 md:space-y-6">
          {/* Top Launcher Header (Web shows full header; Desktop renders minimal contextual row with zero duplicate logo or top-bar controls) */}
        {isDesktopApp ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
            <div>
              <h1 className={`text-base font-bold tracking-tight ${
                themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
              }`}>
                {isEn ? 'Projects' : 'Dự án của bạn'}
              </h1>
              <p className={`text-[11px] leading-normal ${
                themeMode === 'light' ? 'text-[#475569]' : 'text-[#9CA3AF]'
              }`}>
                {isEn
                  ? 'Projects save locally in Videos\\TDOCUT\\Projects and sync to Neon Cloud when signed in'
                  : 'Dự án lưu trên máy tại Videos\\TDOCUT\\Projects và đồng bộ Neon DB khi đăng nhập'}
              </p>
            </div>
          </div>
        ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          {/* Native-style compact mobile bar (<640px) + clean Desktop header (>=640px) */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
              <img
                src="/assets/logo.png"
                alt="TDOCUT"
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl object-contain bg-white p-0.5 shadow-sm shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h1 className={`text-sm sm:text-base font-extrabold tracking-tight truncate ${
                    themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
                  }`}>
                    {isEn ? 'TDOCUT' : 'TDOCUT'}
                  </h1>
                  <span className={`sm:hidden px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider ${
                    themeMode === 'light'
                      ? 'bg-[#ECFEFF] text-[#0E7490]'
                      : 'bg-[#00CAE0]/15 text-[#00CAE0]'
                  }`}>
                    Studio
                  </span>
                </div>
                <p className={`hidden sm:block text-xs leading-normal font-normal ${
                  themeMode === 'light' ? 'text-[#475569]' : 'text-[#9CA3AF]'
                }`}>
                  {isEn
                    ? 'Start a new project or manage recent video edits'
                    : 'Khởi tạo dự án mới hoặc quản lý bản dựng'}
                </p>
              </div>
            </div>

            {/* Compact single-row mobile utility icons */}
            <div className="flex sm:hidden items-center gap-1.5 shrink-0">
              {onChangeLanguage && (
                <button
                  type="button"
                  onClick={() => onChangeLanguage(isEn ? 'vi' : 'en')}
                  aria-label={isEn ? 'Switch language (EN / VI)' : 'Chuyển ngôn ngữ (VI / EN)'}
                  className={`h-8 px-2 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                    themeMode === 'light'
                      ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#181A22] border-[#2B2E3C] text-[#E4E4E7]'
                  }`}
                >
                  {isEn ? 'EN' : 'VI'}
                </button>
              )}
              {onToggleTheme && (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-pressed={themeMode === 'light'}
                  aria-label={isEn ? 'Switch Dark or Light Theme' : 'Chuyển đổi giao diện Sáng / Tối'}
                  className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                    themeMode === 'light'
                      ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#181A22] border-[#2B2E3C] text-[#E4E4E7]'
                  }`}
                >
                  {themeMode === 'light' ? (
                    <Sun className="w-4 h-4 text-amber-500" />
                  ) : (
                    <Moon className="w-4 h-4 text-[#00CAE0]" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label={isEn ? 'Open System Settings' : 'Mở cài đặt hệ thống'}
                className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                  themeMode === 'light'
                    ? 'bg-white border-[#CBD5E1] text-[#475569]'
                    : 'bg-[#181A22] border-[#2B2E3C] text-[#9CA3AF]'
                }`}
              >
                <Settings className="w-4 h-4" />
              </button>
              {authNavbarNode}
            </div>
          </div>

          {/* Slim mobile guest sync pill (1 line, full width only on <640px when guest) */}
          {!isAuthenticated && (
            <button
              type="button"
              onClick={() => onRequireAuth?.()}
              className={`sm:hidden w-full px-3 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                themeMode === 'light'
                  ? 'bg-[#ECFEFF] border-[#A5F3FC] text-[#0E7490]'
                  : 'bg-[#00CAE0]/10 border-[#00CAE0]/30 text-[#67E8F9]'
              }`}
            >
              <span className="truncate">
                {isEn ? 'Guest mode · Sign in to sync cloud' : 'Chế độ khách · Đăng nhập đồng bộ đám mây'}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#00CAE0] text-[#071013] font-bold text-[10px] shrink-0">
                {isEn ? 'Sign in' : 'Đăng nhập'}
              </span>
            </button>
          )}

          {/* Full desktop utility bar (>=640px untouched) */}
          <div className="hidden sm:flex flex-wrap items-center gap-2 self-auto justify-end">
            {!isAuthenticated && (
              <button
                type="button"
                onClick={() => onRequireAuth?.()}
                data-testid="guest-mode-badge"
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  themeMode === 'light'
                    ? 'bg-[#00CAE0]/12 hover:bg-[#00CAE0]/20 border-[#00CAE0]/50 text-[#0E7490]'
                    : 'bg-[#00CAE0]/12 hover:bg-[#00CAE0]/20 border-[#00CAE0]/40 text-[#00CAE0]'
                }`}
              >
                <span className="truncate">
                  {isEn
                    ? 'Guest mode — Sign in to sync cloud'
                    : 'Chế độ khách - Đăng nhập để đồng bộ đám mây'}
                </span>
              </button>
            )}
            <div>{authNavbarNode}</div>
            {onChangeLanguage && (
              <button
                type="button"
                onClick={() => onChangeLanguage(isEn ? 'vi' : 'en')}
                data-testid="home-lang-toggle-btn"
                aria-label={isEn ? 'Switch language (EN / VI)' : 'Chuyển ngôn ngữ (VI / EN)'}
                title={isEn ? 'Switch to Tiếng Việt' : 'Switch to English'}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  themeMode === 'light'
                    ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                    : 'bg-[#181A22] hover:bg-[#20232E] border-[#2B2E3C] text-[#D1D5DB] hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5 text-[#00CAE0]" />
                <span>{isEn ? 'EN' : 'VI'}</span>
              </button>
            )}
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-pressed={themeMode === 'light'}
                aria-label={isEn ? 'Switch Dark or Light Theme' : 'Chuyển đổi giao diện Sáng / Tối'}
                title={isEn ? 'Switch Dark / Light Theme' : 'Chuyển đổi Giao diện Tối / Sáng'}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  themeMode === 'light'
                    ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                    : 'bg-[#181A22] hover:bg-[#20232E] border-[#2B2E3C] text-[#D1D5DB] hover:text-white'
                }`}
              >
                {themeMode === 'light' ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                    <span>{isEn ? 'Light' : 'Sáng'}</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-[#00CAE0]" />
                    <span>{isEn ? 'Dark' : 'Tối'}</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label={isEn ? 'Open System Settings' : 'Mở cài đặt hệ thống'}
              title={isEn ? 'System Settings' : 'Cài đặt hệ thống'}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border cursor-pointer transition-colors ${
                themeMode === 'light'
                  ? 'bg-white hover:bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]'
                  : 'bg-[#181A22] hover:bg-[#20232E] text-[#D1D5DB] hover:text-white border-[#2B2E3C]'
              }`}
            >
              <Settings className={`w-3.5 h-3.5 ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#9CA3AF]'}`} />
              <span>{isEn ? 'Settings' : 'Cài đặt'}</span>
            </button>
            <button
              type="button"
              onClick={activeProjectsList.length > 0 ? onBackToEditor : onCreateNewProject}
              aria-label={isEn ? 'Open Video Editor' : 'Mở trình dựng video'}
              title={isEn ? 'Open Video Editor' : 'Mở trình dựng video'}
              className="flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] rounded-lg cursor-pointer transition-colors shadow-xs"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{isEn ? 'Open Editor' : 'Mở trình dựng'}</span>
            </button>
          </div>
        </div>
        )}

        {/* Global Live Database Sync Status Banner across Home, Cloud Storage, Trash & Admin */}
        {dbSyncBanner && (
          <div
            role="status"
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-medium ${
              themeMode === 'light'
                ? 'bg-[#ECFEFF] border-[#A5F3FC] text-[#0E7490]'
                : 'bg-[#00CAE0]/10 border-[#00CAE0]/35 text-[#67E8F9]'
            }`}
          >
            <Loader2 className="w-4 h-4 animate-spin text-[#00CAE0] shrink-0" />
            <span>{dbSyncBanner}</span>
          </div>
        )}

        {/* TAB 2: TEMPLATES GALLERY */}
        {navTab === 'templates' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start sm:items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h2 className={`text-base font-bold ${
                  themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
                }`}>
                  {isEn
                    ? 'TDOCUT Viral Video Templates'
                    : 'Kho Mẫu Dựng Phim Tự Động (TDOCUT Templates)'}
                </h2>
                <p className={themeMode === 'light' ? 'text-xs text-[#475569]' : 'text-xs text-[#9CA3AF]'}>
                  {isEn
                    ? 'Click any template to open a pre-configured multi-track timeline with transitions, stickers & captions.'
                    : 'Nhấp chọn mẫu bất kỳ để nạp ngay bố cục đa tầng kèm chuyển cảnh, nhãn dán và phụ đề tự động.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onCreateNewProject}
                className="px-3 py-1.5 bg-[#00CAE0] text-[#090D12] font-bold text-xs rounded-md cursor-pointer shrink-0 whitespace-nowrap"
              >
                {isEn ? '+ Blank Project' : '+ Dự án trống'}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: isEn ? 'All' : 'Tất cả' },
                  { id: 'tiktok', label: 'TikTok / Reels' },
                  { id: 'youtube', label: 'YouTube' },
                  { id: 'vlog', label: 'Vlog / Cinema' },
                  { id: 'ads', label: isEn ? 'Ads & Music' : 'Quảng cáo & Nhạc' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setTemplateCat(cat.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                    templateCat === cat.id
                      ? 'bg-[#00CAE0] text-[#090D12] border-[#00CAE0]'
                      : themeMode === 'light'
                      ? 'bg-white border-[#CBD5E1] text-[#475569] hover:text-[#0F172A]'
                      : 'bg-[#181A22] border-[#2E3140] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
              {STUDIO_TEMPLATES.filter((tpl) => {
                if (templateCat === 'all') return true;
                const haystack = `${tpl.categoryEn} ${tpl.titleEn}`.toLowerCase();
                if (templateCat === 'tiktok') return haystack.includes('tiktok') || haystack.includes('reels') || haystack.includes('shorts') || haystack.includes('podcast');
                if (templateCat === 'youtube') return haystack.includes('youtube');
                if (templateCat === 'vlog') return haystack.includes('vlog') || haystack.includes('cinematic');
                return haystack.includes('promo') || haystack.includes('ads') || haystack.includes('music');
              }).map((tpl) => {
                const thumbUrl = templateCardThumbs[tpl.id];
                const pal = resolveCoverPalette(tpl.paletteId);
                return (
                <div
                  key={tpl.id}
                  onClick={() => handleApplyTemplate(tpl)}
                  className={`group border hover:border-[#00CAE0] rounded-xl overflow-hidden cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md flex flex-col justify-between ${
                    themeMode === 'light'
                      ? 'bg-white border-[#CBD5E1] shadow-xs'
                      : 'bg-[#14161E] border-[#272A36] shadow-sm hover:shadow-[#00CAE0]/10'
                  }`}
                >
                  <div
                    data-keep-dark="true"
                    data-keep-white-text="true"
                    style={{ background: pal.bgPrimary }}
                    className="h-40 relative overflow-hidden flex items-center justify-center"
                  >
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={isEn ? tpl.titleEn : tpl.titleVi}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="p-3.5 w-full h-full flex flex-col justify-between">
                        <span
                          style={{ background: pal.accent, color: pal.accentText }}
                          className="self-start px-2 py-0.5 text-[10px] font-bold rounded"
                        >
                          {tpl.badgeText}
                        </span>
                        <div style={{ color: pal.textPrimary }} className="text-xs font-bold line-clamp-2">
                          {isEn ? tpl.titleEn : tpl.titleVi}
                        </div>
                      </div>
                    )}
                    <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1">
                      <span className="px-1.5 py-0.5 text-[10px] font-mono bg-black/75 text-white rounded border border-white/15">
                        {tpl.aspectRatio}
                      </span>
                    </div>
                  </div>
                  <div className={`p-3 flex flex-col gap-2 border-t ${
                    themeMode === 'light'
                      ? 'bg-[#F8FAFC] border-[#E2E8F0]'
                      : 'bg-[#181A22] border-white/5'
                  }`}>
                    <div className={`text-xs font-bold line-clamp-1 ${themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'}`}>
                      {isEn ? tpl.titleEn : tpl.titleVi}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className={`text-[11px] truncate ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                        {isEn ? tpl.categoryEn : tpl.categoryVi} · {tpl.clipsCount} cảnh · {formatHumanDuration(tpl.durationSec, language)}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleApplyTemplate(tpl);
                        }}
                        className="px-2.5 py-1 bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] font-bold text-[11px] rounded cursor-pointer shrink-0"
                      >
                        {isEn ? 'Use Template' : 'Dùng mẫu'}
                      </button>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: CLOUD SPACES */}
        {navTab === 'spaces' && (
          <div className="space-y-4">
            <div className={`p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 border ${
              themeMode === 'light'
                ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                : 'bg-[#161820] border-[#272A36] text-white'
            }`}>
              <div className="space-y-1">
                <div className={`text-sm font-bold flex items-center gap-2 ${
                  themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
                }`}>
                  <Cloud className="w-4 h-4 text-[#00CAE0]" />
                  <span>
                    {isEn
                      ? `TDOCUT Cloud & Local Vault (${activeCloudSyncedCount}/${activeProjectsList.length} Synced · ${cloudUsedLabel})`
                      : `Không Gian Lưu Trữ TDOCUT (${activeCloudSyncedCount}/${activeProjectsList.length} đã sao lưu · ${cloudUsedLabel})`}
                  </span>
                </div>
                <p className={`text-xs ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                  {!isAuthenticated
                    ? isEn
                      ? isDesktopApp
                        ? 'Stored safely on your computer (%UserProfile%\\Videos\\TDOCUT). Sign in free when you want optional manual Cloud upload.'
                        : 'Guest Mode stores drafts locally in your browser. Sign in free to sync across devices.'
                      : isEn
                      ? 'Guest Mode stores drafts locally in your browser. Sign in free to sync across devices.'
                      : 'Đang dùng Chế độ khách (lưu cục bộ trên trình duyệt). Đăng nhập để đồng bộ dự án xuyên thiết bị.'
                    : isDesktopApp
                    ? isEn
                      ? 'Desktop Local-First Mode: Projects and videos stay permanently on your computer and survive software updates. Neon Cloud only updates when you manually click Upload / Pull below.'
                      : 'Chế độ Desktop Lưu Cục Bộ: Toàn bộ dự án và video được lưu bền vững trên máy tính (không mất khi cập nhật). Chỉ kết nối Neon DB khi bạn chủ động bấm nút Tải lên / Tải về bên dưới.'
                    : dbStatus?.connected
                    ? isEn
                      ? 'Connected to TDOCUT Cloud & IndexedDB offline cache. Projects sync automatically with your account.'
                      : 'Đã kết nối Đám mây TDOCUT + bộ nhớ đệm IndexedDB offline. Dự án đồng bộ tự động theo tài khoản.'
                    : isEn
                    ? 'Projects persist in IndexedDB & exportable JSON; attach POSTGRES_URL or Docker for cloud DB.'
                    : 'Dự án lưu an toàn trong IndexedDB & hỗ trợ sao lưu JSON.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {!isAuthenticated && onRequireAuth && (
                  <button
                    type="button"
                    onClick={onRequireAuth}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-[#00CAE0] hover:bg-[#1BE3F5] text-[#090D12] font-bold text-xs rounded-md cursor-pointer"
                  >
                    <span>{isEn ? 'Sign In to Sync' : 'Đăng nhập để đồng bộ'}</span>
                  </button>
                )}
                {isAuthenticated && dbStatus?.connected && (
                  <button
                    type="button"
                    disabled={syncingDb || pullingCloudDb}
                    onClick={async () => {
                      const msg = isEn
                        ? 'Syncing local projects and cloud assets to Neon PostgreSQL...'
                        : 'Đang đồng bộ dự án & tài sản lên Neon PostgreSQL...';
                      setSyncingDb(true);
                      setDbSyncBanner(msg);
                      try {
                        resetPostgresAvailability();
                        const res = await syncLocalProjectsToPostgres({ manual: true });
                        await onPullProjectsFromCloud?.();
                        await refreshStorageTelemetry();
                        if (res.failed === 0 && (res.uploaded > 0 || res.skipped > 0)) {
                          const freshProjects = await getAllProjects().catch(() => null);
                          const syncedIds = (freshProjects || activeProjectsList)
                            .filter((p) => !p.isDeletedInTrash)
                            .map((p) => p.id);
                          setCloudSyncedIds(syncedIds);
                        }
                        setPruneNotice(
                          res.failed > 0
                            ? isEn
                              ? `Synced ${res.uploaded}, skipped ${res.skipped}, failed ${res.failed}.`
                              : `Đã tải ${res.uploaded}, khớp ${res.skipped}, lỗi ${res.failed} dự án.`
                            : isEn
                            ? `Synced ${res.uploaded} project(s) to cloud (${res.skipped} up to date).`
                            : `Đã đồng bộ ${res.uploaded} dự án lên đám mây (${res.skipped} bản đã khớp).`
                        );
                      } finally {
                        setSyncingDb(false);
                        setDbSyncBanner((cur) => (cur === msg ? null : cur));
                      }
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 border font-bold text-xs rounded-md cursor-pointer disabled:opacity-60 ${
                      themeMode === 'light'
                        ? 'bg-[#ECFEFF] hover:bg-[#CFFAFE] border-[#67E8F9] text-[#0E7490]'
                        : 'bg-[#00CAE0]/20 hover:bg-[#00CAE0]/30 border-[#00CAE0]/40 text-[#00CAE0]'
                    }`}
                  >
                    {syncingDb ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                    <span>
                      {syncingDb
                        ? isEn
                          ? 'Syncing Neon DB...'
                          : 'Đang đồng bộ DB...'
                        : isEn
                        ? 'Sync Now'
                        : 'Đồng bộ ngay'}
                    </span>
                  </button>
                )}
                {isAuthenticated && dbStatus?.connected && onPullProjectsFromCloud && (
                  <button
                    type="button"
                    disabled={pullingCloudDb || syncingDb}
                    onClick={async () => {
                      const msg = isEn
                        ? 'Downloading latest projects from Neon PostgreSQL...'
                        : 'Đang tải danh sách dự án mới nhất từ Neon PostgreSQL...';
                      setPullingCloudDb(true);
                      setDbSyncBanner(msg);
                      try {
                        resetPostgresAvailability();
                        const count = await onPullProjectsFromCloud();
                        const freshProjects = await getAllProjects().catch(() => null);
                        if (freshProjects) {
                          const pulledIds = freshProjects
                            .filter((p) => !p.isDeletedInTrash)
                            .map((p) => p.id);
                          setCloudSyncedIds((prev) => Array.from(new Set([...prev, ...pulledIds])));
                        }
                        await refreshStorageTelemetry();
                        setPruneNotice(
                          isEn
                            ? `Downloaded ${count ?? 0} project(s) from Neon DB.`
                            : `Đã tải về ${count ?? 0} dự án từ Neon PostgreSQL.`
                        );
                      } finally {
                        setPullingCloudDb(false);
                        setDbSyncBanner((cur) => (cur === msg ? null : cur));
                      }
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 border font-semibold text-xs rounded-md cursor-pointer disabled:opacity-60 ${
                      themeMode === 'light'
                        ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                        : 'bg-[#1E2230] hover:bg-[#272B3C] border-[#31364A] text-white'
                    }`}
                  >
                    {pullingCloudDb ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00CAE0]" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-[#00CAE0]" />
                    )}
                    <span>
                      {pullingCloudDb
                        ? isEn
                          ? 'Loading Cloud...'
                          : 'Đang tải từ DB...'
                        : isEn
                        ? 'Pull from Cloud'
                        : 'Tải về từ Cloud'}
                    </span>
                  </button>
                )}
                {isAuthenticated && !isDesktopApp && (
                <label className={`flex items-center gap-2 text-xs cursor-pointer ${
                  themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
                }`}>
                  <input
                    type="checkbox"
                    checked={autoCloudBackup}
                    onChange={(e) => {
                      const nextVal = e.target.checked;
                      setInternalAutoCloudBackup(nextVal);
                      onAutoCloudBackupChange?.(nextVal);
                      void saveStudioSetting('auto_cloud_backup', nextVal);
                      if (nextVal && dbStatus?.connected) {
                        lastAutoSyncKeyRef.current = '';
                      }
                    }}
                    className="accent-[#00CAE0]"
                  />
                  <span>{isEn ? 'Auto Cloud Sync' : 'Tự động đồng bộ'}</span>
                </label>
                )}
                <button
                  type="button"
                  disabled={backingUpCloudDb}
                  onClick={async () => {
                    const msg = isEn
                      ? 'Syncing database & generating .json backup...'
                      : 'Đang đồng bộ DB & tạo tệp sao lưu (.json)...';
                    setBackingUpCloudDb(true);
                    setDbSyncBanner(msg);
                    try {
                      onBackupProjectsJson?.();
                      if (isAuthenticated && !isDesktopApp && activeProjectsList.length > 0) {
                        try {
                          const res = await syncLocalProjectsToPostgres();
                          if (res.failed === 0 && (res.uploaded > 0 || res.skipped > 0)) {
                            setCloudSyncedIds(activeProjectsList.map((p) => p.id));
                          }
                        } catch {
                          // Local JSON downloaded
                        }
                      }
                    } finally {
                      setBackingUpCloudDb(false);
                      setDbSyncBanner((cur) => (cur === msg ? null : cur));
                    }
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#00CAE0] text-[#090D12] font-bold text-xs rounded-md cursor-pointer disabled:opacity-60"
                >
                  {backingUpCloudDb ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
                  <span>
                    {backingUpCloudDb
                      ? isEn
                        ? 'Backing up...'
                        : 'Đang đồng bộ & sao lưu...'
                      : isEn
                      ? 'Download Backup (.json)'
                      : 'Tải sao lưu (.json)'}
                  </span>
                </button>
              </div>
            </div>

            {cloudNotice && (
              <div
                className={`p-3 rounded-xl border text-xs font-medium ${
                  cloudNotice.ok
                    ? themeMode === 'light'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                      : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
                    : themeMode === 'light'
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                }`}
              >
                {cloudNotice.text}
              </div>
            )}

            {/* Admin-only Cloud Overview & Quick Shortcut to /admin */}
            {isAuthenticated && isAdmin && (
            <div className={`p-4 rounded-xl border space-y-3 ${
              themeMode === 'light'
                ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                : 'bg-[#161820] border-[#272A36] text-white'
            }`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold flex items-center gap-2">
                    <Globe className="w-4 h-4 text-[#00CAE0]" />
                    <span>
                      {isEn
                        ? 'Admin Database Overview'
                        : 'Tổng quan Cơ sở dữ liệu (Quản trị viên)'}
                    </span>
                  </div>
                  <p className={`text-[11px] ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                    {isEn
                      ? 'Manage all user accounts, reset passwords, and inspect cloud records.'
                      : 'Quản lý chi tiết tài khoản, mật khẩu và dọn dẹp dự án trên Neon DB tại /admin.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {onOpenAdmin && (
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="px-2.5 py-1 rounded bg-[#00CAE0] hover:bg-[#1BE3F5] text-[#090D12] text-[11px] font-bold cursor-pointer"
                    >
                      {isEn ? 'Open /admin Console' : 'Mở Quản trị (/admin)'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void refreshStorageTelemetry(true)}
                    disabled={loadingOverview}
                    className={`px-2.5 py-1 rounded border text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60 ${
                      themeMode === 'light'
                        ? 'bg-[#F8FAFC] hover:bg-[#E2E8F0] border-[#CBD5E1] text-[#0F172A]'
                        : 'bg-[#20232E] hover:bg-[#2A2E3D] border-[#323748] text-white'
                    }`}
                  >
                    {loadingOverview && <Loader2 className="w-3 h-3 animate-spin text-[#00CAE0]" />}
                    <span>
                      {loadingOverview
                        ? isEn ? 'Loading DB...' : 'Đang tải DB...'
                        : isEn ? 'Refresh DB' : 'Làm mới DB'}
                    </span>
                  </button>
                </div>
              </div>

              {dbStatus?.connected && dbOverview ? (
                <div className="space-y-3 pt-1">
                  {/* Live Table Row Counts */}
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center font-mono text-[10px]">
                    {[
                      { label: 'Users', val: dbOverview.counts.users },
                      { label: 'Projects', val: dbOverview.counts.projects },
                      { label: 'Assets', val: dbOverview.counts.assets },
                      { label: 'Snapshots', val: dbOverview.counts.snapshots },
                      { label: 'Audit Logs', val: dbOverview.counts.auditLogs },
                      { label: 'Settings', val: dbOverview.counts.settings },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className={`p-2 rounded border ${
                          themeMode === 'light'
                            ? 'bg-[#F8FAFC] border-[#E2E8F0]'
                            : 'bg-[#101219] border-[#262A38]'
                        }`}
                      >
                        <div className="text-[9.5px] text-[#64748B]">{stat.label}</div>
                        <div className="text-sm font-bold text-[#00CAE0]">{stat.val}</div>
                      </div>
                    ))}
                  </div>

                  {/* All Projects stored across Neon DB */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#00CAE0]">
                      {isEn
                        ? `All Cloud Projects in Neon DB (${dbOverview.projects.length})`
                        : `Tất cả Dự án đang lưu trên Neon DB (${dbOverview.projects.length})`}
                    </div>
                    {dbOverview.projects.length === 0 ? (
                      <div className="text-[11px] text-[#64748B] italic">
                        {isEn
                          ? 'No projects in PostgreSQL yet.'
                          : 'Bảng projects trên Neon DB đang trống.'}
                      </div>
                    ) : (
                      <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                        {dbOverview.projects.map((p) => (
                          <div
                            key={p.id}
                            className={`p-2 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                              themeMode === 'light'
                                ? 'bg-[#F8FAFC] border-[#E2E8F0]'
                                : 'bg-[#11131B] border-[#262A38]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-semibold truncate flex items-center gap-1.5">
                                <span>{p.name}</span>
                                <span className="text-[9.5px] font-mono px-1 rounded bg-[#00CAE0]/15 text-[#00CAE0]">
                                  v{p.version}
                                </span>
                                {p.isDeletedInTrash && (
                                  <span className={`text-[9.5px] px-1 rounded ${themeMode === 'light' ? 'bg-rose-100 text-rose-700 font-semibold' : 'bg-rose-500/20 text-rose-400'}`}>
                                    {isEn ? 'Trash' : 'Thùng rác'}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-[#64748B] truncate">
                                {p.clipCount} clip · {formatHumanDuration(p.durationSec, language)} · {p.aspectRatio}
                              </div>
                            </div>
                            {confirmDeleteDbId === p.id ? (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={deletingDbProjectId === p.id}
                                  onClick={async () => {
                                    const msg = isEn
                                      ? `Deleting "${p.name}" from Neon PostgreSQL...`
                                      : `Đang xóa dự án "${p.name}" khỏi Neon PostgreSQL...`;
                                    setConfirmDeleteDbId(null);
                                    setDeletingDbProjectId(p.id);
                                    setDbSyncBanner(msg);
                                    try {
                                      await deleteProjectPermanently(p.id);
                                      await refreshStorageTelemetry(true);
                                    } finally {
                                      setDeletingDbProjectId(null);
                                      setDbSyncBanner((cur) => (cur === msg ? null : cur));
                                    }
                                  }}
                                  className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer flex items-center gap-1 disabled:opacity-60"
                                >
                                  {deletingDbProjectId === p.id && <Loader2 className="w-3 h-3 animate-spin" />}
                                  <span>{isEn ? 'Confirm' : 'Xác nhận'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDbId(null)}
                                  className={`px-1.5 py-1 rounded border text-[10px] cursor-pointer ${
                                    themeMode === 'light' ? 'border-[#CBD5E1] text-[#475569]' : 'border-[#323648] text-[#9CA3AF]'
                                  }`}
                                >
                                  {isEn ? 'No' : 'Hủy'}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={deletingDbProjectId === p.id}
                                onClick={() => setConfirmDeleteDbId(p.id)}
                                className={`px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-[10px] font-semibold cursor-pointer shrink-0 flex items-center gap-1 disabled:opacity-60 ${
                                  themeMode === 'light' ? 'text-rose-700' : 'text-rose-400'
                                }`}
                              >
                                {deletingDbProjectId === p.id && <Loader2 className="w-3 h-3 animate-spin" />}
                                <span>{deletingDbProjectId === p.id ? (isEn ? 'Deleting...' : 'Đang xóa...') : (isEn ? 'Delete DB' : 'Xóa DB')}</span>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className={`text-[11px] ${themeMode === 'light' ? 'text-amber-700' : 'text-amber-400'}`}>
                  {dbStatus?.message ||
                    (isEn
                      ? 'Checking cloud database connection...'
                      : 'Đang kiểm tra kết nối cơ sở dữ liệu...')}
                </div>
              )}
            </div>
            )}

            {/* Live IndexedDB & Browser Storage Quota Health Monitor */}
            <div className={`p-4 rounded-xl space-y-2.5 border ${
              themeMode === 'light'
                ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                : 'bg-[#161820] border-[#272A36] text-white'
            }`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className={`text-xs font-bold flex items-center gap-2 ${
                    themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
                  }`}>
                    <HardDrive className="w-4 h-4 text-[#00CAE0]" />
                    <span>
                      {isEn
                        ? `TDOCUT Storage: ${formatStorageSize(studioUsedMb)} (${storageStats.mediaBlobCount} media files)`
                        : `Dữ liệu TDOCUT trên máy: ${formatStorageSize(studioUsedMb)} (${storageStats.mediaBlobCount} tệp media)`}
                    </span>
                  </div>
                  <div className={`text-[11px] ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                    {storageStats.usageMb > studioUsedMb + 5
                      ? isEn
                        ? `Browser origin cache (AI models / WASM): ~${formatStorageSize(Math.max(0, storageStats.usageMb - studioUsedMb))} (${storageStats.usageMb} MB / ${storageStats.quotaMb || '?'} MB total)`
                        : `Bộ nhớ đệm trình duyệt khác (mô hình AI / WASM): ~${formatStorageSize(Math.max(0, storageStats.usageMb - studioUsedMb))} (Tổng origin: ${storageStats.usageMb} MB / ${storageStats.quotaMb || '?'} MB)`
                      : isEn
                      ? `Browser quota: ${storageStats.usageMb} MB / ${storageStats.quotaMb || '?'} MB`
                      : `Hạn mức trình duyệt: ${storageStats.usageMb} MB / ${storageStats.quotaMb || '?'} MB`}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {storageStats.usageMb > studioUsedMb + 5 && (
                    <button
                      type="button"
                      disabled={clearingAiCache}
                      onClick={async () => {
                        const msg = isEn
                          ? 'Clearing AI/WASM cache storage...'
                          : 'Đang dọn bộ nhớ đệm AI / WASM của trình duyệt...';
                        setClearingAiCache(true);
                        setDbSyncBanner(msg);
                        try {
                          const { clearedCaches } = await clearBrowserOriginCacheStorage();
                          await refreshStorageTelemetry();
                          setHasPrunedTelemetryOverride(true);
                          onCacheCleared?.();
                          setPruneNotice(
                            clearedCaches > 0
                              ? isEn
                                ? `Cleared ${clearedCaches} browser AI/WASM cache bucket(s).`
                                : `Đã dọn ${clearedCaches} vùng cache AI/WASM của trình duyệt.`
                              : isEn
                              ? 'No external CacheStorage entries left to clear.'
                              : 'Không còn CacheStorage AI/WASM để dọn (phần còn lại do trình duyệt giữ tạm).'
                          );
                        } finally {
                          setClearingAiCache(false);
                          setDbSyncBanner((cur) => (cur === msg ? null : cur));
                        }
                      }}
                      className={`px-2.5 py-1 rounded border text-[11px] font-semibold cursor-pointer disabled:opacity-60 flex items-center gap-1 ${
                        themeMode === 'light'
                          ? 'bg-[#F8FAFC] hover:bg-[#E2E8F0] border-[#CBD5E1] text-[#334155]'
                          : 'bg-[#1D202C] hover:bg-[#272B3B] border-[#303548] text-[#CBD5E1]'
                      }`}
                    >
                      {clearingAiCache && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>
                        {clearingAiCache
                          ? isEn ? 'Clearing cache...' : 'Đang dọn cache...'
                          : isEn ? 'Clear AI/WASM Cache' : 'Dọn cache AI/WASM'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={pruningMediaCache}
                    onClick={async () => {
                      const msg = isEn
                        ? 'Scanning & pruning orphaned IndexedDB media blobs...'
                        : 'Đang quét & dọn tệp đệm media thừa trong IndexedDB...';
                      setPruningMediaCache(true);
                      setDbSyncBanner(msg);
                      try {
                        const res = await pruneOrphanedMediaBlobs();
                        await refreshStorageTelemetry();
                        setHasPrunedTelemetryOverride(true);
                        onCacheCleared?.();
                        setPruneNotice(
                          res.removedCount > 0
                            ? isEn
                              ? `Removed ${res.removedCount} orphaned blobs (${res.freedMb} MB freed)`
                              : `Đã dọn ${res.removedCount} tệp đệm thừa (Giải phóng ${res.freedMb} MB)`
                            : isEn
                            ? 'Media cache is already clean — 0 orphaned blobs found'
                            : 'Bộ nhớ media đã tối ưu — Không có tệp đệm thừa'
                        );
                      } finally {
                        setPruningMediaCache(false);
                        setDbSyncBanner((cur) => (cur === msg ? null : cur));
                      }
                    }}
                    className={`px-2.5 py-1 rounded border text-[11px] font-semibold cursor-pointer disabled:opacity-60 flex items-center gap-1 ${
                      themeMode === 'light'
                        ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] border-[#CBD5E1] text-[#0F766E]'
                        : 'bg-[#232634] hover:bg-[#2F3346] border-[#343848] text-[#00CAE0]'
                    }`}
                  >
                    {pruningMediaCache && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>
                      {pruningMediaCache
                        ? isEn ? 'Pruning cache...' : 'Đang dọn tệp đệm...'
                        : isEn ? 'Prune Orphaned Cache' : 'Dọn tệp đệm thừa'}
                    </span>
                  </button>
                </div>
              </div>
              <div className={`w-full h-2 rounded-full overflow-hidden border ${
                themeMode === 'light' ? 'bg-[#E2E8F0] border-[#CBD5E1]' : 'bg-[#0C0D12] border-[#252834]'
              }`}>
                <div
                  style={{ width: `${Math.max(studioUsedMb > 0 ? 2 : 0, cloudUsedPct)}%` }}
                  className={`h-full transition-all duration-300 ${
                    cloudUsedPct > 80 ? 'bg-rose-500' : 'bg-[#00CAE0]'
                  }`}
                />
              </div>
              {pruneNotice && (
                <div className="text-[11px] text-emerald-500 font-medium">{pruneNotice}</div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: EDITORIAL COVER STUDIO */}
        {navTab === 'ai_design' && (
          <div className={`grid grid-cols-1 lg:grid-cols-12 gap-5 rounded-xl p-4 sm:p-5 border ${
            themeMode === 'light'
              ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
              : 'bg-[#161820] border-[#272A36] text-white'
          }`}>
            <div className="lg:col-span-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className={`text-sm font-bold flex items-center gap-2 ${
                  themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
                }`}>
                  <ImageIcon className="w-4 h-4 text-[#00CAE0]" />
                  <span>
                    {isEn
                      ? 'Cover & Thumbnail Studio'
                      : 'Thiết Kế Ảnh Bìa & Thumbnail'}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    const meta = resolveCoverLayout(coverLayoutId);
                    setCoverEyebrow(meta.sampleEyebrow);
                    setPosterHeadline(meta.sampleHeadline);
                    setCoverSubheadline(meta.sampleSubheadline);
                    setCoverBadgeText(meta.sampleBadge);
                    setCoverPaletteId(meta.defaultPaletteId);
                    setCoverFontId(meta.defaultFontId);
                    setPosterRatio(meta.defaultRatio);
                  }}
                  className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer ${
                    themeMode === 'light'
                      ? 'bg-[#F8FAFC] hover:bg-[#E2E8F0] border-[#CBD5E1] text-[#334155]'
                      : 'bg-[#20232E] hover:bg-[#2A2E3C] border-[#323646] text-[#CBD5E1]'
                  }`}
                >
                  {isEn ? 'Load Sample Copy' : 'Nạp chữ mẫu'}
                </button>
              </div>

              {/* 1. 6 Real-Designer Layouts */}
              <div className="space-y-1.5">
                <label className={`block text-[11px] font-semibold ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
                  {isEn ? '1. Graphic Layout Style:' : '1. Bố cục mẫu thiết kế:'}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {COVER_LAYOUTS.map((lay) => {
                    const isSelected = coverLayoutId === lay.id;
                    return (
                      <button
                        key={lay.id}
                        type="button"
                        onClick={() => {
                          setCoverLayoutId(lay.id);
                          setCoverPaletteId(lay.defaultPaletteId);
                          setCoverFontId(lay.defaultFontId);
                          setPosterRatio(lay.defaultRatio);
                        }}
                        title={isEn ? lay.descEn : lay.descVi}
                        className={`p-2 rounded-lg border text-left cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#00CAE0]/15 border-[#00CAE0] text-[#00CAE0]'
                            : themeMode === 'light'
                            ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155] hover:border-[#94A3B8]'
                            : 'bg-[#101218] border-[#2E3240] text-[#D4D4D8] hover:border-[#475569]'
                        }`}
                      >
                        <div className="text-[11px] font-bold truncate">
                          {isEn ? lay.labelEn : lay.labelVi}
                        </div>
                        <div className="text-[9.5px] opacity-75 truncate mt-0.5">
                          {lay.defaultRatio}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Background Photo Upload + Scrim */}
              <div className="space-y-1.5">
                <label className={`block text-[11px] font-semibold ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
                  {isEn ? '2. Background Photo (Optional):' : '2. Ảnh nền chụp thật (Tùy chọn):'}
                </label>
                <input
                  ref={coverPhotoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        setCoverPhotoDataUrl(reader.result);
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => coverPhotoInputRef.current?.click()}
                    className={`flex-1 py-1.5 px-3 rounded border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      themeMode === 'light'
                        ? 'bg-[#F8FAFC] hover:bg-[#E2E8F0] border-[#CBD5E1] text-[#0F172A]'
                        : 'bg-[#101218] hover:bg-[#1D202C] border-[#2E3240] text-white'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5 text-[#00CAE0]" />
                    <span>{coverPhotoDataUrl ? (isEn ? 'Change Photo' : 'Đổi ảnh nền') : (isEn ? 'Upload Photo' : 'Tải ảnh từ máy')}</span>
                  </button>
                  {onCaptureProjectFrame && (
                    <button
                      type="button"
                      onClick={() => {
                        const frameUrl = onCaptureProjectFrame();
                        if (frameUrl) setCoverPhotoDataUrl(frameUrl);
                      }}
                      className={`py-1.5 px-2.5 rounded border text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                        themeMode === 'light'
                          ? 'bg-[#ECFEFF] hover:bg-[#CFFAFE] border-[#A5F3FC] text-[#0E7490]'
                          : 'bg-[#00CAE0]/10 hover:bg-[#00CAE0]/20 border-[#00CAE0]/35 text-[#00CAE0]'
                      }`}
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>{isEn ? 'From Project' : 'Lấy từ Dự án'}</span>
                    </button>
                  )}
                  {coverPhotoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setCoverPhotoDataUrl(null)}
                      className={`px-2.5 py-1.5 rounded border text-xs font-semibold cursor-pointer ${
                        themeMode === 'light'
                          ? 'bg-red-50 hover:bg-red-100 border-red-200 text-red-700'
                          : 'bg-red-500/15 hover:bg-red-500/25 border-red-500/40 text-red-300'
                      }`}
                    >
                      {isEn ? 'Remove' : 'Gỡ ảnh'}
                    </button>
                  )}
                </div>
                {coverPhotoDataUrl && (
                  <div className="flex items-center gap-2 pt-0.5">
                    <span className={`text-[10.5px] shrink-0 ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                      {isEn ? `Scrim ${coverPhotoScrim}%` : `Làm tối nền ${coverPhotoScrim}%`}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={85}
                      value={coverPhotoScrim}
                      onChange={(e) => setCoverPhotoScrim(Number(e.target.value))}
                      className="flex-1 h-1 accent-[#00CAE0] cursor-pointer"
                    />
                  </div>
                )}
              </div>

              {/* 3. Multi-field Typography Inputs */}
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={`block text-[10.5px] mb-1 ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
                      {isEn ? 'Eyebrow Tag:' : 'Nhãn góc trên:'}
                    </label>
                    <input
                      type="text"
                      value={coverEyebrow}
                      onChange={(e) => setCoverEyebrow(e.target.value)}
                      className={`w-full px-2.5 py-1 border rounded text-xs ${
                        themeMode === 'light'
                          ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                          : 'bg-[#101218] border-[#2E3240] text-white'
                      }`}
                    />
                  </div>
                  <div>
                    <label className={`block text-[10.5px] mb-1 ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
                      {isEn ? 'Corner Stamp:' : 'Tem nổi bật:'}
                    </label>
                    <input
                      type="text"
                      value={coverBadgeText}
                      onChange={(e) => setCoverBadgeText(e.target.value)}
                      className={`w-full px-2.5 py-1 border rounded text-xs ${
                        themeMode === 'light'
                          ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                          : 'bg-[#101218] border-[#2E3240] text-white'
                      }`}
                    />
                  </div>
                </div>
                <div>
                  <label className={`block text-[10.5px] mb-1 ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
                    {isEn ? 'Poster Headline Text:' : 'Tiêu đề Poster / Ảnh bìa:'}
                  </label>
                  <textarea
                    rows={2}
                    value={posterHeadline}
                    onChange={(e) => setPosterHeadline(e.target.value)}
                    className={`w-full px-2.5 py-1.5 border rounded text-xs resize-none ${
                      themeMode === 'light'
                        ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                        : 'bg-[#101218] border-[#2E3240] text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-[10.5px] mb-1 ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
                    {isEn ? 'Subtitle:' : 'Phụ đề mô tả:'}
                  </label>
                  <input
                    type="text"
                    value={coverSubheadline}
                    onChange={(e) => setCoverSubheadline(e.target.value)}
                    className={`w-full px-2.5 py-1 border rounded text-xs ${
                      themeMode === 'light'
                        ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                        : 'bg-[#101218] border-[#2E3240] text-white'
                    }`}
                  />
                </div>
              </div>

              {/* 4. Ratio + Font + Palette */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`block text-[10.5px] mb-1 ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
                    {isEn ? 'Aspect Ratio:' : 'Tỷ lệ:'}
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(['16:9', '9:16', '1:1'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        aria-pressed={posterRatio === r}
                        aria-label={isEn ? `Poster aspect ratio ${r}` : `Tỷ lệ ảnh bìa ${r}`}
                        onClick={() => setPosterRatio(r)}
                        className={`py-1 rounded text-[11px] font-mono font-bold border cursor-pointer ${
                          posterRatio === r
                            ? themeMode === 'light'
                              ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#0E7490]'
                              : 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                            : themeMode === 'light'
                            ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#475569] hover:text-[#0F172A]'
                            : 'bg-[#101218] border-[#2E3240] text-[#A1A1AA]'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className={`block text-[10.5px] mb-1 ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
                    {isEn ? 'Typography:' : 'Phông chữ:'}
                  </label>
                  <select
                    aria-label={isEn ? 'Cover font family' : 'Phông chữ ảnh bìa'}
                    value={coverFontId}
                    onChange={(e) => setCoverFontId(e.target.value as CoverFontId)}
                    className={`w-full px-2 py-1 border rounded text-[11px] ${
                      themeMode === 'light'
                        ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                        : 'bg-[#101218] border-[#2E3240] text-white'
                    }`}
                  >
                    {COVER_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className={`block text-[10.5px] ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
                  {isEn ? 'Designer Color Palette:' : 'Bảng màu thiết kế:'}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {COVER_PALETTES.map((pal) => (
                    <button
                      key={pal.id}
                      type="button"
                      onClick={() => setCoverPaletteId(pal.id)}
                      className={`px-2 py-1.5 rounded border text-[10px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        coverPaletteId === pal.id
                          ? 'border-[#00CAE0] ring-1 ring-[#00CAE0]/50'
                          : themeMode === 'light'
                          ? 'border-[#CBD5E1]'
                          : 'border-[#2E3240]'
                      }`}
                      style={{ background: pal.bgPrimary, color: pal.textPrimary }}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/25"
                        style={{ background: pal.accent }}
                      />
                      <span className="truncate">{isEn ? pal.labelEn : pal.labelVi}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 5. Usable Action Buttons */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const pal = resolveCoverPalette(coverPaletteId);
                      const cleanBgUrl = renderEditorialCoverDataUrl(
                        {
                          layoutId: coverLayoutId,
                          paletteId: coverPaletteId,
                          fontId: coverFontId,
                          aspectRatio: posterRatio,
                          eyebrow: coverEyebrow,
                          headline: posterHeadline || 'TDOCUT STUDIO',
                          subheadline: coverSubheadline,
                          badgeText: coverBadgeText,
                          photoScrimOpacity: coverPhotoScrim / 100,
                          includeText: false,
                        },
                        coverPhotoElement
                      );
                      if (onApplyPosterDesign) {
                        onApplyPosterDesign({
                          headline: posterHeadline,
                          subheadline: coverSubheadline,
                          eyebrow: coverEyebrow,
                          badgeText: coverBadgeText,
                          ratio: posterRatio,
                          gradient: `linear-gradient(135deg, ${pal.bgPrimary} 0%, ${pal.accent} 100%)`,
                          layoutId: coverLayoutId,
                          paletteId: coverPaletteId,
                          fontId: coverFontId,
                          coverDataUrl: livePosterUrl,
                          cleanBackdropDataUrl: cleanBgUrl,
                        });
                      } else {
                        onBackToEditor();
                      }
                    }}
                    className="flex-1 py-2 bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] font-bold text-xs rounded-md flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4" />
                    <span>
                      {isEn ? 'Apply Cover & Open in Editor' : 'Áp dụng vào Bàn dựng'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const dataUrl =
                        livePosterUrl ||
                        renderEditorialCoverDataUrl(
                          {
                            layoutId: coverLayoutId,
                            paletteId: coverPaletteId,
                            fontId: coverFontId,
                            aspectRatio: posterRatio,
                            eyebrow: coverEyebrow,
                            headline: posterHeadline || 'TDOCUT STUDIO',
                            subheadline: coverSubheadline,
                            badgeText: coverBadgeText,
                            photoScrimOpacity: coverPhotoScrim / 100,
                            includeText: true,
                          },
                          coverPhotoElement
                        );
                      if (!dataUrl) return;
                      const a = document.createElement('a');
                      a.href = dataUrl;
                      a.download = `TDOCUT_Cover_${coverLayoutId}_${posterRatio.replace(':', 'x')}.png`;
                      a.click();
                    }}
                    className={`px-3 py-2 font-bold text-xs rounded-md flex items-center gap-1 cursor-pointer border ${
                      themeMode === 'light'
                        ? 'bg-[#F8FAFC] hover:bg-[#E2E8F0] text-[#0F172A] border-[#CBD5E1]'
                        : 'bg-[#232532] hover:bg-[#2E3142] text-white border-[#343848]'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5 text-[#00CAE0]" />
                    <span>PNG</span>
                  </button>
                </div>
                {onSetCurrentProjectCover && (
                  <button
                    type="button"
                    disabled={!livePosterUrl || !activeProjectName}
                    onClick={() => {
                      if (livePosterUrl && activeProjectName) {
                        onSetCurrentProjectCover(livePosterUrl);
                      }
                    }}
                    className={`w-full py-1.5 rounded-md border text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors ${
                      themeMode === 'light'
                        ? 'bg-[#F8FAFC] hover:bg-[#E0FBF8] border-[#CBD5E1] hover:border-[#00CAE0] text-[#0F172A]'
                        : 'bg-[#1D202A] hover:bg-[#00CAE0]/15 border-[#323646] hover:border-[#00CAE0] text-[#E4E4E7]'
                    }`}
                  >
                    {activeProjectName
                      ? isEn
                        ? `Set as Cover for Current Project ("${activeProjectName}")`
                        : `Gắn làm Ảnh bìa cho dự án đang mở ("${activeProjectName}")`
                      : isEn
                      ? 'Open a project first to set Cover'
                      : 'Mở một dự án trước để gắn Ảnh bìa'}
                  </button>
                )}
              </div>
            </div>

            <div className={`lg:col-span-7 flex flex-col items-center justify-center rounded-xl p-4 md:p-6 border ${
              themeMode === 'light'
                ? 'bg-[#F8FAFC] border-[#CBD5E1]'
                : 'bg-[#0C0D12] border-[#252834]'
            }`}>
              {(() => {
                const sizeClass =
                  posterRatio === '9:16'
                    ? 'w-56 h-[398px]'
                    : posterRatio === '1:1'
                    ? 'w-72 h-72'
                    : 'w-full max-w-xl aspect-video';
                if (livePosterUrl) {
                  return (
                    <img
                      src={livePosterUrl}
                      alt={posterHeadline || 'Cover Poster Preview'}
                      className={`${sizeClass} object-cover rounded-xl border border-black/20 dark:border-white/15 shadow-2xl`}
                    />
                  );
                }
                const pal = resolveCoverPalette(coverPaletteId);
                return (
                  <div
                    data-keep-dark="true"
                    data-keep-white-text="true"
                    style={{ background: pal.bgPrimary }}
                    className={`rounded-xl border border-white/15 shadow-2xl flex flex-col items-center justify-center p-6 text-center ${sizeClass}`}
                  >
                    <span
                      style={{ background: pal.accent, color: pal.accentText }}
                      className="px-2 py-0.5 text-[10px] font-bold rounded mb-3"
                    >
                      {coverBadgeText} · {posterRatio}
                    </span>
                    <div style={{ color: pal.textPrimary }} className="text-lg font-extrabold uppercase tracking-wide">
                      {posterHeadline}
                    </div>
                  </div>
                );
              })()}
              <div className={`mt-3 text-[11px] font-mono ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#71717A]'}`}>
                {posterRatio === '9:16'
                  ? '1080 × 1920 px · TikTok / Reels / Shorts'
                  : posterRatio === '1:1'
                  ? '1080 × 1080 px · Square Feed'
                  : '1280 × 720 px · YouTube HD Thumbnail'}
              </div>
            </div>
          </div>
        )}

        {/* ADMIN-ONLY TAB 1: ADMIN HUB OVERVIEW */}
        {navTab === 'admin_hub' && isAuthenticated && isAdmin && (
          <div className="space-y-4">
            <div
              className={`rounded-2xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 ${
                themeMode === 'light'
                  ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                  : 'bg-[#151822] border-[#272A36] text-white'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <ShieldCheck className="w-4 h-4 text-[#00CAE0]" />
                  <h2 className="text-sm font-extrabold">
                    {isEn ? 'TDOCUT Admin Hub' : 'Trung tâm Quản trị TDOCUT'}
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      adminAccess?.isPrimaryAdmin
                        ? 'bg-[#00CAE0]/15 text-[#00CAE0]'
                        : 'bg-emerald-500/15 text-emerald-400'
                    }`}
                  >
                    {adminAccess?.isPrimaryAdmin ? (isEn ? 'Primary Admin' : 'Admin chính') : 'Co-Admin'}
                  </span>
                </div>
                <p className={`text-xs ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                  {isEn
                    ? `Primary Owner: ${adminAccess?.ownerEmail || currentAuthUser?.email || ''}`
                    : `Admin chính hiện tại: ${adminAccess?.ownerEmail || currentAuthUser?.email || ''}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadAdminHubData()}
                  disabled={adminHubLoading}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                    themeMode === 'light'
                      ? 'bg-[#F8FAFC] hover:bg-[#E2E8F0] border-[#CBD5E1]'
                      : 'bg-[#1C202E] hover:bg-[#252A3C] border-[#2F3548]'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#00CAE0] ${adminHubLoading ? 'animate-spin' : ''}`} />
                  <span>
                    {adminHubLoading
                      ? isEn
                        ? 'Syncing DB...'
                        : 'Đang tải Neon DB...'
                      : isEn
                      ? 'Refresh'
                      : 'Làm mới'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setNavTab('admin_team')}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                    themeMode === 'light'
                      ? 'bg-[#ECFEFF] border-[#00CAE0]/50 text-[#0E7490]'
                      : 'bg-[#00CAE0]/10 border-[#00CAE0]/40 text-[#00CAE0]'
                  }`}
                >
                  {isEn ? 'Manage Roles' : 'Phân quyền & Chuyển quyền'}
                </button>
                {onOpenAdmin && (
                  <button
                    type="button"
                    onClick={onOpenAdmin}
                    className="px-3.5 py-1.5 rounded-xl bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] text-xs font-bold cursor-pointer"
                  >
                    {isEn ? 'Full /admin Console' : 'Mở /admin đầy đủ'}
                  </button>
                )}
              </div>
            </div>

            {adminHubError && (
              <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-400">
                {adminHubError}
              </div>
            )}

            {/* Inline Admin Section Switcher (so all Admin tools work directly in Home & Mobile!) */}
            {(() => {
              const effAcc = adminHubData?.access || adminAccess;
              const canViewUsersHome = Boolean(effAcc?.isPrimaryAdmin || effAcc?.permissions?.includes('view_users'));
              const canManageUsersHome = Boolean(effAcc?.isPrimaryAdmin || effAcc?.permissions?.includes('manage_users'));
              const canManageProjectsHome = Boolean(effAcc?.isPrimaryAdmin || effAcc?.permissions?.includes('manage_projects'));
              const canViewSystemHome = Boolean(effAcc?.isPrimaryAdmin || effAcc?.permissions?.includes('view_system'));
              const hubUsers = (adminHubData?.users || []).filter((u) => {
                const q = adminHubUserQuery.trim().toLowerCase();
                if (!q) return true;
                return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
              });
              const hubProjects = (adminHubData?.projects || []).filter((p) => {
                const isStale = p.isDeletedInTrash || !p.ownerId || !p.ownerEmail;
                if (adminHubProjectFilter === 'active' && isStale) return false;
                if (adminHubProjectFilter === 'stale' && !isStale) return false;
                const q = adminHubProjectQuery.trim().toLowerCase();
                if (!q) return true;
                return (
                  p.name.toLowerCase().includes(q) ||
                  p.id.toLowerCase().includes(q) ||
                  (p.ownerEmail || '').toLowerCase().includes(q)
                );
              });
              const hubLogs = adminHubData?.recentAuditLogs || [];
              const hubSys = adminHubData?.systemStatus;

              return (
                <>
                  <div
                    className={`flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl border ${
                      themeMode === 'light'
                        ? 'bg-white border-[#CBD5E1]'
                        : 'bg-[#151822] border-[#272A36]'
                    }`}
                  >
                    {(
                      [
                        { id: 'overview' as const, label: isEn ? 'Overview' : 'Tổng quan', icon: ShieldCheck, show: true },
                        {
                          id: 'users' as const,
                          label: isEn
                            ? `Users (${adminHubData?.users?.length ?? 0})`
                            : `Người dùng (${adminHubData?.users?.length ?? 0})`,
                          icon: Users,
                          show: canViewUsersHome,
                        },
                        {
                          id: 'projects' as const,
                          label: isEn
                            ? `Cloud Projects (${adminHubData?.projects?.length ?? 0})`
                            : `Dự án Cloud (${adminHubData?.projects?.length ?? 0})`,
                          icon: FolderKanban,
                          show: canManageProjectsHome,
                        },
                        {
                          id: 'system' as const,
                          label: isEn
                            ? `System & Logs (${hubLogs.length})`
                            : `Hạ tầng & Nhật ký (${hubLogs.length})`,
                          icon: Server,
                          show: canViewSystemHome,
                        },
                      ] as const
                    )
                      .filter((t) => t.show)
                      .map((t) => {
                        const Icon = t.icon;
                        const active = adminHubSubTab === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setAdminHubSubTab(t.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#00CAE0] text-[#071013]'
                                : themeMode === 'light'
                                ? 'text-[#475569] hover:bg-[#F1F5F9]'
                                : 'text-[#9CA3AF] hover:bg-white/5 hover:text-white'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{t.label}</span>
                          </button>
                        );
                      })}
                  </div>

                  {adminHubSubTab === 'overview' && (
                    <>
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        {[
                          {
                            title: isEn ? 'Registered Users' : 'Tổng tài khoản',
                            val: String(adminHubData?.stats?.totalUsers ?? 0),
                            sub: `${adminHubData?.stats?.googleUsers ?? 0} Google · ${adminHubData?.stats?.emailUsers ?? 0} Email`,
                          },
                          {
                            title: isEn ? 'Cloud Projects' : 'Dự án Cloud',
                            val: String(adminHubData?.stats?.totalProjects ?? 0),
                            sub: isEn
                              ? `Trash / Unowned: ${(adminHubData?.stats?.trashProjects || 0) + (adminHubData?.stats?.orphanProjects || 0)}`
                              : `Thùng rác / Chưa gán chủ: ${(adminHubData?.stats?.trashProjects || 0) + (adminHubData?.stats?.orphanProjects || 0)}`,
                          },
                          {
                            title: isEn ? 'Neon DB Footprint' : 'Dung lượng Neon DB',
                            val: `${((adminHubData?.stats?.totalDbBytes || 0) / (1024 * 1024)).toFixed(2)} MB`,
                            sub: isEn
                              ? `${adminHubData?.stats?.activeSessions ?? 0} active sessions`
                              : `${adminHubData?.stats?.activeSessions ?? 0} phiên đang hoạt động`,
                          },
                          {
                            title: isEn ? 'Admin Team & Pending' : 'Quản trị & Chờ OTP',
                            val: String((adminHubData?.adminRoles || []).length),
                            sub: isEn
                              ? `${(adminHubData?.pendingActions || []).length} pending confirmation(s)`
                              : `${(adminHubData?.pendingActions || []).length} yêu cầu chờ xác thực`,
                          },
                        ].map((stat) => (
                          <div
                            key={stat.title}
                            className={`rounded-2xl border p-4 space-y-1 ${
                              themeMode === 'light'
                                ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                                : 'bg-[#151822] border-[#272A36] text-white'
                            }`}
                          >
                            <div className={`text-xs font-semibold ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                              {stat.title}
                            </div>
                            <div className="text-2xl font-extrabold font-mono text-[#00CAE0]">{stat.val}</div>
                            <div className={`text-[11px] ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                              {stat.sub}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div
                        className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          themeMode === 'light'
                            ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                            : 'bg-[#151822] border-[#272A36] text-white'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="text-xs font-bold">
                            {isEn ? '1 GB+ Heavy Project Architecture' : 'Cơ chế Dự án Video Lớn (>= 1 GB)'}
                          </div>
                          <p className={`text-[11px] leading-relaxed ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                            {isEn
                              ? 'Projects >= 1 GB run and save locally in browser IndexedDB (quota-based). Neon PostgreSQL syncs timeline metadata + media <= 25 MB/asset; larger files auto-relink across devices.'
                              : 'Dự án >= 1 GB hoạt động & lưu cục bộ đầy đủ trong IndexedDB theo dung lượng ổ cứng. Neon PostgreSQL đồng bộ cấu trúc timeline + tệp <= 25 MB/tệp; tệp lớn hơn liên kết lại nhanh khi mở máy khác.'}
                          </p>
                        </div>
                        {canManageProjectsHome &&
                          ((adminHubData?.stats?.trashProjects || 0) + (adminHubData?.stats?.orphanProjects || 0) > 0) && (
                            <button
                              type="button"
                              disabled={adminPurgeBusy}
                              onClick={async () => {
                                const msg = isEn
                                  ? 'Purging trashed & unowned records from Neon DB...'
                                  : 'Đang dọn dự án thùng rác & chưa gán chủ trên Neon DB...';
                                setAdminPurgeBusy(true);
                                setDbSyncBanner(msg);
                                try {
                                  const res = await adminPurgeStaleProjects();
                                  if (res && res.ok === false) {
                                    setAdminHubError(res.error || (isEn ? 'Purge failed' : 'Dọn Neon DB thất bại.'));
                                  } else {
                                    setAdminHubError(null);
                                  }
                                  await loadAdminHubData();
                                } catch (err: any) {
                                  setAdminHubError(err?.message || (isEn ? 'Purge failed' : 'Dọn Neon DB thất bại.'));
                                } finally {
                                  setAdminPurgeBusy(false);
                                  setDbSyncBanner((cur) => (cur === msg ? null : cur));
                                }
                              }}
                              className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-400 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                            >
                              {adminPurgeBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              <span>
                                {adminPurgeBusy
                                  ? isEn
                                    ? 'Cleaning DB...'
                                    : 'Đang dọn Neon DB...'
                                  : isEn
                                  ? 'Clean Stale Records'
                                  : 'Dọn dự án cũ trên Neon'}
                              </span>
                            </button>
                          )}
                      </div>
                    </>
                  )}

                  {adminHubSubTab === 'users' && canViewUsersHome && (
                    <div
                      className={`rounded-2xl border overflow-hidden ${
                        themeMode === 'light'
                          ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                          : 'bg-[#151822] border-[#272A36] text-white'
                      }`}
                    >
                      <div className={`p-3.5 border-b flex flex-wrap items-center justify-between gap-2 ${themeMode === 'light' ? 'border-[#E2E8F0]' : 'border-[#272A36]'}`}>
                        <div className="relative flex-1 min-w-[200px] max-w-sm">
                          <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={adminHubUserQuery}
                            onChange={(e) => setAdminHubUserQuery(e.target.value)}
                            placeholder={isEn ? 'Search user by name or email...' : 'Tìm người dùng theo tên hoặc email...'}
                            className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs outline-none ${
                              themeMode === 'light'
                                ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                                : 'bg-[#0F1118] border-[#2C303F] text-white'
                            }`}
                          />
                        </div>
                        {onOpenAdmin && (
                          <button
                            type="button"
                            onClick={onOpenAdmin}
                            className="px-3 py-1.5 rounded-lg bg-[#00CAE0]/15 text-[#00CAE0] border border-[#00CAE0]/40 text-xs font-semibold cursor-pointer"
                          >
                            {isEn ? 'Reset PW / Delete in /admin' : 'Đặt mật khẩu / Xóa user trong /admin'}
                          </button>
                        )}
                      </div>
                      <div className="divide-y divide-current/10 max-h-[420px] overflow-y-auto">
                        {hubUsers.length === 0 ? (
                          <div className="p-6 text-center text-xs text-[#9CA3AF]">
                            {adminHubLoading
                              ? isEn
                                ? 'Loading users from Neon DB...'
                                : 'Đang tải danh sách người dùng từ Neon DB...'
                              : isEn
                              ? 'No matching users.'
                              : 'Không tìm thấy tài khoản phù hợp.'}
                          </div>
                        ) : (
                          hubUsers.map((u) => {
                            const isPrimaryTarget =
                              u.adminRole === 'primary' ||
                              (Boolean(adminHubData?.primaryOwnerEmail) &&
                                u.email.trim().toLowerCase() === String(adminHubData?.primaryOwnerEmail || '').toLowerCase());
                            const isProtected = isPrimaryTarget && !effAcc?.isPrimaryAdmin;
                            const isBusy = adminHubBusyUserId === u.id;
                            return (
                              <div key={u.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="min-w-0">
                                  <div className="font-bold flex items-center gap-1.5 flex-wrap">
                                    <span>{u.name}</span>
                                    {isPrimaryTarget ? (
                                      <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-[#00CAE0]/15 text-[#00CAE0] inline-flex items-center gap-0.5">
                                        <Crown className="w-2.5 h-2.5" />
                                        {isEn ? 'Owner' : 'Admin chính'}
                                      </span>
                                    ) : u.adminRole === 'co_admin' ? (
                                      <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-500/15 text-emerald-400">
                                        Co-Admin
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="text-[11px] font-mono text-[#9CA3AF] break-all">
                                    {u.email} · {u.projectCount} {isEn ? 'projects' : 'dự án'} · {u.providers.includes('google') ? 'Google' : 'Email'}
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {isProtected ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/10 text-emerald-400 text-[10.5px] font-semibold">
                                      <Lock className="w-3 h-3" />
                                      {isEn ? 'Protected' : 'Đã bảo vệ'}
                                    </span>
                                  ) : (
                                    <>
                                      {canManageUsersHome && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={async () => {
                                            const msg = isEn
                                              ? `Updating verification for ${u.email}...`
                                              : `Đang cập nhật xác thực cho ${u.email} trên Neon DB...`;
                                            setAdminHubBusyUserId(u.id);
                                            setDbSyncBanner(msg);
                                            try {
                                              const res = await adminToggleVerifyUser(u.id, !u.emailVerified);
                                              if (res && res.ok === false) {
                                                setAdminHubError(res.error || (isEn ? 'Update failed' : 'Cập nhật xác thực thất bại.'));
                                              } else {
                                                setAdminHubError(null);
                                              }
                                              await loadAdminHubData();
                                            } catch (err: any) {
                                              setAdminHubError(err?.message || (isEn ? 'Update failed' : 'Cập nhật xác thực thất bại.'));
                                            } finally {
                                              setAdminHubBusyUserId(null);
                                              setDbSyncBanner((cur) => (cur === msg ? null : cur));
                                            }
                                          }}
                                          className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50 ${
                                            u.emailVerified
                                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-500'
                                              : 'border-amber-500/35 bg-amber-500/10 text-amber-500'
                                          }`}
                                        >
                                          {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <UserCheck className="w-3 h-3" />}
                                          <span>{u.emailVerified ? (isEn ? 'Verified' : 'Đã xác thực') : isEn ? 'Verify' : 'Xác thực ngay'}</span>
                                        </button>
                                      )}
                                      {canManageUsersHome && (u.sessionCount || 0) > 0 && u.id !== currentAuthUser?.id && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={async () => {
                                            const msg = isEn
                                              ? `Revoking sessions for ${u.email}...`
                                              : `Đang thu hồi phiên đăng nhập của ${u.email}...`;
                                            setAdminHubBusyUserId(u.id);
                                            setDbSyncBanner(msg);
                                            try {
                                              const res = await adminRevokeUserSessions(u.id);
                                              if (res && res.ok === false) {
                                                setAdminHubError(res.error || (isEn ? 'Revoke failed' : 'Thu hồi phiên thất bại.'));
                                              } else {
                                                setAdminHubError(null);
                                              }
                                              await loadAdminHubData();
                                            } catch (err: any) {
                                              setAdminHubError(err?.message || (isEn ? 'Revoke failed' : 'Thu hồi phiên thất bại.'));
                                            } finally {
                                              setAdminHubBusyUserId(null);
                                              setDbSyncBanner((cur) => (cur === msg ? null : cur));
                                            }
                                          }}
                                          className="px-2 py-1 rounded border border-amber-500/35 bg-amber-500/10 text-amber-400 text-[10.5px] font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                                        >
                                          <LogOut className="w-3 h-3" />
                                          <span>{isEn ? 'Sign Out' : 'Thu hồi phiên'}</span>
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}

                  {adminHubSubTab === 'projects' && canManageProjectsHome && (
                    <div
                      className={`rounded-2xl border overflow-hidden ${
                        themeMode === 'light'
                          ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                          : 'bg-[#151822] border-[#272A36] text-white'
                      }`}
                    >
                      <div className={`p-3.5 border-b flex flex-wrap items-center justify-between gap-2 ${themeMode === 'light' ? 'border-[#E2E8F0]' : 'border-[#272A36]'}`}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            [
                              { id: 'all', label: isEn ? 'All' : 'Tất cả' },
                              { id: 'active', label: isEn ? 'Active' : 'Hoạt động' },
                              { id: 'stale', label: isEn ? 'Trash / Unowned' : 'Thùng rác / Chưa gán chủ' },
                            ] as const
                          ).map((chip) => (
                            <button
                              key={chip.id}
                              type="button"
                              onClick={() => setAdminHubProjectFilter(chip.id)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                                adminHubProjectFilter === chip.id
                                  ? 'bg-[#00CAE0]/20 text-[#00CAE0] border border-[#00CAE0]/50'
                                  : themeMode === 'light'
                                  ? 'bg-[#F8FAFC] text-[#475569] border border-[#CBD5E1]'
                                  : 'bg-[#10121A] text-[#9CA3AF] border border-[#282C3D]'
                              }`}
                            >
                              {chip.label}
                            </button>
                          ))}
                        </div>
                        <div className="relative flex-1 min-w-[180px] max-w-xs">
                          <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={adminHubProjectQuery}
                            onChange={(e) => setAdminHubProjectQuery(e.target.value)}
                            placeholder={isEn ? 'Search project or owner...' : 'Tìm dự án hoặc email chủ...'}
                            className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs outline-none ${
                              themeMode === 'light'
                                ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                                : 'bg-[#0F1118] border-[#2C303F] text-white'
                            }`}
                          />
                        </div>
                      </div>
                      <div className="divide-y divide-current/10 max-h-[420px] overflow-y-auto">
                        {adminHubLoading && hubProjects.length === 0 ? (
                          <div className="p-6 text-center text-xs text-[#9CA3AF] flex items-center justify-center gap-2">
                            <Loader2 className="w-4 h-4 animate-spin text-[#00CAE0]" />
                            <span>{isEn ? 'Loading projects from Neon DB...' : 'Đang tải danh sách dự án từ Neon DB...'}</span>
                          </div>
                        ) : hubProjects.length === 0 ? (
                          <div className="p-6 text-center text-xs text-[#9CA3AF]">
                            {isEn ? 'No matching projects in Neon DB.' : 'Không có dự án nào trên Neon DB.'}
                          </div>
                        ) : (
                          hubProjects.map((pr) => (
                            <div key={pr.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <div className="font-bold flex items-center gap-1.5 flex-wrap">
                                  <span>{pr.name}</span>
                                  <span className="px-1.5 py-0.5 rounded bg-[#00CAE0]/15 text-[#00CAE0] font-mono text-[10px]">
                                    v{pr.version}
                                  </span>
                                  {pr.isDeletedInTrash && (
                                    <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 text-[10px]">
                                      {isEn ? 'Trash' : 'Thùng rác'}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] font-mono text-[#9CA3AF]">
                                  {pr.ownerEmail || (isEn ? 'Unowned' : 'Chưa gán chủ')} · {pr.aspectRatio} · {formatHumanDuration(pr.durationSec, language)} · {pr.clipCount} clips
                                </div>
                              </div>
                              {adminHubConfirmDeleteId === pr.id ? (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={adminHubDeletingProjectId === pr.id}
                                    onClick={() => setAdminHubConfirmDeleteId(null)}
                                    className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                      themeMode === 'light'
                                        ? 'border-[#CBD5E1] text-[#475569] hover:bg-[#F1F5F9]'
                                        : 'border-[#323648] text-[#CBD5E1] hover:bg-white/5'
                                    }`}
                                  >
                                    {isEn ? 'Cancel' : 'Hủy'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={adminHubDeletingProjectId === pr.id}
                                    onClick={async () => {
                                      const msg = isEn
                                        ? `Deleting "${pr.name}" permanently from Neon DB...`
                                        : `Đang xóa dự án "${pr.name}" khỏi Neon DB...`;
                                      setAdminHubDeletingProjectId(pr.id);
                                      setAdminHubConfirmDeleteId(null);
                                      setDbSyncBanner(msg);
                                      try {
                                        const res = await adminDeleteProject(pr.id);
                                        if (res && res.ok === false) {
                                          setAdminHubError(res.error || (isEn ? 'Delete failed' : 'Xóa dự án thất bại.'));
                                        } else {
                                          setAdminHubError(null);
                                        }
                                        await loadAdminHubData();
                                      } catch (err: any) {
                                        setAdminHubError(err?.message || (isEn ? 'Delete failed' : 'Xóa dự án thất bại.'));
                                      } finally {
                                        setAdminHubDeletingProjectId(null);
                                        setDbSyncBanner((cur) => (cur === msg ? null : cur));
                                      }
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-[11px] font-bold cursor-pointer flex items-center gap-1 disabled:opacity-50"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>{isEn ? 'Confirm' : 'Chắc chắn xóa'}</span>
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={adminHubDeletingProjectId === pr.id}
                                  onClick={() => setAdminHubConfirmDeleteId(pr.id)}
                                  className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-400 text-[11px] font-semibold cursor-pointer flex items-center gap-1 disabled:opacity-50"
                                >
                                  {adminHubDeletingProjectId === pr.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-3 h-3" />
                                  )}
                                  <span>
                                    {adminHubDeletingProjectId === pr.id
                                      ? isEn
                                        ? 'Deleting...'
                                        : 'Đang xóa...'
                                      : isEn
                                      ? 'Delete DB'
                                      : 'Xóa DB'}
                                  </span>
                                </button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  {adminHubSubTab === 'system' && canViewSystemHome && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                        {[
                          { label: 'PostgreSQL / Neon DB', ok: Boolean(hubSys?.databaseConfigured), detail: hubSys?.databaseProvider || '—' },
                          { label: 'Better Auth Secret', ok: Boolean(hubSys?.betterAuthSecretConfigured), detail: hubSys?.betterAuthSecretConfigured ? 'Configured' : 'Missing' },
                          { label: 'Google OAuth', ok: Boolean(hubSys?.googleOAuthConfigured), detail: hubSys?.googleOAuthConfigured ? 'Enabled' : 'Off' },
                          { label: 'Gmail SMTP (OTP)', ok: Boolean(hubSys?.gmailSmtpConfigured), detail: hubSys?.gmailSmtpConfigured ? 'Ready' : 'Off' },
                          { label: 'Server Gemini Key', ok: Boolean(hubSys?.geminiServerKeyConfigured), detail: hubSys?.geminiServerKeyConfigured ? 'Set' : 'BYOK only' },
                          { label: 'Runtime', ok: true, detail: String(hubSys?.runtimeEnv || 'unknown') },
                        ].map((row) => (
                          <div
                            key={row.label}
                            className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                              themeMode === 'light'
                                ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                                : 'bg-[#151822] border-[#272A36] text-white'
                            }`}
                          >
                            <div>
                              <div className="font-semibold">{row.label}</div>
                              <div className="text-[10.5px] font-mono text-[#9CA3AF]">{row.detail}</div>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${row.ok ? 'bg-emerald-500/15 text-emerald-500' : 'bg-amber-500/15 text-amber-500'}`}>
                              {row.ok ? (isEn ? 'OK' : 'Sẵn sàng') : (isEn ? 'Off' : 'Chưa bật')}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div
                        className={`rounded-2xl border overflow-hidden ${
                          themeMode === 'light'
                            ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                            : 'bg-[#151822] border-[#272A36] text-white'
                        }`}
                      >
                        <div className={`p-3 border-b text-xs font-bold ${themeMode === 'light' ? 'border-[#E2E8F0]' : 'border-[#272A36]'}`}>
                          {isEn ? 'Recent Neon DB Audit Logs' : 'Nhật ký hoạt động Neon DB gần nhất'}
                        </div>
                        <div className="divide-y divide-current/10 max-h-60 overflow-y-auto text-[11px]">
                          {hubLogs.length === 0 ? (
                            <div className="p-4 text-center text-[#9CA3AF]">
                              {isEn ? 'No audit events recorded.' : 'Chưa có nhật ký hoạt động.'}
                            </div>
                          ) : (
                            hubLogs.slice(0, 20).map((lg) => (
                              <div key={lg.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="px-1.5 py-0.5 rounded bg-[#00CAE0]/15 text-[#00CAE0] font-mono text-[10px] font-bold">
                                    {lg.action}
                                  </span>
                                  <span className="font-mono truncate">{lg.projectId}</span>
                                </div>
                                <span className="font-mono text-[10px] text-[#9CA3AF]">
                                  {new Date(lg.createdAt).toLocaleString(isEn ? 'en-US' : 'vi-VN')}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* ADMIN-ONLY TAB 2: ROLES, OTP APPOINTMENT & OWNERSHIP TRANSFER */}
        {navTab === 'admin_team' && isAuthenticated && isAdmin && currentAuthUser && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold">
                  {isEn ? 'Admin Delegation & Ownership Transfer' : 'Bổ nhiệm Co-Admin & Chuyển quyền Quản trị'}
                </h2>
                <p className={`text-xs ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                  {isEn
                    ? 'Manage delegated admin permissions cleanly without leaving Home.'
                    : 'Cấp quyền có chọn lọc qua OTP 6 chữ số hoặc chuyển quyền Admin chính bằng xác nhận 2 email.'}
                </p>
              </div>
              {onOpenAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="px-3.5 py-1.5 rounded-xl bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] text-xs font-bold cursor-pointer shrink-0"
                >
                  {isEn ? 'Open /admin' : 'Mở /admin'}
                </button>
              )}
            </div>
            <AdminTeamPermissionsPanel
              themeMode={themeMode}
              language={language}
              currentUser={currentAuthUser}
              access={
                adminAccess ||
                adminHubData?.access || {
                  isAdmin: true,
                  isPrimaryAdmin: false,
                  role: 'co_admin',
                  permissions: [],
                  ownerEmail: adminHubData?.primaryOwnerEmail || currentAuthUser.email,
                  ownerUserId: adminHubData?.primaryOwnerUserId || null,
                }
              }
              adminRoles={adminHubData?.adminRoles || []}
              pendingActions={adminHubData?.pendingActions || []}
              suggestedUsers={adminHubData?.users || []}
              initialUrlAction={initialAdminUrlAction}
              onRefresh={async () => {
                await loadAdminHubData();
                await onRefreshAdminAccess?.();
              }}
            />
          </div>
        )}

        {/* HERO & QUICK TOOLS (Shown on Home tab) */}
        {navTab === 'home' && (
          <>
            {/* Pending Admin Invitation / Primary Ownership Transfer Banner for Signed-In User */}
            {isAuthenticated && pendingAdminActionsForMe.length > 0 && (
              <div
                className={`rounded-2xl border p-4 space-y-3 ${
                  themeMode === 'light'
                    ? 'bg-[#ECFEFF] border-[#00CAE0]/50 text-[#0F172A]'
                    : 'bg-[#101A22] border-[#00CAE0]/40 text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold">
                    <KeyRound className="w-4 h-4 text-[#00CAE0]" />
                    <span>
                      {isEn
                        ? 'Action Required: Admin Role / Ownership Confirmation'
                        : 'Thông báo Quản trị TDOCUT Studio đang chờ bạn xác nhận'}
                    </span>
                  </div>
                </div>
                {homePendingFeedback && (
                  <div
                    className={`text-xs font-medium ${
                      homePendingFeedback.isError ? 'text-rose-500' : 'text-[#00CAE0]'
                    }`}
                  >
                    {homePendingFeedback.text}
                  </div>
                )}
                {pendingAdminActionsForMe.map((act) => {
                  const isInvite = act.actionType === 'co_admin_invite';
                  const myEmail = (currentAuthUser?.email || '').toLowerCase();
                  const isTarget = myEmail === act.targetEmail.toLowerCase();
                  const side = isTarget ? 'target' : 'source';
                  const alreadySideConfirmed =
                    act.actionType === 'primary_transfer' &&
                    (side === 'source' ? act.sourceConfirmed : act.targetConfirmed);
                  return (
                    <div
                      key={act.id}
                      className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        themeMode === 'light' ? 'bg-white border-[#CBD5E1]' : 'bg-[#0C1018] border-[#253042]'
                      }`}
                    >
                      <div className="space-y-1 text-xs min-w-0">
                        <div className="font-bold">
                          {isInvite
                            ? isEn
                              ? `Co-Admin appointment from ${act.fromEmail}`
                              : `Lời mời làm Quản trị viên phụ (Co-Admin) từ ${act.fromEmail}`
                            : isEn
                            ? `Primary Admin ownership transfer: ${act.fromEmail} → ${act.targetEmail}`
                            : `Yêu cầu chuyển quyền Admin chính: ${act.fromEmail} → ${act.targetEmail}`}
                        </div>
                        {isInvite && act.permissions.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {act.permissions.map((perm) => (
                              <span
                                key={perm}
                                className="px-1.5 py-0.5 rounded bg-[#00CAE0]/15 text-[#00CAE0] text-[10px] font-semibold"
                              >
                                {getAdminPermissionLabel(perm, isEn)}
                              </span>
                            ))}
                          </div>
                        )}
                        {alreadySideConfirmed && (
                          <div className="text-[11px] text-emerald-400 font-semibold">
                            {isEn
                              ? 'Your side has confirmed — waiting for the other email.'
                              : 'Email của bạn đã xác nhận — đang chờ email còn lại xác nhận.'}
                          </div>
                        )}
                      </div>
                      {!alreadySideConfirmed && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={homePendingOtps[act.id] || ''}
                            onChange={(e) =>
                              setHomePendingOtps((prev) => ({
                                ...prev,
                                [act.id]: e.target.value.replace(/\D/g, '').slice(0, 6),
                              }))
                            }
                            placeholder={isEn ? '6-digit OTP' : 'OTP 6 số'}
                            className={`w-28 px-2.5 py-1.5 rounded-lg border text-center font-mono text-xs tracking-widest outline-none ${
                              themeMode === 'light'
                                ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                                : 'bg-[#121620] border-[#2C3548] text-white'
                            }`}
                          />
                          <button
                            type="button"
                            disabled={homePendingBusyId === act.id}
                            onClick={async () => {
                              const code = (homePendingOtps[act.id] || '').replace(/\D/g, '').slice(0, 6);
                              if (code.length !== 6) {
                                setHomePendingFeedback({
                                  text: isEn ? 'Please enter the exact 6-digit OTP.' : 'Vui lòng nhập đủ 6 chữ số OTP.',
                                  isError: true,
                                });
                                return;
                              }
                              setHomePendingBusyId(act.id);
                              setHomePendingFeedback(null);
                              try {
                                const res = isInvite
                                  ? await verifyCoAdminOtp({ actionId: act.id, otp: code })
                                  : await confirmPrimaryTransferOtp({ actionId: act.id, side, otp: code });
                                if (!res.ok) {
                                  setHomePendingFeedback({
                                    text: res.error || (isEn ? 'Invalid OTP code.' : 'OTP không chính xác.'),
                                    isError: true,
                                  });
                                  return;
                                }
                                setHomePendingFeedback({
                                  text: isInvite
                                    ? isEn
                                      ? 'Verification succeeded! Your Admin role is now active.'
                                      : 'Xác thực thành công! Bạn đã được kích hoạt quyền Admin.'
                                    : isEn
                                    ? 'Confirmation succeeded!'
                                    : 'Xác nhận thành công!',
                                  isError: false,
                                });
                                await onRefreshAdminAccess?.();
                              } catch (err) {
                                setHomePendingFeedback({
                                  text: err instanceof Error ? err.message : (isEn ? 'Verification failed.' : 'Xác thực OTP thất bại.'),
                                  isError: true,
                                });
                              } finally {
                                setHomePendingBusyId(null);
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {homePendingBusyId === act.id ? '...' : isEn ? 'Confirm OTP' : 'Xác thực'}
                          </button>
                          <button
                            type="button"
                            disabled={homePendingBusyId === act.id}
                            onClick={async () => {
                              setHomePendingBusyId(act.id);
                              setHomePendingFeedback(null);
                              try {
                                const res = await cancelPendingAdminAction(act.id);
                                if (res && res.ok === false) {
                                  setHomePendingFeedback({
                                    text: res.error || 'Không thể từ chối yêu cầu này.',
                                    isError: true,
                                  });
                                } else {
                                  await onRefreshAdminAccess?.();
                                }
                              } catch (err: any) {
                                setHomePendingFeedback({
                                  text: err?.message || 'Lỗi từ chối yêu cầu.',
                                  isError: true,
                                });
                              } finally {
                                setHomePendingBusyId(null);
                              }
                            }}
                            className="px-2 py-1.5 rounded-lg text-xs text-rose-400 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                          >
                            {isEn ? 'Decline' : 'Từ chối'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {/* Mobile & Desktop Hero Cards (CapCut Mobile 2-col hero - Image 4) */}
            <div className="grid grid-cols-2 md:grid-cols-12 gap-3 md:gap-4">
              {/* Mobile Native Hero Card (<768px) */}
              <div className="col-span-2 md:hidden space-y-2.5">
                <div className="relative w-full h-20 rounded-2xl bg-gradient-to-r from-[#00CAE0] via-[#06B6D4] to-[#0EA5E9] shadow-lg shadow-[#00CAE0]/20 flex items-center justify-between text-[#071013]">
                  <button
                    type="button"
                    onClick={onCreateNewProject}
                    className="flex-1 h-full p-4 flex items-center gap-3 min-w-0 text-left active:scale-[0.99] transition-transform cursor-pointer rounded-2xl"
                  >
                    <div className="w-11 h-11 rounded-2xl bg-[#071013]/15 flex items-center justify-center shrink-0">
                      <Plus className="w-6 h-6 stroke-[2.6]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold tracking-tight truncate">
                        {isEn ? 'New Project' : 'Tạo dự án mới'}
                      </div>
                      <div className="text-[11px] font-medium opacity-80 truncate">
                        {isEn ? 'Multi-track timeline editor' : 'Dựng video đa tầng chuẩn studio'}
                      </div>
                    </div>
                  </button>
                  {activeProjectsList.length > 0 && (
                    <button
                      type="button"
                      onClick={onBackToEditor}
                      className="mr-4 px-2.5 py-1 rounded-full bg-[#071013]/15 hover:bg-[#071013]/25 text-[10.5px] font-bold shrink-0 cursor-pointer"
                    >
                      {isEn ? 'Resume' : 'Tiếp tục'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {[
                    { id: 'cover' as const, label: isEn ? 'Cover' : 'Ảnh bìa', icon: ImageIcon, onClick: () => setNavTab('ai_design') },
                    { id: 'shorts' as const, label: isEn ? 'Shorts' : 'Video ngắn', icon: Scissors, onClick: () => handleQuickToolClick('long_to_shorts') },
                    { id: 'captions' as const, label: isEn ? 'Captions' : 'Phụ đề AI', icon: FileText, onClick: () => handleQuickToolClick('script_to_video') },
                    { id: 'tts' as const, label: isEn ? 'Voice' : 'Lồng tiếng', icon: Mic, onClick: () => handleQuickToolClick('tts_ai') },
                  ].map((qa) => {
                    const QIcon = qa.icon;
                    return (
                      <button
                        key={qa.id}
                        type="button"
                        onClick={qa.onClick}
                        className={`py-2.5 px-1.5 rounded-2xl border flex flex-col items-center justify-center gap-1.5 active:scale-95 transition-transform cursor-pointer ${
                          themeMode === 'light'
                            ? 'bg-white border-[#E2E8F0] text-[#0F172A]'
                            : 'bg-[#161820] border-[#262936] text-[#E4E4E7]'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                          themeMode === 'light' ? 'bg-[#ECFEFF] text-[#0E7490]' : 'bg-[#00CAE0]/12 text-[#00CAE0]'
                        }`}>
                          <QIcon className="w-4 h-4" />
                        </div>
                        <span className="text-[10.5px] font-semibold truncate w-full text-center">{qa.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Desktop Hero CTA (>=768px untouched) */}
              <button
                type="button"
                onClick={onCreateNewProject}
                className={`hidden md:flex col-span-7 h-36 rounded-2xl border p-6 flex-col items-center justify-center gap-2 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-pointer group ${
                  themeMode === 'light'
                    ? 'bg-white hover:bg-[#F8FAFC] border-[#CBD5E1] hover:border-[#00CAE0]'
                    : 'bg-[#181A22] hover:bg-[#1E212B] border-[#2B2E3C] hover:border-[#00CAE0]/70'
                }`}
              >
                <div className="w-11 h-11 rounded-full bg-[#00CAE0]/15 text-[#00CAE0] group-hover:bg-[#00CAE0] group-hover:text-black flex items-center justify-center transition-all">
                  <Plus className="w-5 h-5 stroke-[2.5]" />
                </div>
                <span className={`text-sm font-bold tracking-tight transition-colors ${
                  themeMode === 'light' ? 'text-[#0F172A] group-hover:text-[#00A89A]' : 'text-white group-hover:text-[#00CAE0]'
                }`}>
                  {isEn ? 'New Project' : 'Video mới'}
                </span>
                <span className={`text-xs font-normal leading-normal text-center ${
                  themeMode === 'light' ? 'text-[#475569]' : 'text-[#9CA3AF]'
                }`}>
                  {isEn
                    ? 'Start creating with a clean multi-track timeline'
                    : 'Khởi tạo dòng thời gian trống để dựng video'}
                </span>
              </button>

              {/* Desktop Quick Side Cards next to Hero */}
              <div className="hidden md:grid col-span-5 grid-cols-2 gap-2.5 md:gap-3">
                <button
                  type="button"
                  onClick={onOpenMatrixBatch}
                  className={`p-3 md:p-4 rounded-xl border flex flex-col justify-between text-left cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md group ${
                    themeMode === 'light'
                      ? 'bg-white hover:bg-[#F8FAFC] border-[#CBD5E1] hover:border-[#00CAE0]'
                      : 'bg-[#181A22] hover:bg-[#1E212B] border-[#2B2E3C] hover:border-[#00CAE0]/50'
                  }`}
                >
                  <Layers className="w-5 h-5 text-[#00CAE0]" />
                  <div className="space-y-1">
                    <div className={`text-xs font-semibold transition-colors ${
                      themeMode === 'light' ? 'text-[#0F172A] group-hover:text-[#00A89A]' : 'text-white group-hover:text-[#00CAE0]'
                    }`}>
                      {isEn ? 'Matrix Variations' : 'Ma trận biến thể'}
                    </div>
                    <div className={`text-[11px] leading-snug ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                      {isEn
                        ? 'Auto-generate multiple video variants'
                        : 'Tạo nhiều biến thể video tự động'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onBackToEditor();
                    onStartRecordScreen();
                  }}
                  className={`p-3 md:p-4 rounded-xl border flex flex-col justify-between text-left cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md group ${
                    themeMode === 'light'
                      ? 'bg-white hover:bg-[#F8FAFC] border-[#CBD5E1] hover:border-[#F43F5E]'
                      : 'bg-[#181A22] hover:bg-[#1E212B] border-[#2B2E3C] hover:border-[#F43F5E]/50'
                  }`}
                >
                  <Video className="w-5 h-5 text-[#F43F5E]" />
                  <div className="space-y-1">
                    <div className={`text-xs font-semibold transition-colors ${
                      themeMode === 'light' ? 'text-[#0F172A] group-hover:text-[#F43F5E]' : 'text-white group-hover:text-[#F43F5E]'
                    }`}>
                      {isEn ? 'Screen Recorder' : 'Ghi màn hình'}
                    </div>
                    <div className={`text-[11px] leading-snug ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                      {isEn
                        ? 'Record display and microphone audio'
                        : 'Ghi màn hình kèm âm thanh micro'}
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Quick Tools Strip (Desktop; Mobile uses unified 4-action bar above) */}
            <div className="hidden md:block space-y-2.5">
              <div className={`text-[11px] font-semibold uppercase tracking-wider ${
                themeMode === 'light' ? 'text-[#475569]' : 'text-[#9CA3AF]'
              }`}>
                {isEn ? 'Quick Tools' : 'Công cụ nhanh'}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 md:gap-3">
                {(
                  [
                    {
                      id: 'long_to_shorts' as HomeQuickToolId,
                      title: isEn ? 'Shorts Video' : 'Video ngắn (Shorts)',
                      desc: isEn
                        ? 'Convert to 9:16 vertical video'
                        : 'Chuyển khung hình dọc 9:16',
                      icon: Scissors,
                    },
                    {
                      id: 'script_to_video' as HomeQuickToolId,
                      title: isEn ? 'Auto Captions' : 'Phụ đề tự động',
                      desc: isEn
                        ? 'Speech recognition & subtitle sync'
                        : 'Nhận diện giọng nói & tạo phụ đề',
                      icon: FileText,
                    },
                    {
                      id: 'tts_ai' as HomeQuickToolId,
                      title: isEn ? 'Voiceover (TTS)' : 'Chuyển văn bản',
                      desc: isEn
                        ? 'Natural voice synthesis'
                        : 'Lồng tiếng tự nhiên từ văn bản',
                      icon: Mic,
                    },
                    {
                      id: 'auto_cutout' as HomeQuickToolId,
                      title: isEn ? 'Smart Cutout' : 'Tách nền chủ thể',
                      desc: isEn
                        ? 'Remove background or green screen'
                        : 'Xóa phông tự động & phông xanh',
                      icon: Scissors,
                    },
                    {
                      id: 'batch_edit' as HomeQuickToolId,
                      title: isEn ? 'Batch Processing' : 'Xử lý đồng loạt',
                      desc: isEn
                        ? 'Edit multiple clips at once'
                        : 'Chỉnh sửa nhanh nhiều clip',
                      icon: Layers,
                    },
                  ] as const
                ).map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => handleQuickToolClick(tool.id)}
                      className={`p-3 md:p-3.5 rounded-xl border text-left space-y-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm cursor-pointer group ${
                        themeMode === 'light'
                          ? 'bg-white hover:bg-[#F8FAFC] border-[#CBD5E1] hover:border-[#00CAE0]'
                          : 'bg-[#181A22] hover:bg-[#1E212B] hover:border-[#00CAE0]/60 border-[#2B2E3C]'
                      }`}
                    >
                      <Icon className="w-4 h-4 text-[#00CAE0]" />
                      <div className={`text-xs font-semibold transition-colors ${
                        themeMode === 'light' ? 'text-[#0F172A] group-hover:text-[#00A89A]' : 'text-white group-hover:text-[#00CAE0]'
                      }`}>{tool.title}</div>
                      <div className={`text-[11px] line-clamp-1 ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>{tool.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* Projects List Section (Home & Trash tabs only) */}
        {(navTab === 'home' || navTab === 'trash') && (
        <div className="space-y-3 flex-1">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className={`text-sm font-semibold tracking-tight ${
                themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
              }`}>
                {navTab === 'trash'
                  ? isEn
                    ? 'Trash (Kept for 30 days)'
                    : 'Thùng rác (Lưu giữ trong 30 ngày)'
                  : isEn
                  ? `Recent Projects (${visibleProjects.length})`
                  : `Dự án gần đây (${visibleProjects.length})`}
              </h2>

              {navTab === 'trash' && visibleProjects.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isEmptyingTrash}
                    onClick={() => void runRestoreAllTrashAction()}
                    className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-[#00CAE0]/15 hover:bg-[#00CAE0] text-[#00CAE0] hover:text-black border border-[#00CAE0]/40 rounded-lg cursor-pointer transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    {isEmptyingTrash && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>{isEn ? `Restore All (${visibleProjects.length})` : `Khôi phục tất cả (${visibleProjects.length})`}</span>
                  </button>
                  {onEmptyTrash && (
                    confirmEmptyTrash ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isEmptyingTrash}
                          onClick={() => void runEmptyTrashWithStatus()}
                          className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-[#EF4444] hover:bg-[#DC2626] text-white rounded-lg cursor-pointer shadow-xs shrink-0 whitespace-nowrap disabled:opacity-60"
                        >
                          {isEmptyingTrash && <Loader2 className="w-3 h-3 animate-spin" />}
                          <span>
                            {isEmptyingTrash
                              ? isEn
                                ? 'Emptying Trash...'
                                : 'Đang dọn Thùng rác...'
                              : isEn
                              ? `Confirm Delete (${trashCount})`
                              : `Xác nhận xóa (${trashCount})`}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={isEmptyingTrash}
                          onClick={() => setConfirmEmptyTrash(false)}
                          className={`px-2 py-1 text-xs font-medium rounded-lg cursor-pointer disabled:opacity-50 ${
                            themeMode === 'light'
                              ? 'bg-[#E2E8F0] hover:bg-[#CBD5E1] text-[#0F172A]'
                              : 'bg-[#272A36] text-[#D4D4D8]'
                          }`}
                        >
                          {isEn ? 'Cancel' : 'Hủy'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isEmptyingTrash}
                        onClick={() => setConfirmEmptyTrash(true)}
                        className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-[#EF4444]/15 hover:bg-[#EF4444] text-[#EF4444] hover:text-white border border-[#EF4444]/40 rounded-lg cursor-pointer transition-colors shadow-xs shrink-0 whitespace-nowrap disabled:opacity-50"
                        title={isEn ? 'Empty Trash (Delete all)' : 'Dọn sạch thùng rác (Xóa tất cả)'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Empty Trash' : 'Dọn sạch thùng rác'}</span>
                      </button>
                    )
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label={isEn ? 'Search projects' : 'Tìm kiếm dự án'}
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder={isEn ? 'Search projects...' : 'Tìm kiếm dự án...'}
                  className={`w-full sm:w-48 pl-8 pr-3 py-1.5 text-xs rounded-lg transition-colors border focus:outline-hidden focus:border-[#00CAE0] ${
                    themeMode === 'light'
                      ? 'bg-white border-[#CBD5E1] text-[#0F172A] placeholder-[#64748B]'
                      : 'bg-[#181A22] border-[#2E3140] text-white placeholder-[#71717A]'
                  }`}
                />
              </div>
              {navTab === 'home' && onImportProjectFile && (
                <button
                  type="button"
                  onClick={onImportProjectFile}
                  aria-label={isEn ? 'Import project JSON file' : 'Nhập tệp dự án .tdocut.json'}
                  title={isEn ? 'Import .tdocut.json project' : 'Mở tệp dự án .tdocut.json'}
                  className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors whitespace-nowrap ${
                    themeMode === 'light'
                      ? 'bg-white hover:bg-[#F1F5F9] text-[#0F766E] border-[#CBD5E1]'
                      : 'bg-[#181A22] hover:bg-[#20232E] text-[#00CAE0] border-[#2B2E3C]'
                  }`}
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{isEn ? 'Import .json' : 'Nhập .tdocut'}</span>
                </button>
              )}
              {navTab === 'home' && (
                <button
                  type="button"
                  onClick={() => setFavoritesOnly((prev) => !prev)}
                  aria-pressed={favoritesOnly}
                  aria-label={isEn ? 'Filter favorite projects only' : 'Chỉ hiển thị dự án yêu thích'}
                  title={isEn ? 'Favorites Only' : 'Chỉ hiện dự án yêu thích'}
                  className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                    favoritesOnly
                      ? 'bg-[#F59E0B]/20 text-[#F59E0B] border-[#F59E0B]/50'
                      : themeMode === 'light'
                      ? 'bg-white text-[#64748B] border-[#CBD5E1]'
                      : 'bg-[#181A22] text-[#71717A] border-[#2B2E3C]'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-current' : ''}`} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-pressed={viewMode === 'grid'}
                aria-label={isEn ? 'Grid view' : 'Hiển thị dạng lưới'}
                title={isEn ? 'Grid view' : 'Chế độ xem lưới'}
                className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                  viewMode === 'grid'
                    ? themeMode === 'light'
                      ? 'bg-[#00CAE0]/15 text-[#0E7490] border-[#00CAE0]/40'
                      : 'bg-[#00CAE0]/15 text-[#00CAE0] border-[#00CAE0]/40'
                    : themeMode === 'light'
                    ? 'bg-white text-[#64748B] border-[#CBD5E1]'
                    : 'bg-[#181A22] text-[#71717A] border-[#2B2E3C]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-pressed={viewMode === 'list'}
                aria-label={isEn ? 'List view' : 'Hiển thị dạng danh sách'}
                title={isEn ? 'List view' : 'Chế độ xem danh sách'}
                className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                  viewMode === 'list'
                    ? themeMode === 'light'
                      ? 'bg-[#00CAE0]/15 text-[#0E7490] border-[#00CAE0]/40'
                      : 'bg-[#00CAE0]/15 text-[#00CAE0] border-[#00CAE0]/40'
                    : themeMode === 'light'
                    ? 'bg-white text-[#64748B] border-[#CBD5E1]'
                    : 'bg-[#181A22] text-[#71717A] border-[#2B2E3C]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {cloudNotice && (
            <div
              role={cloudNotice.ok ? 'status' : 'alert'}
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                cloudNotice.ok
                  ? themeMode === 'light'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : themeMode === 'light'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {cloudNotice.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">{cloudNotice.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setCloudNotice(null)}
                aria-label="Dismiss cloud status"
                className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {projectActionBanner && (
            <div
              role="status"
              className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-medium ${
                themeMode === 'light'
                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                  : 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#FCA5A5]'
              }`}
            >
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>{projectActionBanner}</span>
            </div>
          )}

          {isSyncingProjects && (
            <div
              role="status"
              className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-medium ${
                themeMode === 'light'
                  ? 'bg-[#ECFEFF] border-[#A5F3FC] text-[#0E7490]'
                  : 'bg-[#00CAE0]/10 border-[#00CAE0]/30 text-[#67E8F9]'
              }`}
            >
              <Loader2 className="w-4 h-4 animate-spin text-[#00CAE0] shrink-0" />
              <span>
                {isEn
                  ? 'Syncing your projects from the cloud to your account — please wait a moment...'
                  : 'Đang tải và đồng bộ danh sách dự án từ đám mây về tài khoản của bạn, vui lòng đợi trong giây lát...'}
              </span>
            </div>
          )}

          {visibleProjects.length === 0 ? (
            <div className={`h-44 rounded-xl border border-dashed flex flex-col items-center justify-center text-xs gap-2 p-6 text-center ${
              themeMode === 'light' ? 'border-[#CBD5E1] text-[#475569] bg-white' : 'border-[#2B2E3C] text-[#9CA3AF]'
            }`}>
              {isSyncingProjects ? (
                <>
                  <Loader2 className="w-8 h-8 animate-spin text-[#00CAE0]" />
                  <span className={`font-semibold ${themeMode === 'light' ? 'text-[#0F172A]' : 'text-white/95'}`}>
                    {isEn ? 'Syncing your cloud projects...' : 'Đang đồng bộ dự án từ đám mây...'}
                  </span>
                  <span className={`text-[11px] max-w-md ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                    {isEn
                      ? 'Your saved projects are being loaded safely. They have not been deleted.'
                      : 'Hệ thống đang khôi phục lại các dự án đã lưu trên tài khoản của bạn, dữ liệu hoàn toàn an toàn.'}
                  </span>
                </>
              ) : (
                <>
                  <Folder className={`w-8 h-8 stroke-[1.5] ${themeMode === 'light' ? 'text-[#94A3B8]' : 'text-[#52525B]'}`} />
                  <span className={`font-medium ${themeMode === 'light' ? 'text-[#0F172A]' : 'text-white/90'}`}>
                    {navTab === 'trash'
                      ? isEn
                        ? 'Trash is empty.'
                        : 'Thùng rác đang trống.'
                      : searchText.trim()
                      ? isEn
                        ? 'No projects match your search.'
                        : 'Không tìm thấy dự án phù hợp.'
                      : favoritesOnly
                      ? isEn
                        ? 'No favorite projects yet.'
                        : 'Chưa có dự án yêu thích nào.'
                      : isEn
                      ? 'No projects yet.'
                      : 'Chưa có dự án nào.'}
                  </span>
                  <span className={`text-[11px] max-w-md ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                    {navTab === 'trash'
                      ? isEn
                        ? 'Deleted projects stay here for 30 days before permanent removal.'
                        : 'Các dự án đã xóa được lưu giữ 30 ngày tại đây trước khi xóa vĩnh viễn.'
                      : searchText.trim()
                      ? isEn
                        ? 'Try a different keyword or clear the search filter.'
                        : 'Thử từ khóa khác hoặc xóa bộ lọc tìm kiếm để xem tất cả dự án.'
                      : favoritesOnly
                      ? isEn
                        ? 'Click the star icon on any project card to pin it to favorites.'
                        : 'Nhấn biểu tượng ngôi sao ★ trên thẻ dự án để đánh dấu yêu thích.'
                      : isEn
                      ? 'Click "New Project" above or import a .tdocut.json file to get started.'
                      : 'Bấm "Video mới" ở trên hoặc nhập tệp .tdocut.json để bắt đầu dựng phim.'}
                  </span>
                </>
              )}
            </div>
          ) : (
            <div
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 md:gap-4'
                  : 'flex flex-col gap-2'
              }
            >
              {visibleProjects.map((proj, projIdx) => {
                const dur = computeActiveTimelineDurationSec(
                  proj.clips,
                  (proj as { durationSec?: number }).durationSec ?? 0
                );
                const isCloud = cloudSyncedIds.includes(proj.id);
                const syncError = projectSyncErrors[proj.id];
                const isSyncingThis = syncingProjectId === proj.id;
                const busyActionKind = busyProjectActions[proj.id];
                const isBusyThis = Boolean(busyActionKind) || (Boolean(proj.isDeletedInTrash) && isEmptyingTrash);
                const openMenuOnLeft = viewMode === 'grid' && projIdx % 2 === 0;

                return (
                  <div
                    key={proj.id}
                    className={`group relative rounded-lg transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md border ${
                      openMenuId === proj.id ? 'z-40' : 'z-0'
                    } ${isBusyThis ? 'opacity-70 pointer-events-none' : ''} ${
                      themeMode === 'light'
                        ? 'bg-[#FFFFFF] border-[#CBD5E1] hover:border-[#00CAE0] shadow-xs'
                        : 'bg-[#161820] border-[#272A36] hover:border-[#00CAE0]'
                    }`}
                  >
                    {/* Project Cover Thumbnail */}
                    <div
                      role={proj.isDeletedInTrash ? undefined : 'button'}
                      tabIndex={proj.isDeletedInTrash ? undefined : 0}
                      aria-label={
                        proj.isDeletedInTrash
                          ? proj.name
                          : isEn
                          ? `Open project ${proj.name}`
                          : `Mở dự án ${proj.name}`
                      }
                      onClick={() => !proj.isDeletedInTrash && onOpenProject(proj)}
                      onKeyDown={(e) => {
                        if (proj.isDeletedInTrash) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenProject(proj);
                        }
                      }}
                      style={
                        proj.thumbnailUrl
                          ? {
                              backgroundImage: `linear-gradient(180deg, rgba(8,12,20,0.45) 0%, rgba(8,12,20,0.68) 100%), url("${proj.thumbnailUrl.replace(/"/g, '%22')}")`,
                              backgroundSize: 'cover',
                              backgroundPosition: 'center',
                            }
                          : undefined
                      }
                      className={`h-24 sm:h-28 p-2.5 sm:p-3 rounded-t-lg overflow-hidden flex flex-col justify-between cursor-pointer transition-colors ${
                        proj.thumbnailUrl
                          ? 'text-white'
                          : themeMode === 'light'
                          ? 'bg-gradient-to-br from-[#E0F2FE] via-[#F0FDFA] to-[#CCFBF1] text-[#0F172A] border-b border-[#CBD5E1]'
                          : 'bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#0D9488] text-white/90'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className={`px-1.5 py-0.5 text-[10px] font-mono rounded ${
                          themeMode === 'light'
                            ? 'bg-white/95 text-[#0F766E] border border-slate-200 shadow-xs font-semibold'
                            : 'bg-black/60 text-[#00CAE0]'
                        }`}>
                          {proj.aspectRatio}
                        </span>
                        <div className="flex items-center gap-1">
                          {isBusyThis ? (
                            <span className={`px-1.5 py-0.5 text-[9px] rounded flex items-center gap-1 font-medium ${
                              themeMode === 'light'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}>
                              <Loader2 className="w-2.5 h-2.5 animate-spin" />
                              {busyActionKind === 'restoring'
                                ? isEn
                                  ? 'Restoring...'
                                  : 'Đang khôi phục...'
                                : isEn
                                ? 'Deleting...'
                                : 'Đang xóa...'}
                            </span>
                          ) : isSyncingThis ? (
                            <span className={`px-1.5 py-0.5 text-[9px] rounded flex items-center gap-1 ${
                              themeMode === 'light'
                                ? 'bg-sky-100 text-sky-800 font-medium'
                                : 'bg-sky-500/20 text-sky-300'
                            }`}>
                              <Loader2 className="w-2.5 h-2.5 animate-spin" />
                              {isEn ? 'Syncing' : 'Đang tải'}
                            </span>
                          ) : syncError ? (
                            <span
                              title={syncError}
                              className={`px-1.5 py-0.5 text-[9px] rounded flex items-center gap-1 ${
                                themeMode === 'light'
                                  ? 'bg-rose-100 text-rose-700 font-medium'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              <AlertCircle className="w-2.5 h-2.5" />
                              {isEn ? 'Sync failed' : 'Lỗi Cloud'}
                            </span>
                          ) : (
                            isCloud && (
                              <span className={`px-1.5 py-0.5 text-[9px] rounded flex items-center gap-1 ${
                                themeMode === 'light'
                                  ? 'bg-[#00CAE0]/25 text-[#0F766E] font-medium'
                                  : 'bg-[#00CAE0]/20 text-[#00CAE0]'
                              }`}>
                                <Cloud className="w-2.5 h-2.5" /> {isEn ? 'Synced' : 'Đã đồng bộ'}
                              </span>
                            )
                          )}
                          {!proj.isDeletedInTrash && (
                            <button
                              type="button"
                              aria-pressed={favoriteProjectIds.includes(proj.id)}
                              aria-label={
                                favoriteProjectIds.includes(proj.id)
                                  ? isEn
                                    ? `Remove ${proj.name} from favorites`
                                    : `Bỏ yêu thích dự án ${proj.name}`
                                  : isEn
                                  ? `Add ${proj.name} to favorites`
                                  : `Đánh dấu yêu thích dự án ${proj.name}`
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavoriteProject(proj.id);
                              }}
                              title={isEn ? 'Toggle Favorite' : 'Đánh dấu yêu thích'}
                              className={`p-1 rounded-full transition-colors cursor-pointer ${
                                favoriteProjectIds.includes(proj.id)
                                  ? 'bg-[#F59E0B]/25 text-[#F59E0B]'
                                  : themeMode === 'light'
                                  ? 'bg-white/80 text-[#64748B] hover:text-[#F59E0B]'
                                  : 'bg-black/40 text-white/70 hover:text-[#F59E0B]'
                              }`}
                            >
                              <Star className={`w-3 h-3 ${favoriteProjectIds.includes(proj.id) ? 'fill-current' : ''}`} />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className={`flex items-center justify-between text-[11px] font-mono ${
                        themeMode === 'light' ? 'text-[#334155] font-semibold' : 'text-white/90'
                      }`}>
                        <span>{proj.clips.filter((c) => c.trackIndex === 0 && !c.disabled).length} clips</span>
                        <span>{formatHumanDuration(dur, language)}</span>
                      </div>
                    </div>

                    {/* Project Footer & "..." Context Menu */}
                    <div className={`p-2.5 rounded-b-lg flex items-center justify-between gap-2 ${
                      themeMode === 'light' ? 'bg-[#FFFFFF] text-[#0F172A]' : 'bg-[#181A22]'
                    }`}>
                      <div className="min-w-0 flex-1">
                        {renamingId === proj.id ? (
                          <input
                            type="text"
                            autoFocus
                            aria-label={isEn ? `Rename project ${proj.name}` : `Đổi tên dự án ${proj.name}`}
                            value={renameVal}
                            onFocus={() => {
                              renameHandledRef.current = false;
                            }}
                            onChange={(e) => setRenameVal(e.target.value)}
                            onBlur={() => {
                              if (renameHandledRef.current) return;
                              renameHandledRef.current = true;
                              const nextName = renameVal.trim();
                              if (nextName && nextName !== proj.name) onRenameProject(proj.id, nextName);
                              setRenamingId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (!renameHandledRef.current) {
                                  renameHandledRef.current = true;
                                  const nextName = renameVal.trim();
                                  if (nextName && nextName !== proj.name) onRenameProject(proj.id, nextName);
                                }
                                setRenamingId(null);
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                e.stopPropagation();
                                renameHandledRef.current = true;
                                setRenamingId(null);
                              }
                            }}
                            className={`w-full px-1.5 py-0.5 text-xs border rounded ${
                              themeMode === 'light'
                                ? 'bg-white border-[#00B8CE] text-[#0F172A]'
                                : 'bg-[#101116] border-[#00CAE0] text-white'
                            }`}
                          />
                        ) : (
                          <div
                            onClick={() => !proj.isDeletedInTrash && onOpenProject(proj)}
                            className={`text-xs font-semibold truncate cursor-pointer hover:text-[#00CAE0] ${
                              themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
                            }`}
                          >
                            {proj.name}
                          </div>
                        )}
                        <div className={`text-[10px] ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#8E929F]'}`}>{formatCardDate(proj.updatedAt || proj.createdAt)}</div>
                      </div>

                      {proj.isDeletedInTrash ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusyThis}
                            onClick={() =>
                              void runProjectActionWithStatus(
                                proj.id,
                                'restoring',
                                isEn
                                  ? `Restoring "${proj.name}"...`
                                  : `Đang khôi phục "${proj.name}"...`,
                                () => onRestoreProject(proj.id)
                              )
                            }
                            aria-label={isEn ? `Restore project ${proj.name}` : `Khôi phục dự án ${proj.name}`}
                            className="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-[#00CAE0] text-black rounded cursor-pointer hover:bg-[#00D8EE] transition-colors disabled:opacity-60"
                          >
                            {busyActionKind === 'restoring' && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                            <span>
                              {busyActionKind === 'restoring'
                                ? isEn
                                  ? 'Restoring...'
                                  : 'Đang khôi phục...'
                                : isEn
                                ? 'Restore'
                                : 'Khôi phục'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusyThis}
                            onClick={() =>
                              void runProjectActionWithStatus(
                                proj.id,
                                'deleting',
                                isEn
                                  ? `Permanently deleting "${proj.name}"...`
                                  : `Đang xóa vĩnh viễn "${proj.name}"...`,
                                () => onPermanentDeleteProject?.(proj.id)
                              )
                            }
                            aria-label={isEn ? `Permanently delete ${proj.name}` : `Xóa vĩnh viễn ${proj.name}`}
                            title={isEn ? 'Permanently Delete' : 'Xóa vĩnh viễn'}
                            className="p-1 text-[#EF4444] hover:bg-[#EF4444]/15 rounded cursor-pointer transition-colors disabled:opacity-60"
                          >
                            {busyActionKind === 'deleting' || isEmptyingTrash ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <div className="relative" data-project-menu-root>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenuId((prev) => (prev === proj.id ? null : proj.id))
                            }
                            aria-expanded={openMenuId === proj.id}
                            aria-haspopup="menu"
                            aria-label={isEn ? `Project options for ${proj.name}` : `Tùy chọn dự án ${proj.name}`}
                            title={isEn ? 'Project options (...)' : 'Tùy chọn dự án (...)'}
                            className={`p-1 rounded cursor-pointer ${
                              themeMode === 'light' ? 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]' : 'text-[#A1A1AA] hover:text-white hover:bg-[#262936]'
                            }`}
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                          {openMenuId === proj.id && (
                            <div
                              role="menu"
                              aria-label={isEn ? `Actions for ${proj.name}` : `Thao tác dự án ${proj.name}`}
                              className={`absolute ${
                                openMenuOnLeft ? 'left-0 sm:left-auto sm:right-0' : 'right-0'
                              } bottom-8 z-50 w-44 sm:w-48 rounded-md shadow-2xl py-1 text-xs border ${
                                themeMode === 'light'
                                  ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                                  : 'bg-[#1F222D] border-[#363A4B] text-white'
                              }`}
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setRenamingId(proj.id);
                                  setRenameVal(proj.name);
                                  setOpenMenuId(null);
                                }}
                                className={`w-full px-3 py-1.5 text-left flex items-center gap-2 cursor-pointer ${
                                  themeMode === 'light' ? 'hover:bg-[#F1F5F9] text-[#0F172A]' : 'hover:bg-[#2B2F3E] text-white'
                                }`}
                              >
                                <Edit3 className="w-3.5 h-3.5 text-[#00CAE0]" />
                                <span>{isEn ? 'Rename' : 'Đổi tên (Rename)'}</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  onDuplicateProject(proj.id);
                                  setOpenMenuId(null);
                                }}
                                className={`w-full px-3 py-1.5 text-left flex items-center gap-2 cursor-pointer ${
                                  themeMode === 'light' ? 'hover:bg-[#F1F5F9] text-[#0F172A]' : 'hover:bg-[#2B2F3E] text-white'
                                }`}
                              >
                                <Copy className="w-3.5 h-3.5 text-[#00CAE0]" />
                                <span>{isEn ? 'Duplicate' : 'Nhân bản (Duplicate)'}</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                disabled={isSyncingThis}
                                onClick={() => {
                                  setOpenMenuId(null);
                                  void handleSyncSingleProject(proj);
                                }}
                                className={`w-full px-3 py-1.5 text-left flex items-center gap-2 cursor-pointer disabled:opacity-50 ${
                                  themeMode === 'light' ? 'hover:bg-[#F1F5F9] text-[#0F172A]' : 'hover:bg-[#2B2F3E] text-white'
                                }`}
                              >
                                {isSyncingThis ? (
                                  <Loader2 className="w-3.5 h-3.5 text-[#38BDF8] animate-spin" />
                                ) : (
                                  <Cloud className="w-3.5 h-3.5 text-[#38BDF8]" />
                                )}
                                <span>
                                  {isSyncingThis
                                    ? isEn
                                      ? 'Syncing...'
                                      : 'Đang đồng bộ...'
                                    : isEn
                                    ? 'Upload to Cloud Space'
                                    : 'Tải lên đám mây (Space)'}
                                </span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  const json = serializeTdoCutProject(
                                    proj.name,
                                    proj.aspectRatio || '16:9',
                                    proj.clips || []
                                  );
                                  const blob = new Blob([json], { type: 'application/json' });
                                  const url = URL.createObjectURL(blob);
                                  const a = document.createElement('a');
                                  a.href = url;
                                  a.download = `${proj.name.replace(/[\\/:*?"<>|]/g, '_')}.tdocut.json`;
                                  a.click();
                                  setTimeout(() => URL.revokeObjectURL(url), 1500);
                                  setOpenMenuId(null);
                                }}
                                className={`w-full px-3 py-1.5 text-left flex items-center gap-2 cursor-pointer ${
                                  themeMode === 'light' ? 'hover:bg-[#F1F5F9] text-[#0F172A]' : 'hover:bg-[#2B2F3E] text-white'
                                }`}
                              >
                                <Download className="w-3.5 h-3.5 text-emerald-400" />
                                <span>{isEn ? 'Export .tdocut.json' : 'Xuất gói .tdocut.json'}</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                disabled={isBusyThis}
                                onClick={() => {
                                  setOpenMenuId(null);
                                  void runProjectActionWithStatus(
                                    proj.id,
                                    'trashing',
                                    isEn
                                      ? `Moving "${proj.name}" to Trash...`
                                      : `Đang chuyển "${proj.name}" vào Thùng rác...`,
                                    () => onDeleteProject(proj.id)
                                  );
                                }}
                                className={`w-full px-3 py-1.5 text-left flex items-center gap-2 cursor-pointer disabled:opacity-50 ${
                                  themeMode === 'light'
                                    ? 'text-rose-600 hover:bg-rose-50'
                                    : 'text-[#F87171] hover:bg-[#2B2F3E]'
                                }`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{isEn ? 'Move to Trash' : 'Xóa (Đưa vào Trash)'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}
            </div>

        {/* Legal & International Footer (Web only — pinned cleanly at the bottom, hidden inside Desktop App) */}
        {!isDesktopApp && (
          <footer
            className={`mt-auto pt-6 pb-2 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0 ${
              themeMode === 'light'
                ? 'border-[#E2E8F0] text-[#64748B]'
                : 'border-[#1E212B] text-[#71717A]'
            }`}
          >
            <span>© 2026 TDOCUT Studio · Web App &amp; Windows Desktop</span>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="/terms"
                onClick={(e) => {
                  if (onOpenLegalPage) {
                    e.preventDefault();
                    onOpenLegalPage('terms');
                  }
                }}
                className={`${themeMode === 'light' ? 'hover:text-[#0F172A]' : 'hover:text-[#F4F4F5]'} transition-colors font-medium`}
              >
                {isEn ? 'Terms of Service' : 'Điều khoản dịch vụ'}
              </a>
              <span aria-hidden="true">·</span>
              <a
                href="/privacy"
                onClick={(e) => {
                  if (onOpenLegalPage) {
                    e.preventDefault();
                    onOpenLegalPage('privacy');
                  }
                }}
                className={`${themeMode === 'light' ? 'hover:text-[#0F172A]' : 'hover:text-[#F4F4F5]'} transition-colors font-medium`}
              >
                {isEn ? 'Privacy Policy' : 'Chính sách bảo mật'}
              </a>
            </div>
          </footer>
        )}
          </div>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (Permanently fixed at bottom of screen, never scrolls away) */}
        <nav
          aria-label={isEn ? 'Mobile Launcher Navigation' : 'Thanh điều hướng trang chủ'}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            const btns = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
            const idx = btns.indexOf(document.activeElement as HTMLButtonElement);
            if (idx === -1 || btns.length === 0) return;
            e.preventDefault();
            e.stopPropagation();
            const nextIdx =
              e.key === 'ArrowRight'
                ? (idx + 1) % btns.length
                : (idx - 1 + btns.length) % btns.length;
            btns[nextIdx]?.focus();
          }}
          className={`md:hidden shrink-0 z-50 flex items-center justify-around gap-0.5 px-1.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] border-t select-none backdrop-blur-xl ${
            themeMode === 'light'
              ? 'bg-white/95 border-[#E2E8F0] text-[#0F172A] shadow-[0_-4px_16px_rgba(0,0,0,0.06)]'
              : 'bg-[#14151B]/95 border-[#22242D] text-white shadow-[0_-4px_16px_rgba(0,0,0,0.5)]'
          }`}
        >
          {(
            [
              { id: 'home', label: isEn ? 'Edit' : 'Chỉnh sửa', icon: Scissors, badge: 0 },
              { id: 'templates', label: isEn ? 'Templates' : 'Mẫu', icon: LayoutTemplate, badge: 0 },
              { id: 'spaces', label: isEn ? 'Cloud' : 'Lưu trữ', icon: Cloud, badge: 0 },
              { id: 'ai_design', label: isEn ? 'Cover' : 'Ảnh bìa', icon: ImageIcon, badge: 0 },
              { id: 'trash', label: isEn ? 'Trash' : 'Thùng rác', icon: Trash2, badge: trashCount },
              ...(isAuthenticated && isAdmin
                ? [
                    { id: 'admin_hub' as const, label: 'Admin', icon: ShieldCheck, badge: 0 },
                    { id: 'admin_team' as const, label: isEn ? 'Roles' : 'Quyền', icon: Crown, badge: 0 },
                  ]
                : []),
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = navTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                aria-label={item.label}
                onClick={() => setNavTab(item.id)}
                className={`relative flex-1 min-w-0 flex flex-col items-center justify-center px-1 py-1 rounded-xl cursor-pointer transition-colors active:scale-95 ${
                  active
                    ? themeMode === 'light'
                      ? 'text-[#0E7490] font-bold bg-[#00CAE0]/10'
                      : 'text-[#00CAE0] font-bold bg-[#00CAE0]/10'
                    : themeMode === 'light'
                    ? 'text-[#475569] hover:text-[#0F172A]'
                    : 'text-[#94A3B8] hover:text-current'
                }`}
              >
                <div className="relative">
                  <Icon className="w-[18px] h-[18px] mb-0.5" />
                  {item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-4 px-1 rounded-full bg-[#EF4444] text-white text-[9px] font-bold flex items-center justify-center leading-none">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[9.5px] leading-tight font-medium truncate w-full text-center">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};

// ============================================================================
// SHORTCUTS WINDOW MODAL (TDOCUT Studio Keyboard Shortcuts)
// ============================================================================
interface ShortcutsWindowModalProps {
  isOpen: boolean;
  onClose: () => void;
  language?: AppLanguage;
  themeMode?: StudioThemeMode;
}

export const ShortcutsWindowModal: React.FC<ShortcutsWindowModalProps> = ({
  isOpen,
  onClose,
  language = 'vi',
  themeMode = 'dark',
}) => {
  const isEn = language === 'en';
  const isLight = themeMode === 'light';
  const [tab, setTab] = useState<'timeline' | 'player' | 'basic' | 'other'>('timeline');
  const [shortcutQuery, setShortcutQuery] = useState('');
  const platform: ShortcutPlatform =
    typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)
      ? 'mac'
      : 'windows';
  const saveBinding = DEFAULT_SHORTCUT_CATALOG.find((item) => item.commandId === 'project.save');
  const saveComboLabel = saveBinding?.defaultCombos[0]
    ? formatShortcutCombo(saveBinding.defaultCombos[0], platform, { separator: ' + ', macSymbols: false })
    : 'Ctrl + S';

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const SHORTCUTS_DATA: Record<
    'timeline' | 'player' | 'basic' | 'other',
    Array<{ name: string; keys: string; desc: string }>
  > = {
    timeline: [
      {
        name: isEn ? 'Split Clip' : 'Split (Cắt đôi clip)',
        keys: 'Ctrl + B',
        desc: isEn ? 'Split selected clip at the playhead position' : 'Cắt đôi thanh đang chọn tại vạch trắng Playhead',
      },
      {
        name: isEn ? 'Split All Tracks' : 'Split all (Cắt tất cả tầng)',
        keys: 'Ctrl + Shift + B',
        desc: isEn ? 'Split all unlocked tracks simultaneously' : 'Cắt đôi tất cả các tầng cùng lúc',
      },
      {
        name: isEn ? 'Select Mode' : 'Select mode (Mũi tên chọn)',
        keys: 'A',
        desc: isEn ? 'Switch cursor to normal selection mode' : 'Đổi con trỏ chuột về mũi tên chọn bình thường',
      },
      {
        name: isEn ? 'Razor Blade Mode' : 'Split mode (Dao cạo)',
        keys: 'B / C',
        desc: isEn ? 'Switch cursor to razor blade tool' : 'Đổi con trỏ chuột thành lưỡi dao cạo (bấm đâu đứt đó)',
      },
      {
        name: isEn ? 'Disable / Enable Clip' : 'Vô hiệu hóa / Bật lại Clip',
        keys: 'V',
        desc: isEn ? 'Temporarily mute/hide or re-enable selected clip' : 'Tạm ẩn hoặc bật lại clip đang chọn trên Timeline',
      },
      {
        name: isEn ? 'Nudge Clip 1 / 5 Frames' : 'Dịch chuyển Clip 1 / 5 Khung hình',
        keys: 'Alt + ← / → · Alt+Shift',
        desc: isEn ? 'Nudge unlocked selected clips by 1 or 5 frames without moving playhead' : 'Dịch từng 1 hoặc 5 frame trên rãnh đã mở khóa',
      },
      {
        name: isEn ? 'Trim Left to Playhead' : 'Delete left (Cắt đầu)',
        keys: 'Q',
        desc: isEn ? 'Ripple trim left side of clip to playhead' : 'Cắt và xóa phần thừa bên trái vạch trắng',
      },
      {
        name: isEn ? 'Trim Right to Playhead' : 'Delete right (Cắt đuôi)',
        keys: 'W',
        desc: isEn ? 'Ripple trim right side of clip to playhead' : 'Cắt và xóa phần thừa bên phải vạch trắng',
      },
      {
        name: isEn ? 'Add Beat Marker' : 'Add marker (Cắm cờ nhịp)',
        keys: 'M',
        desc: isEn ? 'Place a marker at the current playhead' : 'Cắm cờ đánh dấu nhịp nhạc tại vị trí vạch trắng',
      },
      {
        name: isEn ? 'Previous / Next Marker' : 'Nhảy về / tới Dấu mốc',
        keys: '[ / ]',
        desc: isEn ? 'Jump playhead to the previous or next marker' : 'Di chuyển nhanh Playhead giữa các dấu mốc đã cắm',
      },
      {
        name: isEn ? 'Main Track Magnet' : 'Main track magnet',
        keys: 'P',
        desc: isEn ? 'Toggle magnetic snapping on main video track' : 'Bật/Tắt nam châm tự hút khít ở tầng chính',
      },
      {
        name: isEn ? 'Auto Snapping' : 'Auto snapping',
        keys: 'N',
        desc: isEn ? 'Toggle edge snapping while dragging clips' : 'Bật/Tắt tự động hít mép khi kéo 2 thanh lại gần nhau',
      },
      {
        name: isEn ? 'Extract Audio' : 'Extract audio',
        keys: 'Ctrl + Shift + S',
        desc: isEn ? 'Separate audio from video onto audio track' : 'Tách riêng âm thanh khỏi video thành 1 tầng dưới',
      },
      {
        name: isEn ? 'Duplicate Clip' : 'Nhân bản nhanh Clip',
        keys: 'Ctrl + D',
        desc: isEn ? 'Duplicate active selected clip onto the same track' : 'Nhân đôi clip đang chọn nối tiếp trên cùng rãnh',
      },
      {
        name: isEn ? 'Zoom In / Out Timeline' : 'Phóng to / Thu nhỏ Timeline',
        keys: 'Ctrl + = / -',
        desc: isEn ? 'Zoom timeline view in or out without touching clips' : 'Phóng to hoặc thu nhỏ thước đo thời gian Timeline',
      },
    ],
    player: [
      {
        name: 'Play / Pause',
        keys: 'Space',
        desc: isEn ? 'Play or pause video preview' : 'Phát hoặc tạm dừng xem trước video',
      },
      {
        name: isEn ? 'Previous / Next Frame' : 'Previous / Next frame',
        keys: '← / →',
        desc: isEn ? 'Step backward or forward 1 frame' : 'Nhích từng khung hình một',
      },
      {
        name: 'Shuttle J / K / L',
        keys: 'J / K / L',
        desc: isEn ? 'Step back 1s / Play-Pause / Step forward 1s' : 'Lùi 1 giây / Phát hoặc tạm dừng / Tiến 1 giây',
      },
      {
        name: isEn ? 'Jump to Start / End' : 'Về đầu / Cuối Timeline',
        keys: 'Home / End',
        desc: isEn ? 'Jump playhead directly to 00:00 or sequence tail' : 'Đưa vạch Playhead về đầu (00:00) hoặc cuối chuỗi clip',
      },
      {
        name: 'Mark In / Mark Out',
        keys: 'I / O',
        desc: isEn ? 'Set In point (I) and Out point (O)' : 'Đánh dấu điểm đầu (In) và điểm cuối (Out)',
      },
      {
        name: 'Full Screen',
        keys: 'Ctrl + F',
        desc: isEn ? 'Expand preview stage to full screen' : 'Phóng to màn hình xem trước ra toàn màn hình',
      },
    ],
    basic: [
      {
        name: isEn ? 'Import Media' : 'Import media',
        keys: 'Ctrl + I',
        desc: isEn ? 'Import local video/audio/image files' : 'Mở cửa sổ chọn file từ máy tính đưa vào dự án',
      },
      {
        name: isEn ? 'Copy / Cut / Paste Clip' : 'Sao chép / Cắt / Dán Clip',
        keys: 'Ctrl + C / X / V',
        desc: isEn ? 'Copy, cut, or paste selected clips without track overlaps' : 'Sao chép, cắt hoặc dán clip tự tránh đè chồng nhau',
      },
      {
        name: isEn ? 'Delete Selected' : 'Xóa Clip / Tệp đang chọn',
        keys: 'Del / Backspace',
        desc: isEn ? 'Remove selected timeline clips or media pool items' : 'Xóa clip trên Timeline hoặc tệp phương tiện đang chọn',
      },
      {
        name: isEn ? 'Copy / Paste Attributes' : 'Copy / Paste attributes',
        keys: 'Ctrl + Shift + C / V',
        desc: isEn ? 'Copy color/transform settings across clips' : 'Sao chép màu sắc/tỷ lệ của clip này dán sang clip khác',
      },
      {
        name: 'Undo / Redo',
        keys: 'Ctrl + Z · Y / Shift+Z',
        desc: isEn ? 'Undo or redo the last timeline action' : 'Hoàn tác / Làm lại bước vừa thực hiện',
      },
      {
        name: isEn ? 'Zone Select All' : 'Chọn tất cả theo vùng',
        keys: 'Ctrl + A',
        desc: isEn ? 'Select all items in active Media Pool or Timeline' : 'Chọn toàn bộ mục trong Kho hoặc trên Timeline đang mở',
      },
      {
        name: isEn ? 'Export Video' : 'Export video',
        keys: 'Ctrl + E',
        desc: isEn ? 'Open the Studio Export dialog' : 'Mở cửa sổ Xuất video',
      },
      {
        name: isEn ? 'New Project' : 'New project',
        keys: 'Ctrl + N',
        desc: isEn ? 'Create a new timeline project' : 'Tạo dự án mới',
      },
      {
        name: isEn ? 'Save Project' : 'Lưu dự án tức thì',
        keys: saveComboLabel,
        desc: isEn
          ? saveBinding?.description || 'Persist current project timeline state'
          : 'Lưu nhanh trạng thái Timeline và đồng bộ lên Neon PostgreSQL',
      },
    ],
    other: [
      {
        name: isEn ? 'Create Compound Clip' : 'Create compound clip',
        keys: 'Alt + G',
        desc: isEn ? 'Group selected clips into a sub-project' : 'Gộp nhiều tầng thành 1 Dự án con (Compound clip)',
      },
      {
        name: isEn ? 'Freeze Frame' : 'Freeze frame',
        keys: 'Shift + B',
        desc: isEn ? 'Insert a 3-second freeze frame at playhead' : 'Đóng băng khung hình hiện tại thành ảnh 3 giây',
      },
      {
        name: isEn ? 'Toggle Keyframe' : 'Bật/Tắt Keyframe',
        keys: 'Alt + K',
        desc: isEn ? 'Add or remove transform keyframe at playhead' : 'Thêm hoặc xóa Keyframe tại vị trí vạch trắng',
      },
      {
        name: isEn ? 'Group / Ungroup' : 'Group / Ungroup',
        keys: 'Ctrl + G',
        desc: isEn ? 'Link or unlink multiple selected clips' : 'Nhóm hoặc bỏ nhóm các clip đang chọn',
      },
      {
        name: isEn ? 'Zoom to Fit Timeline' : 'Thu phóng vừa khung Timeline',
        keys: 'Shift + Z',
        desc: isEn ? 'Fit the entire sequence inside viewport width' : 'Tự co giãn vừa toàn bộ độ dài Timeline',
      },
      {
        name: isEn ? 'Toggle Shortcuts Help' : 'Mở / Đóng Bảng Phím Tắt',
        keys: '? / Esc',
        desc: isEn ? 'Open keyboard reference anywhere or close with Escape' : 'Mở nhanh bảng phím tắt bằng ? và đóng bằng Esc',
      },
    ],
  };

  const normalizedQuery = shortcutQuery.trim().toLowerCase();
  const displayedShortcuts = normalizedQuery
    ? Object.values(SHORTCUTS_DATA)
        .flat()
        .filter(
          (row) =>
            row.name.toLowerCase().includes(normalizedQuery) ||
            row.keys.toLowerCase().includes(normalizedQuery) ||
            row.desc.toLowerCase().includes(normalizedQuery)
        )
    : SHORTCUTS_DATA[tab];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'TDOCUT Keyboard Shortcuts' : 'Cửa sổ Phím tắt TDOCUT'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[140] flex items-center justify-center bg-black/75 p-4"
    >
      <div
        className={`w-full max-w-[640px] max-h-[90vh] flex flex-col border rounded-lg shadow-2xl overflow-hidden text-xs ${
          isLight
            ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
            : 'bg-[#1A1B22] border-[#383A48] text-[#F4F4F5]'
        }`}
      >
        <div
          className={`flex items-center justify-between px-4 py-3 border-b ${
            isLight
              ? 'bg-[#F8FAFC] border-[#E2E8F0]'
              : 'bg-[#23242E] border-[#353744]'
          }`}
        >
          <div
            className={`flex items-center gap-2 font-semibold text-sm ${
              isLight ? 'text-[#0F172A]' : 'text-white'
            }`}
          >
            <Keyboard className="w-4 h-4 text-[#00CAE0]" />
            <span>
              {isEn ? 'Keyboard Shortcuts (TDOCUT Studio)' : 'Bảng Hệ Thống Phím Tắt (Shortcuts Window)'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close shortcuts' : 'Đóng bảng phím tắt'}
            className={`p-1 rounded cursor-pointer transition-colors ${
              isLight
                ? 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#E2E8F0]'
                : 'text-[#CBD5E1] hover:text-white hover:bg-white/10'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-4 pt-3 border-b ${
            isLight ? 'border-[#E2E8F0]' : 'border-[#2E303C]'
          }`}
        >
          <div
            role="tablist"
            aria-label={isEn ? 'Shortcut categories' : 'Nhóm phím tắt'}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
              const idx = tabs.indexOf(document.activeElement as HTMLButtonElement);
              if (idx === -1 || tabs.length === 0) return;
              e.preventDefault();
              e.stopPropagation();
              const nextIdx =
                e.key === 'ArrowRight'
                  ? (idx + 1) % tabs.length
                  : (idx - 1 + tabs.length) % tabs.length;
              tabs[nextIdx]?.focus();
            }}
            className="flex items-center gap-1.5 overflow-x-auto scrollbar-none"
          >
            {(
              [
                { id: 'timeline', label: 'Timeline' },
                { id: 'player', label: 'Player' },
                { id: 'basic', label: isEn ? 'Basic' : 'Basic (Cơ bản)' },
                { id: 'other', label: isEn ? 'Advanced' : 'Other (Nâng cao)' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={!normalizedQuery && tab === t.id}
                onClick={() => {
                  setShortcutQuery('');
                  setTab(t.id);
                }}
                className={`px-3 py-1.5 font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  !normalizedQuery && tab === t.id
                    ? isLight
                      ? 'border-[#0891B2] text-[#0E7490]'
                      : 'border-[#00CAE0] text-[#00CAE0]'
                    : isLight
                    ? 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                    : 'border-transparent text-[#CBD5E1] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="relative mb-2 w-full sm:w-auto">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label={isEn ? 'Search keyboard shortcuts' : 'Tìm kiếm phím tắt'}
              value={shortcutQuery}
              onChange={(e) => setShortcutQuery(e.target.value)}
              placeholder={isEn ? 'Search hotkey...' : 'Tìm phím tắt...'}
              className={`w-full sm:w-40 pl-8 pr-2.5 py-1 text-[11px] border rounded focus:outline-none focus:border-[#00CAE0] ${
                isLight
                  ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A] placeholder-[#64748B]'
                  : 'bg-[#121318] border-[#383B4A] text-white placeholder-[#94A3B8]'
              }`}
            />
          </div>
        </div>

        <div className="p-4 max-h-[360px] overflow-y-auto space-y-2">
          {displayedShortcuts.length === 0 ? (
            <div className={`text-center py-6 ${isLight ? 'text-[#64748B]' : 'text-[#CBD5E1]'}`}>
              {isEn ? 'No matching shortcuts found.' : 'Không tìm thấy phím tắt phù hợp.'}
            </div>
          ) : (
            displayedShortcuts.map((row, idx) => (
              <div
                key={idx}
                className={`flex items-center justify-between gap-3 p-2.5 border rounded-md transition-colors ${
                  isLight
                    ? 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-[#00CAE0]/60'
                    : 'bg-[#13141B] border-[#2E313E] hover:border-[#00CAE0]/50'
                }`}
              >
                <div className="min-w-0">
                  <div className={`font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                    {row.name}
                  </div>
                  <div className={`text-[11px] leading-snug ${isLight ? 'text-[#475569]' : 'text-[#CBD5E1]'}`}>
                    {row.desc}
                  </div>
                </div>
                <kbd
                  className={`px-2.5 py-1 border rounded font-mono text-[11px] font-semibold shrink-0 ${
                    isLight
                      ? 'bg-white border-[#CBD5E1] text-[#0F766E] shadow-2xs'
                      : 'bg-[#222533] border-[#454A60] text-[#22D3EE]'
                  }`}
                >
                  {row.keys}
                </kbd>
              </div>
            ))
          )}
        </div>

        <div
          className={`flex items-center justify-end px-4 py-2.5 border-t ${
            isLight ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#23242E] border-[#353744]'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 font-semibold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] rounded cursor-pointer transition-colors"
          >
            {isEn ? 'Close' : 'Đóng'}
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// SYSTEM SETTINGS MODAL (Cài đặt hệ thống: Project, GPU Performance, Cache, Env Test)
// ============================================================================
interface SystemSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  proxyEnabled: boolean;
  onToggleProxy: (val: boolean) => void;
  defaultImageDuration: number;
  onChangeDefaultImageDuration: (sec: number) => void;
  language?: AppLanguage;
  onChangeLanguage?: (lang: AppLanguage) => void;
  themeMode?: StudioThemeMode;
  onToggleTheme?: () => void;
  isAuthenticated?: boolean;
  isAdmin?: boolean;
  isDesktopApp?: boolean;
  appVersion?: string;
  initialTab?: 'project' | 'performance' | 'cache' | 'env' | 'about';
  desktopUpdateInfo?: DesktopUpdateCheckResult | null;
  desktopUpdateJobState?: DesktopUpdateDownloadState | null;
  isCheckingDesktopUpdate?: boolean;
  onCheckDesktopUpdates?: () => void;
  onDownloadDesktopUpdate?: () => void;
  onInstallDesktopUpdate?: () => void;
  onOpenLegalPage?: (page: 'terms' | 'privacy' | 'licenses') => void;
  onCacheCleared?: () => void;
}

export const SystemSettingsModal: React.FC<SystemSettingsModalProps> = ({
  isOpen,
  onClose,
  proxyEnabled,
  onToggleProxy,
  defaultImageDuration,
  onChangeDefaultImageDuration,
  language = 'vi',
  onChangeLanguage,
  themeMode = 'dark',
  onToggleTheme,
  isAuthenticated = false,
  isAdmin = false,
  isDesktopApp = false,
  appVersion = '1.0.0',
  initialTab = 'project',
  desktopUpdateInfo = null,
  desktopUpdateJobState = null,
  isCheckingDesktopUpdate = false,
  onCheckDesktopUpdates,
  onDownloadDesktopUpdate,
  onInstallDesktopUpdate,
  onOpenLegalPage,
  onCacheCleared,
}) => {
  const isLight = themeMode === 'light';
  const [tab, setTab] = useState<'project' | 'performance' | 'cache' | 'env' | 'about'>(initialTab);

  useEffect(() => {
    if (isOpen && initialTab) {
      setTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const [clearingCache, setClearingCache] = useState(false);
  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [hwEncode, setHwEncode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('tdo_cut_perf_settings_v1');
      if (saved) return JSON.parse(saved).hwEncode !== false;
    } catch {}
    return true;
  });
  useEffect(() => {
    try {
      localStorage.setItem('tdo_cut_perf_settings_v1', JSON.stringify({ hwEncode }));
    } catch {}
  }, [hwEncode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, onClose]);

  const [cacheStats, setCacheStats] = useState<{ projectCount: number; mediaBlobCount: number; estimatedMb: number }>({
    projectCount: 0,
    mediaBlobCount: 0,
    estimatedMb: 0,
  });
  const [envChecks, setEnvChecks] = useState<{
    ran: boolean;
    videoEncoder: boolean;
    audioEncoder: boolean;
    webgl2: boolean;
    offlineAudio: boolean;
    mediaRecorder: boolean;
    apiStatus: 'idle' | 'checking' | 'online' | 'static';
    apiLatencyMs: number | null;
  }>({
    ran: false,
    videoEncoder: false,
    audioEncoder: false,
    webgl2: false,
    offlineAudio: false,
    mediaRecorder: false,
    apiStatus: 'idle',
    apiLatencyMs: null,
  });
  const [draftSavePath, setDraftSavePath] = useState(() => getProjectInstallDir());
  const [defaultImgDurDraft, setDefaultImgDurDraft] = useState(() => String(defaultImageDuration));
  const [sysDbStatus, setSysDbStatus] = useState<DbStatusResponse | null>(null);
  const [checkingDb, setCheckingDb] = useState(false);
  const [localEngineCaps, setLocalEngineCaps] = useState<LocalDesktopCapabilities | null>(null);
  const [checkingLocalEngine, setCheckingLocalEngine] = useState(false);
  const settingsOpenRef = useRef(isOpen);
  settingsOpenRef.current = isOpen;
  const envProbeReqIdRef = useRef(0);

  useEffect(() => {
    if (isOpen) {
      setDraftSavePath(getProjectInstallDir());
      setDefaultImgDurDraft(String(defaultImageDuration));
    }
  }, [isOpen, defaultImageDuration]);

  useEffect(() => {
    if (!isOpen || tab !== 'env') return;
    let active = true;
    setCheckingLocalEngine(true);
    probeLocalDesktopCapabilities(false)
      .then((caps) => {
        if (active) setLocalEngineCaps(caps);
      })
      .catch(() => {
        if (active) setLocalEngineCaps(null);
      })
      .finally(() => {
        if (active) setCheckingLocalEngine(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, tab]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setCheckingDb(true);
    getPostgresDbStatus()
      .then((res) => {
        if (active) setSysDbStatus(res);
      })
      .catch(() => {
        if (active) setSysDbStatus(null);
      })
      .finally(() => {
        if (active) setCheckingDb(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    getLocalCacheStats().then(setCacheStats).catch(() => {});
  }, [isOpen, tab]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={language === 'en' ? 'TDOCUT System Settings' : 'Cài đặt hệ thống TDOCUT'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(target.tagName) ||
            target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 z-[140] flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
    >
      <div
        className={`w-full max-w-[580px] max-h-[92dvh] border rounded-lg shadow-2xl overflow-hidden flex flex-col text-xs my-auto ${
          isLight
            ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
            : 'bg-[#1E1E24] border-[#32323C] text-[#E4E4E7]'
        }`}
      >
        <div
          className={`flex items-center justify-between px-4 py-3 border-b ${
            isLight
              ? 'bg-[#F8FAFC] border-[#E2E8F0]'
              : 'bg-[#25252C] border-[#32323C]'
          }`}
        >
          <div
            className={`flex items-center gap-2 font-semibold text-sm ${
              isLight ? 'text-[#0F172A]' : 'text-white'
            }`}
          >
            <img
              src="/assets/logo.png"
              alt="TDOCUT"
              className="w-5 h-5 rounded object-contain bg-white p-0.5"
            />
            <Settings className="w-4 h-4 text-[#00CAE0]" />
            <span>
              {language === 'en'
                ? 'System Settings (TDOCUT Studio)'
                : 'Cài đặt Hệ thống (TDOCUT Settings)'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={language === 'en' ? 'Close settings' : 'Đóng cài đặt'}
            className={`p-1 rounded cursor-pointer transition-colors ${
              isLight
                ? 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#E2E8F0]'
                : 'text-[#A1A1AA] hover:text-white hover:bg-white/10'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label={language === 'en' ? 'Settings tabs' : 'Thẻ cài đặt hệ thống'}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
            const idx = tabs.indexOf(document.activeElement as HTMLButtonElement);
            if (idx === -1 || tabs.length === 0) return;
            e.preventDefault();
            e.stopPropagation();
            const nextIdx =
              e.key === 'ArrowRight'
                ? (idx + 1) % tabs.length
                : (idx - 1 + tabs.length) % tabs.length;
            tabs[nextIdx]?.focus();
          }}
          className={`flex items-center gap-2 px-4 pt-2.5 border-b overflow-x-auto scrollbar-none flex-nowrap ${
            isLight ? 'border-[#E2E8F0]' : 'border-[#2B2B34]'
          }`}
        >
          {(
            [
              {
                id: 'project',
                label: language === 'en' ? 'Project & Language' : 'Dự án & Ngôn ngữ',
                icon: HardDrive,
              },
              {
                id: 'performance',
                label: language === 'en' ? 'Performance & GPU' : 'Hiệu năng & GPU',
                icon: Cpu,
              },
              {
                id: 'cache',
                label: language === 'en' ? 'Cache' : 'Cache (Bộ nhớ đệm)',
                icon: Trash2,
              },
              {
                id: 'env',
                label: language === 'en' ? 'Environment Test' : 'Kiểm tra môi trường',
                icon: Activity,
              },
              {
                id: 'about',
                label: language === 'en' ? 'About TDOCUT' : 'Giới thiệu',
                icon: Info,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 font-semibold border-b-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                  tab === t.id
                    ? isLight
                      ? 'border-[#0891B2] text-[#0E7490]'
                      : 'border-[#00CAE0] text-[#00CAE0]'
                    : isLight
                    ? 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                    : 'border-transparent text-[#9CA3AF] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-4 space-y-3 flex-1 min-h-0 overflow-y-auto">
          {tab === 'performance' && (
            <>
              <label
                className={`flex items-center justify-between p-2.5 rounded border cursor-pointer ${
                  isLight
                    ? 'bg-[#F8FAFC] border-[#CBD5E1]'
                    : 'bg-[#141418] border-[#2B2B34]'
                }`}
              >
                <div>
                  <div className={`font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                    {language === 'en'
                      ? 'Hardware Encoding (NVIDIA / AMD / Intel GPU Acceleration)'
                      : 'Hardware Encoding (Tăng tốc xuất video bằng GPU NVIDIA/AMD/Intel)'}
                  </div>
                  <div className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                    {language === 'en'
                      ? 'Accelerate video rendering up to 3x using dedicated hardware encoders'
                      : 'Tăng tốc độ xuất video gấp 3 lần bằng bộ mã hóa phần cứng'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={hwEncode}
                  onChange={(e) => setHwEncode(e.target.checked)}
                  className="accent-[#00CAE0]"
                />
              </label>

              <label
                className={`flex items-center justify-between p-2.5 rounded border cursor-pointer ${
                  isLight
                    ? 'bg-[#F8FAFC] border-[#CBD5E1]'
                    : 'bg-[#141418] border-[#2B2B34]'
                }`}
              >
                <div>
                  <div className={`font-semibold ${isLight ? 'text-[#0F766E]' : 'text-[#00CAE0]'}`}>
                    {language === 'en'
                      ? 'Proxy Mode (540P / 720P Lag-Free Long-Form Editing)'
                      : 'Chế độ Proxy (540P / 720P chống giật lag khi dựng phim dài)'}
                  </div>
                  <div className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                    {language === 'en'
                      ? 'Uses lightweight proxies while editing and full 1080P/4K sources on export'
                      : 'Tạo bản sao nhẹ lúc cắt ghép nhưng vẫn xuất file gốc 1080P/4K sắc nét'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={proxyEnabled}
                  onChange={(e) => onToggleProxy(e.target.checked)}
                  className="accent-[#00CAE0]"
                />
              </label>
            </>
          )}

          {tab === 'project' && (
            <div className="space-y-3">
              {/* Language Selector: 1. Tiếng Việt | 2. Tiếng Anh (With Graphic Flag SVG!) */}
              <div
                className={`p-3 border rounded-md space-y-2 ${
                  isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#141418] border-[#2B2B34]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    className={`flex items-center gap-1.5 font-semibold ${
                      isLight ? 'text-[#0F172A]' : 'text-white'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5 text-[#00CAE0]" />
                    <span>
                      {language === 'en'
                        ? 'Interface Language:'
                        : 'Ngôn ngữ giao diện (Language):'}
                    </span>
                  </div>
                  <select
                    aria-label="Ngôn ngữ giao diện (Language)"
                    value={language}
                    onChange={(e) => onChangeLanguage?.(e.target.value as AppLanguage)}
                    className={`px-2.5 py-1 border rounded font-semibold cursor-pointer ${
                      isLight
                        ? 'bg-white border-[#CBD5E1] text-[#0F766E]'
                        : 'bg-[#1E1E26] border-[#32323E] text-[#00CAE0]'
                    }`}
                  >
                    <option value="vi">1. Tiếng Việt (Vietnamese)</option>
                    <option value="en">2. English</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onChangeLanguage?.('vi')}
                    className={`py-1.5 px-3 rounded border font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                      language === 'vi'
                        ? isLight
                          ? 'bg-[#00CAE0]/15 border-[#00CAE0] text-[#0F766E]'
                          : 'bg-[#00CAE0]/15 border-[#00CAE0] text-[#00CAE0]'
                        : isLight
                        ? 'bg-white border-[#CBD5E1] text-[#475569] hover:text-[#0F172A]'
                        : 'bg-[#1C1C24] border-[#2E2E3A] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    <img
                      src={getFlagGraphicDataUrl('VN') || ''}
                      alt="VN"
                      className="w-5 h-3.5 rounded-xs object-cover shrink-0"
                    />
                    <span>1. Tiếng Việt</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeLanguage?.('en')}
                    className={`py-1.5 px-3 rounded border font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                      language === 'en'
                        ? isLight
                          ? 'bg-[#00CAE0]/15 border-[#00CAE0] text-[#0F766E]'
                          : 'bg-[#00CAE0]/15 border-[#00CAE0] text-[#00CAE0]'
                        : isLight
                        ? 'bg-white border-[#CBD5E1] text-[#475569] hover:text-[#0F172A]'
                        : 'bg-[#1C1C24] border-[#2E2E3A] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    <img
                      src={getFlagGraphicDataUrl('GB') || ''}
                      alt="EN"
                      className="w-5 h-3.5 rounded-xs object-cover shrink-0"
                    />
                    <span>2. English</span>
                  </button>
                </div>
              </div>

              {/* Theme Mode Switcher: Sáng / Tối */}
              {onToggleTheme && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 p-2.5 border rounded-md ${
                    isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#141418] border-[#2B2B34]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {themeMode === 'light' ? (
                      <Sun className="w-4 h-4 text-[#F59E0B]" />
                    ) : (
                      <Moon className="w-4 h-4 text-[#00CAE0]" />
                    )}
                    <div>
                      <div className={`font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                        {language === 'en'
                          ? 'Studio Theme Mode (Light / Dark)'
                          : 'Chế độ Giao diện Sáng / Tối (Theme Mode)'}
                      </div>
                      <div className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                        {themeMode === 'light'
                          ? language === 'en'
                            ? 'Active: Light Studio Mode'
                            : 'Đang bật Giao diện Sáng (Light Studio)'
                          : language === 'en'
                          ? 'Active: Dark Studio Mode'
                          : 'Đang bật Giao diện Tối (Dark Studio)'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className={`px-3 py-1.5 rounded border font-semibold cursor-pointer flex items-center gap-1.5 ${
                      isLight
                        ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F766E]'
                        : 'bg-[#252530] hover:bg-[#30303E] border-[#383846] text-[#00CAE0]'
                    }`}
                  >
                    {themeMode === 'light' ? (
                      <>
                        <Moon className="w-3.5 h-3.5" />
                        <span>{language === 'en' ? 'Switch to Dark' : 'Chuyển sang Tối'}</span>
                      </>
                    ) : (
                      <>
                        <Sun className="w-3.5 h-3.5 text-[#FBBF24]" />
                        <span>{language === 'en' ? 'Switch to Light' : 'Chuyển sang Sáng'}</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              <div>
                <label className={`block mb-1 ${isLight ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
                  {language === 'en' ? 'Desktop Export Directory (Local Mode):' : 'Thư mục dự án (Local Mode):'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label={language === 'en' ? 'Desktop export directory' : 'Thư mục dự án cục bộ'}
                    value={draftSavePath}
                    onChange={(e) => {
                      setDraftSavePath(e.target.value);
                      setProjectInstallDir(e.target.value);
                    }}
                    className={`flex-1 px-2.5 py-1.5 border rounded font-mono text-[11px] focus:border-[#00CAE0] ${
                      isLight
                        ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                        : 'bg-[#141418] border-[#2B2B34] text-[#D4D4D8]'
                    }`}
                  />
                  {typeof (window as any)?.showDirectoryPicker === 'function' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const picker = (window as any)?.showDirectoryPicker;
                        if (typeof picker !== 'function') return;
                        try {
                          const dirHandle = await picker();
                          if (dirHandle?.name) {
                            const nextPath = `~/Local/${dirHandle.name}/projects`;
                            setDraftSavePath(nextPath);
                            setProjectInstallDir(nextPath);
                          }
                        } catch {
                          // User cancelled folder picker — keep current path unchanged
                        }
                      }}
                      className={`px-2.5 py-1.5 rounded text-[11px] font-semibold cursor-pointer shrink-0 border ${
                        isLight
                          ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] border-[#CBD5E1] text-[#0F766E]'
                          : 'bg-[#252832] hover:bg-[#303442] border-transparent text-[#00CAE0]'
                      }`}
                    >
                      {language === 'en' ? 'Choose' : 'Chọn'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const fallback = getDefaultWorkspaceProjectsDir();
                      setDraftSavePath(fallback);
                      setProjectInstallDir(fallback);
                    }}
                    className={`px-2.5 py-1.5 rounded text-[11px] font-semibold cursor-pointer shrink-0 border ${
                      isLight
                        ? 'bg-[#F8FAFC] hover:bg-[#E2E8F0] border-[#CBD5E1] text-[#475569]'
                        : 'bg-[#1D202A] hover:bg-[#2B3040] border-transparent text-[#A1A1AA]'
                    }`}
                  >
                    {language === 'en' ? 'Reset' : 'Mặc định'}
                  </button>
                </div>
                <p className={`text-[10px] mt-1 ${isLight ? 'text-[#64748B]' : 'text-[#71717A]'}`}>
                  {language === 'en'
                    ? 'On Vercel web mode, projects save in browser IndexedDB and videos download directly.'
                    : 'Khi chạy web trên Vercel, dự án tự lưu trong IndexedDB trình duyệt và video tải xuống trực tiếp.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {language === 'en'
                    ? 'Default Still Image Duration on Timeline (sec):'
                    : 'Thời lượng mặc định khi kéo ảnh tĩnh xuống Timeline (Image duration):'}
                </span>
                <input
                  type="number"
                  aria-label={language === 'en' ? 'Default still image duration in seconds' : 'Thời lượng mặc định ảnh tĩnh (giây)'}
                  step={0.5}
                  min={0.5}
                  max={30}
                  value={defaultImgDurDraft}
                  onChange={(e) => {
                    const rawVal = e.target.value;
                    setDefaultImgDurDraft(rawVal);
                    if (rawVal.trim() === '') return;
                    const parsed = Number(rawVal);
                    if (Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 30) {
                      onChangeDefaultImageDuration(parsed);
                    }
                  }}
                  onBlur={() => {
                    const parsed = Number(defaultImgDurDraft);
                    const clamped =
                      Number.isFinite(parsed) && parsed > 0
                        ? Math.max(0.5, Math.min(30, parsed))
                        : defaultImageDuration;
                    onChangeDefaultImageDuration(clamped);
                    setDefaultImgDurDraft(String(clamped));
                  }}
                  className={`w-20 px-2 py-1 border rounded font-mono text-right ${
                    isLight
                      ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#141418] border-[#2B2B34] text-white'
                  }`}
                />
              </div>

              <div
                className={`p-3 border rounded space-y-1.5 ${
                  isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#141418] border-[#2B2B34]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                    {language === 'en' ? 'PostgreSQL / Neon Persistence' : 'Cơ sở dữ liệu PostgreSQL / Neon'}
                  </span>
                  <button
                    type="button"
                    disabled={checkingDb}
                    onClick={async () => {
                      setCheckingDb(true);
                      try {
                        resetPostgresAvailability();
                        const res = await getPostgresDbStatus();
                        setSysDbStatus(res);
                      } catch {
                        setSysDbStatus(null);
                      } finally {
                        setCheckingDb(false);
                      }
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer border inline-flex items-center gap-1 ${
                      isLight
                        ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F766E]'
                        : 'bg-[#252832] hover:bg-[#303442] border-transparent text-[#00CAE0]'
                    }`}
                  >
                    {checkingDb && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>
                      {checkingDb
                        ? language === 'en'
                          ? 'Checking Neon DB...'
                          : 'Đang kiểm tra DB...'
                        : language === 'en'
                        ? 'Recheck DB'
                        : 'Kiểm tra lại'}
                    </span>
                  </button>
                </div>
                <p className={`text-[11px] ${isLight ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
                  {sysDbStatus?.connected
                    ? isAdmin
                      ? language === 'en'
                        ? 'TDOCUT Cloud PostgreSQL is connected (Admin view).'
                        : 'Cơ sở dữ liệu đám mây TDOCUT đang kết nối (Quản trị viên).'
                      : isAuthenticated
                      ? language === 'en'
                        ? 'TDOCUT Cloud connected · Projects & settings sync automatically with your account.'
                        : 'Đám mây TDOCUT đang hoạt động · Tự động đồng bộ dự án theo tài khoản của bạn.'
                      : language === 'en'
                      ? 'Guest mode saves projects locally in browser storage. Sign in to sync across devices.'
                      : 'Chế độ khách lưu dự án cục bộ trên trình duyệt. Đăng nhập để đồng bộ đám mây.'
                    : language === 'en'
                    ? 'Local IndexedDB active. Connect PostgreSQL or run Docker Compose for persistent cloud sync.'
                    : 'Đang dùng IndexedDB cục bộ (offline hoặc tự động đồng bộ khi có kết nối PostgreSQL / Docker).'}
                </p>
              </div>
            </div>
          )}

          {tab === 'cache' && (
            <div
              className={`p-3 border rounded space-y-3 ${
                isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#141418] border-[#2B2B34]'
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className={`font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                    {language === 'en' ? 'Browser Media Cache (IndexedDB)' : 'Bộ nhớ đệm Media trình duyệt (IndexedDB)'}
                  </div>
                  <div className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                    {language === 'en'
                      ? `${cacheStats.projectCount} saved projects · ${cacheStats.mediaBlobCount} cached media files`
                      : `${cacheStats.projectCount} dự án đã lưu · ${cacheStats.mediaBlobCount} tệp media trong cache`}
                  </div>
                </div>
                <span className={`font-mono text-sm font-semibold ${isLight ? 'text-[#0F766E]' : 'text-[#00CAE0]'}`}>
                  {cacheStats.estimatedMb.toFixed(2)} MB
                </span>
              </div>
              {confirmClearCache ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={clearingCache}
                    onClick={async () => {
                      setConfirmClearCache(false);
                      setClearingCache(true);
                      try {
                        await clearMediaBlobCache();
                        const next = await getLocalCacheStats();
                        setCacheStats(next);
                        onCacheCleared?.();
                      } catch {
                        // Cache clear failure leaves previous stats intact
                      } finally {
                        setClearingCache(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
                  >
                    {clearingCache && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{language === 'en' ? 'Confirm Clear Cache' : 'Xác nhận xóa bộ nhớ đệm'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearCache(false)}
                    className={`px-3 py-1.5 rounded border font-semibold cursor-pointer ${
                      isLight ? 'border-[#CBD5E1] text-[#475569] hover:bg-slate-100' : 'border-[#323648] text-[#9CA3AF] hover:bg-white/5'
                    }`}
                  >
                    {language === 'en' ? 'Cancel' : 'Hủy'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={clearingCache || cacheStats.estimatedMb === 0}
                  onClick={() => setConfirmClearCache(true)}
                  className={`px-3 py-1.5 border font-semibold rounded cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5 ${
                    isLight
                      ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                      : 'bg-[#2E1D22] hover:bg-[#3F232B] text-[#F87171] border-[#F87171]/40'
                  }`}
                >
                  {clearingCache && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {clearingCache
                      ? language === 'en'
                        ? 'Clearing Cache...'
                        : 'Đang xóa bộ nhớ đệm...'
                      : cacheStats.estimatedMb === 0
                      ? language === 'en'
                        ? 'Media Cache Empty (0 MB)'
                        : 'Bộ nhớ đệm trống (0 MB)'
                      : language === 'en'
                      ? 'Clear Media Blob Cache'
                      : 'Xóa bộ nhớ đệm Media'}
                  </span>
                </button>
              )}
            </div>
          )}

          {tab === 'env' && (
            <div
              className={`p-3 border rounded space-y-3 ${
                isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#141418] border-[#2B2B34]'
              }`}
            >
              <div className={isLight ? 'text-[#334155]' : 'text-[#D4D4D8]'}>
                {language === 'en'
                  ? 'Probe real browser WebCodecs, WebGL2 GPU, OfflineAudioContext & MediaRecorder capabilities:'
                  : 'Kiểm tra thực tế khả năng WebCodecs, WebGL2 GPU, OfflineAudioContext và MediaRecorder của trình duyệt:'}
              </div>
              {envChecks.ran && (
                <div
                  className={`p-2.5 border rounded space-y-1.5 text-[11px] ${
                    isLight
                      ? 'bg-cyan-50 border-cyan-200'
                      : 'bg-[#00CAE0]/10 border-[#00CAE0]/40'
                  }`}
                >
                  <div
                    className={`flex items-center gap-1.5 font-semibold ${
                      isLight ? 'text-[#0F766E]' : 'text-[#00CAE0]'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {envChecks.videoEncoder && envChecks.webgl2
                        ? language === 'en'
                          ? 'WebCodecs Hardware Pipeline Ready'
                          : 'Hệ thống WebCodecs + GPU Sẵn sàng'
                        : language === 'en'
                        ? 'Compatibility Fallback Mode Active'
                        : 'Đang chạy chế độ tương thích (Fallback)'}
                    </span>
                  </div>
                  <div
                    className={`grid grid-cols-2 gap-1 text-[10.5px] ${
                      isLight ? 'text-[#1E293B]' : 'text-[#E4E4E7]'
                    }`}
                  >
                    <span>WebCodecs VideoEncoder: <strong className={envChecks.videoEncoder ? 'text-[#10B981]' : 'text-[#F59E0B]'}>{envChecks.videoEncoder ? 'OK' : 'No (Fallback)'}</strong></span>
                    <span>WebCodecs AudioEncoder: <strong className={envChecks.audioEncoder ? 'text-[#10B981]' : 'text-[#F59E0B]'}>{envChecks.audioEncoder ? 'OK' : 'No'}</strong></span>
                    <span>GPU WebGL2 Canvas: <strong className={envChecks.webgl2 ? 'text-[#10B981]' : 'text-[#F59E0B]'}>{envChecks.webgl2 ? 'OK' : '2D Only'}</strong></span>
                    <span>OfflineAudioContext: <strong className={envChecks.offlineAudio ? 'text-[#10B981]' : 'text-[#F59E0B]'}>{envChecks.offlineAudio ? 'OK' : 'No'}</strong></span>
                    <span>MediaRecorder API: <strong className={envChecks.mediaRecorder ? 'text-[#10B981]' : 'text-[#F59E0B]'}>{envChecks.mediaRecorder ? 'OK' : 'No'}</strong></span>
                    <span>
                      /api/health Endpoint:{' '}
                      <strong
                        className={
                          envChecks.apiStatus === 'online'
                            ? 'text-[#10B981]'
                            : isLight
                            ? 'text-[#475569]'
                            : 'text-[#94A3B8]'
                        }
                      >
                        {envChecks.apiStatus === 'checking'
                          ? 'Checking...'
                          : envChecks.apiStatus === 'online'
                          ? `Online (${envChecks.apiLatencyMs ?? 0}ms)`
                          : 'Static SPA Mode'}
                      </strong>
                    </span>
                  </div>
                </div>
              )}
              <button
                type="button"
                disabled={checkingLocalEngine}
                onClick={async () => {
                  const probeReqId = ++envProbeReqIdRef.current;
                  const testCvs = document.createElement('canvas');
                  const hasWebgl2 = Boolean(testCvs.getContext('webgl2'));
                  setEnvChecks({
                    ran: true,
                    videoEncoder: typeof VideoEncoder !== 'undefined',
                    audioEncoder: typeof AudioEncoder !== 'undefined',
                    webgl2: hasWebgl2,
                    offlineAudio: typeof OfflineAudioContext !== 'undefined',
                    mediaRecorder: typeof MediaRecorder !== 'undefined',
                    apiStatus: 'checking',
                    apiLatencyMs: null,
                  });
                  setCheckingLocalEngine(true);
                  const t0 = performance.now();
                  const ctrl = new AbortController();
                  const timer = window.setTimeout(() => ctrl.abort(), 2500);
                  let apiOnline = false;
                  let latency = 0;
                  try {
                    const res = await fetch('/api/health?refresh=1', { signal: ctrl.signal });
                    const ct = res.headers.get('content-type') || '';
                    if (res.ok && ct.includes('application/json')) {
                      const json = await res.json();
                      if (json && json.ok !== false) {
                        apiOnline = true;
                        latency = Math.max(1, Math.round(performance.now() - t0));
                      }
                    }
                  } catch {
                    apiOnline = false;
                  } finally {
                    window.clearTimeout(timer);
                  }
                  const freshCaps = await probeLocalDesktopCapabilities(true).catch(() => null);
                  if (!settingsOpenRef.current || envProbeReqIdRef.current !== probeReqId) return;
                  setLocalEngineCaps(freshCaps);
                  setCheckingLocalEngine(false);
                  setEnvChecks((prev) => ({
                    ...prev,
                    apiStatus: apiOnline ? 'online' : 'static',
                    apiLatencyMs: apiOnline ? latency : null,
                  }));
                }}
                className="px-3.5 py-1.5 bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] font-semibold rounded cursor-pointer transition-colors disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                {checkingLocalEngine && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {checkingLocalEngine
                    ? language === 'en'
                      ? 'Probing Browser & Engine...'
                      : 'Đang kiểm tra thiết bị...'
                    : language === 'en'
                    ? 'Run Real Browser Check'
                    : 'Kiểm tra thiết bị ngay'}
                </span>
              </button>

              {/* Self-Hosted Desktop Companion Engine Status (Python AI + C# .NET + FFmpeg GPU) */}
              <div
                className={`mt-2 p-2.5 border rounded space-y-1.5 text-[11px] ${
                  isLight ? 'bg-white border-[#CBD5E1]' : 'bg-[#101218] border-[#272A36]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Cpu className="w-3.5 h-3.5 text-[#00CAE0]" />
                    <span>
                      {language === 'en'
                        ? 'Self-Host Desktop Engine (Python · C# · GPU)'
                        : 'Động cơ Self-Host Desktop (Python · C# · GPU)'}
                    </span>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      checkingLocalEngine
                        ? 'bg-[#00CAE0]/15 text-[#00CAE0]'
                        : localEngineCaps?.selfHosted
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : isLight
                        ? 'bg-slate-100 text-slate-600'
                        : 'bg-[#252834] text-[#9CA3AF]'
                    }`}
                  >
                    {checkingLocalEngine
                      ? language === 'en'
                        ? 'Probing...'
                        : 'Đang kiểm tra...'
                      : localEngineCaps?.selfHosted
                      ? language === 'en'
                        ? 'Self-Host Active'
                        : 'Đang chạy Self-Host'
                      : language === 'en'
                      ? 'Cloud / Web Mode'
                      : 'Chế độ Web / Cloud'}
                  </span>
                </div>

                {localEngineCaps?.selfHosted ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10.5px]">
                    <span>
                      Python AI:{' '}
                      <strong className={localEngineCaps.pythonAvailable ? 'text-emerald-500' : 'text-amber-500'}>
                        {localEngineCaps.pythonAvailable
                          ? `Python ${localEngineCaps.pythonVersion || '3.x'}`
                          : 'Chưa cài'}
                      </strong>
                    </span>
                    <span>
                      C# .NET Host:{' '}
                      <strong className={localEngineCaps.csharpHostAvailable ? 'text-emerald-500' : 'text-amber-500'}>
                        {localEngineCaps.csharpHostAvailable
                          ? `Sẵn sàng (${localEngineCaps.csharpHostMode})`
                          : 'Chưa build'}
                      </strong>
                    </span>
                    <span>
                      FFmpeg GPU:{' '}
                      <strong className={localEngineCaps.features.gpuExport ? 'text-emerald-500' : 'text-[#00CAE0]'}>
                        {localEngineCaps.gpu.nvidiaGpu
                          ? `${localEngineCaps.gpu.nvidiaGpu} (${localEngineCaps.gpu.preferredH264})`
                          : localEngineCaps.ffmpegAvailable
                          ? localEngineCaps.gpu.preferredH264
                          : 'Không tìm thấy'}
                      </strong>
                    </span>
                    <span>
                      AI Vision / Audio:{' '}
                      <strong className="text-[#00CAE0]">
                        {[
                          localEngineCaps.features.sceneCut ? 'SceneCut' : null,
                          localEngineCaps.features.beatDetect ? 'BeatSync' : null,
                          localEngineCaps.features.silenceDetect ? 'SilenceCut' : null,
                          localEngineCaps.packages.faster_whisper ? 'Faster-Whisper' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'FFmpeg CPU'}
                      </strong>
                    </span>
                  </div>
                ) : (
                  <div className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                    {language === 'en'
                      ? 'Running on cloud/browser pipeline (WebCodecs + Cloud Gemini). Start local server via "npm run dev" to unlock NVIDIA/Intel/AMD FFmpeg GPU, Python AI, and C# .NET Host.'
                      : 'Đang chạy trên trình duyệt/Cloud (WebCodecs + Cloud Gemini). Chạy "npm run dev" trên máy để kích hoạt xuất GPU FFmpeg, Python AI và C# .NET Host.'}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'about' && (
            <div className="space-y-3">
              <div
                className={`p-3.5 border rounded-lg space-y-2 ${
                  isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#141418] border-[#2B2B34]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <img
                    src="/assets/logo.png"
                    alt="TDOCUT"
                    className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 shrink-0"
                  />
                  <div>
                    <div className={`font-bold text-sm ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                      TDOCUT Studio
                    </div>
                    <div className={`text-[11px] ${isLight ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
                      Version {appVersion} · Multi-Track Web App &amp; Windows Desktop Studio
                    </div>
                  </div>
                </div>
                {isDesktopApp && (
                  <div className={`text-[11px] space-y-1 pt-1 ${isLight ? 'text-[#334155]' : 'text-[#D4D4D8]'}`}>
                    <div>
                      {language === 'en' ? 'UserData & Auth Cache:' : 'Thư mục UserData & Phiên đăng nhập:'}{' '}
                      <code className="font-mono text-[10px]">%LocalAppData%\TDOCUT\UserData\</code>
                    </div>
                    <div>
                      {language === 'en' ? 'Projects & Exports:' : 'Thư mục Dự án & Video xuất:'}{' '}
                      <code className="font-mono text-[10px]">%UserProfile%\Videos\TDOCUT\</code>
                    </div>
                  </div>
                )}
                <div className="pt-1 flex items-center gap-2 text-[11px]">
                  <Globe className="w-3.5 h-3.5 text-[#00CAE0] shrink-0" />
                  <span className={isLight ? 'text-[#475569]' : 'text-[#A1A1AA]'}>
                    {language === 'en' ? 'Official Website:' : 'Website chính thức:'}
                  </span>
                  <a
                    href="https://tdocut.vercel.app"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#00CAE0] hover:underline"
                  >
                    https://tdocut.vercel.app
                  </a>
                </div>
              </div>

              {(isDesktopApp || isDesktopAppShell()) && (
                <div
                  className={`p-3.5 border rounded-lg space-y-2.5 ${
                    isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#141418] border-[#2B2B34]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Download className="w-4 h-4 text-[#00CAE0] shrink-0" />
                      <div>
                        <div className={`font-semibold text-xs ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                          {language === 'en' ? 'Software Updates (GitHub Releases)' : 'Cập nhật phần mềm (GitHub Releases)'}
                        </div>
                        <div className={`text-[10.5px] ${isLight ? 'text-[#64748B]' : 'text-[#A1A1AA]'}`}>
                          {language === 'en'
                            ? `Installed: v${appVersion} · Verified via SHA-256`
                            : `Đang cài đặt: v${appVersion} · Đối chiếu SHA-256 tự động`}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isCheckingDesktopUpdate || desktopUpdateJobState?.status === 'downloading' || desktopUpdateJobState?.status === 'verifying'}
                      onClick={() => onCheckDesktopUpdates?.()}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1.5 border cursor-pointer disabled:opacity-50 ${
                        isLight
                          ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                          : 'bg-[#1C1E26] hover:bg-[#252834] border-[#323645] text-white'
                      }`}
                    >
                      <RefreshCw className={`w-3 h-3 ${isCheckingDesktopUpdate ? 'animate-spin text-[#00CAE0]' : ''}`} />
                      <span>
                        {isCheckingDesktopUpdate
                          ? language === 'en'
                            ? 'Checking...'
                            : 'Đang kiểm tra...'
                          : language === 'en'
                          ? 'Check for Updates'
                          : 'Kiểm tra cập nhật'}
                      </span>
                    </button>
                  </div>

                  {desktopUpdateInfo && (
                    <div
                      className={`p-2.5 rounded border text-[11px] space-y-2 ${
                        desktopUpdateInfo.hasUpdate
                          ? isLight
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                            : 'bg-emerald-950/30 border-emerald-500/35 text-emerald-100'
                          : isLight
                          ? 'bg-white border-[#E2E8F0] text-[#475569]'
                          : 'bg-[#101218] border-[#242733] text-[#A1A1AA]'
                      }`}
                    >
                      {desktopUpdateInfo.hasUpdate ? (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <span className={`font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                              {language === 'en'
                                ? `New version available: v${desktopUpdateInfo.latestVersion}`
                                : `Đã có phiên bản mới: v${desktopUpdateInfo.latestVersion}`}
                            </span>
                            {desktopUpdateInfo.manifest?.sizeBytes && (
                              <span className="font-mono text-[10px] opacity-80">
                                {(desktopUpdateInfo.manifest.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                              </span>
                            )}
                          </div>
                          {(language === 'en'
                            ? desktopUpdateInfo.manifest?.releaseNotesEn
                            : desktopUpdateInfo.manifest?.releaseNotesVi || desktopUpdateInfo.manifest?.releaseNotesEn) && (
                            <div className="text-[10.5px] whitespace-pre-line opacity-90 max-h-24 overflow-y-auto">
                              {language === 'en'
                                ? desktopUpdateInfo.manifest?.releaseNotesEn
                                : desktopUpdateInfo.manifest?.releaseNotesVi || desktopUpdateInfo.manifest?.releaseNotesEn}
                            </div>
                          )}

                          {(desktopUpdateJobState?.status === 'downloading' || desktopUpdateJobState?.status === 'verifying') && (
                            <div className="space-y-1">
                              <div className="flex justify-between text-[10px] font-mono">
                                <span>
                                  {desktopUpdateJobState.status === 'verifying'
                                    ? language === 'en'
                                      ? 'Verifying SHA-256 signature...'
                                      : 'Đang kiểm tra chữ ký SHA-256...'
                                    : language === 'en'
                                    ? 'Downloading installer...'
                                    : 'Đang tải bộ cài đặt...'}
                                </span>
                                <span>{desktopUpdateJobState.progressPct}%</span>
                              </div>
                              <div className="w-full h-1.5 rounded bg-black/30 overflow-hidden">
                                <div
                                  className="h-full bg-[#00CAE0] transition-all duration-200"
                                  style={{ width: `${Math.max(4, desktopUpdateJobState.progressPct)}%` }}
                                />
                              </div>
                            </div>
                          )}

                          {desktopUpdateJobState?.status === 'error' && desktopUpdateJobState.error && (
                            <div className={`text-[10.5px] ${themeMode === 'light' ? 'text-rose-700' : 'text-rose-400'}`}>
                              {desktopUpdateJobState.error}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {desktopUpdateJobState?.status === 'ready' ? (
                              <button
                                type="button"
                                onClick={() => onInstallDesktopUpdate?.()}
                                className="px-3 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-[#071013] font-bold text-[11px] cursor-pointer"
                              >
                                {language === 'en' ? 'Install & Restart Now' : 'Cài đặt & Khởi động lại'}
                              </button>
                            ) : desktopUpdateInfo.canAutoInstall ? (
                              <button
                                type="button"
                                disabled={desktopUpdateJobState?.status === 'downloading' || desktopUpdateJobState?.status === 'verifying'}
                                onClick={() => onDownloadDesktopUpdate?.()}
                                className="px-3 py-1 rounded bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-[11px] cursor-pointer disabled:opacity-60"
                              >
                                {language === 'en' ? 'Download Update' : 'Tải bản cập nhật'}
                              </button>
                            ) : null}

                            {isAllowedDesktopUpdateUrl(desktopUpdateInfo.releasePageUrl) && (
                              <button
                                type="button"
                                onClick={() => {
                                  const url = desktopUpdateInfo.releasePageUrl;
                                  if (isDesktopAppShell()) {
                                    sendDesktopHostCommand('open-external-url', { url });
                                  } else {
                                    window.open(url, '_blank', 'noopener,noreferrer');
                                  }
                                }}
                                className={`px-2.5 py-1 rounded border text-[10.5px] cursor-pointer ${
                                  isLight
                                    ? 'border-[#CBD5E1] hover:bg-slate-100 text-[#0F172A]'
                                    : 'border-white/15 hover:bg-white/10'
                                }`}
                              >
                                {language === 'en' ? 'View Release Notes' : 'Mở trang GitHub Release'}
                              </button>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`} />
                          <span>
                            {desktopUpdateInfo.error
                              ? language === 'en'
                                ? `Could not reach update server (${desktopUpdateInfo.error}). Current version: v${appVersion}.`
                                : `Không thể kết nối máy chủ cập nhật (${desktopUpdateInfo.error}). Bản hiện tại: v${appVersion}.`
                              : language === 'en'
                              ? `TDOCUT Desktop v${appVersion} is up to date.`
                              : `TDOCUT Desktop v${appVersion} đang là phiên bản mới nhất.`}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLegalPage?.('terms');
                  }}
                  className={`p-2.5 rounded-lg border text-left flex items-center gap-2 cursor-pointer transition-colors ${
                    isLight
                      ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#141418] hover:bg-[#1E2028] border-[#2B2B34] text-[#F4F4F5]'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-semibold text-[11px]">
                    {language === 'en' ? 'Terms of Service' : 'Điều khoản dịch vụ'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLegalPage?.('privacy');
                  }}
                  className={`p-2.5 rounded-lg border text-left flex items-center gap-2 cursor-pointer transition-colors ${
                    isLight
                      ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#141418] hover:bg-[#1E2028] border-[#2B2B34] text-[#F4F4F5]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-semibold text-[11px]">
                    {language === 'en' ? 'Privacy Policy' : 'Chính sách bảo mật'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLegalPage?.('licenses');
                  }}
                  className={`p-2.5 rounded-lg border text-left flex items-center gap-2 cursor-pointer transition-colors ${
                    isLight
                      ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#141418] hover:bg-[#1E2028] border-[#2B2B34] text-[#F4F4F5]'
                  }`}
                >
                  <Scale className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-semibold text-[11px]">
                    {language === 'en' ? 'MIT & Licenses' : 'Giấy phép MIT'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 border-t ${
            isLight ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#25252C] border-[#32323C]'
          }`}
        >
          <a
            href="https://tdocut.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#00CAE0] hover:underline truncate"
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>tdocut.vercel.app</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 font-semibold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] rounded cursor-pointer transition-colors shrink-0"
          >
            {language === 'en' ? 'Save & Close' : 'Lưu & Đóng'}
          </button>
        </div>
      </div>
    </div>
  );
};
