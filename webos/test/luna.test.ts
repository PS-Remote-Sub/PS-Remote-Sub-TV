import { afterEach, describe, expect, it } from 'vitest';
import { lunaCall, lunaSubscribe } from '../src/app/luna';

type G = { PalmServiceBridge?: unknown };

interface Recorded {
  uri: string;
  params: string;
  cancels: number;
  reply(r: object): void;
}

/** A PalmServiceBridge stand-in: records each call and its cancels per instance; the test answers through `reply`. */
function installBridge() {
  const bridges: Recorded[] = [];
  class FakeBridge {
    onservicecallback: ((msg: string) => void) | null = null;
    entry: Recorded = { uri: '', params: '', cancels: 0, reply: () => {} };
    call(uri: string, params: string) {
      this.entry.uri = uri;
      this.entry.params = params;
      this.entry.reply = (r) => this.onservicecallback?.(JSON.stringify(r));
      bridges.push(this.entry);
    }
    cancel() {
      this.entry.cancels++;
    }
  }
  (globalThis as G).PalmServiceBridge = FakeBridge;
  return bridges;
}

afterEach(() => {
  delete (globalThis as G).PalmServiceBridge;
});

describe('luna', () => {
  it('lunaCall resolves on success and sends JSON params', async () => {
    const bridges = installBridge();
    const p = lunaCall('luna://a.b/c', { x: 1 });
    expect(bridges[0].uri).toBe('luna://a.b/c');
    expect(JSON.parse(bridges[0].params)).toEqual({ x: 1 });
    bridges[0].reply({ returnValue: true, devices: [] });
    await expect(p).resolves.toEqual({ returnValue: true, devices: [] });
  });

  it('lunaCall rejects on returnValue false', async () => {
    const bridges = installBridge();
    const p = lunaCall('luna://a.b/c', {});
    bridges[0].reply({ returnValue: false, errorText: 'Unknown method' });
    await expect(p).rejects.toThrow('Unknown method');
  });

  it('lunaCall rejects without a bridge', async () => {
    await expect(lunaCall('luna://a.b/c', {})).rejects.toThrow('PalmServiceBridge');
  });

  it('lunaSubscribe delivers responses, then an error ends it and cancels the bridge once', () => {
    const bridges = installBridge();
    const got: unknown[] = [];
    const errors: string[] = [];
    const cancel = lunaSubscribe('luna://svc/subscribe', {}, (r) => got.push(r), (e) => errors.push(e));
    expect(JSON.parse(bridges[0].params)).toEqual({ subscribe: true });
    bridges[0].reply({ returnValue: true, subscribed: true });
    bridges[0].reply({ returnValue: true, beacon: { id: 'a' } });
    bridges[0].reply({ returnValue: false, errorText: 'service died' });
    expect(got).toHaveLength(2);
    expect(errors).toEqual(['service died']);
    expect(bridges[0].cancels).toBe(1);
    bridges[0].reply({ returnValue: true, beacon: { id: 'late' } });
    bridges[0].reply({ returnValue: false, errorText: 'again' });
    expect(got).toHaveLength(2);
    expect(errors).toEqual(['service died']);
    cancel();
    expect(bridges[0].cancels).toBe(1);
  });

  it('a response after cancel() is ignored, and cancel() twice cancels the bridge once', () => {
    const bridges = installBridge();
    const got: unknown[] = [];
    const cancel = lunaSubscribe('luna://svc/subscribe', {}, (r) => got.push(r), () => {});
    cancel();
    bridges[0].reply({ returnValue: true, beacon: { id: 'a' } });
    expect(got).toHaveLength(0);
    cancel();
    expect(bridges[0].cancels).toBe(1);
  });

  it('lunaSubscribe reports an error without a bridge', () => {
    const errors: string[] = [];
    lunaSubscribe('luna://svc/subscribe', {}, () => {}, (e) => errors.push(e));
    expect(errors[0]).toContain('PalmServiceBridge');
  });

  it('a bridge whose call() throws reports the message, throws nothing, and returns a no-op', () => {
    class ThrowingBridge {
      onservicecallback: ((msg: string) => void) | null = null;
      call(): void {
        throw new Error('boom');
      }
      cancel(): void {
        throw new Error('already gone');
      }
    }
    (globalThis as G).PalmServiceBridge = ThrowingBridge;
    const errors: string[] = [];
    let cancel: (() => void) | undefined;
    expect(() => {
      cancel = lunaSubscribe('luna://svc/subscribe', {}, () => {}, (e) => errors.push(e));
    }).not.toThrow();
    expect(errors).toEqual(['boom']);
    expect(() => cancel?.()).not.toThrow();
  });
});
