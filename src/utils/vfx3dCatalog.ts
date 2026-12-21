import { RAW_VFX3D_CATALOG_ITEMS, type RawVfx3dCatalogItem } from './vfx3dCatalogData';

export type Vfx3dBlendMode = 'screen' | 'lighter' | 'normal';

export type Vfx3dCategoryId =
  | 'featured'
  | 'all'
  | 'burst'
  | 'beam'
  | 'area'
  | 'projectile'
  | 'vortex'
  | 'smoke'
  | 'shield'
  | 'portal'
  | 'screen'
  | 'environment';

export interface Vfx3dConfig {
  effectId: string;
  name: string;
  category: string;
  color?: string;
  secondaryColor?: string;
  speed?: number;
  scale?: number;
  density?: number;
  cameraAngleDeg?: number;
  cameraDistance?: number;
  blendMode?: Vfx3dBlendMode;
  loop?: boolean;
}

export interface Vfx3dCatalogItem extends RawVfx3dCatalogItem {
  thumbUrl: string;
  isFeatured: boolean;
  categoryLabelVi: string;
  categoryLabelEn: string;
  loadLabelVi: string;
  loadBadgeColor: string;
  recommendedBlendMode: Vfx3dBlendMode;
}

export const VFX3D_FEATURED_IDS = new Set<string>([
  'fire-explosion',
  'shockwave',
  'fireworks-bloom',
  'stellar-explosion',
  'energy-burst',
  'thunder-strike',
  'black-hole',
  'rainbow-black-hole',
  'dimensional-rend',
  'arcane-matrix',
  'precision-sword-rain',
  'thunderstorm',
  'rainbow-flame',
  'arc-ray',
  'charged-beam',
  'radiant-beam',
  'fireball',
  'electric-magic-arrow-strike',
  'astral-gate',
  'fire-vortex',
  'energy-vortex',
  'smoke-column',
  'ground-fog',
  'impact-frame-2',
]);

export const VFX3D_CATEGORY_TABS: Array<{
  id: Vfx3dCategoryId;
  labelVi: string;
  labelEn: string;
}> = [
  { id: 'featured', labelVi: 'Đề xuất Video', labelEn: 'Featured' },
  { id: 'all', labelVi: 'Tất cả (100)', labelEn: 'All (100)' },
  { id: 'burst', labelVi: 'Nổ & Xung kích', labelEn: 'Explosions' },
  { id: 'beam', labelVi: 'Tia Năng Lượng', labelEn: 'Beams' },
  { id: 'area', labelVi: 'Vùng & Triệu hồi', labelEn: 'Area Magic' },
  { id: 'projectile', labelVi: 'Đạn & Phép bay', labelEn: 'Projectiles' },
  { id: 'vortex', labelVi: 'Lốc xoáy', labelEn: 'Vortices' },
  { id: 'smoke', labelVi: 'Khói & Sương', labelEn: 'Smoke & Fog' },
  { id: 'shield', labelVi: 'Khiên Bảo Vệ', labelEn: 'Shields' },
  { id: 'portal', labelVi: 'Cổng Không Gian', labelEn: 'Portals' },
  { id: 'screen', labelVi: 'Chớp Anime', labelEn: 'Screen FX' },
  { id: 'environment', labelVi: 'Môi trường', labelEn: 'Environment' },
];

const CATEGORY_LABEL_MAP: Record<string, { vi: string; en: string }> = {
  burst: { vi: 'Nổ & Xung kích', en: 'Explosions' },
  beam: { vi: 'Tia Năng Lượng', en: 'Beams' },
  area: { vi: 'Vùng & Triệu hồi', en: 'Area Magic' },
  projectile: { vi: 'Đạn & Phép bay', en: 'Projectiles' },
  vortex: { vi: 'Lốc xoáy', en: 'Vortices' },
  smoke: { vi: 'Khói & Sương', en: 'Smoke & Fog' },
  shield: { vi: 'Khiên Bảo Vệ', en: 'Shields' },
  portal: { vi: 'Cổng Không Gian', en: 'Portals' },
  screen: { vi: 'Chớp Anime', en: 'Screen FX' },
  environment: { vi: 'Môi trường', en: 'Environment' },
};

function getLoadMeta(loadLevel: string): { labelVi: string; color: string } {
  switch (loadLevel) {
    case 'low':
      return { labelVi: 'Nhẹ', color: '#10B981' };
    case 'medium':
      return { labelVi: 'Vừa', color: '#F59E0B' };
    case 'high':
      return { labelVi: 'Nặng', color: '#EF4444' };
    default:
      return { labelVi: 'Chuẩn', color: '#64748B' };
  }
}

export const VFX3D_CATALOG_ITEMS: Vfx3dCatalogItem[] = RAW_VFX3D_CATALOG_ITEMS.map((item) => {
  const catLabel = CATEGORY_LABEL_MAP[item.category] || { vi: item.category, en: item.category };
  const loadMeta = getLoadMeta(item.loadLevel);
  const recommendedBlendMode: Vfx3dBlendMode =
    item.category === 'smoke' || item.category === 'environment' || item.category === 'screen'
      ? 'normal'
      : 'screen';
  return {
    ...item,
    thumbUrl: `/assets/vfx-thumbs/${item.id}.webp`,
    isFeatured: VFX3D_FEATURED_IDS.has(item.id),
    categoryLabelVi: catLabel.vi,
    categoryLabelEn: catLabel.en,
    loadLabelVi: loadMeta.labelVi,
    loadBadgeColor: loadMeta.color,
    recommendedBlendMode,
  };
});

export function getVfx3dCatalogItem(effectId: string): Vfx3dCatalogItem | undefined {
  return VFX3D_CATALOG_ITEMS.find((item) => item.id === effectId);
}

export function getDefaultVfx3dTimelineScale(category: string): number {
  return category === 'screen' ? 100 : 82;
}

export function createDefaultVfx3dConfig(effectId: string): Vfx3dConfig {
  const item = getVfx3dCatalogItem(effectId);
  return {
    effectId,
    name: item?.nameEn || effectId,
    category: item?.category || 'burst',
    color: item?.defaultColor || '#00CAE0',
    secondaryColor: item?.secondaryColor,
    speed: 1.0,
    scale: 1.0,
    density: 1.0,
    cameraAngleDeg: item?.category === 'smoke' || item?.category === 'environment' ? 12 : 18,
    cameraDistance: item?.category === 'area' ? 11.5 : 9.5,
    blendMode: item?.recommendedBlendMode || 'screen',
    loop: true,
  };
}

export function filterVfx3dCatalog(
  category: Vfx3dCategoryId,
  query = '',
  loadFilter: 'all' | 'low' | 'medium' | 'high' = 'all'
): Vfx3dCatalogItem[] {
  const q = query.trim().toLowerCase();
  const list = VFX3D_CATALOG_ITEMS.filter((item) => {
    if (category === 'featured' && !item.isFeatured) return false;
    if (category !== 'featured' && category !== 'all' && item.category !== category) return false;
    if (loadFilter !== 'all' && item.loadLevel !== loadFilter) return false;
    if (!q) return true;
    return (
      item.id.toLowerCase().includes(q) ||
      item.nameEn.toLowerCase().includes(q) ||
      item.categoryLabelVi.toLowerCase().includes(q) ||
      item.schools.some((s) => s.toLowerCase().includes(q))
    );
  });
  if (category === 'all' || category === 'featured') {
    return [...list].sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
  }
  return list;
}
