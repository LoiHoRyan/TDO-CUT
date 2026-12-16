/**
 * Zero-dependency NLE project template catalog, deterministic timeline generator,
 * and metadata search/filter helpers for TDO-CUT.
 */

export type TemplateAspectRatio = '9:16' | '16:9' | '1:1' | '4:5' | '21:9';

export type TemplateCategory =
  | 'short-form'
  | 'long-form'
  | 'podcast'
  | 'cinematic'
  | 'commerce';

export type TemplateTrackType = 'video' | 'audio' | 'text' | 'overlay';

export type TemplateClipKind = 'video' | 'audio' | 'text' | 'overlay' | 'effect';

export interface TemplateResolution {
  width: number;
  height: number;
}

export interface TemplateTrackBlueprint {
  index: number;
  type: TemplateTrackType;
  name: string;
}

export interface TemplateClipBlueprint {
  slotKey: string;
  trackIndex: number;
  kind: TemplateClipKind;
  label: string;
  startTime: number;
  duration: number;
  placeholderText?: string;
  stylePreset?: string;
  transitionIn?: string;
  volume?: number;
}

export interface TemplateMarkerBlueprint {
  offsetSec: number;
  label: string;
  color: string;
}

export interface ProjectTemplate {
  id: string;
  name: string;
  category: TemplateCategory;
  aspectRatio: TemplateAspectRatio;
  resolution: TemplateResolution;
  fps: number;
  targetDurationSec: number;
  description: string;
  tags: readonly string[];
  languages: readonly string[];
  tracks: readonly TemplateTrackBlueprint[];
  clips: readonly TemplateClipBlueprint[];
  markers: readonly TemplateMarkerBlueprint[];
}

export interface InstantiatedTimelineClip {
  id: string;
  slotKey: string;
  trackIndex: number;
  kind: TemplateClipKind;
  label: string;
  startTime: number;
  duration: number;
  endTime: number;
  isPlaceholder: boolean;
  placeholderText?: string;
  stylePreset?: string;
  transitionIn?: string;
  volume: number;
}

export interface InstantiatedTimelineMarker {
  id: string;
  timeSec: number;
  label: string;
  color: string;
}

export interface InstantiatedProjectTimeline {
  projectId: string;
  projectName: string;
  templateId: string;
  templateName: string;
  category: TemplateCategory;
  aspectRatio: TemplateAspectRatio;
  resolution: TemplateResolution;
  fps: number;
  totalDurationSec: number;
  tracks: TemplateTrackBlueprint[];
  clips: InstantiatedTimelineClip[];
  markers: InstantiatedTimelineMarker[];
}

export interface InstantiateProjectTemplateOptions {
  projectName?: string;
  seed?: string;
  idPrefix?: string;
  targetDurationSec?: number;
  startOffsetSec?: number;
  scaleTiming?: boolean;
}

export interface ProjectTemplateFilter {
  query?: string;
  category?: TemplateCategory;
  aspectRatio?: TemplateAspectRatio;
  tag?: string;
  language?: string;
  minDurationSec?: number;
  maxDurationSec?: number;
  fps?: number;
}

