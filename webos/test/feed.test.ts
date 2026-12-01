import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PcBeacon } from '../src/core/beacon';
import { Feed, PREF_LAST_PC } from '../src/app/feed';
import type { FeedStatus, SseCallbacks, SseHandle } from '../src/app/feed';

class FakeSse implements SseHandle {
  started = false;
  stopped = false;
  constructor(public url: string, public cb: SseCallbacks) {}
  start() { this.started = true; }
  stop() { this.stopped = true; }
}

const pc = (id: string, host = `10.0.0.${id}`, port = 5000, name = `PC-${id}`): PcBeacon => ({ id, name, host, port });
const CONFIG = JSON.stringify({
  enabled: true, pcName: 'PC-1', mode: 'cover', textScale: 100, boxOpacity: 0.75, stripBottom: 8,
  calibration: { scale: 1, offsetX: 0, offsetY: 0 }, calibrating: false,
});

function setup(lastPc: string | null = null, requestRender: () => void = () => {}) {
  const clients: FakeSse[] = [];
  const store = new Map<string, string>();
  if (lastPc !== null) store.set(PREF_LAST_PC, lastPc);
  let renders = 0;
  const statuses: FeedStatus[] = [];
  const logs: string[] = [];
  const feed = new Feed({
    now: () => Date.now(),
    sse: (url, cb) => { const c = new FakeSse(url, cb); clients.push(c); return c; },
    store: { get: (k) => store.get(k) ?? null, set: (k, v) => { store.set(k, v); } },
    requestRender: () => { renders++; requestRender(); },
    onStatus: (s) => statuses.push(s),
    log: (m) => logs.push(m),
  });
  feed.start();
  return { feed, clients, store, renders: () => renders, statuses, logs };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('Feed', () => {
  it('connects to the first PC heard and remembers it', () => {
    const { feed, clients, store } = setup();
    feed.onBeacon(pc('1'));
    expect(clients).toHaveLength(1);
    expect(clients[0].url).toBe('http://10.0.0.1:5000/tv/events');
    expect(clients[0].started).toBe(true);
    expect(store.get(PREF_LAST_PC)).toBe('1');
    expect(feed.status()).toEqual({ pc: pc('1'), sse: 'connecting' });
  });

  it('stays on the connected PC when another PC appears', () => {
    const { feed, clients, store } = setup('2');
    feed.onBeacon(pc('1'));
    feed.onBeacon(pc('2'));
    expect(clients).toHaveLength(1);
    expect(clients[0].stopped).toBe(false);
    expect(store.get(PREF_LAST_PC)).toBe('1');
  });

  it('drops the PC after more than 10 s without a beacon', () => {
    const { feed, clients } = setup();
    feed.onBeacon(pc('1'));
    vi.advanceTimersByTime(10_000);
    expect(clients[0].stopped).toBe(false);
    vi.advanceTimersByTime(1_000);
    expect(clients[0].stopped).toBe(true);
    expect(feed.status()).toEqual({ pc: null, sse: 'idle' });
  });

  it('reconnects when the same PC moves to another address', () => {
    const { feed, clients } = setup();
    feed.onBeacon(pc('1', '10.0.0.1'));
    feed.onBeacon(pc('1', '10.0.0.9'));
    expect(clients).toHaveLength(2);
    expect(clients[0].stopped).toBe(true);
    expect(clients[1].url).toBe('http://10.0.0.9:5000/tv/events');
  });

  it('keeps the stream when only the name changes', () => {
    const { feed, clients } = setup();
    feed.onBeacon(pc('1'));
    feed.onBeacon(pc('1', '10.0.0.1', 5000, 'NEW'));
    expect(clients).toHaveLength(1);
    expect(feed.status().pc?.name).toBe('NEW');
  });

  it('on open: resets the state and shows the banner for 5 s', () => {
    const { feed, clients } = setup();
    feed.onBeacon(pc('1'));
    clients[0].cb.onEvent('config', CONFIG);
    clients[0].cb.onOpen();
    expect(feed.state.config).toBeNull();
    expect(feed.banner).toBe('เชื่อมต่อกับ PC-1 แล้ว');
    expect(feed.status().sse).toBe('open');
    vi.advanceTimersByTime(4_999);
    expect(feed.banner).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(feed.banner).toBeNull();
  });

  it('renders only when an event changes what is drawn', () => {
    const { feed, clients, renders } = setup();
    feed.onBeacon(pc('1'));
    clients[0].cb.onOpen();
    const before = renders();
    clients[0].cb.onEvent('config', CONFIG);
    expect(renders()).toBe(before + 1);
    clients[0].cb.onEvent('config', CONFIG);
    clients[0].cb.onEvent('ping', '{}');
    expect(renders()).toBe(before + 1);
    expect(feed.state.config?.pcName).toBe('PC-1');
  });

  it('on failure: clears the state and the banner, and stays failed until it reopens', () => {
    const { feed, clients } = setup();
    feed.onBeacon(pc('1'));
    clients[0].cb.onOpen();
    clients[0].cb.onEvent('config', CONFIG);
    clients[0].cb.onFailure('closed');
    expect(feed.state.config).toBeNull();
    expect(feed.banner).toBeNull();
    expect(feed.status().sse).toBe('failed');
    clients[0].cb.onConnecting();
    expect(feed.status().sse).toBe('failed');
    clients[0].cb.onOpen();
    expect(feed.status().sse).toBe('open');
  });

  it('ignores callbacks from a replaced client', () => {
    const { feed, clients } = setup();
    feed.onBeacon(pc('1', '10.0.0.1'));
    const old = clients[0];
    feed.onBeacon(pc('1', '10.0.0.9'));
    old.cb.onEvent('config', CONFIG);
    old.cb.onOpen();
    expect(feed.state.config).toBeNull();
    expect(feed.banner).toBeNull();
    expect(feed.status().sse).toBe('connecting');
  });

  it('a throwing render hook never breaks the feed', () => {
    const { feed, clients, logs } = setup(null, () => { throw new Error('boom'); });
    expect(() => feed.onBeacon(pc('1'))).not.toThrow();
    expect(() => clients[0].cb.onOpen()).not.toThrow();
    expect(feed.status().sse).toBe('open');
    expect(logs.some((l) => l.includes('boom'))).toBe(true);
  });

  it('reports status changes', () => {
    const { feed, clients, statuses } = setup();
    feed.onBeacon(pc('1'));
    clients[0].cb.onOpen();
    expect(statuses[statuses.length - 1]).toEqual({ pc: pc('1'), sse: 'open' });
  });

  it('stop() disconnects and ignores later beacons', () => {
    const { feed, clients } = setup();
    feed.onBeacon(pc('1'));
    feed.stop();
    expect(clients[0].stopped).toBe(true);
    feed.onBeacon(pc('2'));
    vi.advanceTimersByTime(5_000);
    expect(clients).toHaveLength(1);
  });
});
