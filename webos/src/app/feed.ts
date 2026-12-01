import type { PcBeacon } from '../core/beacon';
import { PcPicker } from '../core/pcPicker';
import { TvState } from '../core/tvState';

export type SseState = 'idle' | 'connecting' | 'open' | 'failed';

/** What an SSE client reports. Port of the SseClient.kt callbacks. */
export interface SseCallbacks {
  onConnecting(): void;
  onOpen(): void;
  onEvent(name: string, data: string): void;
  onFailure(reason: string): void;
}

export interface SseHandle {
  start(): void;
  stop(): void;
}

export type SseFactory = (url: string, callbacks: SseCallbacks) => SseHandle;

export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export interface FeedStatus {
  pc: PcBeacon | null;
  sse: SseState;
}

export interface FeedDeps {
  now(): number;
  sse: SseFactory;
  store: KeyValueStore;
  /** Ask for one render soon; the owner coalesces. */
  requestRender(): void;
  onStatus?(s: FeedStatus): void;
  log?(msg: string): void;
}

export const TICK_MS = 1_000;
export const BANNER_MS = 5_000;
export const PREF_LAST_PC = 'lastPcId';

export const bannerConnected = (name: string): string => `เชื่อมต่อกับ ${name} แล้ว`;

/**
 * Beacon → picker → /tv/events → render: the feed part of OverlayA11yService.kt. Single-threaded; callbacks from a
 * replaced or stopped SSE client are ignored, and no handler ever throws.
 */
export class Feed {
  readonly state = new TvState();
  private bannerText: string | null = null;
  private picker: PcPicker | null = null;
  private client: SseHandle | null = null;
  private connectedPc: PcBeacon | null = null;
  private sseState: SseState = 'idle';
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private bannerTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly deps: FeedDeps) {}

  /** The status line drawn at the top, or null. */
  get banner(): string | null {
    return this.bannerText;
  }

  start(): void {
    if (this.picker !== null) return;
    this.picker = new PcPicker(this.deps.store.get(PREF_LAST_PC));
    // Re-checks every second which PC to follow, so one that stops beaconing is dropped.
    this.tickTimer = setInterval(() => this.guarded('tick', () => this.updateConnection()), TICK_MS);
  }

  stop(): void {
    if (this.tickTimer !== null) clearInterval(this.tickTimer);
    this.tickTimer = null;
    this.disconnect();
    this.picker = null;
  }

  onBeacon(b: PcBeacon): void {
    this.guarded('beacon', () => {
      if (this.picker === null) return;
      this.picker.heard(b, this.deps.now());
      this.updateConnection();
    });
  }

  status(): FeedStatus {
    return { pc: this.connectedPc, sse: this.sseState };
  }

  /**
   * Follows the picker's choice: when it is another PC (or the same PC at another address), drops the old stream and
   * connects to the new one; with no PC heard for a while, disconnects.
   */
  private updateConnection(): void {
    if (this.picker === null) return;
    const pick = this.picker.choice(this.deps.now());
    const cur = this.connectedPc;
    if (pick?.id === cur?.id && pick?.host === cur?.host && pick?.port === cur?.port) {
      if (pick !== null && cur !== null && pick.name !== cur.name) {
        this.connectedPc = pick;
        this.emitStatus();
      }
      return;
    }
    if (cur !== null) this.log(`PC dropped: ${cur.host}:${cur.port}`);
    this.disconnect();
    if (pick !== null) this.connect(pick);
  }

  private connect(pc: PcBeacon): void {
    this.picker?.use(pc.id);
    this.deps.store.set(PREF_LAST_PC, pc.id);
    this.connectedPc = pc;
    this.sseState = 'connecting';
    this.log(`connecting to ${pc.host}:${pc.port}`);
    const c: SseHandle = this.deps.sse(`http://${pc.host}:${pc.port}/tv/events`, {
      onConnecting: () => {
        if (c === this.client && this.sseState !== 'failed') {
          this.sseState = 'connecting';
          this.emitStatus();
        }
      },
      onOpen: () => {
        if (c === this.client) this.guarded('open', () => this.onOpen(pc));
      },
      onEvent: (name, data) => {
        if (c === this.client) this.guarded(`event ${name}`, () => this.onEvent(name, data));
      },
      onFailure: (reason) => {
        if (c === this.client) this.guarded('failure', () => this.onFailure(reason));
      },
    });
    this.client = c;
    this.emitStatus();
    c.start();
  }

  private disconnect(): void {
    const old = this.client;
    this.client = null;
    this.connectedPc = null;
    this.sseState = 'idle';
    this.guarded('client stop', () => old?.stop());
    this.state.reset();
    this.hideBannerNow();
    this.emitStatus();
    this.requestRender();
  }

  private onOpen(pc: PcBeacon): void {
    this.sseState = 'open';
    this.log(`stream open to ${pc.host}:${pc.port}`);
    this.state.reset(); // the PC re-sends its config and every zone on connect
    this.showBanner(bannerConnected(pc.name));
    this.emitStatus();
    this.requestRender();
  }

  private onEvent(name: string, data: string): void {
    if (this.state.apply(name, data)) this.requestRender();
  }

  private onFailure(reason: string): void {
    this.sseState = 'failed';
    this.log(`PC stream dropped: ${reason}`);
    // Nothing is drawn while not connected; the client reconnects by itself.
    this.state.reset();
    this.hideBannerNow();
    this.emitStatus();
    this.requestRender();
  }

  private showBanner(text: string): void {
    this.hideBannerNow();
    this.bannerText = text;
    this.bannerTimer = setTimeout(() => {
      this.bannerTimer = null;
      this.bannerText = null;
      this.requestRender();
    }, BANNER_MS);
  }

  private hideBannerNow(): void {
    if (this.bannerTimer !== null) clearTimeout(this.bannerTimer);
    this.bannerTimer = null;
    this.bannerText = null;
  }

  private requestRender(): void {
    this.guarded('render', () => this.deps.requestRender());
  }

  private emitStatus(): void {
    const s = this.status();
    this.guarded('status', () => this.deps.onStatus?.(s));
  }

  private log(msg: string): void {
    this.deps.log?.(msg);
  }

  /** Runs fn, logging instead of throwing: an exception must never kill the feed. */
  private guarded(what: string, fn: () => void): void {
    try {
      fn();
    } catch (e) {
      this.log(`${what} failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
