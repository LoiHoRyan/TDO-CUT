import React, { useEffect, useRef, useState } from 'react';
import type { TimelineClip } from '../utils/timelineEngine';
import {
  CLIP_ANIM_PRESETS,
  MAX_CLIP_ANIM_SEC,
  MIN_CLIP_ANIM_SEC,
  computeAnimationTransform,
  type ClipAnimSlot,
} from '../utils/clipAnimations';
import {
  DEFAULT_KARAOKE_COLOR,
  DEFAULT_TEXT_ANIM_SEC,
  MAX_TEXT_ANIM_SEC,
  MIN_TEXT_ANIM_SEC,
  TEXT_ANIM_PRESETS,
  drawAnimatedText,
  type TextAnimSlot,
} from '../utils/textAnimations';
import { NEW_YORK_MORNING_IMG } from '../utils/visualCatalog';

type PickerSlot = ClipAnimSlot | TextAnimSlot;
type AnimationPatch = Partial<TimelineClip>;

interface AnimationPickerProps {
  clip: TimelineClip;
  /** Text clips can animate letter by letter; every clip can animate as one block */
  supportsText: boolean;
  isLight?: boolean;
  isEn?: boolean;
  /** `commitKey` is set for sliders, so one drag becomes one undo step */
  onPatch: (patch: AnimationPatch, commitKey?: string) => void;
  /** Copies the current text animation to every other caption */
  onApplyToAllText?: (patch: AnimationPatch) => void;
}

const SLOT_LABELS: Record<PickerSlot, { vi: string; en: string }> = {
  in: { vi: 'Vào', en: 'In' },
  out: { vi: 'Ra', en: 'Out' },
  combo: { vi: 'Lặp', en: 'Loop' },
  loop: { vi: 'Lặp', en: 'Loop' },
  karaoke: { vi: 'Karaoke', en: 'Karaoke' },
};
const CLIP_SLOTS: ClipAnimSlot[] = ['in', 'out', 'combo'];
const TEXT_SLOTS: TextAnimSlot[] = ['in', 'out', 'loop', 'karaoke'];
const KARAOKE_COLORS = [DEFAULT_KARAOKE_COLOR, '#00CAE0', '#F472B6', '#4ADE80', '#FB7185', '#A78BFA', '#FFFFFF'];

const CLEAR_CLIP: AnimationPatch = { animIn: 'none', animationIn: 'none', animationOut: 'none', animationCombo: 'none' };
const CLEAR_TEXT: AnimationPatch = { textAnimIn: 'none', textAnimOut: 'none', textAnimLoop: 'none', karaokeStyle: 'none' };

function selectedPreset(clip: TimelineClip, isText: boolean, slot: PickerSlot): string {
  if (isText) {
    if (slot === 'in') return clip.textAnimIn || 'none';
    if (slot === 'out') return clip.textAnimOut || 'none';
    if (slot === 'loop') return clip.textAnimLoop || 'none';
    return clip.karaokeStyle || 'none';
  }
  if (slot === 'in') return clip.animIn || clip.animationIn || 'none';
  if (slot === 'out') return clip.animationOut || 'none';
  return clip.animationCombo || 'none';
}

function presetPatch(isText: boolean, slot: PickerSlot, id: string): AnimationPatch {
  if (isText) {
    if (slot === 'in') return { textAnimIn: id };
    if (slot === 'out') return { textAnimOut: id };
    if (slot === 'loop') return { textAnimLoop: id };
    return { karaokeStyle: id };
  }
  // Older projects may hold either entrance field, so both are kept equal
  if (slot === 'in') return { animIn: id, animationIn: id };
  if (slot === 'out') return { animationOut: id };
  return { animationCombo: id };
}

const DEMO_SEC = 2.6;
const DEMO_FONT_SIZE = 130;

