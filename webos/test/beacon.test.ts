import { describe, expect, it } from 'vitest';
import { parseBeacon } from '../src/core/beacon';

describe('parseBeacon', () => {
  it('parses a valid beacon and ignores extra fields', () => {
    const b = parseBeacon('{"app":"psrs","v":1,"id":"pc-1","name":"DESK","port":5000,"extra":true}', '192.168.1.5');
    expect(b).toEqual({ id: 'pc-1', name: 'DESK', host: '192.168.1.5', port: 5000 });
  });

  it('rejects another app, v2, garbage and a missing id', () => {
    expect(parseBeacon('{"app":"other","v":1,"id":"a","name":"n","port":1}', 'h')).toBeNull();
    expect(parseBeacon('{"app":"psrs","v":2,"id":"a","name":"n","port":1}', 'h')).toBeNull();
    expect(parseBeacon('not json', 'h')).toBeNull();
    expect(parseBeacon('{"app":"psrs","v":1,"name":"n","port":1}', 'h')).toBeNull();
  });

  it('rejects ports outside 1..65535 and falls back to the id for a missing name', () => {
    expect(parseBeacon('{"app":"psrs","v":1,"id":"a","port":0}', 'h')).toBeNull();
    expect(parseBeacon('{"app":"psrs","v":1,"id":"a","port":70000}', 'h')).toBeNull();
    expect(parseBeacon('{"app":"psrs","v":1,"id":"a","port":80}', 'h')).toEqual({ id: 'a', name: 'a', host: 'h', port: 80 });
  });
});