export const PROJECT_TEMPLATES: readonly ProjectTemplate[] = [
  {
    id: 'tiktok-viral-hook',
    name: 'TikTok Viral Hook',
    category: 'short-form',
    aspectRatio: '9:16',
    resolution: { width: 1080, height: 1920 },
    fps: 60,
    targetDurationSec: 15,
    description:
      'High-retention vertical short with a 2.5s visual hook, beat-synced B-roll cuts, bold kinetic captions, and CTA end frame.',
    tags: ['tiktok', 'shorts', 'reels', 'viral', 'hook', 'vertical', 'fast-paced'],
    languages: ['en', 'vi'],
    tracks: [
      { index: 0, type: 'video', name: 'Main Video' },
      { index: 1, type: 'audio', name: 'Music & SFX' },
      { index: 2, type: 'text', name: 'Kinetic Captions' },
      { index: 3, type: 'overlay', name: 'Hook Overlay / B-Roll' },
    ],
    clips: [
      {
        slotKey: 'hook_clip',
        trackIndex: 0,
        kind: 'video',
        label: '3s Pattern-Interrupt Hook',
        startTime: 0,
        duration: 2.5,
        transitionIn: 'whip_pan',
      },
      {
        slotKey: 'body_cut_1',
        trackIndex: 0,
        kind: 'video',
        label: 'Core Story Beat 1',
        startTime: 2.5,
        duration: 5.0,
        transitionIn: 'zoom_punch',
      },
      {
        slotKey: 'body_cut_2',
        trackIndex: 0,
        kind: 'video',
        label: 'Core Story Beat 2',
        startTime: 7.5,
        duration: 4.5,
      },
      {
        slotKey: 'cta_outro',
        trackIndex: 0,
        kind: 'video',
        label: 'Follow / Save CTA',
        startTime: 12.0,
        duration: 3.0,
      },
      {
        slotKey: 'hook_sfx',
        trackIndex: 1,
        kind: 'audio',
        label: 'Whoosh + Bass Drop',
        startTime: 0,
        duration: 1.5,
        volume: 0.9,
      },
      {
        slotKey: 'beat_track',
        trackIndex: 1,
        kind: 'audio',
        label: 'Trending 128 BPM Beat',
        startTime: 1.5,
        duration: 13.5,
        volume: 0.75,
      },
      {
        slotKey: 'hook_headline',
        trackIndex: 2,
        kind: 'text',
        label: 'Hook Headline',
        startTime: 0,
        duration: 2.5,
        placeholderText: 'WAIT UNTIL YOU SEE THIS...',
        stylePreset: 'viral-yellow-stroke',
      },
      {
        slotKey: 'body_captions',
        trackIndex: 2,
        kind: 'text',
        label: 'Auto-Captions Slot',
        startTime: 2.5,
        duration: 9.5,
        placeholderText: 'Key takeaway in 3 seconds',
        stylePreset: 'bold-pop-caption',
      },
      {
        slotKey: 'reaction_pip',
        trackIndex: 3,
        kind: 'overlay',
        label: 'B-Roll / Sticker Accent',
        startTime: 4.0,
        duration: 3.0,
      },
    ],
    markers: [
      { offsetSec: 0, label: 'Hook Start', color: '#ef4444' },
      { offsetSec: 2.5, label: 'Beat Drop', color: '#f59e0b' },
      { offsetSec: 12.0, label: 'CTA', color: '#10b981' },
    ],
  },
  {
    id: 'youtube-vlog-16-9',
    name: 'YouTube Vlog 16:9',
    category: 'long-form',
    aspectRatio: '16:9',
    resolution: { width: 1920, height: 1080 },
    fps: 30,
    targetDurationSec: 60,
    description:
      'Widescreen creator vlog layout with cold-open teaser, lower-third title card, A-roll narration, cutaway B-roll, and end-screen bed.',
    tags: ['youtube', 'vlog', 'widescreen', 'creator', 'a-roll', 'b-roll'],
    languages: ['en', 'vi'],
    tracks: [
      { index: 0, type: 'video', name: 'A-Roll Camera' },
      { index: 1, type: 'audio', name: 'Background Bed & SFX' },
      { index: 2, type: 'text', name: 'Titles & Lower Thirds' },
      { index: 3, type: 'overlay', name: 'B-Roll Cutaways' },
    ],
    clips: [
      {
        slotKey: 'cold_open',
        trackIndex: 0,
        kind: 'video',
        label: 'Cold Open Highlight',
        startTime: 0,
        duration: 6.0,
      },
      {
        slotKey: 'main_aroll_1',
        trackIndex: 0,
        kind: 'video',
        label: 'Intro & Topic Setup',
        startTime: 6.0,
        duration: 20.0,
        transitionIn: 'cross_dissolve',
      },
      {
        slotKey: 'main_aroll_2',
        trackIndex: 0,
        kind: 'video',
        label: 'Deep Dive Segment',
        startTime: 26.0,
        duration: 24.0,
      },
      {
        slotKey: 'end_screen',
        trackIndex: 0,
        kind: 'video',
        label: 'End Screen Card (10s)',
        startTime: 50.0,
        duration: 10.0,
      },
      {
        slotKey: 'lofi_bed',
        trackIndex: 1,
        kind: 'audio',
        label: 'Lo-Fi Underscore',
        startTime: 6.0,
        duration: 54.0,
        volume: 0.35,
      },
      {
        slotKey: 'channel_lower_third',
        trackIndex: 2,
        kind: 'text',
        label: 'Host Lower Third',
        startTime: 7.0,
        duration: 4.5,
        placeholderText: 'Host Name • Episode Title',
        stylePreset: 'clean-lower-third',
      },
      {
        slotKey: 'chapter_title',
        trackIndex: 2,
        kind: 'text',
        label: 'Chapter Card',
        startTime: 26.0,
        duration: 3.5,
        placeholderText: 'Part 2: Behind the Scenes',
        stylePreset: 'minimal-sans',
      },
      {
        slotKey: 'broll_insert_1',
        trackIndex: 3,
        kind: 'overlay',
        label: 'Location B-Roll',
        startTime: 14.0,
        duration: 6.0,
      },
      {
        slotKey: 'broll_insert_2',
        trackIndex: 3,
        kind: 'overlay',
        label: 'Detail Shot B-Roll',
        startTime: 34.0,
        duration: 7.0,
      },
    ],
    markers: [
      { offsetSec: 0, label: 'Cold Open', color: '#3b82f6' },
      { offsetSec: 6.0, label: 'Intro', color: '#10b981' },
      { offsetSec: 26.0, label: 'Chapter 2', color: '#8b5cf6' },
      { offsetSec: 50.0, label: 'End Screen', color: '#f59e0b' },
    ],
  },
  {
    id: 'podcast-bilingual',
    name: 'Podcast Bilingual',
    category: 'podcast',
    aspectRatio: '16:9',
    resolution: { width: 1920, height: 1080 },
    fps: 30,
    targetDurationSec: 45,
    description:
      'Dual-camera interview / podcast layout with intro jingle, primary dialogue bed, and synchronized English + Vietnamese bilingual subtitle tracks.',
    tags: ['podcast', 'bilingual', 'interview', 'subtitles', 'dialogue', 'en-vi'],
    languages: ['en', 'vi'],
    tracks: [
      { index: 0, type: 'video', name: 'Host Cam' },
      { index: 1, type: 'audio', name: 'Jingle & Room Ambience' },
      { index: 2, type: 'text', name: 'Primary Subtitles (EN)' },
      { index: 3, type: 'overlay', name: 'Guest PIP Cam' },
      { index: 4, type: 'text', name: 'Translated Subtitles (VI)' },
    ],
    clips: [
      {
        slotKey: 'podcast_intro_vid',
        trackIndex: 0,
        kind: 'video',
        label: 'Podcast Title Bumper',
        startTime: 0,
        duration: 4.0,
      },
      {
        slotKey: 'host_segment',
        trackIndex: 0,
        kind: 'video',
        label: 'Host Dialogue Camera',
        startTime: 4.0,
        duration: 41.0,
      },
      {
        slotKey: 'intro_jingle',
        trackIndex: 1,
        kind: 'audio',
        label: 'Podcast Intro Jingle',
        startTime: 0,
        duration: 5.0,
        volume: 0.7,
      },
      {
        slotKey: 'guest_pip',
        trackIndex: 3,
        kind: 'overlay',
        label: 'Guest Camera Split / PIP',
        startTime: 10.0,
        duration: 28.0,
      },
      {
        slotKey: 'sub_en_block',
        trackIndex: 2,
        kind: 'text',
        label: 'English Subtitle Block',
        startTime: 4.5,
        duration: 38.0,
        placeholderText: 'Welcome back to the bilingual studio.',
        stylePreset: 'bilingual-top-en',
      },
      {
        slotKey: 'sub_vi_block',
        trackIndex: 4,
        kind: 'text',
        label: 'Vietnamese Subtitle Block',
        startTime: 4.5,
        duration: 38.0,
        placeholderText: 'Chào mừng bạn quay lại với studio song ngữ.',
        stylePreset: 'bilingual-bottom-vi',
      },
    ],
    markers: [
      { offsetSec: 0, label: 'Intro Jingle', color: '#6366f1' },
      { offsetSec: 4.0, label: 'Conversation Start', color: '#10b981' },
      { offsetSec: 10.0, label: 'Guest Enters', color: '#ec4899' },
    ],
  },
  {
    id: 'cinematic-reel',
    name: 'Cinematic Reel',
    category: 'cinematic',
    aspectRatio: '21:9',
    resolution: { width: 2560, height: 1080 },
    fps: 24,
    targetDurationSec: 30,
    description:
      '24fps anamorphic 21:9 showreel featuring slow cross-dissolves, dramatic orchestral build, minimalist serif title card, and film grain overlay.',
    tags: ['cinematic', 'film', '24fps', 'anamorphic', 'showreel', 'color-grade'],
    languages: ['en'],
    tracks: [
      { index: 0, type: 'video', name: 'Film Sequence' },
      { index: 1, type: 'audio', name: 'Orchestral Score' },
      { index: 2, type: 'text', name: 'Cinema Titles' },
      { index: 3, type: 'overlay', name: 'Film Texture / Grain' },
    ],
    clips: [
      {
        slotKey: 'establishing_wide',
        trackIndex: 0,
        kind: 'video',
        label: 'Establishing Wide Shot',
        startTime: 0,
        duration: 8.0,
        transitionIn: 'fade_black',
      },
      {
        slotKey: 'montage_mid',
        trackIndex: 0,
        kind: 'video',
        label: 'Action Montage Shot',
        startTime: 8.0,
        duration: 12.0,
        transitionIn: 'cross_dissolve',
      },
      {
        slotKey: 'hero_closing',
        trackIndex: 0,
        kind: 'video',
        label: 'Hero Closing Frame',
        startTime: 20.0,
        duration: 10.0,
        transitionIn: 'cross_dissolve',
      },
      {
        slotKey: 'cinema_score',
        trackIndex: 1,
        kind: 'audio',
        label: 'Cinematic Rise & Strings',
        startTime: 0,
        duration: 30.0,
        volume: 0.85,
      },
      {
        slotKey: 'opening_title',
        trackIndex: 2,
        kind: 'text',
        label: 'Main Title Card',
        startTime: 1.5,
        duration: 5.0,
        placeholderText: 'DIRECTOR REEL // 2026',
        stylePreset: 'cinema-spaced-serif',
      },
      {
        slotKey: 'grain_overlay',
        trackIndex: 3,
        kind: 'effect',
        label: '35mm Subtle Halation',
        startTime: 0,
        duration: 30.0,
      },
    ],
    markers: [
      { offsetSec: 0, label: 'Fade In', color: '#64748b' },
      { offsetSec: 8.0, label: 'Act II', color: '#f59e0b' },
      { offsetSec: 20.0, label: 'Climax Frame', color: '#ef4444' },
    ],
  },
  {
    id: 'product-promo',
    name: 'Product Promo',
    category: 'commerce',
    aspectRatio: '4:5',
    resolution: { width: 1080, height: 1350 },
    fps: 30,
    targetDurationSec: 20,
    description:
      'High-converting 4:5 social feed ad template with problem hook, 3 product feature callouts, upbeat synth bed, and offer CTA badge.',
    tags: ['product', 'promo', 'ecommerce', 'ad', 'instagram', 'conversion'],
    languages: ['en', 'vi'],
    tracks: [
      { index: 0, type: 'video', name: 'Product Shots' },
      { index: 1, type: 'audio', name: 'Commercial Beat' },
      { index: 2, type: 'text', name: 'Feature Callouts' },
      { index: 3, type: 'overlay', name: 'Badge & Logo' },
    ],
    clips: [
      {
        slotKey: 'problem_hook',
        trackIndex: 0,
        kind: 'video',
        label: 'Attention Hook Shot',
        startTime: 0,
        duration: 3.0,
      },
      {
        slotKey: 'product_reveal',
        trackIndex: 0,
        kind: 'video',
        label: 'Hero Product Reveal',
        startTime: 3.0,
        duration: 6.0,
        transitionIn: 'slide_up',
      },
      {
        slotKey: 'feature_demo',
        trackIndex: 0,
        kind: 'video',
        label: 'Feature Demo Macro',
        startTime: 9.0,
        duration: 7.0,
      },
      {
        slotKey: 'offer_endcard',
        trackIndex: 0,
        kind: 'video',
        label: 'Shop Now End Card',
        startTime: 16.0,
        duration: 4.0,
      },
      {
        slotKey: 'promo_synth',
        trackIndex: 1,
        kind: 'audio',
        label: 'Upbeat Commercial Groove',
        startTime: 0,
        duration: 20.0,
        volume: 0.8,
      },
      {
        slotKey: 'callout_1',
        trackIndex: 2,
        kind: 'text',
        label: 'Feature Callout 1',
        startTime: 3.5,
        duration: 4.5,
        placeholderText: 'Ultra-Light • 12h Battery',
        stylePreset: 'clean-pill-badge',
      },
      {
        slotKey: 'callout_cta',
        trackIndex: 2,
        kind: 'text',
        label: 'Offer Headline',
        startTime: 16.0,
        duration: 4.0,
        placeholderText: 'LIMITED LAUNCH — 25% OFF',
        stylePreset: 'promo-bold-cta',
      },
      {
        slotKey: 'brand_watermark',
        trackIndex: 3,
        kind: 'overlay',
        label: 'Brand Logo Badge',
        startTime: 0,
        duration: 20.0,
      },
    ],
    markers: [
      { offsetSec: 3.0, label: 'Reveal', color: '#10b981' },
      { offsetSec: 9.0, label: 'Demo', color: '#3b82f6' },
      { offsetSec: 16.0, label: 'Offer CTA', color: '#ef4444' },
    ],
  },
];

