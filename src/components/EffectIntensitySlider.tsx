import React from 'react';
import type { TimelineClip } from '../utils/timelineEngine';
import { resolveGlEffectId } from '../utils/glVisualEffects';

interface EffectIntensitySliderProps {
  clip: TimelineClip | null | undefined;
  isEn?: boolean;
  className?: string;
  onChange: (value: number, clipId: string) => void;
}

/** Strength of the clip's GPU effect. Renders nothing for effects without an adjustable strength. */
export const EffectIntensitySlider: React.FC<EffectIntensitySliderProps> = ({ clip, isEn = false, className = '', onChange }) => {
  if (!clip || !resolveGlEffectId(clip.visualEffect)) return null;
  const value = clip.visualEffectIntensity ?? 100;
  return (
    <label className={`block space-y-1 text-[11px] ${className}`}>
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
  );
};
