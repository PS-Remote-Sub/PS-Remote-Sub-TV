import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_ID, SERVICE_URI } from '../src/app/tvPlatform';

const read = (rel: string) => JSON.parse(readFileSync(resolve(__dirname, '..', rel), 'utf8'));

describe('ids stay consistent', () => {
  const appinfo = read('src/app/appinfo.json');
  const services = read('src/service/services.json');
  const pkg = read('src/service/package.json');
  const serviceId = `${appinfo.id}.service`;

  it('service id, service name and package name are <app id>.service', () => {
    expect(services.id).toBe(serviceId);
    expect(services.services[0].name).toBe(serviceId);
    expect(pkg.name).toBe(serviceId);
  });

  it('the app code uses the same ids', () => {
    expect(APP_ID).toBe(appinfo.id);
    expect(SERVICE_URI).toBe(`luna://${serviceId}/subscribe`);
  });
});
