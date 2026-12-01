// Entry point of the JS service com.psrs.tvoverlay.service. `webos-service` is provided by webOS (and by the
// simulator); esbuild leaves it external.
import { BeaconSocket } from './beaconSocket';
import { BeaconHub } from './hub';
import type { ServiceMessage } from './hub';

interface WebosService {
  register(name: string, request: (m: ServiceMessage) => void, cancel: (m: ServiceMessage) => void): unknown;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Service = require('webos-service') as new (id: string) => WebosService;
const service = new Service('com.psrs.tvoverlay.service');
const hub = new BeaconHub((onBeacon, onError) => new BeaconSocket({ onBeacon, onError }));

service.register(
  'subscribe',
  (m) => hub.request(m),
  (m) => hub.cancel(m),
);
