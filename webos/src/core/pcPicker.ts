import type { PcBeacon } from './beacon';

interface Entry {
  beacon: PcBeacon;
  lastHeardMs: number;
}

/**
 * Chooses which heard PC to connect to: the last-used one while it is still being heard, otherwise the PC heard
 * earliest that is still fresh. A PC not heard for [staleMs] is gone. Port of PcPicker.kt.
 */
export class PcPicker {
  /** Insertion order = first-heard order (Map keeps it when a key is updated). */
  private readonly heardPcs = new Map<string, Entry>();

  constructor(private lastId: string | null, private readonly staleMs = 10_000) {}

  /** Records or refreshes a PC, keeping its latest host/port. */
  heard(b: PcBeacon, nowMs: number): void {
    const e = this.heardPcs.get(b.id);
    if (e === undefined) this.heardPcs.set(b.id, { beacon: b, lastHeardMs: nowMs });
    else {
      e.beacon = b;
      e.lastHeardMs = nowMs;
    }
  }

  /** Marks [id] as the PC in use, so it is preferred next time. */
  use(id: string): void {
    this.lastId = id;
  }

  /** The PC to connect to now, or null when none is fresh. */
  choice(nowMs: number): PcBeacon | null {
    const fresh = Array.from(this.heardPcs.values()).filter((e) => nowMs - e.lastHeardMs <= this.staleMs);
    const chosen = fresh.find((e) => e.beacon.id === this.lastId) ?? fresh[0];
    return chosen ? chosen.beacon : null;
  }

  /** Every PC heard so far (first-heard order) with how long ago it was last heard. */
  heardList(nowMs: number): Array<[PcBeacon, number]> {
    return Array.from(this.heardPcs.values()).map((e): [PcBeacon, number] => [e.beacon, nowMs - e.lastHeardMs]);
  }
}
