import { computeSubtitleSafeBox } from './captionStyleEngine';
import {
  type TimelineClip,
  computeAutoDuckingGainAtTime,
  filterAutoDuckingGuideClips,
  isAudioTimelineClip,
  isAudioTimelineTrackIndex,
  isStickerTimelineClip,
  isTextLikeTimelineClip,
  packTrackClipsContiguously,
} from './timelineEngine';
import { segmentVietnamesePhraseLines, stripInlineKeywordMarkers } from './vietnameseCaptions';

export type TimelineQcIssueKind =
  | 'missing_media'
  | 'black_gap'
  | 'transition_too_long'
  | 'audio_clipping'
  | 'safe_zone_overflow';

export type TimelineQcSeverity = 'error' | 'warning';

export interface TimelineQcFinding {
  id: string;
  kind: TimelineQcIssueKind;
  severity: TimelineQcSeverity;
  timeSec: number;
  clipId?: string;
  messageVi: string;
  messageEn: string;
  canAutoFix: boolean;
}

export interface TimelineQcOptions {
  aspectRatio?: string;
  trackMuted?: Record<number, boolean>;
  trackHidden?: Record<number, boolean>;
}

export interface TimelineQcReport {
  passed: boolean;
  errorCount: number;
  warningCount: number;
  autoFixableCount: number;
  findings: TimelineQcFinding[];
}

