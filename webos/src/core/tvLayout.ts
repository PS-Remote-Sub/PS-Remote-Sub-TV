import type { Rect, TvCalibration } from './tvState';

/** A rectangle in whole pixels. */
export interface Px { x: number; y: number; w: number; h: number }

export const right = (p: Px): number => p.x + p.w;
export const bottom = (p: Px): number => p.y + p.h;

/** Smallest font size fontFit shrinks to; past it the box grows instead. */
export const MIN_FIT_FONT_SIZE = 16;

/** Kotlin `Int / Int`: truncates toward zero. */
export function idiv(a: number, b: number): number {
  return Math.trunc(a / b);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

/** C# `Math.Round(v, MidpointRounding.AwayFromZero)`; `+ 0` turns -0 into 0. */
export function roundAway(v: number): number {
  return (v < 0 ? -Math.floor(-v + 0.5) : Math.floor(v + 0.5)) + 0;
}

/** The game frame on the TV screen: the screen scaled about its centre, then shifted by a fraction of the screen. */
export function frameOnScreen(screenW: number, screenH: number, cal: TvCalibration): Px {
  const w = roundAway(screenW * cal.scale);
  const h = roundAway(screenH * cal.scale);
  const x = roundAway((screenW - w) / 2 + cal.offsetX * screenW);
  const y = roundAway((screenH - h) / 2 + cal.offsetY * screenH);
  return { x, y, w, h };
}

/** `RegionFraction.ToPixels` relative to [frame] (rounded, clipped, at least 1x1), then offset by the frame origin. */
export function toScreen(r: Rect, frame: Px): Px {
  const x = clamp(roundAway(r.x * frame.w), 0, Math.max(frame.w - 1, 0));
  const y = clamp(roundAway(r.y * frame.h), 0, Math.max(frame.h - 1, 0));
  const w = clamp(roundAway(r.width * frame.w), 1, Math.max(frame.w - x, 1));
  const h = clamp(roundAway(r.height * frame.h), 1, Math.max(frame.h - y, 1));
  return { x: x + frame.x, y: y + frame.y, w, h };
}

/**
 * Custom: the caption [box] (screen pixels). Content taller than the box grows it upwards only (bottom fixed),
 * clamped at the frame top; never taller than the frame. The width is always the box's.
 */
export function caption(frame: Px, box: Px, contentH: number): Px {
  const height = Math.min(Math.max(box.h, Math.max(contentH, 1)), frame.h);
  const y = Math.max(bottom(box) - height, frame.y);
  return { x: box.x, y, w: box.w, h: height };
}

/**
 * Fit: a box centred on the game's subtitle ([text]) and never smaller than it. Wider content grows it both ways up
 * to the width of [ocr] (the OCR region); shifted (not shrunk) to stay inside the frame.
 */
export function fit(frame: Px, ocr: Px, text: Px, contentW: number, contentH: number): Px {
  let width = Math.min(Math.max(text.w, contentW), Math.max(ocr.w, text.w));
  const captionHeight = Math.max(text.h, Math.max(contentH, 1));
  let x = text.x + idiv(text.w - width, 2);
  let y = text.y + idiv(text.h - captionHeight, 2);

  width = Math.min(width, frame.w);
  const height = Math.min(captionHeight, frame.h);
  x = clamp(x, frame.x, Math.max(right(frame) - width, frame.x));
  y = clamp(y, frame.y, Math.max(bottom(frame) - height, frame.y));
  return { x, y, w: width, h: height };
}

/**
 * Fit with one box per caption row: each row's box covers the game's line under it ([english]) and grows about that
 * line's centre when its text ([content], width to height) needs more room. Rows closer than [gap] make the gap from
 * the room their text leaves, and only then is the lower row moved down.
 */
export function fitRows(frame: Px, english: Px[], content: Array<[number, number]>, gap: number): Px[] {
  if (english.length !== content.length) throw new Error('One content size per row.');
  const rows: Px[] = [];
  for (let i = 0; i < english.length; i++) {
    const e = english[i];
    const w = Math.min(Math.max(e.w, content[i][0]), frame.w);
    let h = Math.max(e.h, content[i][1]);
    const x = clamp(e.x + idiv(e.w - w, 2), frame.x, Math.max(right(frame) - w, frame.x));
    let y = e.y + idiv(e.h - h, 2);
    if (i > 0) {
      const prev = rows[i - 1];
      const need = bottom(prev) + gap - y;
      if (need > 0) {
        const prevRoom = Math.max(prev.h - content[i - 1][1], 0);
        const room = Math.max(h - content[i][1], 0);
        const fromPrev0 = Math.min(prevRoom, idiv(need, 2));
        const fromThis = Math.min(room, need - fromPrev0);
        const fromPrev = fromPrev0 + Math.min(prevRoom - fromPrev0, need - fromPrev0 - fromThis);
        rows[i - 1] = { ...prev, h: prev.h - fromPrev };
        y += fromThis;
        h -= fromThis;
        y += need - fromPrev - fromThis;
      }
    }
    rows.push({ x, y, w, h });
  }
  return rows;
}

/**
 * The largest size from [preferred] down, in steps of 1, whose content ([heightAt], pixels at a font size) fits
 * [boxH]; never below MIN_FIT_FONT_SIZE (or [preferred] when smaller), which is returned when nothing fits.
 * Sizes are Kotlin Floats, so each step is rounded to 32-bit.
 */
export function fontFit(preferred: number, boxH: number, heightAt: (size: number) => number): number {
  const minSize = Math.min(MIN_FIT_FONT_SIZE, preferred);
  let size = preferred;
  while (size >= minSize) {
    // The measured height includes padding, so a size above boxH never fits: jump in whole steps (bounded work, and
    // `fround(size - 1) === size` would otherwise loop forever at huge sizes).
    if (size > boxH) {
      size = Math.fround(size - Math.ceil(size - boxH));
      continue;
    }
    if (heightAt(size) <= boxH) return size;
    const next = Math.fround(size - 1);
    if (next === size) return minSize; // a step of 1 is lost at this magnitude: stop instead of spinning
    size = next;
  }
  return minSize;
}

/** Font size in pixels: the profile size scaled by the text scale (percent) and the frame height against 1080. */
export function fontPx(profileFontSize: number, textScale: number, frameH: number): number {
  return Math.fround((((profileFontSize * textScale) / 100) * frameH) / 1080);
}
