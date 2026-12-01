import { describe, expect, it } from 'vitest';
import { deepEqual } from '../src/core/equal';
import { TvState } from '../src/core/tvState';

const config = `{"v":1,"enabled":true,"pcName":"DESK","mode":"cover","textScale":120,"boxOpacity":0.75,
  "stripBottom":8,"calibration":{"scale":1.1,"offsetX":0.01,"offsetY":-0.02},"calibrating":true}`;

const zone = (id: string, text = 'hi', extra = '') =>
  `{"zoneId":"${id}","view":{"placement":"custom","captionBox":{"x":0.1,"y":0.7,"width":0.8,"height":0.2},
  "ocrBox":null,"bounds":null,"fontSize":30,"provisional":false,${extra}
  "rows":[{"speaker":null,"text":"${text}","cover":null}]}}`;

describe('deepEqual', () => {
  it('compares nested objects, arrays and nulls structurally', () => {
    expect(deepEqual({ a: [1, { b: null }] }, { a: [1, { b: null }] })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(deepEqual([1], { 0: 1 })).toBe(false);
    expect(deepEqual(null, {})).toBe(false);
    expect(deepEqual({ a: 1 }, undefined)).toBe(false);
  });
});

describe('TvState', () => {
  it('parses config', () => {
    const s = new TvState();
    expect(s.apply('config', config)).toBe(true);
    expect(s.config).toEqual({
      enabled: true, pcName: 'DESK', mode: 'cover', textScale: 120, boxOpacity: 0.75, stripBottom: 8,
      calibration: { scale: 1.1, offsetX: 0.01, offsetY: -0.02 }, calibrating: true,
    });
  });

  it('returns false for an unchanged config', () => {
    const s = new TvState();
    s.apply('config', config);
    expect(s.apply('config', config)).toBe(false);
  });

  it('sets and hides a zone', () => {
    const s = new TvState();
    const full = `{"zoneId":"z1","view":{"placement":"fit","captionBox":{"x":0.1,"y":0.7,"width":0.8,"height":0.2},
      "ocrBox":{"x":0.2,"y":0.3,"width":0.4,"height":0.1},"bounds":{"x":0,"y":0,"width":1,"height":1},
      "fontSize":30,"provisional":true,"rows":[
      {"speaker":{"name":"Lucia","color":"#FFD54F"},"text":"Hello","cover":{"x":0.2,"y":0.3,"width":0.4,"height":0.05}},
      {"speaker":{"name":"Bo","color":null},"text":"Yo","cover":null}]}}`;
    expect(s.apply('zone', full)).toBe(true);
    const v = s.zones.get('z1')!;
    expect(v.placement).toBe('fit');
    expect(v.captionBox).toEqual({ x: 0.1, y: 0.7, width: 0.8, height: 0.2 });
    expect(v.ocrBox).toEqual({ x: 0.2, y: 0.3, width: 0.4, height: 0.1 });
    expect(v.bounds).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    expect(v.fontSize).toBe(30);
    expect(v.provisional).toBe(true);
    expect(v.rows[0]).toEqual({ speaker: { name: 'Lucia', color: '#FFD54F' }, text: 'Hello', cover: { x: 0.2, y: 0.3, width: 0.4, height: 0.05 } });
    expect(v.rows[1]).toEqual({ speaker: { name: 'Bo', color: null }, text: 'Yo', cover: null });

    expect(s.apply('zone', full)).toBe(false); // same view: nothing to redraw
    expect(s.apply('zone', '{"zoneId":"z1","view":null}')).toBe(true);
    expect(s.zones.size).toBe(0);
    expect(s.apply('zone', '{"zoneId":"z1","view":null}')).toBe(false);
  });

  it('treats missing optionals as null', () => {
    const s = new TvState();
    expect(s.apply('zone', `{"zoneId":"a","view":{"placement":"custom",
      "captionBox":{"x":0,"y":0,"width":1,"height":1},"fontSize":20,"provisional":false,"rows":[{"text":"t"}]}}`)).toBe(true);
    const v = s.zones.get('a')!;
    expect(v.ocrBox).toBeNull();
    expect(v.bounds).toBeNull();
    expect(v.rows[0].speaker).toBeNull();
    expect(v.rows[0].cover).toBeNull();
  });

  it('ignores unknown fields and unknown events', () => {
    const s = new TvState();
    expect(s.apply('zone', zone('a', 'hi', '"future":{"x":1},'))).toBe(true);
    expect(s.zones.get('a')!.rows[0].text).toBe('hi');
    expect(s.apply('config', config.replace('"v":1,', '"v":1,"newThing":[1,2],'))).toBe(true);
    expect(s.apply('ping', '{}')).toBe(false);
  });

  it('ignores unknown enum values', () => {
    const s = new TvState();
    expect(s.apply('config', config.replace('"cover"', '"hologram"'))).toBe(false);
    expect(s.config).toBeNull();
    expect(s.apply('zone', zone('a').replace('"custom"', '"weird"'))).toBe(false);
    expect(s.zones.size).toBe(0);
  });

  it('returns false on bad JSON without throwing', () => {
    const s = new TvState();
    expect(s.apply('config', 'not json')).toBe(false);
    expect(s.apply('zone', '{')).toBe(false);
    expect(s.apply('zone', '{"zoneId":"a","view":{"placement":"fit"}}')).toBe(false);
    expect(s.apply('config', '{}')).toBe(false);
    expect(s.config).toBeNull();
    expect(s.zones.size).toBe(0);
  });

  it('reset clears zones and config', () => {
    const s = new TvState();
    s.apply('config', config);
    s.apply('zone', zone('a'));
    s.reset();
    expect(s.config).toBeNull();
    expect(s.zones.size).toBe(0);
  });
});
