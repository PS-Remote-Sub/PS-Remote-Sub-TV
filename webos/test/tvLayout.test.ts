import { describe, expect, it } from 'vitest';
import * as L from '../src/core/tvLayout';
import type { Px } from '../src/core/tvLayout';
import type { Rect } from '../src/core/tvState';

const px = (x: number, y: number, w: number, h: number): Px => ({ x, y, w, h });
const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });

const client = px(0, 0, 1920, 1080);
const region = rect(0.1, 0.8, 0.8, 0.15);
// Caption box (576,918,768,86) in the 1920x1080 client.
const captionBox = rect(0.3, 0.85, 0.4, 0.08);
const caption = (frame: Px, box: Rect, contentH: number) => L.caption(frame, L.toScreen(box, frame), contentH);
const fit = (frame: Px, text: Rect, contentW: number, contentH: number) =>
  L.fit(frame, L.toScreen(region, frame), L.toScreen(text, frame), contentW, contentH);

describe('caption', () => {
  it('content fits: is the box', () => expect(caption(client, captionBox, 60)).toEqual(px(576, 918, 768, 86)));
  it('taller content grows up only', () => expect(caption(client, captionBox, 140)).toEqual(px(576, 864, 768, 140)));
  it('growth clamped at the client top', () => {
    const r = caption(px(100, 50, 1920, 1080), rect(0.3, 0.02, 0.4, 0.08), 400);
    expect(r.y).toBe(50);
    expect(r.h).toBe(400);
  });
  it('never taller than the client', () => {
    const r = caption(client, captionBox, 5000);
    expect(r.h).toBe(1080);
    expect(r.y).toBe(0);
  });
  it('offset client adds the origin', () => {
    const r = caption(px(2560, 0, 2880, 1620), captionBox, 50);
    expect(r.x).toBe(2560 + 864);
    expect(r.y).toBe(1377);
  });
  it('non-positive content keeps the box', () => expect(caption(client, captionBox, 0)).toEqual(px(576, 918, 768, 86)));
});

describe('fit', () => {
  // Text bounds (768,918,384,54); region (192,864,1536,162).
  const text = rect(0.4, 0.85, 0.2, 0.05);
  it('short text: box equals the text bounds', () => expect(fit(client, text, 200, 40)).toEqual(px(768, 918, 384, 54)));
  it('long text grows both ways equally', () => expect(fit(client, text, 600, 40)).toEqual(px(660, 918, 600, 54)));
  it('text wider than the region is capped at the region width', () =>
    expect(fit(client, text, 3000, 80)).toEqual(px(192, 905, 1536, 80)));
  it('near the client bottom is shifted inside', () => {
    const r = fit(client, rect(0.4, 0.97, 0.2, 0.05), 200, 80);
    expect(L.bottom(r)).toBe(L.bottom(client));
    expect(r.h).toBe(80);
  });
  it('offset client uses the client origin', () =>
    expect(fit(px(2560, 100, 1920, 1080), text, 200, 40)).toEqual(px(2560 + 768, 100 + 918, 384, 54)));
});

describe('fitRows', () => {
  const fitRows = (english: Px[], thai: Array<[number, number]>) => L.fitRows(client, english, thai, 8);
  it('smaller Thai covers each English line exactly', () => {
    const english = [px(100, 100, 400, 40), px(80, 150, 440, 40)];
    expect(fitRows(english, [[300, 30], [350, 30]])).toEqual(english);
  });
  it('wider Thai grows about the English centre', () =>
    expect(fitRows([px(100, 100, 400, 40)], [[500, 30]])).toEqual([px(50, 100, 500, 40)]));
  it('taller Thai grows about the English middle', () =>
    expect(fitRows([px(100, 100, 400, 40)], [[300, 60]])).toEqual([px(100, 90, 400, 60)]));
  it('touching lines keep the gap from their margins', () =>
    expect(fitRows([px(100, 100, 400, 50), px(100, 150, 400, 50)], [[300, 30], [300, 30]]))
      .toEqual([px(100, 100, 400, 46), px(100, 154, 400, 46)]));
  it('tall Thai above pushes the next row down', () =>
    expect(fitRows([px(100, 100, 400, 40), px(100, 150, 400, 40)], [[300, 80], [300, 30]]))
      .toEqual([px(100, 80, 400, 80), px(100, 168, 400, 30)]));
  it('kept inside the client', () =>
    expect(fitRows([px(10, 100, 100, 40)], [[600, 30]])).toEqual([px(0, 100, 600, 40)]));
  it('throws when sizes do not match rows', () => expect(() => fitRows([px(0, 0, 1, 1)], [])).toThrow());
});

