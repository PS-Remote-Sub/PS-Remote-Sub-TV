import { deepEqual } from './equal';

/** A rectangle in fractions of the game frame (letterbox removed). */
export interface Rect { x: number; y: number; width: number; height: number }

/** How the PC's subtitles are drawn: over the game's own text (cover) or in a strip at the bottom. */
export type Mode = 'cover' | 'strip';

/** Where a zone's caption sits: the user's custom box, or fitted to the detected text. */
export type Placement = 'custom' | 'fit';

/** Calibration of the game frame inside the TV picture. */
export interface TvCalibration { scale: number; offsetX: number; offsetY: number }

/** The PC's `config` event. */
export interface TvConfig {
  enabled: boolean;
  pcName: string;
  mode: Mode;
  textScale: number;
  boxOpacity: number;
  stripBottom: number;
  calibration: TvCalibration;
  calibrating: boolean;
}

/** A speaker tag; color is `#RRGGBB` or null. */
export interface Speaker { name: string; color: string | null }

/** One caption row; cover is the rectangle hiding the game's own text for this row, if any. */
export interface Row { speaker: Speaker | null; text: string; cover: Rect | null }

/** What to draw for one zone. */
export interface ZoneView {
  placement: Placement;
  captionBox: Rect;
  ocrBox: Rect | null;
  bounds: Rect | null;
  fontSize: number;
  provisional: boolean;
  rows: Row[];
}

type J = Record<string, unknown>;

function isObj(v: unknown): v is J {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function obj(v: unknown): J {
  if (!isObj(v)) throw new Error('object expected');
  return v;
}
function str(j: J, k: string): string {
  const v = j[k];
  if (typeof v !== 'string') throw new Error(`${k}: string expected`);
  return v;
}
function num(j: J, k: string): number {
  const v = j[k];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${k}: number expected`);
  return v;
}
function int(j: J, k: string): number {
  return Math.trunc(num(j, k));
}
function bool(j: J, k: string): boolean {
  const v = j[k];
  if (typeof v !== 'boolean') throw new Error(`${k}: boolean expected`);
  return v;
}
function arr(j: J, k: string): unknown[] {
  const v = j[k];
  if (!Array.isArray(v)) throw new Error(`${k}: array expected`);
  return v;
}
function rect(r: J): Rect {
  return { x: num(r, 'x'), y: num(r, 'y'), width: num(r, 'width'), height: num(r, 'height') };
}
function optRect(v: unknown): Rect | null {
  return isObj(v) ? rect(v) : null;
}

/**
 * The latest `config` and per-zone view streamed by the PC on `/tv/events`. Port of TvState.kt.
 */
export class TvState {
  private cfg: TvConfig | null = null;
  private readonly zoneViews = new Map<string, ZoneView>();

  get config(): TvConfig | null {
    return this.cfg;
  }

  get zones(): ReadonlyMap<string, ZoneView> {
    return this.zoneViews;
  }

  /** Forget everything; the feed calls this on every (re)connect and on failure. */
  reset(): void {
    this.cfg = null;
    this.zoneViews.clear();
  }

  /**
   * Applies one event. Returns true only when what is drawn changed (config replaced, zone set/changed/removed).
   * Malformed JSON, unknown events and unknown mode/placement values are ignored and return false.
   */
  apply(event: string, data: string): boolean {
    try {
      if (event === 'config') return this.applyConfig(obj(JSON.parse(data)));
      if (event === 'zone') return this.applyZone(obj(JSON.parse(data)));
      return false;
    } catch {
      return false;
    }
  }

  private applyConfig(j: J): boolean {
    const mode = str(j, 'mode');
    if (mode !== 'cover' && mode !== 'strip') return false;
    const cal = obj(j.calibration);
    const parsed: TvConfig = {
      enabled: bool(j, 'enabled'),
      pcName: str(j, 'pcName'),
      mode,
      textScale: int(j, 'textScale'),
      boxOpacity: num(j, 'boxOpacity'),
      stripBottom: int(j, 'stripBottom'),
      calibration: { scale: num(cal, 'scale'), offsetX: num(cal, 'offsetX'), offsetY: num(cal, 'offsetY') },
      calibrating: bool(j, 'calibrating'),
    };
    if (deepEqual(parsed, this.cfg)) return false;
    this.cfg = parsed;
    return true;
  }

  private applyZone(j: J): boolean {
    const id = str(j, 'zoneId');
    if (j.view === null || j.view === undefined) return this.zoneViews.delete(id);
    const view = parseView(obj(j.view));
    if (view === null) return false;
    if (deepEqual(this.zoneViews.get(id), view)) return false;
    this.zoneViews.set(id, view);
    return true;
  }
}

function parseView(v: J): ZoneView | null {
  const placement = str(v, 'placement');
  if (placement !== 'custom' && placement !== 'fit') return null;
  const rows = arr(v, 'rows').map((r): Row => {
    const ro = obj(r);
    return { speaker: parseSpeaker(ro.speaker), text: str(ro, 'text'), cover: optRect(ro.cover) };
  });
  return {
    placement,
    captionBox: rect(obj(v.captionBox)),
    ocrBox: optRect(v.ocrBox),
    bounds: optRect(v.bounds),
    fontSize: num(v, 'fontSize'),
    provisional: bool(v, 'provisional'),
    rows,
  };
}

function parseSpeaker(s: unknown): Speaker | null {
  if (!isObj(s)) return null;
  return { name: str(s, 'name'), color: s.color === null || s.color === undefined ? null : str(s, 'color') };
}
