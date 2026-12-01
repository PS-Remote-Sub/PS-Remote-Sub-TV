import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LunaCall } from '../src/app/luna';
import { KeepVisible, listInputs, parseInputs, switchTo } from '../src/app/tvPlatform';

describe('parseInputs', () => {
  it('keeps devices with an appId and labels them', () => {
    const res = {
      returnValue: true,
      devices: [
        { id: 'HDMI_1', label: 'HDMI1', appId: 'com.webos.app.hdmi1', deviceName: 'PS5' },
        { id: 'HDMI_2', label: 'HDMI2', appId: 'com.webos.app.hdmi2', deviceName: '' },
        { id: 'HDMI_3', appId: 'com.webos.app.hdmi3' },
        { id: 'AV_1', label: 'AV' },
        'junk',
      ],
    };
    expect(parseInputs(res)).toEqual([
      { label: 'HDMI1 (PS5)', appId: 'com.webos.app.hdmi1' },
      { label: 'HDMI2', appId: 'com.webos.app.hdmi2' },
      { label: 'HDMI_3', appId: 'com.webos.app.hdmi3' },
    ]);
  });
  it('returns [] for anything else', () => {
    expect(parseInputs({})).toEqual([]);
    expect(parseInputs(null)).toEqual([]);
  });
});

describe('listInputs', () => {
  it('asks eim for the inputs', async () => {
    const call = vi.fn<LunaCall>().mockResolvedValue({ returnValue: true, devices: [{ label: 'HDMI1', appId: 'x' }] });
    expect(await listInputs(call)).toEqual([{ label: 'HDMI1', appId: 'x' }]);
    expect(call).toHaveBeenCalledWith('luna://com.webos.service.eim/getAllInputStatus', {});
  });
  it('returns null on failure or an empty list', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await listInputs(vi.fn<LunaCall>().mockRejectedValue(new Error('no')))).toBeNull();
    expect(await listInputs(vi.fn<LunaCall>().mockResolvedValue({ returnValue: true, devices: [] }))).toBeNull();
    warn.mockRestore();
  });
});

describe('switchTo', () => {
  it('launches the input, waits, then relaunches this app as the overlay', async () => {
    const call = vi.fn<LunaCall>().mockResolvedValue({ returnValue: true });
    const wait = vi.fn().mockResolvedValue(undefined);
    expect(await switchTo('com.webos.app.hdmi1', call, wait)).toBe(true);
    expect(call.mock.calls).toEqual([
      ['luna://com.webos.applicationManager/launch', { id: 'com.webos.app.hdmi1' }],
      ['luna://com.webos.applicationManager/launch', { id: 'com.psrs.tvoverlay', params: { resumeOverlay: true } }],
    ]);
    expect(wait).toHaveBeenCalledWith(1_000);
  });
  it('returns false when a launch fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const call = vi.fn<LunaCall>().mockRejectedValue(new Error('denied'));
    expect(await switchTo('x', call, async () => {})).toBe(false);
    warn.mockRestore();
  });
});

describe('KeepVisible', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('pings at once and every 45 s while on, and stops when off', () => {
    const call = vi.fn<LunaCall>().mockResolvedValue({ returnValue: true });
    const k = new KeepVisible(call);
    k.set(true);
    k.set(true); // no second timer
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith('luna://com.webos.surfacemanager.screenSaver/restartUserActivityTimer', {});
    vi.advanceTimersByTime(45_000);
    expect(call).toHaveBeenCalledTimes(2);
    k.set(false);
    vi.advanceTimersByTime(90_000);
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('a failing ping is only logged', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const k = new KeepVisible(vi.fn<LunaCall>().mockRejectedValue(new Error('nope')));
    k.set(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(warn).toHaveBeenCalled();
    k.set(false);
    warn.mockRestore();
  });
});