/** Loops one preset with the real renderer, so the demo always matches the exported video. */
const AnimationDemo: React.FC<{ clip: TimelineClip; isText: boolean; slot: PickerSlot; presetId: string }> = ({
  clip,
  isText,
  slot,
  presetId,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const clipRef = useRef<TimelineClip>(clip);
  clipRef.current = clip;
  const demoImageRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    if (!demoImageRef.current) {
      const img = new Image();
      img.src = NEW_YORK_MORNING_IMG;
      demoImageRef.current = img;
    }
    const image = demoImageRef.current;
    let frameId = 0;
    const startedAt = performance.now();
    const draw = (now: number) => {
      const latestClip = clipRef.current;
      const text = (latestClip.subtitleText || latestClip.name || '').replace(/\s+/g, ' ').trim();
      const words = text.split(' ').slice(0, 4).join(' ').slice(0, 24) || 'TDOCUT';
      const demoClip: TimelineClip = {
        ...latestClip,
        ...CLEAR_CLIP,
        ...CLEAR_TEXT,
        ...presetPatch(isText, slot, presetId),
        startTime: 0,
        duration: DEMO_SEC,
        subtitleText: words,
        fontSize: DEMO_FONT_SIZE,
        textCurveDeg: latestClip.textCurveDeg || 0,
      };
      const { width: w, height: h } = canvas;
      const elapsedSec = ((now - startedAt) / 1000) % DEMO_SEC;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#0B0D12';
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w / 2, h / 2);
      if (isText) {
        drawAnimatedText(ctx, demoClip, { w, h, dpiScale: 0.6, elapsedSec });
      } else {
        const cardH = h * 0.74;
        const cardW = cardH * (4 / 3);
        const tf = computeAnimationTransform(demoClip, elapsedSec, elapsedSec, cardW, cardH);
        ctx.globalAlpha = Math.max(0, Math.min(1, tf.alphaMult));
        ctx.translate(tf.offsetX, tf.offsetY);
        ctx.rotate((tf.rotDeg * Math.PI) / 180);
        ctx.scale(tf.scaleMult * tf.scaleXMult || 0.001, tf.scaleMult * tf.scaleYMult || 0.001);
        if (image.complete && image.naturalWidth > 0) ctx.drawImage(image, -cardW / 2, -cardH / 2, cardW, cardH);
      }
      ctx.restore();
      frameId = requestAnimationFrame(draw);
    };
    frameId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frameId);
  }, [isText, slot, presetId]);

  return (
    <canvas
      ref={canvasRef}
      width={480}
      height={150}
      data-keep-dark="true"
      aria-hidden="true"
      className="w-full rounded-lg border border-white/10 bg-[#0B0D12]"
    />
  );
};

