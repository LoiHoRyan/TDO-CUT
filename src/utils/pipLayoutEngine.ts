/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type PipCornerPreset =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center';

export type PipSplitPreset =
  | 'split-left'
  | 'split-right'
  | 'split-top'
  | 'split-bottom';

export type PipLayoutPreset = PipCornerPreset | PipSplitPreset | 'full';

export interface PipCanvasSize {
  width: number;
  height: number;
}

export interface PipRect {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  borderRadius: number;
  borderWidth: number;
  borderColor?: string;
  aspectRatio: number;
  zIndex: number;
}

export interface PipPresetOptions {
  scale?: number;
  marginPx?: number;
  safeMarginRatio?: number;
  sourceAspectRatio?: number;
  borderRadiusPx?: number;
  borderWidthPx?: number;
  borderColor?: string;
  zIndex?: number;
}

export interface PipGridItemInput {
  id: string;
  sourceAspectRatio?: number;
  zIndex?: number;
  borderRadiusPx?: number;
  borderWidthPx?: number;
  borderColor?: string;
}

export interface PipGridSlot extends PipRect {
  id: string;
  row: number;
  col: number;
  index: number;
}

export interface PipGridOptions {
  columns?: number;
  rows?: number;
  gapPx?: number;
  paddingPx?: number;
  fitMode?: 'fill' | 'contain-cell';
  centerLastRow?: boolean;
  borderRadiusPx?: number;
  borderWidthPx?: number;
  borderColor?: string;
}

export interface PipGridResult {
  canvasWidth: number;
  canvasHeight: number;
  columns: number;
  rows: number;
  slots: PipGridSlot[];
}

export interface RoundedBorderGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
  borderWidth: number;
  strokeInset: number;
  innerRect: {
    x: number;
    y: number;
    width: number;
    height: number;
    radius: number;
  };
}

function roundPx(value: number): number {
  return Math.round(value * 100) / 100;
}

