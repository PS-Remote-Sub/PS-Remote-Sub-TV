// Builds dist/app (web app, Chromium 87+) and dist/service (JS service, Node 12+).
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import * as esbuild from 'esbuild';

const appinfo = JSON.parse(readFileSync('src/app/appinfo.json', 'utf8'));

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/app', { recursive: true });
mkdirSync('dist/service', { recursive: true });

await esbuild.build({
  entryPoints: ['src/app/main.ts'],
  bundle: true,
  outfile: 'dist/app/main.js',
  format: 'iife',
  target: 'chrome87',
  define: { __APP_VERSION__: JSON.stringify(appinfo.version) },
  logLevel: 'info',
});
for (const f of ['index.html', 'style.css', 'appinfo.json', 'icon.png', 'largeIcon.png']) {
  cpSync(`src/app/${f}`, `dist/app/${f}`);
}

await esbuild.build({
  entryPoints: ['src/service/index.ts'],
  bundle: true,
  outfile: 'dist/service/index.js',
  platform: 'node',
  format: 'cjs',
  target: 'node12',
  external: ['webos-service'],
  logLevel: 'info',
});
for (const f of ['package.json', 'services.json']) {
  cpSync(`src/service/${f}`, `dist/service/${f}`);
}
