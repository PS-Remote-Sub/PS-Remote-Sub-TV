import { describe, expect, it } from 'vitest';
import type { PcBeacon } from '../src/core/beacon';
import { PcPicker } from '../src/core/pcPicker';

const pc = (id: string): PcBeacon => ({ id, name: `name-${id}`, host: `10.0.0.${id}`, port: 5000 });

describe('PcPicker', () => {
  it('prefers the last id', () => {
    const p = new PcPicker('2');
    p.heard(pc('1'), 0); p.heard(pc('2'), 100);
    expect(p.choice(200)?.id).toBe('2');
  });

  it('picks the first heard without a last id', () => {
    const p = new PcPicker(null);
    p.heard(pc('1'), 0); p.heard(pc('2'), 100); p.heard(pc('1'), 200);
    expect(p.choice(300)?.id).toBe('1');
  });

  it('drops stale PCs', () => {
    const p = new PcPicker(null);
    p.heard(pc('1'), 0);
    expect(p.choice(10_001)).toBeNull();
  });

  it('switches when the chosen PC goes stale', () => {
    const p = new PcPicker('2');
    p.heard(pc('1'), 0); p.heard(pc('2'), 0);
    p.heard(pc('1'), 9_000);
    expect(p.choice(10_500)?.id).toBe('1');
  });

  it('use() changes the preference', () => {
    const p = new PcPicker(null);
    p.heard(pc('1'), 0); p.heard(pc('2'), 0);
    p.use('2');
    expect(p.choice(100)?.id).toBe('2');
  });

  it('keeps the latest host and port', () => {
    const p = new PcPicker('1');
    p.heard(pc('1'), 0);
    p.heard({ id: '1', name: 'n', host: '10.9.9.9', port: 6000 }, 50);
    expect(p.choice(100)).toEqual({ id: '1', name: 'n', host: '10.9.9.9', port: 6000 });
  });

  it('heardList reports ages in first-heard order', () => {
    const p = new PcPicker(null);
    p.heard(pc('1'), 0); p.heard(pc('2'), 100);
    expect(p.heardList(300).map(([b, age]) => [b.id, age])).toEqual([['1', 300], ['2', 200]]);
  });
});
