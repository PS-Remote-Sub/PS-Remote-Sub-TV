import type { PcBeacon } from '../core/beacon';

/** The parts of a webos-service Message the hub uses. */
export interface ServiceMessage {
  isSubscription: boolean;
  uniqueToken: string;
  respond(payload: object): void;
}

export interface BeaconSource {
  start(): void;
  stop(): void;
}

export type SourceFactory = (onBeacon: (b: PcBeacon) => void, onError: (reason: string) => void) => BeaconSource;

/**
 * Subscribers of `subscribe`: one shared beacon source runs while at least one subscriber is open (an open
 * subscription also keeps the JS service alive).
 */
export class BeaconHub {
  private readonly subs = new Map<string, ServiceMessage>();
  private source: BeaconSource | null = null;

  constructor(private readonly createSource: SourceFactory) {}

  get subscriberCount(): number {
    return this.subs.size;
  }

  request(m: ServiceMessage): void {
    if (!m.isSubscription) {
      m.respond({ returnValue: false, errorText: 'subscribe:true is required' });
      return;
    }
    this.subs.set(m.uniqueToken, m);
    m.respond({ returnValue: true, subscribed: true });
    if (this.source === null) {
      this.source = this.createSource(
        (b) => this.send({ returnValue: true, beacon: b }),
        (reason) => this.send({ returnValue: true, status: 'error', reason }),
      );
      this.source.start();
    }
  }

  cancel(m: ServiceMessage): void {
    this.subs.delete(m.uniqueToken);
    if (this.subs.size === 0 && this.source !== null) {
      this.source.stop();
      this.source = null;
    }
  }

  private send(payload: object): void {
    for (const m of this.subs.values()) {
      try {
        m.respond(payload);
      } catch (e) {
        console.warn('[psrs-service] respond failed', e);
      }
    }
  }
}
