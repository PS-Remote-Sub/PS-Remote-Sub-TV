import { describe, expect, it, vi } from 'vitest';
import { createLifecycle, parseLaunchParams, systemObject } from '../src/app/lifecycle';

function setup(activate: () => void = () => {}) {
  const calls: string[] = [];
  let visible = false;
  const panel = {
    get visible() {
      return visible;
    },
    show: () => {
      visible = true;
      calls.push('show');
    },
    hide: () => {
      visible = false;
      calls.push('hide');
    },
  };
  const keepVisible = { set: (on: boolean) => calls.push(`keep:${on}`) };
  const log = vi.fn();
  const lc = createLifecycle({
    panel,
    keepVisible,
    activate: () => {
      calls.push('activate');
      activate();
    },
    log,
  });
  return { lc, calls, log, panel };
}

describe('lifecycle', () => {
  it('start with a normal launch shows the panel and keeps the overlay visible', () => {
    const { lc, calls } = setup();
    lc.start({});
    expect(calls).toEqual(['keep:true', 'show']);
  });

  it('start with resumeOverlay hides the panel', () => {
    const { lc, calls } = setup();
    lc.start({ resumeOverlay: true });
    expect(calls).toEqual(['keep:true', 'hide']);
  });

  it('keep-visible is never turned off', () => {
    const { lc, calls } = setup();
    lc.start({});
    lc.onRelaunch({});
    lc.onRelaunch({ resumeOverlay: true });
    lc.onBack();
    expect(calls).not.toContain('keep:false');
  });

  it('relaunch with resumeOverlay hides the panel then activates', () => {
    const { lc, calls } = setup();
    lc.onRelaunch({ resumeOverlay: true });
    expect(calls).toEqual(['keep:true', 'hide', 'activate']);
  });

  it('relaunch without params shows the panel and activates', () => {
    const { lc, calls } = setup();
    lc.onRelaunch({});
    expect(calls).toEqual(['keep:true', 'show', 'activate']);
  });

  it('a throwing activate is caught and logged', () => {
    const { lc, log } = setup(() => {
      throw new Error('boom');
    });
    expect(() => lc.onRelaunch({ resumeOverlay: true })).not.toThrow();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('boom'));
  });

  it('Back toggles the panel', () => {
    const { lc, panel } = setup();
    lc.start({ resumeOverlay: true });
    expect(panel.visible).toBe(false);
    lc.onBack();
    expect(panel.visible).toBe(true);
    lc.onBack();
    expect(panel.visible).toBe(false);
  });
});

describe('launch params and system object', () => {
  it('parses JSON launchParams, else {}', () => {
    expect(parseLaunchParams('{"resumeOverlay":true}')).toEqual({ resumeOverlay: true });
    expect(parseLaunchParams('')).toEqual({});
    expect(parseLaunchParams(undefined)).toEqual({});
    expect(parseLaunchParams('{nope')).toEqual({});
  });

  it('webOSSystem wins over PalmSystem; undefined in a browser', () => {
    const a = { launchParams: 'a' };
    const b = { launchParams: 'b' };
    expect(systemObject({ webOSSystem: a, PalmSystem: b })).toBe(a);
    expect(systemObject({ PalmSystem: b })).toBe(b);
    expect(systemObject({})).toBeUndefined();
  });
});
