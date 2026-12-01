// Runs on webOS JS services (Node 12+): Node built-ins without the `node:` prefix.
import * as dgram from 'dgram';
import { parseBeacon } from '../core/beacon';
import type { PcBeacon } from '../core/beacon';

export const BEACON_PORT = 47610;
export const MAX_DATAGRAM = 2048;
export const REBIND_MS = 3_000;

export interface BeaconSocketOptions {
  port?: number;
  retryMs?: number;
  onBeacon(b: PcBeacon): void;
  onError(reason: string): void;
  onListening?(port: number): void;
}

/**
 * Listens for the PC's UDP beacon (port 47610, reuseAddr) and reports each valid one with the sender's address.
 * On a socket error it reports, closes, and binds again after 3 s. Port of BeaconListener.kt.
 */
export class BeaconSocket {
  private socket: dgram.Socket | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private running = false;

  constructor(private readonly o: BeaconSocketOptions) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.bind();
  }

  stop(): void {
    this.running = false;
    if (this.retry !== null) clearTimeout(this.retry);
    this.retry = null;
    this.close();
  }

  private bind(): void {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.socket = s;
    s.on('message', (msg: Buffer, rinfo: dgram.RemoteInfo) => {
      if (s !== this.socket || msg.length > MAX_DATAGRAM) return;
      const b = parseBeacon(msg.toString('utf8'), rinfo.address);
      if (b === null) return;
      try {
        this.o.onBeacon(b);
      } catch (e) {
        console.warn('[psrs-service] beacon callback failed', e);
      }
    });
    s.on('error', (err: Error) => {
      if (s !== this.socket) return;
      try {
        this.o.onError(err.message);
      } catch (e) {
        console.warn('[psrs-service] error callback failed', e);
      }
      this.close();
      if (this.running) {
        this.retry = setTimeout(() => {
          this.retry = null;
          if (this.running) this.bind();
        }, this.o.retryMs ?? REBIND_MS);
      }
    });
    s.on('listening', () => {
      if (s === this.socket) this.o.onListening?.(s.address().port);
    });
    s.bind(this.o.port ?? BEACON_PORT);
  }

  private close(): void {
    const s = this.socket;
    this.socket = null;
    if (s === null) return;
    try {
      s.close();
    } catch {
      // already closed
    }
  }
}
