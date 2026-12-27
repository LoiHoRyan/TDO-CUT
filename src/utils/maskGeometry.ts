/**
 * Clip mask SVG/Canvas path generator, Bezier evaluator, and feather bounding box calculator for TDO-CUT.
 * Zero browser/DOM/Node-FS dependencies so it runs identically in Web Workers, Node tests, and main thread.
 */

export type MaskShapeKind =
  | 'none'
  | 'rectangle'
  | 'ellipse'
  | 'circle'
  | 'star'
  | 'heart'
  | 'linear'
  | 'split'
  | 'bezier';

export interface MaskPoint {
  x: number;
  y: number;
}

export interface MaskBezierAnchor {
  /** Normalized anchor X in [0, 1] (or >1/<0 for off-canvas control). */
  x: number;
  /** Normalized anchor Y in [0, 1]. */
  y: number;
  /** Optional incoming handle X (normalized). Defaults to anchor x. */
  handleInX?: number;
  /** Optional incoming handle Y (normalized). Defaults to anchor y. */
  handleInY?: number;
  /** Optional outgoing handle X (normalized). Defaults to anchor x. */
  handleOutX?: number;
  /** Optional outgoing handle Y (normalized). Defaults to anchor y. */
  handleOutY?: number;
}

export type CanvasPathCommand =
  | { type: 'moveTo'; x: number; y: number }
  | { type: 'lineTo'; x: number; y: number }
  | { type: 'bezierCurveTo'; cp1x: number; cp1y: number; cp2x: number; cp2y: number; x: number; y: number }
  | { type: 'closePath' };

export interface MaskGeometryConfig {
  shape: MaskShapeKind;
  /** Normalized mask center X (0..1, default 0.5). */
  centerX?: number;
  /** Normalized mask center Y (0..1, default 0.5). */
  centerY?: number;
  /** Normalized mask width relative to canvas width (0..2, default 0.5). */
  width?: number;
  /** Normalized mask height relative to canvas height (0..2, default 0.5). */
  height?: number;
  /** Clockwise rotation in degrees (default 0). */
  rotationDeg?: number;
  /** Normalized corner radius (0..0.5 of min(widthPx, heightPx), default 0). */
  cornerRadius?: number;
  /** Number of outer tips for 'star' masks (default 5). */
  starPoints?: number;
  /** Inner/outer radius ratio for 'star' masks (default 0.42). */
  innerRadiusRatio?: number;
  /** Custom Bezier vertices for 'bezier' masks (normalized coordinates). */
  bezierPoints?: readonly MaskBezierAnchor[];
  /** Whether Bezier path is closed (default true). */
  closed?: boolean;
  /** Sampling resolution for curved shapes (default 48). */
  segments?: number;
  /** Normalized feather amount (0..100, default 0). */
  feather?: number;
  /** Explicit feather radius in pixels (overrides `feather` when provided). */
  featherPx?: number;
  /** Whether the mask is inverted (default false). */
  invert?: boolean;
}

export interface MaskRectBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface MaskPathResult {
  shape: MaskShapeKind;
  points: MaskPoint[];
  normalizedPoints: MaskPoint[];
  svgPath: string;
  commands: CanvasPathCommand[];
  closed: boolean;
  areaPx: number;
}

export interface MaskBoundsResult {
  shape: MaskShapeKind;
  featherPx: number;
  invert: boolean;
  isVisible: boolean;
  rawBounds: MaskRectBounds;
  featheredBounds: MaskRectBounds;
  innerOpaqueBounds: MaskRectBounds;
  polygonAreaPx: number;
  coverageRatio: number;
}

const KAPPA = 0.5522847498307936;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round3(v: number): number {
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
}

function rotateAround(px: number, py: number, cx: number, cy: number, rad: number): MaskPoint {
  if (Math.abs(rad) < 1e-9) return { x: round3(px), y: round3(py) };
  const dx = px - cx;
  const dy = py - cy;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: round3(cx + dx * cos - dy * sin),
    y: round3(cy + dx * sin + dy * cos),
  };
}

function evalCubicBezier(p0: MaskPoint, p1: MaskPoint, p2: MaskPoint, p3: MaskPoint, t: number): MaskPoint {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: round3(uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x),
    y: round3(uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y),
  };
}

