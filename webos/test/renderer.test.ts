import { describe, expect, it } from 'vitest';
import { DEFAULT_SPEAKER_COLOR, speakerColor } from '../src/app/renderer';

describe('speakerColor', () => {
  it('accepts #RRGGBB only', () => {
    expect(speakerColor('#4FC3F7')).toBe('#4FC3F7');
    expect(speakerColor('#abcdef')).toBe('#abcdef');
    expect(speakerColor(null)).toBe(DEFAULT_SPEAKER_COLOR);
    expect(speakerColor('red')).toBe(DEFAULT_SPEAKER_COLOR);
    expect(speakerColor('#FFF')).toBe(DEFAULT_SPEAKER_COLOR);
    expect(speakerColor('#4FC3F7; background:url(x)')).toBe(DEFAULT_SPEAKER_COLOR);
  });
});
