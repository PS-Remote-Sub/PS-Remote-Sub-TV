import { describe, expect, it, vi } from 'vitest';
import type { PcBeacon } from '../src/core/beacon';
import { BeaconHub } from '../src/service/hub';
import type { ServiceMessage } from '../src/service/hub';

function fakeSource() {
  const made: Array<{ onBeacon: (b: PcBeacon) => void; onError: (r: string) => void; started: boolean; stopped: boolean }> = [];
  const factory = (onBeacon: (b: PcBeacon) => void, onError: (r: string) => void) => {
    const s = { onBeacon, onError, started: false, stopped: false };
    made.push(s);
    return { start: () => { s.started = true; }, stop: () => { s.stopped = true; } };
  };
  return { made, factory };
}

const msg = (token: string, isSubscription = true): ServiceMessage & { respond: ReturnType<typeof vi.fn> } =>
  ({ isSubscription, uniqueToken: token, respond: vi.fn() });

const B: PcBeacon = { id: 'pc-1', name: 'DESK', host: '10.0.0.5', port: 5000 };

describe('BeaconHub', () => {
  it('rejects a call without subscribe', () => {
    const { made, factory } = fakeSource();
    const hub = new BeaconHub(factory);
    const m = msg('a', false);
    hub.request(m);
    expect(m.respond).toHaveBeenCalledWith({ returnValue: false, errorText: 'subscribe:true is required' });
    expect(made).toHaveLength(0);
  });

  it('starts one source for many subscribers and sends beacons and errors to all', () => {
    const { made, factory } = fakeSource();
    const hub = new BeaconHub(factory);
    const a = msg('a');
    const b = msg('b');
    hub.request(a);
    hub.request(b);
    expect(made).toHaveLength(1);
    expect(made[0].started).toBe(true);
    expect(a.respond).toHaveBeenCalledWith({ returnValue: true, subscribed: true });
    made[0].onBeacon(B);
    made[0].onError('EADDRINUSE');
    for (const m of [a, b]) {
      expect(m.respond).toHaveBeenCalledWith({ returnValue: true, beacon: B });
      expect(m.respond).toHaveBeenCalledWith({ returnValue: true, status: 'error', reason: 'EADDRINUSE' });
    }
  });

  it('stops the source when the last subscriber cancels, and restarts on the next', () => {
    const { made, factory } = fakeSource();
    const hub = new BeaconHub(factory);
    const a = msg('a');
    const b = msg('b');
    hub.request(a);
    hub.request(b);
    hub.cancel(a);
    expect(made[0].stopped).toBe(false);
    hub.cancel(b);
    expect(made[0].stopped).toBe(true);
    expect(hub.subscriberCount).toBe(0);
    hub.request(msg('c'));
    expect(made).toHaveLength(2);
  });

  it('a subscriber whose respond throws does not stop the others', () => {
    const { made, factory } = fakeSource();
    const hub = new BeaconHub(factory);
    const bad = msg('bad');
    const good = msg('good');
    hub.request(bad);
    hub.request(good);
    bad.respond.mockImplementation(() => { throw new Error('gone'); });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    made[0].onBeacon(B);
    expect(good.respond).toHaveBeenCalledWith({ returnValue: true, beacon: B });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
