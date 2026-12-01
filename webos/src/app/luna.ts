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
 * A Luna subscription: every answer with returnValue other than false goes to onResponse; a false one (or a missing
 * bridge) goes to onError. Returns a function that cancels the subscription.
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
  const b = new Ctor();
  pending.add(b);
  b.onservicecallback = (msg) => {
    const r = parse(msg);
    if (r.returnValue === false) onError(r.errorText ?? 'returnValue false');
    else onResponse(r);
  };
  b.call(uri, JSON.stringify({ ...params, subscribe: true }));
  return () => {
    pending.delete(b);
    b.onservicecallback = null;
    b.cancel();
  };
}
