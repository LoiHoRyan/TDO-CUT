import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Eye, Plus, RotateCcw, Search, Sliders, Sparkles, X } from 'lucide-react';
import {
  createDefaultVfx3dConfig,
  filterVfx3dCatalog,
  getDefaultVfx3dTimelineScale,
  getVfx3dCatalogItem,
  VFX3D_CATALOG_ITEMS,
  type Vfx3dBlendMode,
  type Vfx3dCatalogItem,
  type Vfx3dCategoryId,
  type Vfx3dConfig,
} from '../utils/vfx3dCatalog';
import { disposeVfx3dInstancesForSurface, renderVfx3dClipToCanvas2D } from '../utils/vfx3dEngine';
import { createDefaultClip, type TimelineClip, type TimelineDragPayload } from '../utils/timelineEngine';

interface Vfx3dLibraryPanelProps {
  themeMode: 'dark' | 'light';
  language: 'vi' | 'en';
  subCategoryFilter: string;
  selectedResourceIds: string[];
  onSelectResource: (uid: string) => void;
  onClearSelection?: () => void;
  onStartDragPayload: (e: React.DragEvent<HTMLElement>, payload: TimelineDragPayload) => void;
  onInsertVfx3dClip: (item: Vfx3dCatalogItem) => void;
  onSelectAllCurrentResources: () => void;
}

const VALID_VFX3D_CATEGORIES = new Set<Vfx3dCategoryId>([
  'featured',
  'all',
  'burst',
  'beam',
  'area',
  'projectile',
  'vortex',
  'smoke',
  'shield',
  'portal',
  'screen',
  'environment',
]);