function sanitizePositiveDim(value: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function sanitizeNonNegative(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Clamps a corner radius so adjacent corners never overlap on narrow or short PIP layers.
 */
export function clampBorderRadius(
  width: number,
  height: number,
  requestedRadiusPx: number
): number {
  const safeW = Math.max(0, Number.isFinite(width) ? width : 0);
  const safeH = Math.max(0, Number.isFinite(height) ? height : 0);
  const safeR = Math.max(0, Number.isFinite(requestedRadiusPx) ? requestedRadiusPx : 0);
  const maxRadius = Math.min(safeW, safeH) / 2;
  return roundPx(Math.min(safeR, maxRadius));
}

/**
 * Computes clamped corner radii and inset inner content rect for rounded-border PIP rendering.
 */
export function computeRoundedBorderGeometry(
  rect: { x: number; y: number; width: number; height: number },
  borderRadiusPx: number = 0,
  borderWidthPx: number = 0
): RoundedBorderGeometry {
  const x = Number.isFinite(rect.x) ? rect.x : 0;
  const y = Number.isFinite(rect.y) ? rect.y : 0;
  const width = Math.max(0, Number.isFinite(rect.width) ? rect.width : 0);
  const height = Math.max(0, Number.isFinite(rect.height) ? rect.height : 0);

  const radius = clampBorderRadius(width, height, borderRadiusPx);
  const maxBorderWidth = Math.min(width, height) / 2;
  const borderWidth = roundPx(clamp(sanitizeNonNegative(borderWidthPx, 0), 0, maxBorderWidth));
  const strokeInset = roundPx(borderWidth / 2);

  const innerW = Math.max(0, roundPx(width - borderWidth * 2));
  const innerH = Math.max(0, roundPx(height - borderWidth * 2));
  const innerRadius = clampBorderRadius(innerW, innerH, Math.max(0, radius - borderWidth));

  return {
    x: roundPx(x),
    y: roundPx(y),
    width: roundPx(width),
    height: roundPx(height),
    topLeft: radius,
    topRight: radius,
    bottomRight: radius,
    bottomLeft: radius,
    borderWidth,
    strokeInset,
    innerRect: {
      x: roundPx(x + borderWidth),
      y: roundPx(y + borderWidth),
      width: innerW,
      height: innerH,
      radius: innerRadius,
    },
  };
}

function buildPipRect(
  x: number,
  y: number,
  width: number,
  height: number,
  borderRadiusPx: number,
  borderWidthPx: number,
  zIndex: number,
  borderColor?: string
): PipRect {
  const safeW = Math.max(1, roundPx(width));
  const safeH = Math.max(1, roundPx(height));
  const rx = roundPx(x);
  const ry = roundPx(y);
  const borderRadius = clampBorderRadius(safeW, safeH, borderRadiusPx);
  const borderWidth = roundPx(
    clamp(sanitizeNonNegative(borderWidthPx, 0), 0, Math.min(safeW, safeH) / 2)
  );

  return {
    x: rx,
    y: ry,
    width: safeW,
    height: safeH,
    centerX: roundPx(rx + safeW / 2),
    centerY: roundPx(ry + safeH / 2),
    borderRadius,
    borderWidth,
    ...(borderColor !== undefined ? { borderColor } : {}),
    aspectRatio: Math.round((safeW / safeH) * 10000) / 10000,
    zIndex,
  };
}

/**
 * Computes a single PIP layer's rectangle for corner, center, split-screen, or full presets.
 */
export function computePipPresetRect(
  preset: PipLayoutPreset,
  canvas: PipCanvasSize,
  options: PipPresetOptions = {}
): PipRect {
  const canvasW = sanitizePositiveDim(canvas.width, 1920);
  const canvasH = sanitizePositiveDim(canvas.height, 1080);
  const zIndex = typeof options.zIndex === 'number' && Number.isFinite(options.zIndex)
    ? Math.round(options.zIndex)
    : 1;
  const borderWidth = sanitizeNonNegative(options.borderWidthPx, 0);

  if (preset === 'full') {
    const margin = sanitizeNonNegative(options.marginPx, 0);
    const maxMarginX = Math.max(0, canvasW / 2 - 1);
    const maxMarginY = Math.max(0, canvasH / 2 - 1);
    const mx = Math.min(margin, maxMarginX);
    const my = Math.min(margin, maxMarginY);
    return buildPipRect(
      mx,
      my,
      canvasW - mx * 2,
      canvasH - my * 2,
      sanitizeNonNegative(options.borderRadiusPx, 0),
      borderWidth,
      zIndex,
      options.borderColor
    );
  }

  if (
    preset === 'split-left' ||
    preset === 'split-right' ||
    preset === 'split-top' ||
    preset === 'split-bottom'
  ) {
    const margin = sanitizeNonNegative(options.marginPx, 0);
    const radius = sanitizeNonNegative(options.borderRadiusPx, 0);
    const halfGap = margin / 2;

    if (preset === 'split-left') {
      const w = Math.max(1, canvasW / 2 - margin - halfGap);
      const h = Math.max(1, canvasH - margin * 2);
      return buildPipRect(margin, margin, w, h, radius, borderWidth, zIndex, options.borderColor);
    }
    if (preset === 'split-right') {
      const w = Math.max(1, canvasW / 2 - margin - halfGap);
      const h = Math.max(1, canvasH - margin * 2);
      return buildPipRect(
        canvasW / 2 + halfGap,
        margin,
        w,
        h,
        radius,
        borderWidth,
        zIndex,
        options.borderColor
      );
    }
    if (preset === 'split-top') {
      const w = Math.max(1, canvasW - margin * 2);
      const h = Math.max(1, canvasH / 2 - margin - halfGap);
      return buildPipRect(margin, margin, w, h, radius, borderWidth, zIndex, options.borderColor);
    }
    const w = Math.max(1, canvasW - margin * 2);
    const h = Math.max(1, canvasH / 2 - margin - halfGap);
    return buildPipRect(
      margin,
      canvasH / 2 + halfGap,
      w,
      h,
      radius,
      borderWidth,
      zIndex,
      options.borderColor
    );
  }

  const safeMarginRatio = clamp(sanitizeNonNegative(options.safeMarginRatio, 0.04), 0, 0.45);
  const margin =
    typeof options.marginPx === 'number' && Number.isFinite(options.marginPx) && options.marginPx >= 0
      ? Math.min(options.marginPx, Math.min(canvasW, canvasH) * 0.45)
      : Math.round(Math.min(canvasW, canvasH) * safeMarginRatio);

  const availW = Math.max(1, canvasW - margin * 2);
  const availH = Math.max(1, canvasH - margin * 2);
  const scale = clamp(
    typeof options.scale === 'number' && Number.isFinite(options.scale) ? options.scale : 0.3,
    0.05,
    1
  );

  let pipW = canvasW * scale;
  let pipH =
    typeof options.sourceAspectRatio === 'number' &&
    Number.isFinite(options.sourceAspectRatio) &&
    options.sourceAspectRatio > 0
      ? pipW / options.sourceAspectRatio
      : canvasH * scale;

  if (pipW > availW) {
    const ratio = availW / pipW;
    pipW *= ratio;
    pipH *= ratio;
  }
  if (pipH > availH) {
    const ratio = availH / pipH;
    pipW *= ratio;
    pipH *= ratio;
  }

  let x = margin;
  let y = margin;

  switch (preset) {
    case 'top-left':
      x = margin;
      y = margin;
      break;
    case 'top-right':
      x = canvasW - margin - pipW;
      y = margin;
      break;
    case 'bottom-left':
      x = margin;
      y = canvasH - margin - pipH;
      break;
    case 'bottom-right':
      x = canvasW - margin - pipW;
      y = canvasH - margin - pipH;
      break;
    case 'center':
      x = (canvasW - pipW) / 2;
      y = (canvasH - pipH) / 2;
      break;
  }

  const radius = sanitizeNonNegative(options.borderRadiusPx, 12);
  return buildPipRect(x, y, pipW, pipH, radius, borderWidth, zIndex, options.borderColor);
}

function chooseAutoGridDimensions(
  count: number,
  canvasW: number,
  canvasH: number,
  requestedCols?: number,
  requestedRows?: number
): { columns: number; rows: number } {
  if (
    typeof requestedCols === 'number' &&
    Number.isFinite(requestedCols) &&
    requestedCols >= 1
  ) {
    const cols = Math.min(count, Math.floor(requestedCols));
    return { columns: cols, rows: Math.ceil(count / cols) };
  }
  if (
    typeof requestedRows === 'number' &&
    Number.isFinite(requestedRows) &&
    requestedRows >= 1
  ) {
    const rows = Math.min(count, Math.floor(requestedRows));
    return { columns: Math.ceil(count / rows), rows };
  }

  if (count === 1) return { columns: 1, rows: 1 };
  const isPortrait = canvasH > canvasW;
  if (count === 2) {
    return isPortrait ? { columns: 1, rows: 2 } : { columns: 2, rows: 1 };
  }
  if (count <= 4) return { columns: 2, rows: 2 };

  const sqrt = Math.sqrt(count);
  const cols = isPortrait ? Math.floor(sqrt) : Math.ceil(sqrt);
  const safeCols = Math.max(1, cols);
  return { columns: safeCols, rows: Math.ceil(count / safeCols) };
}

/**
 * Solves a balanced multi-PIP grid layout across a canvas with padding, gaps, aspect containment,
 * and clamped rounded-border geometry for each cell.
 */
export function solveMultiPipGrid(
  items: readonly PipGridItemInput[],
  canvas: PipCanvasSize,
  options: PipGridOptions = {}
): PipGridResult {
  const canvasWidth = sanitizePositiveDim(canvas.width, 1920);
  const canvasHeight = sanitizePositiveDim(canvas.height, 1080);

  if (items.length === 0) {
    return {
      canvasWidth: roundPx(canvasWidth),
      canvasHeight: roundPx(canvasHeight),
      columns: 0,
      rows: 0,
      slots: [],
    };
  }

  const { columns, rows } = chooseAutoGridDimensions(
    items.length,
    canvasWidth,
    canvasHeight,
    options.columns,
    options.rows
  );

  const padding = sanitizeNonNegative(options.paddingPx, 0);
  const gap = sanitizeNonNegative(options.gapPx, 0);
  const fitMode = options.fitMode ?? 'fill';
  const centerLastRow = options.centerLastRow ?? false;
  const defaultRadius = sanitizeNonNegative(options.borderRadiusPx, 0);
  const defaultBorderWidth = sanitizeNonNegative(options.borderWidthPx, 0);

  const usableW = Math.max(columns, canvasWidth - padding * 2 - gap * (columns - 1));
  const usableH = Math.max(rows, canvasHeight - padding * 2 - gap * (rows - 1));
  const cellW = usableW / columns;
  const cellH = usableH / rows;

  const lastRowCount = items.length % columns === 0 ? columns : items.length % columns;
  const lastRowIndex = rows - 1;
  const lastRowOffsetX =
    centerLastRow && lastRowCount < columns
      ? ((columns - lastRowCount) * (cellW + gap)) / 2
      : 0;

  const slots: PipGridSlot[] = items.map((item, index) => {
    const row = Math.floor(index / columns);
    const col = index % columns;
    const rowShiftX = row === lastRowIndex ? lastRowOffsetX : 0;

    const cellX = padding + rowShiftX + col * (cellW + gap);
    const cellY = padding + row * (cellH + gap);

    let slotW = cellW;
    let slotH = cellH;
    let slotX = cellX;
    let slotY = cellY;

    if (
      fitMode === 'contain-cell' &&
      typeof item.sourceAspectRatio === 'number' &&
      Number.isFinite(item.sourceAspectRatio) &&
      item.sourceAspectRatio > 0
    ) {
      const cellAspect = cellW / cellH;
      if (item.sourceAspectRatio > cellAspect) {
        slotW = cellW;
        slotH = cellW / item.sourceAspectRatio;
        slotY = cellY + (cellH - slotH) / 2;
      } else {
        slotH = cellH;
        slotW = cellH * item.sourceAspectRatio;
        slotX = cellX + (cellW - slotW) / 2;
      }
    }

    const rect = buildPipRect(
      slotX,
      slotY,
      slotW,
      slotH,
      sanitizeNonNegative(item.borderRadiusPx, defaultRadius),
      sanitizeNonNegative(item.borderWidthPx, defaultBorderWidth),
      typeof item.zIndex === 'number' && Number.isFinite(item.zIndex)
        ? Math.round(item.zIndex)
        : index + 1,
      item.borderColor ?? options.borderColor
    );

    return {
      ...rect,
      id: item.id,
      row,
      col,
      index,
    };
  });

  return {
    canvasWidth: roundPx(canvasWidth),
    canvasHeight: roundPx(canvasHeight),
    columns,
    rows,
    slots,
  };
}
