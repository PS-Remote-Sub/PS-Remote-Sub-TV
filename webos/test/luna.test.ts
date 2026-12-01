import { afterEach, describe, expect, it } from 'vitest';
import { lunaCall, lunaSubscribe } from '../src/app/luna';

type G = { PalmServiceBridge?: unknown };

/** A PalmServiceBridge stand-in: records calls; the test answers through `reply`. */
function installBridge() {
  const bridges: Array<{ uri: string; params: string; cancelled: boolean; reply(r: object): void }> = [];
  class FakeBridge {
    onservicecallback: ((msg: string) => void) | null = null;
    call(uri: string, params: string) {
      const self = this;
      bridges.push({ uri, params, cancelled: false, reply: (r) => self.onservicecallback?.(JSON.stringify(r)) });
    }
    cancel() {
      bridges[bridges.length - 1].cancelled = true;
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

  it('lunaSubscribe delivers every response, reports errors, and cancels', () => {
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
    cancel();
    expect(bridges[0].cancelled).toBe(true);
  });

  it('lunaSubscribe reports an error without a bridge', () => {
    const errors: string[] = [];
    lunaSubscribe('luna://svc/subscribe', {}, () => {}, (e) => errors.push(e));
    expect(errors[0]).toContain('PalmServiceBridge');
  });
});
