import type { SseCallbacks, SseHandle } from './feed';
import { SseParser } from './sseParser';

export const CONNECT_TIMEOUT_MS = 5_000;
/** The PC pings every 15 s; Android's read timeout is 40 s. */
export const IDLE_TIMEOUT_MS = 40_000;
export const RETRY_MS = 3_000;

export type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Follows a Server-Sent Events stream and reconnects 3 s after any failure. Port of SseClient.kt on fetch, so SSE
 * comments (the PC's `: ping`) reset the idle timeout. Nothing is reported after stop().
 */
export class SseClient implements SseHandle {
  private running = false;
  /** Bumped by every start() and stop(), so a loop from an older run never reports. */
  private run = 0;
  private abort: AbortController | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly url: string,
    private readonly cb: SseCallbacks,
    private readonly fetchFn: FetchFn = (u, i) => fetch(u, i),
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    const run = ++this.run;
    void this.loop(run);
  }

  stop(): void {
    this.running = false;
    this.run++;
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const ac = this.abort;
    this.abort = null;
    ac?.abort();
  }

  private live(run: number): boolean {
    return this.running && run === this.run;
  }

  private async loop(run: number): Promise<void> {
    if (!this.live(run)) return;
    this.cb.onConnecting();
    let reason: string;
    try {
      await this.readOnce(run);
      reason = 'closed';
    } catch (e) {
      reason = e instanceof Error ? e.message || e.name : String(e);
    }
    if (!this.live(run)) return;
    this.cb.onFailure(reason);
    if (!this.live(run)) return; // onFailure may have stopped us
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.loop(run);
    }, RETRY_MS);
  }

  private async readOnce(run: number): Promise<void> {
    const ac = new AbortController();
    this.abort = ac;
    let why = '';
    const kill = (reason: string) => {
      why = reason;
      ac.abort();
    };
    let timer = setTimeout(() => kill('connect timeout'), CONNECT_TIMEOUT_MS);
    try {
      const res = await this.fetchFn(this.url, {
        headers: { Accept: 'text/event-stream' },
        cache: 'no-store',
        signal: ac.signal,
      });
      if (res.status !== 200 || res.body === null) throw new Error(`HTTP ${res.status}`);
      if (!this.live(run)) return;
      this.cb.onOpen();
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      const parser = new SseParser((name, data) => {
        if (this.live(run)) this.cb.onEvent(name, data);
      });
      clearTimeout(timer);
      timer = setTimeout(() => kill('timeout'), IDLE_TIMEOUT_MS);
      for (;;) {
        const { done, value } = await reader.read();
        if (done || !this.live(run)) return;
        clearTimeout(timer);
        timer = setTimeout(() => kill('timeout'), IDLE_TIMEOUT_MS);
        parser.push(decoder.decode(value, { stream: true }));
      }
    } catch (e) {
      if (why !== '') throw new Error(why);
      throw e;
    } finally {
      clearTimeout(timer);
      if (this.abort === ac) this.abort = null;
      ac.abort();
    }
  }
}
