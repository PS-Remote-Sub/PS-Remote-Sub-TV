import { bottom, caption, fit, fitRows, fontFit, fontPx, frameOnScreen, idiv, roundAway, toScreen } from './tvLayout';
import type { Px } from './tvLayout';
import type { Rect, Row, TvConfig, ZoneView } from './tvState';

/** One caption row to draw; dimmed while its line is provisional (the AI may still replace it). */
export interface Line { row: Row; dimmed: boolean }

/** A rounded black box at px (screen pixels) with lines stacked inside it, drawn at fontPx. */
export interface OverlayBox { px: Px; lines: Line[]; fontPx: number }

/** Everything to draw. calibrationFrame is the game frame to outline while the PC calibrates, else null. */
export interface OverlayPlan { boxes: OverlayBox[]; calibrationFrame: Px | null }

/**
 * The size [width, height] (padding included) of one box holding lines at fontPx, its text wrapped to fit
 * maxWidthPx; the width is the text's natural width, at most maxWidthPx.
 */
export type Measure = (lines: Line[], fontPx: number, maxWidthPx: number) => [number, number];

/** Extra width for fitted boxes so the text never re-wraps on rounding (the PC's `FitSlackPx`). */
export const FIT_SLACK_PX = 2;
/** The strip is at most this share of the frame width. */
export const STRIP_WIDTH_PERCENT = 85;
/** Where the calibration sample box sits, in fractions of the game frame. */
export const CALIBRATION_SAMPLE: Rect = { x: 0.1, y: 0.8, width: 0.8, height: 0.12 };
/** Profile font size the calibration sample is drawn at (before text scale). */
export const CALIBRATION_FONT_SIZE = 30;

/**
 * Plans the overlay for config and the zones' views (in zone order) on a screenW x screenH screen. Nothing is drawn
 * without a config or while it is disabled, except the calibration frame and sample box (sampleText) while
 * calibrating. gapPx separates stacked boxes. Port of OverlayPlanner.kt.
 */
export function plan(
  config: TvConfig | null,
  zones: Iterable<ZoneView>,
  screenW: number,
  screenH: number,
  gapPx: number,
  sampleText: string,
  measure: Measure,
): OverlayPlan {
  if (config === null) return { boxes: [], calibrationFrame: null };
  const frame = frameOnScreen(screenW, screenH, config.calibration);
  const boxes: OverlayBox[] = [];
  if (config.enabled) {
    const visible = Array.from(zones).filter((z) => z.rows.length > 0);
    if (config.mode === 'cover') {
      for (const z of visible) boxes.push(...cover(z, frame, config.textScale, gapPx, measure));
    } else {
      const s = strip(visible, frame, config, measure);
      if (s !== null) boxes.push(s);
    }
  }
  if (!config.calibrating) return { boxes, calibrationFrame: null };
  const sample: Line = { row: { speaker: null, text: sampleText, cover: null }, dimmed: false };
  const font = fontPx(CALIBRATION_FONT_SIZE, config.textScale, frame.h);
  boxes.push({ px: toScreen(CALIBRATION_SAMPLE, frame), lines: [sample], fontPx: font });
  return { boxes, calibrationFrame: frame };
}

/** One zone in cover mode: over the game's lines (fit) or in the user's caption box (custom). */
function cover(view: ZoneView, frame: Px, textScale: number, gapPx: number, measure: Measure): OverlayBox[] {
  const lines = view.rows.map((row): Line => ({ row, dimmed: view.provisional }));
  const font = fontPx(view.fontSize, textScale, frame.h);
  const ocrBox = view.ocrBox;
  const bounds = view.bounds;
  if (view.placement === 'fit' && ocrBox !== null && bounds !== null) {
    // At the profile's font size, measured at the OCR box's width.
    const ocr = toScreen(ocrBox, frame);
    const sizes = lines.map((l) => measure([l], font, ocr.w));
    if (view.rows.every((r) => r.cover !== null)) {
      // Each row its own box over its game line.
      const english = view.rows.map((r) => toScreen(r.cover as Rect, frame));
      const content = sizes.map(([w, h]): [number, number] => [w + FIT_SLACK_PX, h]);
      const placed = fitRows(frame, english, content, gapPx);
      return lines.map((l, i) => ({ px: placed[i], lines: [l], fontPx: font }));
    }
    // One block over the game's subtitle.
    const contentW = Math.max(...sizes.map((s) => s[0])) + FIT_SLACK_PX;
    const r = fit(frame, ocr, toScreen(bounds, frame), contentW, stackHeight(sizes, gapPx));
    return stack(r, lines, sizes, font, gapPx);
  }
  // The caption box: the font shrinks (down to 16) before the box grows upwards.
  const box = toScreen(view.captionBox, frame);
  const chosen = fontFit(font, box.h, (size) => stackHeight(lines.map((l) => measure([l], size, box.w)), gapPx));
  const sizes = lines.map((l) => measure([l], chosen, box.w));
  const r = caption(frame, box, stackHeight(sizes, gapPx));
  return stack(r, lines, sizes, chosen, gapPx);
}

/** Every zone's rows in one box, centred, stripBottom percent of the frame above its bottom. */
function strip(zones: ZoneView[], frame: Px, config: TvConfig, measure: Measure): OverlayBox | null {
  const lines = zones.flatMap((z) => z.rows.map((row): Line => ({ row, dimmed: z.provisional })));
  if (lines.length === 0) return null;
  const font = fontPx(zones[0].fontSize, config.textScale, frame.h);
  const maxW = idiv(frame.w * STRIP_WIDTH_PERCENT, 100);
  const [contentW, contentH] = measure(lines, font, maxW);
  const w = Math.min(contentW, maxW);
  const h = Math.min(contentH, frame.h);
  const bottomY = bottom(frame) - roundAway((frame.h * config.stripBottom) / 100);
  const y = Math.max(bottomY - h, frame.y);
  return { px: { x: frame.x + idiv(frame.w - w, 2), y, w, h }, lines, fontPx: font };
}

function stackHeight(sizes: Array<[number, number]>, gapPx: number): number {
  return sizes.reduce((sum, s) => sum + s[1], 0) + gapPx * (sizes.length - 1);
}

/** Rows stacked in the middle of r (like the PC's centred panel), each centred at its own width. */
function stack(r: Px, lines: Line[], sizes: Array<[number, number]>, font: number, gapPx: number): OverlayBox[] {
  let y = Math.max(r.y + idiv(r.h - stackHeight(sizes, gapPx), 2), r.y);
  return lines.map((l, i) => {
    const w = Math.min(sizes[i][0], r.w);
    const h = sizes[i][1];
    const box: OverlayBox = { px: { x: r.x + idiv(r.w - w, 2), y, w, h }, lines: [l], fontPx: font };
    y += h + gapPx;
    return box;
  });
}
