import * as dgram from 'dgram';
import { afterEach, describe, expect, it } from 'vitest';
import type { PcBeacon } from '../src/core/beacon';
import { BeaconSocket } from '../src/service/beaconSocket';

const VALID = '{"app":"psrs","v":1,"id":"pc-1","name":"DESK","port":5000}';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor(cond: () => boolean, ms = 2_000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out');
    await sleep(10);
  }
}

let sock: BeaconSocket | null = null;
let tx: dgram.Socket | null = null;
afterEach(() => {
  sock?.stop();
  tx?.close();
  sock = null;
  tx = null;
});

async function listen(got: PcBeacon[]): Promise<number> {
  return new Promise<number>((resolve) => {
    sock = new BeaconSocket({ port: 0, onBeacon: (b) => got.push(b), onError: () => {}, onListening: resolve });
    sock.start();
  });
}

function sender(port: number) {
  tx = dgram.createSocket('udp4');
  return (msg: string) => new Promise<void>((r) => tx!.send(msg, port, '127.0.0.1', () => r()));
}

describe('BeaconSocket', () => {
  it('delivers valid beacons with the sender address and drops garbage and oversized datagrams', async () => {
    const got: PcBeacon[] = [];
    const send = sender(await listen(got));
    await send('not json');
    await send('{"app":"psrs","v":1,"id":"big","name":"B","port":1}' + ' '.repeat(2_100));
    await send(VALID);
    await waitFor(() => got.length >= 1);
    await sleep(50);
    expect(got).toEqual([{ id: 'pc-1', name: 'DESK', host: '127.0.0.1', port: 5000 }]);
  });

  it('delivers nothing after stop()', async () => {
    const got: PcBeacon[] = [];
    const port = await listen(got);
    sock!.stop();
    const send = sender(port);
    await send(VALID);
    await sleep(100);
    expect(got).toEqual([]);
  });
});
