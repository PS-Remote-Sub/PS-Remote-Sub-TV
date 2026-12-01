import { plan } from '../core/overlayPlanner';
import type { Line, Measure, OverlayBox } from '../core/overlayPlanner';
import type { Px } from '../core/tvLayout';
import type { TvState } from '../core/tvState';

/** Android TV at 1080p is xhdpi: the Android app's dp values are doubled in screen pixels. */
export const DENSITY = 2;
export const PAD_H = 18 * DENSITY;
export const PAD_V = 8 * DENSITY;
export const GAP = 6 * DENSITY;
export const DIM_ALPHA = 0.6;
export const DEFAULT_SPEAKER_COLOR = '#FFD54F';
export const CALIBRATION_SAMPLE_TEXT = 'ตัวอย่างซับไทย: ปรับให้กรอบสีขาวตรงกับขอบภาพเกม';

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

/** The speaker's colour when it is exactly #RRGGBB, else the default (never puts arbitrary text into CSS). */
export function speakerColor(s: string | null): string {
  return s !== null && HEX_COLOR.test(s) ? s : DEFAULT_SPEAKER_COLOR;
}

function div(className: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  return el;
}

function place<T extends HTMLElement>(el: T, p: Px): T {
  el.style.left = `${p.x}px`;
  el.style.top = `${p.y}px`;
  el.style.width = `${p.w}px`;
  el.style.height = `${p.h}px`;
  return el;
}

/** "Name: text" per line (name in the speaker's colour), one line per row; dimmed rows at DIM_ALPHA. */
function fillText(el: HTMLElement, lines: Line[]): void {
  el.textContent = '';
  lines.forEach((line, i) => {
    if (i > 0) el.appendChild(document.createElement('br'));
    const row = document.createElement('span');
    if (line.dimmed) row.style.opacity = String(DIM_ALPHA);
    const speaker = line.row.speaker;
    if (speaker !== null && speaker.name !== '') {
      const name = document.createElement('span');
      name.style.color = speakerColor(speaker.color);
      name.textContent = `${speaker.name}: `;
      row.appendChild(name);
    }
    row.appendChild(document.createTextNode(line.row.text));
    el.appendChild(row);
  });
}

/**
 * Draws TvState into the full-screen overlay root: the boxes OverlayPlanner places, the calibration frame, and the
 * banner. Port of OverlayRenderer.kt in DOM.
 */
export class Renderer {
  private readonly measurer: HTMLDivElement;

  constructor(private readonly root: HTMLElement) {
    this.measurer = div('caption measure');
    this.measurer.style.padding = `${PAD_V}px ${PAD_H}px`;
    document.body.appendChild(this.measurer);
  }

  /** Replaces everything drawn with state on a screenW x screenH screen, plus banner when not null. */
  render(state: TvState, screenW: number, screenH: number, banner: string | null): void {
    this.root.textContent = '';
    const config = state.config;
    const p = plan(config, state.zones.values(), screenW, screenH, GAP, CALIBRATION_SAMPLE_TEXT, this.measure);
    if (p.calibrationFrame !== null) this.root.appendChild(place(div('frame'), p.calibrationFrame));
    const opacity = Math.min(Math.max(config?.boxOpacity ?? 0, 0), 1);
    for (const box of p.boxes) this.root.appendChild(this.box(box, opacity));
    if (banner !== null) {
      const b = div('banner');
      b.textContent = banner;
      this.root.appendChild(b);
    }
  }

  clear(): void {
    this.root.textContent = '';
  }

  /** Measure with the same markup and CSS the boxes are drawn with. */
  private readonly measure: Measure = (lines, fontPx, maxWidthPx) => {
    const m = this.measurer;
    m.style.fontSize = `${fontPx}px`;
    m.style.maxWidth = `${maxWidthPx}px`;
    fillText(m, lines);
    const r = m.getBoundingClientRect();
    return [Math.min(Math.ceil(r.width), maxWidthPx), Math.ceil(r.height)];
  };

  private box(box: OverlayBox, opacity: number): HTMLElement {
    const el = place(div('box'), box.px);
    el.style.backgroundColor = `rgba(0, 0, 0, ${opacity})`;
    el.style.padding = `0 ${PAD_H}px`;
    const text = div('caption');
    text.style.fontSize = `${box.fontPx}px`;
    fillText(text, box.lines);
    el.appendChild(text);
    return el;
  }
}
