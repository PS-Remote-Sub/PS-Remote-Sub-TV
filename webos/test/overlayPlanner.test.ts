import { describe, expect, it } from 'vitest';
import * as P from '../src/core/overlayPlanner';
import type { Measure } from '../src/core/overlayPlanner';
import * as L from '../src/core/tvLayout';
import type { Px } from '../src/core/tvLayout';
import type { Placement, Rect, Row, TvConfig, ZoneView } from '../src/core/tvState';

const GAP = 6;
const px = (x: number, y: number, w: number, h: number): Px => ({ x, y, w, h });
const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const FRAME = px(0, 0, 1920, 1080);

function config(o: Partial<TvConfig> = {}): TvConfig {
  return {
    enabled: true, pcName: 'PC', mode: 'cover', textScale: 100, boxOpacity: 0.75, stripBottom: 8,
    calibration: { scale: 1, offsetX: 0, offsetY: 0 }, calibrating: false, ...o,
  };
}
const row = (text: string, cover: Rect | null = null): Row => ({ speaker: null, text, cover });
function view(placement: Placement, rows: Row[], o: Partial<ZoneView> = {}): ZoneView {
  return {
    placement, captionBox: rect(0.3, 0.85, 0.4, 0.08), ocrBox: rect(0.1, 0.7, 0.8, 0.25),
    bounds: rect(0.3, 0.8, 0.4, 0.1), fontSize: 30, provisional: false, rows, ...o,
  };
}

/** Every row is 10 px per character wide (capped at the width) and 40 px tall; calls are recorded. */
function fakeMeasure(lineH = 40) {
  const calls: Array<[string[], number, number]> = [];
  const measure: Measure = (lines, font, maxW) => {
    calls.push([lines.map((l) => l.row.text), font, maxW]);
    return [Math.min(Math.max(...lines.map((l) => l.row.text.length)) * 10, maxW), lines.length * lineH];
  };
  return { calls, measure };
}

const planFor = (c: TvConfig | null, zones: ZoneView[], m = fakeMeasure(), w = 1920, h = 1080) =>
  P.plan(c, zones, w, h, GAP, 'sample', m.measure);

describe('nothing to draw', () => {
  it('no config draws nothing', () => {
    const p = planFor(null, [view('custom', [row('a')])]);
    expect(p.boxes).toEqual([]);
    expect(p.calibrationFrame).toBeNull();
  });
  it('disabled draws nothing', () => {
    const p = planFor(config({ enabled: false }), [view('custom', [row('a')])]);
    expect(p.boxes).toEqual([]);
    expect(p.calibrationFrame).toBeNull();
  });
  it('enabled config draws the zone', () => {
    const p = planFor(config(), [view('custom', [row('a')])]);
    expect(p.boxes).toHaveLength(1);
    expect(p.calibrationFrame).toBeNull();
  });
  it('zone without rows draws nothing', () => expect(planFor(config(), [view('custom', [])]).boxes).toEqual([]));
});

describe('calibration', () => {
  it('while disabled draws the frame and the sample only', () => {
    const cal = { scale: 0.9, offsetX: 0.02, offsetY: -0.01 };
    const p = planFor(config({ enabled: false, calibrating: true, calibration: cal }), [view('custom', [row('a')])]);
    const frame = L.frameOnScreen(1920, 1080, cal);
    expect(p.calibrationFrame).toEqual(frame);
    expect(p.boxes).toHaveLength(1);
    expect(p.boxes[0].px).toEqual(L.toScreen(P.CALIBRATION_SAMPLE, frame));
    expect(p.boxes[0].lines.map((l) => l.row.text)).toEqual(['sample']);
  });
  it('while enabled draws the subtitles too', () => {
    const p = planFor(config({ calibrating: true }), [view('custom', [row('a')])]);
    expect(p.boxes).toHaveLength(2);
    expect(p.calibrationFrame).toEqual(FRAME);
  });
});

describe('cover: fit', () => {
  it('every row known: one box per row over its game line', () => {
    const covers = [rect(0.3, 0.8, 0.4, 0.04), rect(0.3, 0.85, 0.4, 0.04)];
    const m = fakeMeasure();
    const p = planFor(config(), [view('fit', [row('first', covers[0]), row('second', covers[1])])], m);
    const ocr = L.toScreen(rect(0.1, 0.7, 0.8, 0.25), FRAME);
    expect(m.calls[0][0]).toEqual(['first']);
    expect(m.calls[0][1]).toBeCloseTo(30, 3);
    expect(m.calls[0][2]).toBe(ocr.w);
    const expected = L.fitRows(FRAME, covers.map((c) => L.toScreen(c, FRAME)),
      [[50 + P.FIT_SLACK_PX, 40], [60 + P.FIT_SLACK_PX, 40]], GAP);
    expect(p.boxes.map((b) => b.px)).toEqual(expected);
    expect(p.boxes.map((b) => b.lines[0].row.text)).toEqual(['first', 'second']);
  });

  it('a row without its line: rows stacked inside the fit box', () => {
    const m = fakeMeasure();
    const zone = view('fit', [row('first', rect(0.3, 0.8, 0.4, 0.04)), row('second!!')]);
    const p = planFor(config(), [zone], m);
    const ocr = L.toScreen(zone.ocrBox!, FRAME);
    const text = L.toScreen(zone.bounds!, FRAME);
    const box = L.fit(FRAME, ocr, text, 80 + P.FIT_SLACK_PX, 40 + GAP + 40);
    expect(m.calls.every((c) => c[2] === ocr.w)).toBe(true);
    // Stack (86 px tall) centred in the fit box; each row centred horizontally at its own width.
    const top = box.y + L.idiv(box.h - 86, 2);
    expect(p.boxes.map((b) => b.px)).toEqual([
      px(box.x + L.idiv(box.w - 50, 2), top, 50, 40),
      px(box.x + L.idiv(box.w - 80, 2), top + 40 + GAP, 80, 40),
    ]);
  });

  it('fit without bounds uses the caption box', () => {
    const zone = view('fit', [row('hello', rect(0.3, 0.8, 0.4, 0.04))], { bounds: null });
    const p = planFor(config(), [zone]);
    const box = L.toScreen(zone.captionBox, FRAME);
    expect(p.boxes[0].px.y).toBe(box.y + L.idiv(box.h - 40, 2));
  });
});

