import React from 'react';
import type { TimelineClip } from '../utils/timelineEngine';
import { getGlEffectParamSchemas, resolveGlEffectId } from '../utils/glVisualEffects';

interface EffectIntensitySliderProps {
  clip: TimelineClip | null | undefined;
  isEn?: boolean;
  className?: string;
  onChange: (value: number, clipId: string) => void;
  onUpdateParam?: (key: string, value: number, clipId: string) => void;
}

/** Strength & per-effect GPU knobs of the clip's effect. Renders nothing for effects without an adjustable shader. */
export const EffectIntensitySlider: React.FC<EffectIntensitySliderProps> = ({
  clip,
  isEn = false,
  className = '',
  onChange,
  onUpdateParam,
}) => {
  if (!clip || !resolveGlEffectId(clip.visualEffect)) return null;
  const value = clip.visualEffectIntensity ?? 100;
  const extraParams = onUpdateParam ? getGlEffectParamSchemas(clip.visualEffect) : [];
  return (
    <div className={`space-y-1.5 text-[11px] ${className}`}>
      <label className="block space-y-1">
        <span className="flex justify-between">
          <span>{isEn ? 'Effect strength' : 'Cường độ hiệu ứng'}</span>
          <span className="font-mono text-[#00CAE0]">{value}%</span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={value}
          onChange={(e) => onChange(Number(e.target.value), clip.id)}
          className="w-full accent-[#00CAE0] cursor-pointer"
        />
      </label>
      {extraParams.map((p) => {
        const curVal = Number(clip.visualEffectParams?.[p.key] ?? p.defaultValue);
        return (
          <label key={p.key} className="block space-y-0.5">
            <span className="flex justify-between text-[10px]">
              <span className="text-[#9CA3AF]">{isEn ? p.labelEn : p.labelVi}</span>
              <span className="font-mono text-[#00CAE0]">
                {curVal}
                {p.unit || ''}
              </span>
            </span>
            <input
              type="range"
              min={p.min}
              max={p.max}
              step={p.step ?? 1}
              value={curVal}
              onChange={(e) => onUpdateParam?.(p.key, Number(e.target.value), clip.id)}
              className="w-full accent-[#00CAE0] h-1 cursor-pointer"
            />
          </label>
        );
      })}
    </div>
  );
};
