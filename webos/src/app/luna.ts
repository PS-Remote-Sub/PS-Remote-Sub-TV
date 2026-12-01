/** A Luna bus response. */
export interface LunaResponse {
  returnValue?: boolean;
  errorText?: string;
  [key: string]: unknown;
}

export type LunaCall = (uri: string, params: object) => Promise<LunaResponse>;

interface PalmBridge {
  onservicecallback: ((msg: string) => void) | null;
  call(uri: string, params: string): void;
  cancel(): void;
}
type PalmBridgeCtor = new () => PalmBridge;

function bridgeCtor(): PalmBridgeCtor | null {
  const ctor = (globalThis as { PalmServiceBridge?: unknown }).PalmServiceBridge;
  return typeof ctor === 'function' ? (ctor as PalmBridgeCtor) : null;
}

/** Bridges with a call in flight, so they are not garbage-collected before answering. */
const pending = new Set<PalmBridge>();

function parse(msg: string): LunaResponse {
  try {
    const r: unknown = JSON.parse(msg);
    return typeof r === 'object' && r !== null ? (r as LunaResponse) : { returnValue: false, errorText: 'bad response' };
  } catch {
    return { returnValue: false, errorText: 'bad response' };
  }
}

/**
 * One Luna call through PalmServiceBridge (what webOSTV.js uses inside), e.g. `luna://com.webos.service.eim/getAllInputStatus`.
 * Rejects when there is no bridge (a plain browser) or the answer has returnValue false.
 */
export const lunaCall: LunaCall = (uri, params) =>
  new Promise<LunaResponse>((resolve, reject) => {
    const Ctor = bridgeCtor();
    if (Ctor === null) {
      reject(new Error('no PalmServiceBridge'));
      return;
    }
    const b = new Ctor();
    pending.add(b);
    b.onservicecallback = (msg) => {
      pending.delete(b);
      b.onservicecallback = null;
      const r = parse(msg);
      if (r.returnValue === false) reject(new Error(r.errorText ?? 'returnValue false'));
      else resolve(r);
    };
    b.call(uri, JSON.stringify(params));
  });

/**
 * A Luna subscription: every answer with returnValue other than false goes to onResponse. A false answer, an
 * unparsable one, or a bridge that throws ends the subscription and goes to onError (also when there is no bridge).
 * After onError the subscription is over (the returned function is then a no-op); subscribe again to resume.
 * onError may run synchronously, before lunaSubscribe returns. Returns a function that cancels the subscription;
 * calling it more than once, or after an error, does nothing. Never throws.
 */
export function lunaSubscribe(
  uri: string,
  params: object,
  onResponse: (r: LunaResponse) => void,
  onError: (reason: string) => void,
): () => void {
  const Ctor = bridgeCtor();
  if (Ctor === null) {
    onError('no PalmServiceBridge');
    return () => {};
  }
  let b: PalmBridge | null = null;
  let done = false;
  /** Ends the subscription: no more callbacks reach the caller, and the bridge is cancelled once. */
  const finish = () => {
    done = true;
    if (b === null) return;
    pending.delete(b);
    b.onservicecallback = null;
    try {
      b.cancel();
    } catch {
      // the bridge is already gone; nothing else to clean up
    }
  };
  const fail = (reason: string) => {
    if (done) return;
    finish();
    onError(reason);
  };
  try {
    const bridge = new Ctor();
    b = bridge;
    pending.add(bridge);
    bridge.onservicecallback = (msg) => {
      if (done) return;
      const r = parse(msg);
      if (r.returnValue === false) fail(r.errorText ?? 'returnValue false');
      else onResponse(r);
    };
    bridge.call(uri, JSON.stringify({ ...params, subscribe: true }));
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
  return () => {
    if (done) return;
    finish();
  };
}