describe('cover: custom', () => {
  it('content fits: keeps the font and the caption box', () => {
    const m = fakeMeasure();
    const zone = view('custom', [row('hello')]);
    const p = planFor(config(), [zone], m);
    const box = L.toScreen(zone.captionBox, FRAME); // (576,918,768,86)
    expect(p.boxes[0].fontPx).toBeCloseTo(30, 3);
    expect(m.calls.every((c) => c[2] === box.w)).toBe(true);
    const r = L.caption(FRAME, box, 40);
    expect(p.boxes[0].px).toEqual(px(r.x + L.idiv(r.w - 50, 2), r.y + L.idiv(r.h - 40, 2), 50, 40));
  });

  it('too tall: shrinks the font down to 16, then grows up', () => {
    // Height = 4 px per font pixel: at 30 px the row is 120 px, the box is 86 px; nothing fits above 21.
    const measure: Measure = (lines, font, maxW) => [L.idiv(maxW, 2), lines.length * Math.trunc(font * 4)];
    const one = P.plan(config(), [view('custom', [row('hello')])], 1920, 1080, GAP, 's', measure);
    expect(one.boxes[0].fontPx).toBeCloseTo(21, 3);

    // Two rows: 2*64 + 6 at 16 px never fits 86 → 16 px and the box grows upwards (bottom fixed at 1004).
    const two = P.plan(config(), [view('custom', [row('a'), row('b')])], 1920, 1080, GAP, 's', measure);
    expect(two.boxes[0].fontPx).toBeCloseTo(16, 3);
    expect(two.boxes[0].px.y).toBe(1004 - 134);
    expect(L.bottom(two.boxes[1].px)).toBe(1004);
  });
});

describe('cover: shared', () => {
  it('text scale and frame height scale the font', () => {
    const m = fakeMeasure();
    planFor(config({ textScale: 150 }), [view('fit', [row('a', rect(0.3, 0.8, 0.4, 0.04))])], m, 1280, 720);
    expect(m.calls[0][1]).toBeCloseTo(30, 3); // 30 * 1.5 * 720 / 1080
  });
  it('provisional dims the lines', () => {
    const p = planFor(config(), [view('custom', [row('a')], { provisional: true })]);
    expect(p.boxes[0].lines[0].dimmed).toBe(true);
  });
  it('calibration moves the boxes', () => {
    const zone = view('custom', [row('hello')]);
    const plain = planFor(config(), [zone]).boxes[0].px;
    const moved = planFor(config({ calibration: { scale: 1, offsetX: 0.05, offsetY: 0 } }), [zone]).boxes[0].px;
    expect(moved).toEqual({ ...plain, x: plain.x + 96 });
  });
});

describe('strip', () => {
  it('puts every zone row in one centred box', () => {
    const m = fakeMeasure();
    const zones = [
      view('fit', [row('one', rect(0.3, 0.8, 0.4, 0.04)), row('two')]),
      view('custom', [row('three!')], { provisional: true }),
    ];
    const p = planFor(config({ mode: 'strip', stripBottom: 10 }), zones, m);
    expect(p.boxes).toHaveLength(1);
    const box = p.boxes[0];
    expect(box.lines.map((l) => l.row.text)).toEqual(['one', 'two', 'three!']);
    expect(box.lines.map((l) => l.dimmed)).toEqual([false, false, true]);
    expect(m.calls).toHaveLength(1);
    expect(m.calls[0][2]).toBe(L.idiv(1920 * 85, 100));
    // 60 x 120, centred, bottom 10 % (108 px) above the frame's bottom.
    expect(box.px).toEqual(px(L.idiv(1920 - 60, 2), 1080 - 108 - 120, 60, 120));
    expect(p.calibrationFrame).toBeNull();
  });
  it('tall content is clamped at the frame top', () => {
    const rows = Array.from({ length: 20 }, () => row('x'));
    const p = planFor(config({ mode: 'strip', stripBottom: 60 }), [view('custom', rows)]);
    expect(p.boxes[0].px.y).toBe(0);
  });
  it('no rows, no box', () => expect(planFor(config({ mode: 'strip' }), [view('custom', [])]).boxes).toEqual([]));
});