const LiveVfx3dMiniStage: React.FC<{ item: Vfx3dCatalogItem }> = ({ item }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [renderFailed, setRenderFailed] = useState(false);
  const [hasLiveFrame, setHasLiveFrame] = useState(false);

  useEffect(() => {
    setRenderFailed(false);
    setHasLiveFrame(false);
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    const previewClip = createDefaultClip({
      id: `vfx3d-preview-${item.id}`,
      name: item.nameEn,
      trackIndex: 4,
      startTime: 0,
      duration: 6.0,
      scale: 100,
      vfx3dConfig: createDefaultVfx3dConfig(item.id),
    });

    let rafId = 0;
    let markedLive = false;
    const startedAt = performance.now();
    let markedFailed = false;
    const tick = (now: number) => {
      const elapsedSec = ((now - startedAt) / 1000) % 4.5;
      ctx.clearRect(0, 0, cvs.width, cvs.height);
      const drew = renderVfx3dClipToCanvas2D(
        ctx,
        cvs.width,
        cvs.height,
        previewClip,
        elapsedSec,
        undefined,
        'thumb'
      );
      if (drew && !markedLive) {
        markedLive = true;
        setHasLiveFrame(true);
      } else if (!drew && !markedLive && !markedFailed && now - startedAt > 3000) {
        markedFailed = true;
        setRenderFailed(true);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [item]);

  useEffect(() => {
    return () => {
      disposeVfx3dInstancesForSurface('thumb');
    };
  }, []);

  return (
    <div className="relative w-16 h-16 rounded-lg overflow-hidden bg-[#090B10] border border-[#2C2F3A] shrink-0">
      <img
        src={item.thumbUrl}
        alt={item.nameEn}
        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${
          renderFailed ? 'opacity-100' : hasLiveFrame ? 'opacity-0' : 'opacity-60'
        }`}
      />
      <canvas
        ref={canvasRef}
        width={180}
        height={180}
        className="relative z-10 w-full h-full block"
      />
    </div>
  );
};

export const Vfx3dLibraryPanel: React.FC<Vfx3dLibraryPanelProps> = ({
  themeMode,
  language,
  subCategoryFilter,
  selectedResourceIds,
  onSelectResource,
  onClearSelection,
  onStartDragPayload,
  onInsertVfx3dClip,
  onSelectAllCurrentResources,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [loadFilter, setLoadFilter] = useState<'all' | 'low' | 'medium' | 'high'>('all');
  const [previewEffectId, setPreviewEffectId] = useState<string | null>(null);
  const cardsGridRef = useRef<HTMLDivElement | null>(null);

  const activeCat: Vfx3dCategoryId = VALID_VFX3D_CATEGORIES.has(subCategoryFilter as Vfx3dCategoryId)
    ? (subCategoryFilter as Vfx3dCategoryId)
    : 'featured';

  // Reset active preview card and scroll position whenever switching sub-tabs so stale previews/scroll disappear
  useEffect(() => {
    setPreviewEffectId(null);
    if (cardsGridRef.current) {
      cardsGridRef.current.scrollTop = 0;
    }
  }, [activeCat, loadFilter]);

  const items = useMemo(
    () => filterVfx3dCatalog(activeCat, searchQuery, loadFilter),
    [activeCat, searchQuery, loadFilter]
  );

  const selectedFromResource = useMemo(() => {
    const matchedEntry = selectedResourceIds.find((entry) => entry.startsWith('vfx3d:'));
    return matchedEntry ? matchedEntry.slice('vfx3d:'.length) : null;
  }, [selectedResourceIds]);

  const previewItem = useMemo(() => {
    const id = previewEffectId || selectedFromResource;
    if (!id) return null;
    // Only display preview if the effect belongs to the currently visible category/filter
    return items.find((item) => item.id === id) || null;
  }, [previewEffectId, selectedFromResource, items]);

  const isLight = themeMode === 'light';

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden text-xs">
      {/* Top Search & GPU Load Filter */}
      <div
        data-no-marquee="true"
        className={`px-3 pt-2.5 pb-2 border-b space-y-2 shrink-0 ${
          isLight ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#18181C] border-[#26262E]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Box className="w-3.5 h-3.5 text-[#00CAE0] shrink-0" />
            <span className={`font-semibold truncate ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
              {activeCat === 'featured'
                ? language === 'en'
                  ? `Recommended for Video (${items.length})`
                  : `VFX 3D Đề xuất cho Video (${items.length})`
                : language === 'en'
                ? `3D VFX Library (${items.length}/${VFX3D_CATALOG_ITEMS.length})`
                : `Kho Kỹ xảo 3D (${items.length}/${VFX3D_CATALOG_ITEMS.length})`}
            </span>
          </div>
          <button
            type="button"
            onClick={onSelectAllCurrentResources}
            className="text-[10px] text-[#00CAE0] hover:underline cursor-pointer shrink-0"
          >
            {language === 'en' ? 'Select all' : 'Chọn tất cả'}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3 h-3 text-[#71717A] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                language === 'en'
                  ? 'Search 100 3D VFX (fire, beam, black hole, impact...)'
                  : 'Tìm trong 100 VFX 3D (fire, lightning, black hole, impact...)'
              }
              aria-label="Tìm kiếm hiệu ứng VFX 3D"
              className={`w-full pl-6 pr-2 py-1 text-[11px] rounded border ${
                isLight
                  ? 'bg-white border-[#CBD5E1] text-[#0F172A] placeholder-[#94A3B8]'
                  : 'bg-[#121216] border-[#2C2C34] text-white placeholder-[#71717A]'
              }`}
            />
          </div>
          <select
            aria-label="Lọc mức tải GPU"
            value={loadFilter}
            onChange={(e) => setLoadFilter(e.target.value as 'all' | 'low' | 'medium' | 'high')}
            className={`px-1.5 py-1 text-[10px] rounded border shrink-0 cursor-pointer ${
              isLight
                ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                : 'bg-[#25252D] border-[#383844] text-[#D4D4D8]'
            }`}
          >
            <option value="all">{language === 'en' ? 'All GPU' : 'Mọi GPU'}</option>
            <option value="low">{language === 'en' ? 'Light (58)' : 'Nhẹ (58)'}</option>
            <option value="medium">{language === 'en' ? 'Medium (40)' : 'Vừa (40)'}</option>
            <option value="high">{language === 'en' ? 'Heavy (2)' : 'Nặng (2)'}</option>
          </select>
        </div>

        {/* Selected Effect Live Preview Bar — clicking card selects preview first, does NOT auto-insert */}
        {previewItem ? (
          <div
            draggable={true}
            onDragStart={(e) =>
              onStartDragPayload(e, {
                kind: 'vfx3d',
                name: `3D: ${previewItem.nameEn}`,
                duration: Math.max(2.0, Math.min(8.0, previewItem.defaultDuration || 4.0)),
                scale: getDefaultVfx3dTimelineScale(previewItem.category),
                colorHex: previewItem.defaultColor || '#00CAE0',
                thumbnailUrl: previewItem.thumbUrl,
                vfx3dConfig: createDefaultVfx3dConfig(previewItem.id),
              })
            }
            className={`relative p-2 rounded-lg border flex items-center gap-2.5 cursor-grab active:cursor-grabbing ${
              isLight ? 'bg-white border-[#00B8CE]/50' : 'bg-[#12171F] border-[#00CAE0]/40'
            }`}
          >
            <LiveVfx3dMiniStage item={previewItem} />
            <div className="min-w-0 flex-1 space-y-1 pr-4">
              <div className="flex items-center justify-between gap-1.5">
                <span className={`font-bold text-[11px] truncate ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                  {previewItem.nameEn}
                </span>
                <span
                  style={{ backgroundColor: previewItem.loadBadgeColor }}
                  className="px-1.5 py-0.5 rounded text-[8.5px] font-bold text-white shrink-0"
                >
                  {language === 'en'
                    ? previewItem.loadLevel === 'low'
                      ? 'Light'
                      : previewItem.loadLevel === 'high'
                      ? 'Heavy'
                      : previewItem.loadLevel === 'medium'
                      ? 'Medium'
                      : 'Standard'
                    : previewItem.loadLabelVi}
                </span>
              </div>
              <div className={`text-[10px] truncate ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                {language === 'en' ? previewItem.categoryLabelEn : previewItem.categoryLabelVi} ·{' '}
                {previewItem.recommendedBlendMode === 'normal' ? 'Normal' : 'Screen'} ·{' '}
                {getDefaultVfx3dTimelineScale(previewItem.category)}%
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onInsertVfx3dClip(previewItem)}
                  className="px-2.5 py-1 rounded bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-[10.5px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3 stroke-[2.5]" />
                  <span>{language === 'en' ? 'Add to Timeline' : 'Thêm vào Timeline'}</span>
                </button>
              </div>
            </div>
            <button
              type="button"
              aria-label={language === 'en' ? 'Close preview' : 'Đóng xem trước'}
              title={language === 'en' ? 'Close preview' : 'Đóng khung xem trước'}
              onClick={() => {
                setPreviewEffectId(null);
                onClearSelection?.();
              }}
              className={`absolute top-1.5 right-1.5 p-0.5 rounded cursor-pointer ${
                isLight ? 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]' : 'text-[#9CA3AF] hover:text-white hover:bg-[#232734]'
              }`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className={`flex items-center gap-1.5 text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#8E929E]'}`}>
            <Eye className="w-3 h-3 text-[#00CAE0] shrink-0" />
            <span>
              {language === 'en'
                ? 'Click a card to preview 3D live; click +, double-click, or drag to insert.'
                : 'Bấm thẻ để xem thử 3D trước; bấm +, nhấp đúp hoặc kéo thả để thêm vào Timeline.'}
            </span>
          </div>
        )}
      </div>

      {/* Cards Grid */}
      <div ref={cardsGridRef} className="flex-1 overflow-y-auto p-3">
        {items.length === 0 ? (
          <div className="py-10 text-center text-[11px] text-[#71717A]">
            {language === 'en'
              ? 'No 3D VFX matched your filter.'
              : 'Không tìm thấy hiệu ứng 3D phù hợp.'}
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2 pb-14">
            {items.map((item) => {
              const uid = `vfx3d:${item.id}`;
              const isSelected = selectedResourceIds.includes(uid) || previewEffectId === item.id;
              const cfg = createDefaultVfx3dConfig(item.id);
              const dragPayload: TimelineDragPayload = {
                kind: 'vfx3d',
                name: `3D: ${item.nameEn}`,
                duration: Math.max(2.0, Math.min(8.0, item.defaultDuration || 4.0)),
                scale: getDefaultVfx3dTimelineScale(item.category),
                colorHex: item.defaultColor || '#00CAE0',
                thumbnailUrl: item.thumbUrl,
                vfx3dConfig: cfg,
              };

              return (
                <div
                  key={item.id}
                  data-resource-id={uid}
                  draggable={true}
                  onDragStart={(e) => onStartDragPayload(e, dragPayload)}
                  onClick={() => {
                    if (isSelected) {
                      setPreviewEffectId(null);
                      onClearSelection?.();
                    } else {
                      setPreviewEffectId(item.id);
                      onSelectResource(uid);
                    }
                  }}
                  onDoubleClick={() => {
                    setPreviewEffectId(item.id);
                    onSelectResource(uid);
                    onInsertVfx3dClip(item);
                  }}
                  title={`${item.nameEn} (${item.categoryLabelVi}) — Bấm để xem thử, kéo thả hoặc bấm + để thêm`}
                  className="flex flex-col gap-1 group cursor-grab active:cursor-grabbing"
                >
                  <div
                    className={`relative aspect-square rounded-lg overflow-hidden border transition-all ${
                      isSelected
                        ? 'border-2 border-[#00CAE0] shadow-lg shadow-[#00CAE0]/25 ring-1 ring-[#00CAE0]'
                        : isLight
                        ? 'border-[#CBD5E1] bg-[#0F172A] hover:border-[#00CAE0]'
                        : 'border-[#2C2D35] bg-[#0D0F14] hover:border-[#00CAE0]/70'
                    }`}
                  >
                    <img
                      src={item.thumbUrl}
                      alt={item.nameEn}
                      loading="lazy"
                      draggable={false}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 pointer-events-none"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25 pointer-events-none" />

                    {/* Top-Left Featured Star Badge */}
                    {item.isFeatured && (
                      <div
                        title={language === 'en' ? 'Featured' : 'Đề xuất cho Video'}
                        className="absolute top-1 left-1 w-4 h-4 rounded bg-[#00CAE0] text-[#071013] shadow-xs flex items-center justify-center pointer-events-none"
                      >
                        <Sparkles className="w-2.5 h-2.5" />
                      </div>
                    )}

                    {/* Top-Right GPU Load Badge */}
                    <div
                      style={{ backgroundColor: item.loadBadgeColor }}
                      className="absolute top-1 right-1 px-1 py-0.5 rounded text-[7.5px] leading-none font-bold text-white shadow-xs pointer-events-none"
                    >
                      {item.loadLabelVi}
                    </div>

                    {/* Bottom-Left Category Tag */}
                    <div className="absolute bottom-1 left-1 max-w-[calc(100%-24px)] truncate px-1 py-0.5 rounded text-[7.5px] leading-none font-medium bg-black/75 text-[#E5E7EB] pointer-events-none">
                      {language === 'en' ? item.categoryLabelEn : item.categoryLabelVi}
                    </div>

                    {/* Bottom-Right Quick Insert Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreviewEffectId(item.id);
                        onSelectResource(uid);
                        onInsertVfx3dClip(item);
                      }}
                      title={language === 'en' ? 'Add 3D VFX to Timeline' : 'Chèn hiệu ứng 3D vào Timeline'}
                      className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-[#00CAE0] hover:bg-white text-[#071013] flex items-center justify-center transition-colors shadow-sm z-10 cursor-pointer"
                    >
                      <Plus className="w-3 h-3 stroke-[2.5]" />
                    </button>
                  </div>

                  <span
                    className={`text-[10.5px] text-center truncate px-0.5 transition-colors ${
                      isLight
                        ? 'text-[#334155] group-hover:text-[#0F172A]'
                        : 'text-[#D1D5DB] group-hover:text-white'
                    }`}
                  >
                    {item.nameEn}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

interface Vfx3dInspectorSectionProps {
  clip: TimelineClip;
  themeMode: 'dark' | 'light';
  language: 'vi' | 'en';
  onUpdateConfig: (nextConfig: Vfx3dConfig) => void;
}

export const Vfx3dInspectorSection: React.FC<Vfx3dInspectorSectionProps> = ({
  clip,
  themeMode,
  language,
  onUpdateConfig,
}) => {
  const cfg = clip.vfx3dConfig;
  if (!cfg) return null;
  const isLight = themeMode === 'light';

  const patch = (updates: Partial<Vfx3dConfig>) => {
    onUpdateConfig({ ...cfg, ...updates });
  };

  return (
    <div
      data-testid="vfx3d-inspector-editor"
      className={`p-2.5 rounded space-y-2.5 border ${
        isLight ? 'bg-[#F8FAFC] border-[#00B8CE]/50' : 'bg-[#121921] border-[#00CAE0]/45'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sliders className="w-3.5 h-3.5 text-[#00CAE0] shrink-0" />
          <span className={`font-semibold truncate text-[11px] ${isLight ? 'text-[#0F172A]' : 'text-[#00CAE0]'}`}>
            VFX 3D: {cfg.name}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onUpdateConfig(createDefaultVfx3dConfig(cfg.effectId))}
          title={language === 'en' ? 'Reset defaults' : 'Khôi phục thông số gốc'}
          className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] border cursor-pointer shrink-0 ${
            isLight
              ? 'bg-white border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]'
              : 'bg-[#1B222C] border-[#2C3746] text-[#D4D4D8] hover:text-white'
          }`}
        >
          <RotateCcw className="w-2.5 h-2.5" />
          <span>{language === 'en' ? 'Reset' : 'Mặc định'}</span>
        </button>
      </div>

      {/* Colors & Blend Mode */}
      <div className="grid grid-cols-2 gap-2">
        <label
          className={`flex items-center justify-between gap-1 px-2 py-1 rounded border ${
            isLight ? 'bg-white border-[#CBD5E1] text-[#334155]' : 'bg-[#1B222C] border-[#2C3746] text-[#D4D4D8]'
          }`}
        >
          <span className="text-[10px]">{language === 'en' ? 'Primary Color' : 'Màu chính'}</span>
          <input
            type="color"
            value={cfg.color || '#00CAE0'}
            onChange={(e) => patch({ color: e.target.value })}
            className="w-5 h-4 bg-transparent border-0 cursor-pointer"
          />
        </label>

        <label
          className={`flex items-center justify-between gap-1 px-2 py-1 rounded border ${
            isLight ? 'bg-white border-[#CBD5E1] text-[#334155]' : 'bg-[#1B222C] border-[#2C3746] text-[#D4D4D8]'
          }`}
        >
          <span className="text-[10px]">{language === 'en' ? 'Blend' : 'Hòa trộn'}</span>
          <select
            value={cfg.blendMode || 'screen'}
            onChange={(e) => patch({ blendMode: e.target.value as Vfx3dBlendMode })}
            className={`text-[10px] bg-transparent outline-none cursor-pointer ${
              isLight ? 'text-[#0F172A]' : 'text-white'
            }`}
          >
            <option value="screen" className="bg-[#18181C] text-white">
              {language === 'en' ? 'Screen' : 'Screen (Sáng)'}
            </option>
            <option value="lighter" className="bg-[#18181C] text-white">
              {language === 'en' ? 'Add' : 'Add (Rực)'}
            </option>
            <option value="normal" className="bg-[#18181C] text-white">
              {language === 'en' ? 'Normal' : 'Normal (Gốc)'}
            </option>
          </select>
        </label>
      </div>

      {/* 3D Scale / Speed / Density / Camera Pitch */}
      <div className="space-y-2 text-[10px]">
        <div>
          <div className="flex justify-between mb-0.5">
            <span className={isLight ? 'text-[#475569]' : 'text-[#A1A1AA]'}>
              {language === 'en' ? '3D Size' : 'Kích thước khối 3D'}
            </span>
            <span className="font-mono text-[#00CAE0]">{(cfg.scale ?? 1).toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min={0.25}
            max={2.5}
            step={0.05}
            value={cfg.scale ?? 1}
            onChange={(e) => patch({ scale: Number(e.target.value) })}
            className="w-full accent-[#00CAE0] cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between mb-0.5">
            <span className={isLight ? 'text-[#475569]' : 'text-[#A1A1AA]'}>
              {language === 'en' ? 'FX Speed' : 'Tốc độ hiệu ứng'}
            </span>
            <span className="font-mono text-[#00CAE0]">{(cfg.speed ?? 1).toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min={0.25}
            max={3.0}
            step={0.05}
            value={cfg.speed ?? 1}
            onChange={(e) => patch({ speed: Number(e.target.value) })}
            className="w-full accent-[#00CAE0] cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between mb-0.5">
            <span className={isLight ? 'text-[#475569]' : 'text-[#A1A1AA]'}>
              {language === 'en' ? 'Particle Density' : 'Mật độ hạt'}
            </span>
            <span className="font-mono text-[#00CAE0]">{(cfg.density ?? 1).toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min={0.25}
            max={2.0}
            step={0.05}
            value={cfg.density ?? 1}
            onChange={(e) => patch({ density: Number(e.target.value) })}
            className="w-full accent-[#00CAE0] cursor-pointer"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="flex justify-between mb-0.5">
              <span className={isLight ? 'text-[#475569]' : 'text-[#A1A1AA]'}>
                {language === 'en' ? 'Pitch' : 'Góc nhìn'}
              </span>
              <span className="font-mono text-[#00CAE0]">{Math.round(cfg.cameraAngleDeg ?? 18)}°</span>
            </div>
            <input
              type="range"
              min={-35}
              max={60}
              step={1}
              value={cfg.cameraAngleDeg ?? 18}
              onChange={(e) => patch({ cameraAngleDeg: Number(e.target.value) })}
              className="w-full accent-[#00CAE0] cursor-pointer"
            />
          </div>
          <div>
            <div className="flex justify-between mb-0.5">
              <span className={isLight ? 'text-[#475569]' : 'text-[#A1A1AA]'}>
                {language === 'en' ? 'Distance' : 'Khoảng cách'}
              </span>
              <span className="font-mono text-[#00CAE0]">{Math.round(cfg.cameraDistance ?? 10)}</span>
            </div>
            <input
              type="range"
              min={4}
              max={24}
              step={0.5}
              value={cfg.cameraDistance ?? 10}
              onChange={(e) => patch({ cameraDistance: Number(e.target.value) })}
              className="w-full accent-[#00CAE0] cursor-pointer"
            />
          </div>
        </div>

        <label className="flex items-center justify-between pt-1 cursor-pointer">
          <span className={isLight ? 'text-[#334155]' : 'text-[#D4D4D8]'}>
            {language === 'en' ? 'Loop continuously across clip' : 'Tự động lặp lại suốt thời lượng clip'}
          </span>
          <input
            type="checkbox"
            checked={cfg.loop !== false}
            onChange={(e) => patch({ loop: e.target.checked })}
            className="accent-[#00CAE0] cursor-pointer"
          />
        </label>
      </div>
    </div>
  );
};