export const AnimationPicker: React.FC<AnimationPickerProps> = ({
  clip,
  supportsText,
  isLight = false,
  isEn = false,
  onPatch,
  onApplyToAllText,
}) => {
  const hasAnyTextAnim =
    (Boolean(clip.textAnimIn) && clip.textAnimIn !== 'none') ||
    (Boolean(clip.textAnimOut) && clip.textAnimOut !== 'none') ||
    (Boolean(clip.textAnimLoop) && clip.textAnimLoop !== 'none');
  const hasAnyClipBlockAnim =
    (Boolean(clip.animationIn) && clip.animationIn !== 'none') ||
    (Boolean(clip.animationOut) && clip.animationOut !== 'none') ||
    (Boolean(clip.animationCombo) && clip.animationCombo !== 'none');
  const [perLetter, setPerLetter] = useState(() =>
    supportsText ? (hasAnyTextAnim || !hasAnyClipBlockAnim) : false
  );
  const [rawSlot, setSlot] = useState<PickerSlot>('in');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    if (!supportsText) return;
    if (!hasAnyTextAnim && hasAnyClipBlockAnim) {
      setPerLetter(false);
    } else if (hasAnyTextAnim && !hasAnyClipBlockAnim) {
      setPerLetter(true);
    }
  }, [clip.id, supportsText, hasAnyTextAnim, hasAnyClipBlockAnim]);

  const isText = supportsText && perLetter;
  const slots: PickerSlot[] = isText ? TEXT_SLOTS : CLIP_SLOTS;
  const slot = slots.includes(rawSlot) ? rawSlot : 'in';
  const presets = isText ? TEXT_ANIM_PRESETS[slot as TextAnimSlot] : CLIP_ANIM_PRESETS[slot as ClipAnimSlot];
  const selectedId = selectedPreset(clip, isText, slot);
  const selected = presets.find((preset) => preset.id === selectedId);
  const demoId = hoveredId && presets.some((preset) => preset.id === hoveredId) ? hoveredId : selected?.id;

  const durationKey: keyof TimelineClip | null =
    slot === 'in'
      ? isText ? 'textAnimInDuration' : 'animationInDuration'
      : slot === 'out'
      ? isText ? 'textAnimOutDuration' : 'animationOutDuration'
      : null;
  const defaultSec =
    selected && 'defaultSec' in selected && typeof selected.defaultSec === 'number' ? selected.defaultSec : DEFAULT_TEXT_ANIM_SEC;
  const durationSec = (durationKey && (clip[durationKey] as number | undefined)) || defaultSec;

  const idleCls = isLight
    ? 'bg-slate-50 border-slate-200 text-slate-700 hover:border-[#00A8BB]'
    : 'bg-[#222228] border-[#30303A] text-[#D4D4D8] hover:border-[#00CAE0]/60';
  const activeCls = isLight
    ? 'bg-[#00CAE0]/15 border-[#0E7490] text-[#0E7490] font-semibold'
    : 'bg-[#00CAE0]/15 border-[#00CAE0] text-[#00CAE0] font-semibold';
  const mutedCls = isLight ? 'text-slate-500' : 'text-[#A1A1AA]';
  const linkCls = `text-[10px] cursor-pointer ${mutedCls} hover:text-[#00CAE0]`;

  const chooseSlot = (next: PickerSlot) => {
    setSlot(next);
    setHoveredId(null);
  };

  return (
    <div className="space-y-2.5 text-[11px]">
      <div className="flex items-center justify-between gap-2">
        {supportsText ? (
          <div className="flex gap-1" role="group" aria-label={isEn ? 'Animation target' : 'Phạm vi hoạt ảnh'}>
            {[
              { value: true, label: isEn ? 'Per letter' : 'Từng chữ' },
              { value: false, label: isEn ? 'Whole block' : 'Cả khối' },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={perLetter === option.value}
                onClick={() => {
                  setPerLetter(option.value);
                  chooseSlot('in');
                }}
                className={`px-2 py-1 rounded border cursor-pointer ${perLetter === option.value ? activeCls : idleCls}`}
              >
                {option.label}
              </button>
            ))}
          </div>
        ) : (
          <span className={`font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>
            {isEn ? 'Clip animation' : 'Hoạt ảnh clip'}
          </span>
        )}
        <button
          type="button"
          onClick={() => onPatch(supportsText ? { ...CLEAR_TEXT, ...CLEAR_CLIP } : CLEAR_CLIP)}
          className={linkCls}
        >
          {isEn ? 'Turn all off' : 'Tắt tất cả'}
        </button>
      </div>

      <div className="flex gap-1">
        {slots.map((item) => {
          const isUsed = selectedPreset(clip, isText, item) !== 'none';
          return (
            <button
              key={item}
              type="button"
              aria-pressed={slot === item}
              onClick={() => chooseSlot(item)}
              className={`flex-1 py-1.5 rounded border cursor-pointer ${slot === item ? activeCls : idleCls}`}
            >
              {isEn ? SLOT_LABELS[item].en : SLOT_LABELS[item].vi}
              {isUsed && <span aria-hidden="true"> •</span>}
            </button>
          );
        })}
      </div>

      {demoId && <AnimationDemo clip={clip} isText={isText} slot={slot} presetId={demoId} />}

      <div className="grid grid-cols-2 gap-1.5" onMouseLeave={() => setHoveredId(null)}>
        <button
          type="button"
          aria-pressed={!selected}
          onClick={() => onPatch(presetPatch(isText, slot, 'none'))}
          onMouseEnter={() => setHoveredId(null)}
          className={`p-2 rounded border text-left cursor-pointer ${selected ? idleCls : activeCls}`}
        >
          {isEn ? 'None' : 'Không'}
        </button>
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            aria-pressed={selectedId === preset.id}
            onClick={() => onPatch(presetPatch(isText, slot, selectedId === preset.id ? 'none' : preset.id))}
            onMouseEnter={() => setHoveredId(preset.id)}
            className={`p-2 rounded border text-left cursor-pointer truncate ${selectedId === preset.id ? activeCls : idleCls}`}
          >
            {isEn ? preset.labelEn : preset.label}
          </button>
        ))}
      </div>

      {durationKey && selected && (
        <label className="block space-y-1">
          <span className={`flex justify-between ${mutedCls}`}>
            <span>{isEn ? 'Duration' : 'Thời lượng'}</span>
            <span className="font-mono text-[#00CAE0]">{durationSec.toFixed(1)}s</span>
          </span>
          <input
            type="range"
            min={isText ? MIN_TEXT_ANIM_SEC : MIN_CLIP_ANIM_SEC}
            max={isText ? MAX_TEXT_ANIM_SEC : MAX_CLIP_ANIM_SEC}
            step={0.1}
            value={durationSec}
            onChange={(e) => onPatch({ [durationKey]: Number(e.target.value) }, `clip:${clip.id}:${durationKey}`)}
            className="w-full accent-[#00CAE0] cursor-pointer"
          />
        </label>
      )}

      {isText && slot === 'karaoke' && selected && (
        <div className="space-y-1.5">
          <span className={mutedCls}>{isEn ? 'Highlight color' : 'Màu nhấn'}</span>
          <div className="flex items-center gap-1.5">
            {KARAOKE_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={color}
                aria-pressed={(clip.karaokeColor || DEFAULT_KARAOKE_COLOR) === color}
                onClick={() => onPatch({ karaokeColor: color })}
                style={{ backgroundColor: color }}
                className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                  (clip.karaokeColor || DEFAULT_KARAOKE_COLOR) === color ? 'border-[#00CAE0] scale-110' : 'border-black/30'
                }`}
              />
            ))}
            <input
              type="color"
              aria-label={isEn ? 'Custom color' : 'Màu tùy chọn'}
              value={clip.karaokeColor || DEFAULT_KARAOKE_COLOR}
              onChange={(e) => onPatch({ karaokeColor: e.target.value }, `clip:${clip.id}:karaokeColor`)}
              className="w-7 h-7 rounded cursor-pointer bg-transparent"
            />
          </div>
          <p className={`text-[10px] leading-snug ${mutedCls}`}>
            {isEn
              ? 'Word timing is estimated from word length across the caption.'
              : 'Nhịp từng từ được ước lượng theo độ dài từ trong thời lượng câu phụ đề.'}
          </p>
        </div>
      )}

      {isText && onApplyToAllText && (
        <button
          type="button"
          onClick={() =>
            onApplyToAllText({
              textAnimIn: clip.textAnimIn || 'none',
              textAnimOut: clip.textAnimOut || 'none',
              textAnimLoop: clip.textAnimLoop || 'none',
              textAnimInDuration: clip.textAnimInDuration,
              textAnimOutDuration: clip.textAnimOutDuration,
              karaokeStyle: clip.karaokeStyle || 'none',
              karaokeColor: clip.karaokeColor,
            })
          }
          className={`w-full py-2 rounded border cursor-pointer ${idleCls}`}
        >
          {isEn ? 'Apply to all captions' : 'Áp dụng cho mọi phụ đề'}
        </button>
      )}
    </div>
  );
};
