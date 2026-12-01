import { lunaCall } from './luna';
import type { LunaCall } from './luna';

// TV-only calls. None of these is documented by LG for third-party apps (see the spec's platform facts); they are
// copied from Developer Mode apps that use them on real TVs and are NOT tested on hardware here. Nothing throws.

export const APP_ID = 'com.psrs.tvoverlay';
/** The JS service's beacon stream. */
export const SERVICE_URI = `luna://${APP_ID}.service/subscribe`;
/** The overlay window is hidden 120 s after launch unless user activity is reported; ping well inside that. */
export const KEEP_VISIBLE_MS = 45_000;
/** Time for the input app to come up before this app is relaunched on top of it. */
export const RELAUNCH_DELAY_MS = 1_000;

export interface TvInput {
  label: string;
  appId: string;
}

function nonEmpty(v: unknown): string | undefined {
  return typeof v === 'string' && v !== '' ? v : undefined;
}

/** `getAllInputStatus` → inputs that have an app to launch, labelled "HDMI1 (PS5)" when a device name is known. */
export function parseInputs(res: unknown): TvInput[] {
  if (typeof res !== 'object' || res === null) return [];
  const devices = (res as { devices?: unknown }).devices;
  if (!Array.isArray(devices)) return [];
  const out: TvInput[] = [];
  for (const d of devices) {
    if (typeof d !== 'object' || d === null) continue;
    const o = d as Record<string, unknown>;
    const appId = nonEmpty(o.appId);
    if (appId === undefined) continue;
    const base = nonEmpty(o.label) ?? nonEmpty(o.id) ?? appId;
    const device = nonEmpty(o.deviceName);
    out.push({ label: device !== undefined && device !== base ? `${base} (${device})` : base, appId });
  }
  return out;
}

/** The TV's external inputs, or null when they cannot be listed (e.g. in the simulator). */
export async function listInputs(call: LunaCall = lunaCall): Promise<TvInput[] | null> {
  try {
    const list = parseInputs(await call('luna://com.webos.service.eim/getAllInputStatus', {}));
    return list.length > 0 ? list : null;
  } catch (e) {
    console.warn('[psrs] listInputs failed', e);
    return null;
  }
}

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Opens the input's app, then relaunches this app on top of it as the overlay. False when a launch fails. */
export async function switchTo(appId: string, call: LunaCall = lunaCall, wait: (ms: number) => Promise<void> = delay): Promise<boolean> {
  try {
    await call('luna://com.webos.applicationManager/launch', { id: appId });
    await wait(RELAUNCH_DELAY_MS);
    await call('luna://com.webos.applicationManager/launch', { id: APP_ID, params: { resumeOverlay: true } });
    return true;
  } catch (e) {
    console.warn('[psrs] switchTo failed', e);
    return false;
  }
}

/** While on, reports user activity every 45 s so the overlay window is not hidden. */
export class KeepVisible {
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly call: LunaCall = lunaCall, private readonly everyMs = KEEP_VISIBLE_MS) {}

  set(on: boolean): void {
    if (on === (this.timer !== null)) return;
    if (!on) {
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = null;
      return;
    }
    const ping = () => {
      this.call('luna://com.webos.surfacemanager.screenSaver/restartUserActivityTimer', {}).catch((e: unknown) =>
        console.warn('[psrs] keep visible failed', e),
      );
    };
    ping();
    this.timer = setInterval(ping, this.everyMs);
  }
}