function resolveCanvasDimsForAspect(aspectRatio?: string): { width: number; height: number } {
  switch (aspectRatio) {
    case '9:16':
      return { width: 1080, height: 1920 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '4:5':
      return { width: 1080, height: 1350 };
    case '4:3':
      return { width: 1440, height: 1080 };
    case '21:9':
      return { width: 2520, height: 1080 };
    default:
      return { width: 1920, height: 1080 };
  }
}

function formatQcTime(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = (safe % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${rem}`;
}

/**
 * Runs a pre-export Quality Control (QC) audit across all active timeline tracks:
 * - Track 0 unintended black gaps (`black_gap`)
 * - Missing linked media sources (`missing_media`)
 * - Oversized transition durations relative to adjacent clip lengths (`transition_too_long`)
 * - Individual or stacked audio gain overload / un-ducked BGM (`audio_clipping`)
 * - Caption / title overflow outside TikTok/Reels/YouTube safe zones (`safe_zone_overflow`)
 */
export function runTimelineQualityControl(
  clips: TimelineClip[],
  options: TimelineQcOptions = {}
): TimelineQcReport {
  const findings: TimelineQcFinding[] = [];
  const trackMuted = options.trackMuted || {};
  const trackHidden = options.trackHidden || {};
  const activeClips = clips.filter((c) => !c.disabled);

  // 1. Track 0 continuity (black gaps) & missing media & oversized transitions
  const track0Clips = activeClips
    .filter((c) => c.trackIndex === 0 && !trackHidden[0])
    .sort((a, b) => a.startTime - b.startTime);

  if (track0Clips.length > 0 && track0Clips[0].startTime > 0.05) {
    const gap = Number(track0Clips[0].startTime.toFixed(2));
    findings.push({
      id: `qc-gap-start`,
      kind: 'black_gap',
      severity: 'warning',
      timeSec: 0,
      clipId: track0Clips[0].id,
      messageVi: `Khoảng trống đen ${gap}s ở đầu rãnh chính (00:00.0 → ${formatQcTime(track0Clips[0].startTime)}).`,
      messageEn: `Leading ${gap}s black gap on primary Track 0 (00:00.0 → ${formatQcTime(track0Clips[0].startTime)}).`,
      canAutoFix: true,
    });
  }

  for (let i = 0; i < track0Clips.length; i++) {
    const cur = track0Clips[i];
    if (
      !cur.mediaUrl &&
      !cur.videoObjectUrl &&
      !cur.thumbnailDataUrl &&
      !cur.thumbnailUrl &&
      !cur.subtitleText &&
      !cur.motifConfig &&
      !cur.vfx3dConfig
    ) {
      findings.push({
        id: `qc-missing-${cur.id}`,
        kind: 'missing_media',
        severity: 'error',
        timeSec: cur.startTime,
        clipId: cur.id,
        messageVi: `Clip "${cur.name || cur.id}" tại ${formatQcTime(cur.startTime)} bị thiếu nguồn media.`,
        messageEn: `Clip "${cur.name || cur.id}" at ${formatQcTime(cur.startTime)} has no media source.`,
        canAutoFix: false,
      });
    }

    if (i > 0) {
      const prev = track0Clips[i - 1];
      const prevEnd = prev.startTime + prev.duration;
      const gap = cur.startTime - prevEnd;
      if (gap > 0.05) {
        const cleanGap = Number(gap.toFixed(2));
        findings.push({
          id: `qc-gap-${prev.id}-${cur.id}`,
          kind: 'black_gap',
          severity: 'warning',
          timeSec: Number(prevEnd.toFixed(2)),
          clipId: cur.id,
          messageVi: `Khoảng trống khung hình đen ${cleanGap}s giữa "${prev.name}" và "${cur.name}" tại ${formatQcTime(prevEnd)}.`,
          messageEn: `Black gap of ${cleanGap}s between "${prev.name}" and "${cur.name}" at ${formatQcTime(prevEnd)}.`,
          canAutoFix: true,
        });
      }

      if (cur.transitionType && cur.transitionType !== 'none') {
        const trDur = cur.transitionDuration ?? 0.5;
        const maxSafeTr = Math.min(prev.duration, cur.duration) * 0.65;
        if (trDur > maxSafeTr && Math.min(prev.duration, cur.duration) >= 0.3) {
          findings.push({
            id: `qc-tr-${cur.id}`,
            kind: 'transition_too_long',
            severity: 'warning',
            timeSec: cur.startTime,
            clipId: cur.id,
            messageVi: `Chuyển cảnh "${cur.name}" dài ${trDur.toFixed(2)}s vượt quá 65% thời lượng clip kế cận (${Math.min(prev.duration, cur.duration).toFixed(2)}s).`,
            messageEn: `Transition on "${cur.name}" (${trDur.toFixed(2)}s) exceeds 65% of adjacent clip length (${Math.min(prev.duration, cur.duration).toFixed(2)}s).`,
            canAutoFix: true,
          });
        }
      }
    }
  }

  // 2. Audio clipping / overload check
  const speechGuides = filterAutoDuckingGuideClips(activeClips, trackMuted);
  const soundingClips = activeClips.filter((c) => {
    if (c.muted || trackMuted[c.trackIndex]) return false;
    if (c.mediaKind === 'image' || c.subtitleText || isStickerTimelineClip(c) || c.motifConfig || c.vfx3dConfig) {
      return false;
    }
    if ((c.volume ?? 100) <= 0) return false;
    return c.trackIndex === 0 || isAudioTimelineTrackIndex(c.trackIndex) || isAudioTimelineClip(c);
  });

  for (const ac of soundingClips) {
    const vol = ac.volume ?? 100;
    if (vol > 150) {
      findings.push({
        id: `qc-vol-${ac.id}`,
        kind: 'audio_clipping',
        severity: 'warning',
        timeSec: ac.startTime,
        clipId: ac.id,
        messageVi: `Âm lượng clip "${ac.name}" đang đặt ${vol}% (>150%) dễ gây vỡ/méo tiếng (Clipping).`,
        messageEn: `Clip "${ac.name}" volume is ${vol}% (>150%), risking digital audio clipping.`,
        canAutoFix: true,
      });
    }
  }

  // Sample timeline at clip boundaries/midpoints for stacked audio overload (> 1.85 linear sum)
  if (soundingClips.length >= 2) {
    const probeTimes = new Set<number>();
    for (const c of soundingClips) {
      probeTimes.add(Number((c.startTime + Math.min(0.3, c.duration * 0.5)).toFixed(2)));
    }
    for (const sp of speechGuides) {
      probeTimes.add(Number((sp.startTime + Math.min(0.3, sp.duration * 0.5)).toFixed(2)));
    }
    let worstStackGain = 0;
    let worstTime = 0;
    for (const t of probeTimes) {
      const concurrent = soundingClips.filter((c) => t >= c.startTime + 0.02 && t <= c.startTime + c.duration - 0.02);
      if (concurrent.length < 2) continue;
      let sumGain = 0;
      for (const c of concurrent) {
        const baseGain = (c.volume ?? 100) / 100;
        const duck = computeAutoDuckingGainAtTime(c, t, speechGuides);
        sumGain += baseGain * duck;
      }
      if (sumGain > worstStackGain) {
        worstStackGain = sumGain;
        worstTime = t;
      }
    }
    if (worstStackGain > 1.85) {
      const pct = Math.round(worstStackGain * 100);
      findings.push({
        id: `qc-audio-stack`,
        kind: 'audio_clipping',
        severity: 'warning',
        timeSec: worstTime,
        messageVi: `Chồng âm thanh cao (${pct}% tổng gain tại ${formatQcTime(worstTime)}) — nên bật Auto Ducking hoặc giảm nhẹ nhạc nền.`,
        messageEn: `High stacked audio level (${pct}% combined gain at ${formatQcTime(worstTime)}) — enable Auto Ducking or lower BGM headroom.`,
        canAutoFix: true,
      });
    }
  }

  // 3. Caption / Title Safe-Zone overflow check (especially 9:16 TikTok/Reels/Shorts)
  const { width: canvasW, height: canvasH } = resolveCanvasDimsForAspect(options.aspectRatio);
  const isPortrait = canvasW < canvasH;
  const safeBox = computeSubtitleSafeBox(canvasW, canvasH, {
    platform: isPortrait ? 'tiktok' : 'youtube',
  });
  const halfW = canvasW / 2;
  const halfH = canvasH / 2;
  const maxSafeAbsX = Math.max(80, halfW - Math.max(safeBox.marginLeftPx, safeBox.marginRightPx));
  const minSafePosY = -halfH + safeBox.marginTopPx;
  const maxSafePosY = halfH - safeBox.marginBottomPx;
  const maxCharsPerLine = isPortrait ? 34 : 56;

  const textClips = activeClips.filter(
    (c) =>
      !trackHidden[c.trackIndex] &&
      !c.motifConfig &&
      !isStickerTimelineClip(c) &&
      Boolean(c.subtitleText?.trim()) &&
      isTextLikeTimelineClip(c)
  );

  for (const tc of textClips) {
    const posX = tc.posX ?? 0;
    const posY = tc.posY ?? 0;
    const cleanText = stripInlineKeywordMarkers(tc.subtitleText || '').trim();
    const longestLineLen = cleanText
      .split(/\r?\n/)
      .reduce((mx, ln) => Math.max(mx, ln.trim().length), 0);

    const outOfSafeBounds =
      Math.abs(posX) > maxSafeAbsX + 20 || posY < minSafePosY - 12 || posY > maxSafePosY + 12;
    const lineTooWide = longestLineLen > maxCharsPerLine;

    if (outOfSafeBounds || lineTooWide) {
      findings.push({
        id: `qc-safezone-${tc.id}`,
        kind: 'safe_zone_overflow',
        severity: 'warning',
        timeSec: tc.startTime,
        clipId: tc.id,
        messageVi: outOfSafeBounds
          ? `Chữ "${cleanText.slice(0, 24)}${cleanText.length > 24 ? '…' : ''}" tại ${formatQcTime(tc.startTime)} nằm sát/ngoài vùng an toàn (${isPortrait ? 'TikTok/Reels 9:16' : 'Safe Zone'}).`
          : `Phụ đề "${cleanText.slice(0, 24)}…" tại ${formatQcTime(tc.startTime)} quá dài trên 1 dòng (${longestLineLen} ký tự), dễ tràn mép khung ${options.aspectRatio || '16:9'}.`,
        messageEn: outOfSafeBounds
          ? `Caption "${cleanText.slice(0, 24)}…" at ${formatQcTime(tc.startTime)} is outside the ${isPortrait ? '9:16 TikTok/Reels' : 'title'} safe zone.`
          : `Caption "${cleanText.slice(0, 24)}…" at ${formatQcTime(tc.startTime)} has ${longestLineLen} chars on one line and may overflow ${options.aspectRatio || '16:9'}.`,
        canAutoFix: true,
      });
    }
  }

  const errorCount = findings.filter((f) => f.severity === 'error').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;
  const autoFixableCount = findings.filter((f) => f.canAutoFix).length;

  return {
    passed: findings.length === 0,
    errorCount,
    warningCount,
    autoFixableCount,
    findings,
  };
}

/**
 * 1-Click Auto-Fixer for Timeline QC issues:
 * - Closes unintended Track 0 black gaps via `packTrackClipsContiguously(clips, 0)`
 * - Clamps oversized transition durations to 45% of the shorter adjacent clip
 * - Clamps individual clip volume > 145% to 120% & enables Auto Ducking (68%) on BGM when speech guides exist
 * - Pulls overflowing captions back into `computeSubtitleSafeBox` and wraps long single lines semantically
 */
export function autoFixTimelineQcIssues(
  clips: TimelineClip[],
  options: TimelineQcOptions = {}
): { clips: TimelineClip[]; fixedCount: number } {
  const beforeReport = runTimelineQualityControl(clips, options);
  if (beforeReport.autoFixableCount === 0) {
    return { clips, fixedCount: 0 };
  }

  let fixedCount = 0;
  const hasBlackGap = beforeReport.findings.some((f) => f.kind === 'black_gap');
  let nextClips = clips.map((c) => ({ ...c }));

  if (hasBlackGap) {
    nextClips = packTrackClipsContiguously(nextClips, 0);
    fixedCount++;
  }

  // Clamp oversized Track 0 transitions
  const track0 = nextClips
    .filter((c) => c.trackIndex === 0 && !c.disabled)
    .sort((a, b) => a.startTime - b.startTime);
  const trClampMap = new Map<string, number>();
  for (let i = 1; i < track0.length; i++) {
    const prev = track0[i - 1];
    const cur = track0[i];
    if (cur.transitionType && cur.transitionType !== 'none') {
      const trDur = cur.transitionDuration ?? 0.5;
      const minAdj = Math.min(prev.duration, cur.duration);
      if (trDur > minAdj * 0.65 && minAdj >= 0.3) {
        trClampMap.set(cur.id, Number(Math.max(0.2, minAdj * 0.45).toFixed(2)));
      }
    }
  }

  const speechGuides = filterAutoDuckingGuideClips(nextClips, options.trackMuted);
  const hasAudioStackFinding = beforeReport.findings.some((f) => f.id === 'qc-audio-stack');

  const { width: canvasW, height: canvasH } = resolveCanvasDimsForAspect(options.aspectRatio);
  const isPortrait = canvasW < canvasH;
  const safeBox = computeSubtitleSafeBox(canvasW, canvasH, {
    platform: isPortrait ? 'tiktok' : 'youtube',
  });
  const halfW = canvasW / 2;
  const halfH = canvasH / 2;
  const maxSafeAbsX = Math.max(80, halfW - Math.max(safeBox.marginLeftPx, safeBox.marginRightPx));
  const minSafePosY = -halfH + safeBox.marginTopPx;
  const maxSafePosY = halfH - safeBox.marginBottomPx;
  const maxCharsPerLine = isPortrait ? 34 : 56;
  const wrapTargetChars = isPortrait ? 24 : 40;

  nextClips = nextClips.map((clip) => {
    let updated = clip;
    let touched = false;

    const clampedTr = trClampMap.get(clip.id);
    if (clampedTr !== undefined) {
      updated = { ...updated, transitionDuration: clampedTr };
      touched = true;
    }

    if (!clip.disabled && !clip.muted) {
      if ((updated.volume ?? 100) > 150) {
        updated = { ...updated, volume: 120 };
        touched = true;
      }
      if (
        hasAudioStackFinding &&
        !updated.audioDucking &&
        isAudioTimelineTrackIndex(updated.trackIndex) &&
        updated.trackIndex !== 7 &&
        !(updated.metadata as Record<string, unknown> | undefined)?.autoTransitionSfxForClipId
      ) {
        if (speechGuides.length > 0) {
          updated = {
            ...updated,
            audioDucking: true,
            duckingDepthPercent: updated.duckingDepthPercent ?? 68,
          };
          touched = true;
        } else if ((updated.volume ?? 100) > 85) {
          updated = { ...updated, volume: 82 };
          touched = true;
        }
      }
    }

    if (
      !clip.disabled &&
      !clip.motifConfig &&
      !isStickerTimelineClip(clip) &&
      Boolean(clip.subtitleText?.trim()) &&
      isTextLikeTimelineClip(clip)
    ) {
      const curX = updated.posX ?? 0;
      const curY = updated.posY ?? 0;
      let nextX = curX;
      let nextY = curY;
      if (Math.abs(curX) > maxSafeAbsX + 20) {
        nextX = Math.round(Math.sign(curX) * maxSafeAbsX);
      }
      if (curY < minSafePosY - 12) {
        nextY = Math.round(minSafePosY);
      } else if (curY > maxSafePosY + 12) {
        nextY = Math.round(maxSafePosY);
      }
      let nextText = updated.subtitleText || '';
      const cleanText = stripInlineKeywordMarkers(nextText).trim();
      const longestLineLen = cleanText
        .split(/\r?\n/)
        .reduce((mx, ln) => Math.max(mx, ln.trim().length), 0);
      if (longestLineLen > maxCharsPerLine) {
        const neededLines = Math.max(
          2,
          Math.min(8, Math.ceil(cleanText.length / Math.max(12, wrapTargetChars - 2)))
        );
        nextText = segmentVietnamesePhraseLines(nextText, {
          maxVisualUnitsPerLine: wrapTargetChars,
          maxLines: neededLines,
        });
      }
      if (nextX !== curX || nextY !== curY || nextText !== (updated.subtitleText || '')) {
        updated = { ...updated, posX: nextX, posY: nextY, subtitleText: nextText };
        touched = true;
      }
    }

    if (touched) fixedCount++;
    return updated;
  });

  return { clips: nextClips, fixedCount };
}