function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function roundTimelineSec(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function getProjectTemplateById(
  id: string,
  catalog: readonly ProjectTemplate[] = PROJECT_TEMPLATES,
): ProjectTemplate | undefined {
  const normalized = id.trim().toLowerCase();
  if (!normalized) return undefined;
  return catalog.find(
    (tpl) =>
      tpl.id.toLowerCase() === normalized ||
      tpl.name.toLowerCase() === normalized,
  );
}

export function instantiateProjectTemplate(
  templateOrId: ProjectTemplate | string,
  options: InstantiateProjectTemplateOptions = {},
): InstantiatedProjectTimeline {
  const template =
    typeof templateOrId === 'string'
      ? getProjectTemplateById(templateOrId)
      : templateOrId;

  if (!template) {
    throw new Error(`Unknown project template: "${String(templateOrId)}"`);
  }

  const seed = options.seed ?? 'default';
  const idPrefix = options.idPrefix ?? fnv1aHash(`${template.id}:${seed}`);
  const startOffsetSec =
    Number.isFinite(options.startOffsetSec) && (options.startOffsetSec ?? 0) >= 0
      ? (options.startOffsetSec as number)
      : 0;

  const baseDuration = template.targetDurationSec > 0 ? template.targetDurationSec : 1;
  const requestedDuration =
    options.targetDurationSec !== undefined &&
    Number.isFinite(options.targetDurationSec) &&
    options.targetDurationSec > 0
      ? options.targetDurationSec
      : baseDuration;

  const shouldScale = options.scaleTiming !== false;
  const scaleFactor = shouldScale ? requestedDuration / baseDuration : 1;

  const clips: InstantiatedTimelineClip[] = template.clips.map((clip, index) => {
    const startTime = roundTimelineSec(startOffsetSec + clip.startTime * scaleFactor);
    const duration = Math.max(0.05, roundTimelineSec(clip.duration * scaleFactor));
    const endTime = roundTimelineSec(startTime + duration);

    return {
      id: `${idPrefix}_clip_${index}_${clip.slotKey}`,
      slotKey: clip.slotKey,
      trackIndex: clip.trackIndex,
      kind: clip.kind,
      label: clip.label,
      startTime,
      duration,
      endTime,
      isPlaceholder: true,
      ...(clip.placeholderText !== undefined ? { placeholderText: clip.placeholderText } : {}),
      ...(clip.stylePreset !== undefined ? { stylePreset: clip.stylePreset } : {}),
      ...(clip.transitionIn !== undefined ? { transitionIn: clip.transitionIn } : {}),
      volume: clip.volume ?? 1,
    };
  });

  const markers: InstantiatedTimelineMarker[] = template.markers.map((marker, index) => ({
    id: `${idPrefix}_marker_${index}`,
    timeSec: roundTimelineSec(startOffsetSec + marker.offsetSec * scaleFactor),
    label: marker.label,
    color: marker.color,
  }));

  const maxClipEnd = clips.reduce((acc, c) => Math.max(acc, c.endTime), startOffsetSec);
  const totalDurationSec = roundTimelineSec(
    Math.max(maxClipEnd, startOffsetSec + requestedDuration),
  );

  return {
    projectId: `${idPrefix}_proj`,
    projectName: options.projectName?.trim() || template.name,
    templateId: template.id,
    templateName: template.name,
    category: template.category,
    aspectRatio: template.aspectRatio,
    resolution: { ...template.resolution },
    fps: template.fps,
    totalDurationSec,
    tracks: template.tracks.map((track) => ({ ...track })),
    clips,
    markers,
  };
}

function scoreTemplateMatch(template: ProjectTemplate, tokens: readonly string[]): number {
  if (tokens.length === 0) return 1;

  const nameLower = template.name.toLowerCase();
  const idLower = template.id.toLowerCase();
  const categoryLower = template.category.toLowerCase();
  const descLower = template.description.toLowerCase();
  const tagsLower = template.tags.map((t) => t.toLowerCase());
  const ratioLower = template.aspectRatio.toLowerCase();

  let totalScore = 0;
  for (const token of tokens) {
    let tokenScore = 0;
    if (nameLower === token || idLower === token) tokenScore += 20;
    else if (nameLower.includes(token)) tokenScore += 10;
    else if (idLower.includes(token)) tokenScore += 8;

    if (tagsLower.some((tag) => tag === token)) tokenScore += 7;
    else if (tagsLower.some((tag) => tag.includes(token))) tokenScore += 4;

    if (ratioLower === token || categoryLower.includes(token)) tokenScore += 5;
    if (descLower.includes(token)) tokenScore += 2;

    if (tokenScore === 0) return 0; // Require all query tokens to match somewhere
    totalScore += tokenScore;
  }

  return totalScore;
}

export function searchProjectTemplates(
  query: string,
  catalog: readonly ProjectTemplate[] = PROJECT_TEMPLATES,
): ProjectTemplate[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) return [...catalog];

  return catalog
    .map((template) => ({ template, score: scoreTemplateMatch(template, tokens) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.template.name.localeCompare(b.template.name))
    .map((entry) => entry.template);
}

export function filterProjectTemplates(
  filter: ProjectTemplateFilter = {},
  catalog: readonly ProjectTemplate[] = PROJECT_TEMPLATES,
): ProjectTemplate[] {
  const baseList = filter.query ? searchProjectTemplates(filter.query, catalog) : [...catalog];

  const normalizedTag = filter.tag?.trim().toLowerCase();
  const normalizedLang = filter.language?.trim().toLowerCase();

  return baseList.filter((tpl) => {
    if (filter.category && tpl.category !== filter.category) return false;
    if (filter.aspectRatio && tpl.aspectRatio !== filter.aspectRatio) return false;
    if (filter.fps !== undefined && tpl.fps !== filter.fps) return false;
    if (filter.minDurationSec !== undefined && tpl.targetDurationSec < filter.minDurationSec) {
      return false;
    }
    if (filter.maxDurationSec !== undefined && tpl.targetDurationSec > filter.maxDurationSec) {
      return false;
    }
    if (normalizedTag && !tpl.tags.some((t) => t.toLowerCase() === normalizedTag)) {
      return false;
    }
    if (normalizedLang && !tpl.languages.some((l) => l.toLowerCase() === normalizedLang)) {
      return false;
    }
    return true;
  });
}
