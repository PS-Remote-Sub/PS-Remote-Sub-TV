/** A PS Remote Sub PC heard on the LAN: its stable id, display name, and where to connect. */
export interface PcBeacon {
  id: string;
  name: string;
  host: string;
  port: number;
}

/**
 * Parses a UDP beacon datagram (`{"app":"psrs","v":1,"id":"…","name":"…","port":5000}`, already UTF-8 decoded).
 * [host] is the datagram's source address. Returns null for anything that is not a v1 psrs beacon;
 * unknown extra fields are ignored. Port of Beacon.kt.
 */
export function parseBeacon(text: string, host: string): PcBeacon | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const o = parsed as Record<string, unknown>;
  const id = typeof o.id === 'string' ? o.id : '';
  const port = typeof o.port === 'number' ? Math.trunc(o.port) : 0;
  const v = typeof o.v === 'number' ? Math.trunc(o.v) : 0;
  if (o.app !== 'psrs' || v !== 1 || id === '' || port < 1 || port > 65535) return null;
  const name = typeof o.name === 'string' ? o.name : id;
  return { id, name, host, port };
}