export function computePolygonArea(points: readonly MaskPoint[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function commandsToSvgPath(commands: readonly CanvasPathCommand[]): string {
  return commands
    .map((cmd) => {
      switch (cmd.type) {
        case 'moveTo':
          return `M ${round3(cmd.x)} ${round3(cmd.y)}`;
        case 'lineTo':
          return `L ${round3(cmd.x)} ${round3(cmd.y)}`;
        case 'bezierCurveTo':
          return `C ${round3(cmd.cp1x)} ${round3(cmd.cp1y)} ${round3(cmd.cp2x)} ${round3(cmd.cp2y)} ${round3(cmd.x)} ${round3(cmd.y)}`;
        case 'closePath':
          return 'Z';
      }
    })
    .join(' ');
}

function validateCanvasSize(canvasWidth: number, canvasHeight: number): void {
  if (!Number.isFinite(canvasWidth) || canvasWidth <= 0) {
    throw new RangeError(`canvasWidth must be positive, got ${canvasWidth}`);
  }
  if (!Number.isFinite(canvasHeight) || canvasHeight <= 0) {
    throw new RangeError(`canvasHeight must be positive, got ${canvasHeight}`);
  }
}

/**
 * Generates sampled 2D vertices, Canvas2D commands, and an SVG path string for the given clip mask geometry.
 */
export function buildMaskPathPoints(
  config: MaskGeometryConfig,
  canvasWidth = 1920,
  canvasHeight = 1080
): MaskPathResult {
  validateCanvasSize(canvasWidth, canvasHeight);

  const shape = config.shape ?? 'none';
  if (shape === 'none') {
    return {
      shape,
      points: [],
      normalizedPoints: [],
      svgPath: '',
      commands: [],
      closed: false,
      areaPx: 0,
    };
  }

  const cx = (Number.isFinite(config.centerX) ? config.centerX! : 0.5) * canvasWidth;
  const cy = (Number.isFinite(config.centerY) ? config.centerY! : 0.5) * canvasHeight;
  const normW = Number.isFinite(config.width) ? clamp(config.width!, 0.01, 2) : 0.5;
  const normH = Number.isFinite(config.height) ? clamp(config.height!, 0.01, 2) : 0.5;
  const wPx = normW * canvasWidth;
  const hPx = normH * canvasHeight;
  const rad = ((Number.isFinite(config.rotationDeg) ? config.rotationDeg! : 0) * Math.PI) / 180;
  const segments = clamp(Math.floor(config.segments ?? 48), 8, 256);

  let points: MaskPoint[] = [];
  const commands: CanvasPathCommand[] = [];
  let closed = config.closed ?? true;

  if (shape === 'rectangle' || shape === 'split') {
    const effW = shape === 'split' ? canvasWidth * 1.5 : wPx;
    const effH = shape === 'split' ? hPx : hPx;
    const hw = effW * 0.5;
    const hh = effH * 0.5;
    const r =
      shape === 'rectangle'
        ? clamp(config.cornerRadius ?? 0, 0, 0.5) * Math.min(effW, effH)
        : 0;

    if (r <= 0.5) {
      const corners = [
        rotateAround(cx - hw, cy - hh, cx, cy, rad),
        rotateAround(cx + hw, cy - hh, cx, cy, rad),
        rotateAround(cx + hw, cy + hh, cx, cy, rad),
        rotateAround(cx - hw, cy + hh, cx, cy, rad),
      ];
      points = corners;
      commands.push(
        { type: 'moveTo', x: corners[0].x, y: corners[0].y },
        { type: 'lineTo', x: corners[1].x, y: corners[1].y },
        { type: 'lineTo', x: corners[2].x, y: corners[2].y },
        { type: 'lineTo', x: corners[3].x, y: corners[3].y },
        { type: 'closePath' }
      );
    } else {
      // Sample rounded rectangle perimeter
      const arcSegs = Math.max(4, Math.floor(segments / 4));
      const cornerCenters = [
        { x: cx + hw - r, y: cy - hh + r, start: -Math.PI / 2 },
        { x: cx + hw - r, y: cy + hh - r, start: 0 },
        { x: cx - hw + r, y: cy + hh - r, start: Math.PI / 2 },
        { x: cx - hw + r, y: cy - hh + r, start: Math.PI },
      ];
      for (const c of cornerCenters) {
        for (let i = 0; i <= arcSegs; i++) {
          const theta = c.start + (i / arcSegs) * (Math.PI / 2);
          points.push(rotateAround(c.x + Math.cos(theta) * r, c.y + Math.sin(theta) * r, cx, cy, rad));
        }
      }
      commands.push({ type: 'moveTo', x: points[0].x, y: points[0].y });
      for (let i = 1; i < points.length; i++) {
        commands.push({ type: 'lineTo', x: points[i].x, y: points[i].y });
      }
      commands.push({ type: 'closePath' });
    }
  } else if (shape === 'ellipse' || shape === 'circle') {
    const rx = shape === 'circle' ? Math.min(wPx, hPx) * 0.5 : wPx * 0.5;
    const ry = shape === 'circle' ? Math.min(wPx, hPx) * 0.5 : hPx * 0.5;
    for (let i = 0; i < segments; i++) {
      const theta = (i / segments) * Math.PI * 2;
      points.push(rotateAround(cx + Math.cos(theta) * rx, cy + Math.sin(theta) * ry, cx, cy, rad));
    }

    // 4-segment cubic Bezier ellipse path for crisp SVG/Canvas rendering
    const pTop = rotateAround(cx, cy - ry, cx, cy, rad);
    const pRight = rotateAround(cx + rx, cy, cx, cy, rad);
    const pBottom = rotateAround(cx, cy + ry, cx, cy, rad);
    const pLeft = rotateAround(cx - rx, cy, cx, cy, rad);

    const kx = rx * KAPPA;
    const ky = ry * KAPPA;

    const c1 = rotateAround(cx + kx, cy - ry, cx, cy, rad);
    const c2 = rotateAround(cx + rx, cy - ky, cx, cy, rad);
    const c3 = rotateAround(cx + rx, cy + ky, cx, cy, rad);
    const c4 = rotateAround(cx + kx, cy + ry, cx, cy, rad);
    const c5 = rotateAround(cx - kx, cy + ry, cx, cy, rad);
    const c6 = rotateAround(cx - rx, cy + ky, cx, cy, rad);
    const c7 = rotateAround(cx - rx, cy - ky, cx, cy, rad);
    const c8 = rotateAround(cx - kx, cy - ry, cx, cy, rad);

    commands.push(
      { type: 'moveTo', x: pTop.x, y: pTop.y },
      { type: 'bezierCurveTo', cp1x: c1.x, cp1y: c1.y, cp2x: c2.x, cp2y: c2.y, x: pRight.x, y: pRight.y },
      { type: 'bezierCurveTo', cp1x: c3.x, cp1y: c3.y, cp2x: c4.x, cp2y: c4.y, x: pBottom.x, y: pBottom.y },
      { type: 'bezierCurveTo', cp1x: c5.x, cp1y: c5.y, cp2x: c6.x, cp2y: c6.y, x: pLeft.x, y: pLeft.y },
      { type: 'bezierCurveTo', cp1x: c7.x, cp1y: c7.y, cp2x: c8.x, cp2y: c8.y, x: pTop.x, y: pTop.y },
      { type: 'closePath' }
    );
  } else if (shape === 'star') {
    const tips = clamp(Math.floor(config.starPoints ?? 5), 3, 24);
    const innerRatio = clamp(config.innerRadiusRatio ?? 0.42, 0.1, 0.95);
    const rx = wPx * 0.5;
    const ry = hPx * 0.5;
    const totalVertices = tips * 2;
    for (let i = 0; i < totalVertices; i++) {
      const angle = (i / totalVertices) * Math.PI * 2 - Math.PI / 2;
      const scale = i % 2 === 0 ? 1 : innerRatio;
      points.push(rotateAround(cx + Math.cos(angle) * rx * scale, cy + Math.sin(angle) * ry * scale, cx, cy, rad));
    }
    commands.push({ type: 'moveTo', x: points[0].x, y: points[0].y });
    for (let i = 1; i < points.length; i++) {
      commands.push({ type: 'lineTo', x: points[i].x, y: points[i].y });
    }
    commands.push({ type: 'closePath' });
  } else if (shape === 'heart') {
    const sx = (wPx * 0.5) / 16;
    const sy = (hPx * 0.5) / 15;
    for (let i = 0; i < segments; i++) {
      const t = (i / segments) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3);
      const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      points.push(rotateAround(cx + hx * sx, cy + hy * sy, cx, cy, rad));
    }
    commands.push({ type: 'moveTo', x: points[0].x, y: points[0].y });
    for (let i = 1; i < points.length; i++) {
      commands.push({ type: 'lineTo', x: points[i].x, y: points[i].y });
    }
    commands.push({ type: 'closePath' });
  } else if (shape === 'linear') {
    // Half-plane region covering one side of a rotatable divider line through (cx, cy).
    const span = Math.hypot(canvasWidth, canvasHeight) * 1.5;
    const corners = [
      rotateAround(cx - span, cy - span, cx, cy, rad),
      rotateAround(cx + span, cy - span, cx, cy, rad),
      rotateAround(cx + span, cy, cx, cy, rad),
      rotateAround(cx - span, cy, cx, cy, rad),
    ];
    points = corners;
    commands.push(
      { type: 'moveTo', x: corners[0].x, y: corners[0].y },
      { type: 'lineTo', x: corners[1].x, y: corners[1].y },
      { type: 'lineTo', x: corners[2].x, y: corners[2].y },
      { type: 'lineTo', x: corners[3].x, y: corners[3].y },
      { type: 'closePath' }
    );
  } else if (shape === 'bezier') {
    const anchors = config.bezierPoints ?? [];
    if (anchors.length >= 2) {
      const segCount = closed ? anchors.length : anchors.length - 1;
      const stepsPerSeg = Math.max(4, Math.ceil(segments / segCount));
      const firstPt = rotateAround(anchors[0].x * canvasWidth, anchors[0].y * canvasHeight, cx, cy, rad);
      commands.push({ type: 'moveTo', x: firstPt.x, y: firstPt.y });

      for (let i = 0; i < segCount; i++) {
        const a = anchors[i];
        const b = anchors[(i + 1) % anchors.length];

        const p0 = rotateAround(a.x * canvasWidth, a.y * canvasHeight, cx, cy, rad);
        const p1 = rotateAround(
          (a.handleOutX ?? a.x) * canvasWidth,
          (a.handleOutY ?? a.y) * canvasHeight,
          cx,
          cy,
          rad
        );
        const p2 = rotateAround(
          (b.handleInX ?? b.x) * canvasWidth,
          (b.handleInY ?? b.y) * canvasHeight,
          cx,
          cy,
          rad
        );
        const p3 = rotateAround(b.x * canvasWidth, b.y * canvasHeight, cx, cy, rad);

        commands.push({
          type: 'bezierCurveTo',
          cp1x: p1.x,
          cp1y: p1.y,
          cp2x: p2.x,
          cp2y: p2.y,
          x: p3.x,
          y: p3.y,
        });

        for (let s = 0; s < stepsPerSeg; s++) {
          points.push(evalCubicBezier(p0, p1, p2, p3, s / stepsPerSeg));
        }
      }
      if (!closed) {
        const last = anchors[anchors.length - 1];
        points.push(rotateAround(last.x * canvasWidth, last.y * canvasHeight, cx, cy, rad));
      } else {
        commands.push({ type: 'closePath' });
      }
    } else {
      closed = false;
    }
  }

  const normalizedPoints = points.map((p) => ({
    x: round3(p.x / canvasWidth),
    y: round3(p.y / canvasHeight),
  }));

  const areaPx = closed ? round3(computePolygonArea(points)) : 0;

  return {
    shape,
    points,
    normalizedPoints,
    svgPath: commandsToSvgPath(commands),
    commands,
    closed,
    areaPx,
  };
}

/**
 * Evaluates raw bounds, feather-expanded bounds, inner opaque bounds, and canvas coverage ratio for a clip mask.
 */
export function evaluateMaskBounds(
  config: MaskGeometryConfig,
  canvasWidth = 1920,
  canvasHeight = 1080
): MaskBoundsResult {
  validateCanvasSize(canvasWidth, canvasHeight);

  const invert = Boolean(config.invert);
  const featherPx = Number.isFinite(config.featherPx)
    ? Math.max(0, config.featherPx!)
    : round3(clamp(config.feather ?? 0, 0, 100) * Math.min(canvasWidth, canvasHeight) * 0.0025);

  const path = buildMaskPathPoints(config, canvasWidth, canvasHeight);
  if (path.points.length === 0) {
    const emptyRect: MaskRectBounds = { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
    return {
      shape: path.shape,
      featherPx,
      invert,
      isVisible: invert,
      rawBounds: emptyRect,
      featheredBounds: invert
        ? { minX: 0, minY: 0, maxX: canvasWidth, maxY: canvasHeight, width: canvasWidth, height: canvasHeight }
        : emptyRect,
      innerOpaqueBounds: emptyRect,
      polygonAreaPx: 0,
      coverageRatio: invert ? 1 : 0,
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const pt of path.points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }

  const rawBounds: MaskRectBounds = {
    minX: round3(minX),
    minY: round3(minY),
    maxX: round3(maxX),
    maxY: round3(maxY),
    width: round3(Math.max(0, maxX - minX)),
    height: round3(Math.max(0, maxY - minY)),
  };

  const fMinX = clamp(minX - featherPx, 0, canvasWidth);
  const fMinY = clamp(minY - featherPx, 0, canvasHeight);
  const fMaxX = clamp(maxX + featherPx, 0, canvasWidth);
  const fMaxY = clamp(maxY + featherPx, 0, canvasHeight);

  const featheredBounds: MaskRectBounds = {
    minX: round3(fMinX),
    minY: round3(fMinY),
    maxX: round3(fMaxX),
    maxY: round3(fMaxY),
    width: round3(Math.max(0, fMaxX - fMinX)),
    height: round3(Math.max(0, fMaxY - fMinY)),
  };

  const iMinX = clamp(minX + featherPx, 0, canvasWidth);
  const iMinY = clamp(minY + featherPx, 0, canvasHeight);
  const iMaxX = Math.max(iMinX, clamp(maxX - featherPx, 0, canvasWidth));
  const iMaxY = Math.max(iMinY, clamp(maxY - featherPx, 0, canvasHeight));

  const innerOpaqueBounds: MaskRectBounds = {
    minX: round3(iMinX),
    minY: round3(iMinY),
    maxX: round3(iMaxX),
    maxY: round3(iMaxY),
    width: round3(Math.max(0, iMaxX - iMinX)),
    height: round3(Math.max(0, iMaxY - iMinY)),
  };

function clipPolygonToCanvasRect(
  pts: readonly MaskPoint[],
  canvasWidth: number,
  canvasHeight: number
): MaskPoint[] {
  const clipEdge = (
    poly: MaskPoint[],
    inside: (p: MaskPoint) => boolean,
    intersect: (a: MaskPoint, b: MaskPoint) => MaskPoint
  ): MaskPoint[] => {
    const out: MaskPoint[] = [];
    for (let i = 0; i < poly.length; i++) {
      const curr = poly[i];
      const prev = poly[(i + poly.length - 1) % poly.length];
      const currIn = inside(curr);
      const prevIn = inside(prev);
      if (currIn) {
        if (!prevIn) out.push(intersect(prev, curr));
        out.push(curr);
      } else if (prevIn) {
        out.push(intersect(prev, curr));
      }
    }
    return out;
  };
  let poly = pts.slice();
  poly = clipEdge(poly, (p) => p.x >= 0, (a, b) => ({
    x: 0,
    y: a.y + ((b.y - a.y) * (0 - a.x)) / (b.x - a.x || 1e-9),
  }));
  poly = clipEdge(poly, (p) => p.x <= canvasWidth, (a, b) => ({
    x: canvasWidth,
    y: a.y + ((b.y - a.y) * (canvasWidth - a.x)) / (b.x - a.x || 1e-9),
  }));
  poly = clipEdge(poly, (p) => p.y >= 0, (a, b) => ({
    x: a.x + ((b.x - a.x) * (0 - a.y)) / (b.y - a.y || 1e-9),
    y: 0,
  }));
  poly = clipEdge(poly, (p) => p.y <= canvasHeight, (a, b) => ({
    x: a.x + ((b.x - a.x) * (canvasHeight - a.y)) / (b.y - a.y || 1e-9),
    y: canvasHeight,
  }));
  return poly;
}

function polygonAreaSimple(pts: readonly MaskPoint[]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

  const canvasArea = canvasWidth * canvasHeight;
  const clippedPts = clipPolygonToCanvasRect(path.points, canvasWidth, canvasHeight);
  const clippedAreaPx = polygonAreaSimple(clippedPts);
  const rawRatio = clamp(clippedAreaPx / canvasArea, 0, 1);
  const coverageRatio = round3(invert ? 1 - rawRatio : rawRatio);
  const isVisible = invert ? true : featheredBounds.width > 0 && featheredBounds.height > 0;

  return {
    shape: path.shape,
    featherPx: round3(featherPx),
    invert,
    isVisible,
    rawBounds,
    featheredBounds,
    innerOpaqueBounds,
    polygonAreaPx: path.areaPx,
    coverageRatio,
  };
}
