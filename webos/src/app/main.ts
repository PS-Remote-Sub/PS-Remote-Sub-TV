import type { PcBeacon } from '../core/beacon';
import { Feed } from './feed';
import type { KeyValueStore } from './feed';
import { lunaSubscribe } from './luna';
import { Panel, SWITCH_FAILED } from './panel';
import { Renderer } from './renderer';
import { SseClient } from './sse';
import { KeepVisible, listInputs, switchTo } from './tvPlatform';

const SERVICE_URI = 'luna://com.psrs.tvoverlay.service/subscribe';
const RESUBSCRIBE_MS = 3_000;
const KEY_BACK = 461;

const log = (msg: string) => console.log('[psrs]', msg);

const store: KeyValueStore = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // storage unavailable: the last PC is simply not remembered
    }
  },
};

const renderer = new Renderer(document.getElementById('overlay') as HTMLElement);
const keepVisible = new KeepVisible();
const panel = new Panel(document.getElementById('panel') as HTMLElement, {
  onPick: (appId) => {
    panel.setMessage(null);
    void switchTo(appId).then((ok) => {
      if (!ok) panel.setMessage(SWITCH_FAILED);
    });
  },
  onClose: () => window.close(),
});

let renderQueued = false;
function requestRender(): void {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    try {
      renderer.render(feed.state, window.innerWidth, window.innerHeight, feed.banner);
    } catch (e) {
      console.warn('[psrs] render failed', e);
    }
  });
}

const feed = new Feed({
  now: () => Date.now(),
  sse: (url, cb) => new SseClient(url, cb),
  store,
  requestRender,
  onStatus: (s) => panel.setStatus(s),
  log,
});

function isBeacon(v: unknown): v is PcBeacon {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o.id === 'string' && typeof o.name === 'string' && typeof o.host === 'string' && typeof o.port === 'number';
}

/** Follows the JS service's beacon stream; resubscribes 3 s after it ends. */
function subscribeBeacons(): void {
  let ended = false;
  let cancel: (() => void) | null = null;
  cancel = lunaSubscribe(
    SERVICE_URI,
    {},
    (r) => {
      if (isBeacon(r.beacon)) feed.onBeacon(r.beacon);
      else if (r.status === 'error') log(`beacon socket error: ${String(r.reason)}`);
    },
    (reason) => {
      if (ended) return;
      ended = true;
      log(`beacon subscription lost: ${reason}`);
      cancel?.();
      setTimeout(subscribeBeacons, RESUBSCRIBE_MS);
    },
  );
}

function launchParams(): unknown {
  try {
    const raw = (window as unknown as { PalmSystem?: { launchParams?: string } }).PalmSystem?.launchParams;
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** Relaunched over an input by switchTo → overlay mode; any other launch → show the panel. */
function onLaunch(params: unknown): void {
  const resume = typeof params === 'object' && params !== null && (params as { resumeOverlay?: unknown }).resumeOverlay === true;
  if (resume) {
    panel.hide();
    keepVisible.set(true);
  } else {
    panel.show();
    keepVisible.set(false);
  }
}

document.addEventListener('webOSRelaunch', (e) => onLaunch((e as CustomEvent).detail));
document.addEventListener('keydown', (e) => {
  if (e.keyCode === KEY_BACK) {
    e.preventDefault();
    if (panel.visible) panel.hide();
    else panel.show();
    return;
  }
  if (panel.visible && panel.handleKey(e)) e.preventDefault();
});
window.addEventListener('resize', requestRender);

panel.setVersion(__APP_VERSION__);
panel.setStatus(feed.status());
feed.start();
subscribeBeacons();
void listInputs().then((inputs) => panel.setInputs(inputs));
onLaunch(launchParams());