describe('fontFit', () => {
  // Three lines of text: content height is three times the font size.
  const threeLines = (s: number) => Math.trunc(s * 3);
  it('fits at preferred: returns preferred', () => expect(L.fontFit(28, 100, threeLines)).toBe(28));
  it('too tall: steps down by one', () => expect(L.fontFit(28, 75, threeLines)).toBe(25));
  it('never below 16', () => expect(L.fontFit(28, 10, threeLines)).toBe(16));
  it('preferred below 16 is the minimum', () => expect(L.fontFit(12, 10, threeLines)).toBe(12));
  it('fractional preferred is tried first', () => expect(L.fontFit(28.5, 84, threeLines)).toBe(27.5));
  it('minimum is 16', () => expect(L.MIN_FIT_FONT_SIZE).toBe(16));
  it.each([3e8, 1e6])('huge preferred %d returns promptly', (preferred) => {
    let calls = 0;
    const counted = (s: number) => {
      calls += 1;
      return threeLines(s);
    };
    expect(L.fontFit(preferred, 100, counted)).toBe(33);
    expect(calls).toBeLessThan(100);
  });
  it.each([-3e8, -Infinity, Infinity])('degenerate preferred %d returns promptly with the minimum', (preferred) => {
    let calls = 0;
    const never = () => {
      calls += 1;
      return 1e9;
    };
    expect(L.fontFit(preferred, 100, never)).toBe(Math.min(L.MIN_FIT_FONT_SIZE, preferred));
    expect(calls).toBeLessThan(5);
  });
  it('huge preferred with nothing fitting returns the minimum', () => {
    expect(L.fontFit(3e8, 10, threeLines)).toBe(16);
  });
});

describe('rounding and frame', () => {
  it('roundAway sends halves away from zero', () => {
    expect(L.roundAway(2.5)).toBe(3);
    expect(L.roundAway(-2.5)).toBe(-3);
    expect(L.roundAway(-2.4)).toBe(-2);
    expect(L.roundAway(0.4)).toBe(0);
    expect(Object.is(L.roundAway(-0.4), 0)).toBe(true); // never -0
  });
  it('idiv truncates toward zero like Kotlin Int division', () => {
    expect(L.idiv(7, 2)).toBe(3);
    expect(L.idiv(-7, 2)).toBe(-3);
  });
  it('toScreen clips and guarantees one pixel', () =>
    expect(L.toScreen(rect(2, 2, 0, 0), px(10, 20, 100, 50))).toEqual(px(10 + 99, 20 + 49, 1, 1)));
  it('frameOnScreen identity', () =>
    expect(L.frameOnScreen(1920, 1080, { scale: 1, offsetX: 0, offsetY: 0 })).toEqual(px(0, 0, 1920, 1080)));
  it('frameOnScreen scale 110 % is centred', () =>
    expect(L.frameOnScreen(1920, 1080, { scale: 1.1, offsetX: 0, offsetY: 0 })).toEqual(px(-96, -54, 2112, 1188)));
  it('frameOnScreen offset', () =>
    expect(L.frameOnScreen(1920, 1080, { scale: 1, offsetX: 0.05, offsetY: -0.05 })).toEqual(px(96, -54, 1920, 1080)));
  it('fontPx at 1080 is the profile size', () => expect(L.fontPx(30, 100, 1080)).toBe(30));
  it('fontPx scales with text scale and frame height', () => {
    expect(L.fontPx(30, 150, 1080)).toBeCloseTo(45, 3);
    expect(L.fontPx(30, 100, 1440)).toBeCloseTo(40, 3);
    expect(L.fontPx(27.5, 100, 1080)).toBe(27.5);
  });
});
