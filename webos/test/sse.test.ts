import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SseCallbacks } from '../src/app/feed';
import { SseClient } from '../src/app/sse';

/** Waits until every queued promise job has run (setImmediate is not faked). */
const flush = () => new Promise<void>((r) => setImmediate(r));

function recorder() {
  const log: string[] = [];
  const cb: SseCallbacks = {
    onConnecting: () => log.push('connecting'),
    onOpen: () => log.push('open'),
    onEvent: (n, d) => log.push(`event ${n} ${d}`),
    onFailure: (r) => log.push(`failure ${r}`),
  };
  return { log, cb };
}

/** A fake server: each fetch gets a stream the test can push to, end, or that errors on abort. */
function fakeServer(status = 200) {
  const calls: Array<{ url: string; init: RequestInit; push(t: string): void; end(): void }> = [];
  const enc = new TextEncoder();
  const fetchFn = (url: string, init: RequestInit): Promise<Response> => {
    let ctrl!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (c) => { ctrl = c; } });
    init.signal?.addEventListener('abort', () => {
      try { ctrl.error(new DOMException('aborted', 'AbortError')); } catch { /* already closed */ }
    });
    calls.push({ url, init, push: (t) => ctrl.enqueue(enc.encode(t)), end: () => ctrl.close() });
    return Promise.resolve(new Response(body, { status }));
  };
  return { calls, fetchFn };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('SseClient', () => {
  it('opens, dispatches events, reports closed and reconnects after 3 s', async () => {
    const { log, cb } = recorder();
    const server = fakeServer();
    const c = new SseClient('http://pc:5000/tv/events', cb, server.fetchFn);
    c.start();
    await flush();
    expect(log).toEqual(['connecting', 'open']);
    expect(server.calls[0].url).toBe('http://pc:5000/tv/events');
    expect(server.calls[0].init.headers).toEqual({ Accept: 'text/event-stream' });

    server.calls[0].push('event: config\ndata: {"a":1}\n\n');
    await flush();
    expect(log[2]).toBe('event config {"a":1}');

    server.calls[0].end();
    await flush();
    expect(log[3]).toBe('failure closed');

    await vi.advanceTimersByTimeAsync(2_999);
    expect(server.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(server.calls).toHaveLength(2);
    expect(log.slice(4)).toEqual(['connecting', 'open']);
    c.stop();
  });

  it('a non-200 answer is a failure', async () => {
    const { log, cb } = recorder();
    const c = new SseClient('http://pc/tv/events', cb, fakeServer(503).fetchFn);
    c.start();
    await flush();
    expect(log).toEqual(['connecting', 'failure HTTP 503']);
    c.stop();
  });

  it('40 s without any bytes is a timeout; a ping keeps the stream alive', async () => {
    const { log, cb } = recorder();
    const server = fakeServer();
    const c = new SseClient('http://pc/tv/events', cb, server.fetchFn);
    c.start();
    await flush();
    await vi.advanceTimersByTimeAsync(30_000);
    server.calls[0].push(': ping\n\n');
    await flush();
    await vi.advanceTimersByTimeAsync(39_999);
    await flush();
    expect(log).toEqual(['connecting', 'open']);
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(log).toEqual(['connecting', 'open', 'failure timeout']);
    c.stop();
  });

  it('gives up connecting after 5 s', async () => {
    const { log, cb } = recorder();
    const hanging = (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    const c = new SseClient('http://pc/tv/events', cb, hanging);
    c.start();
    await vi.advanceTimersByTimeAsync(5_000);
    await flush();
    expect(log).toEqual(['connecting', 'failure connect timeout']);
    c.stop();
  });

  it('stop() ends the stream without reporting and never reconnects', async () => {
    const { log, cb } = recorder();
    const server = fakeServer();
    const c = new SseClient('http://pc/tv/events', cb, server.fetchFn);
    c.start();
    await flush();
    c.stop();
    await flush();
    await vi.advanceTimersByTimeAsync(60_000);
    await flush();
    expect(log).toEqual(['connecting', 'open']);
    expect(server.calls).toHaveLength(1);
  });

  it('start() after stop() starts a fresh run', async () => {
    const { log, cb } = recorder();
    const server = fakeServer();
    const c = new SseClient('http://pc/tv/events', cb, server.fetchFn);
    c.start();
    await flush();
    c.stop();
    c.start();
    await flush();
    expect(server.calls).toHaveLength(2);
    expect(log).toEqual(['connecting', 'open', 'connecting', 'open']);
    c.stop();
  });
});
