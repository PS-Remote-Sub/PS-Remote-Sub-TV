/** The webOS system object (webOSSystem on webOS 5+, PalmSystem before); undefined in a plain browser. */
export interface SystemObject {
  launchParams?: string;
  activate?: () => void;
}

export function systemObject(w: { webOSSystem?: SystemObject; PalmSystem?: SystemObject }): SystemObject | undefined {
  return w.webOSSystem ?? w.PalmSystem;
}

export function parseLaunchParams(raw: string | undefined): unknown {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export interface LifecycleDeps {
  panel: { show(): void; hide(): void; readonly visible: boolean };
  keepVisible: { set(on: boolean): void };
  /** Brings the app to the foreground (`webOSSystem.activate()`); may throw or do nothing. */
  activate(): void;
  log(msg: string): void;
}

/** Launch, relaunch and Back-key decisions, with the platform injected. */
export function createLifecycle(deps: LifecycleDeps) {
  /** Relaunched over an input by switchTo → overlay mode; any other launch → show the panel. */
  function onLaunch(params: unknown): void {
    // On for the app's whole lifetime: the overlay window is otherwise hidden 120 s after launch.
    deps.keepVisible.set(true);
    const resume =
      typeof params === 'object' && params !== null && (params as { resumeOverlay?: unknown }).resumeOverlay === true;
    if (resume) deps.panel.hide();
    else deps.panel.show();
  }

  return {
    start: onLaunch,
    /** With handlesRelaunch, webOS shows the app in the foreground only after activate(). */
    onRelaunch(params: unknown): void {
      onLaunch(params);
      try {
        deps.activate();
      } catch (e) {
        deps.log(`activate failed: ${String(e)}`);
      }
    },
    onBack(): void {
      if (deps.panel.visible) deps.panel.hide();
      else deps.panel.show();
    },
  };
}
