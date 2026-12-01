#!/usr/bin/env node
// Fake PS Remote Sub PC for testing the webOS app without the real PC app: UDP beacon on 47610 and
// GET /tv/events (Server-Sent Events) cycling through scripted scenes.
// Usage: node tools/fake-pc.mjs [--port 5099] [--scene <name>] [--interval 8] [--cors] [--to 255.255.255.255]
// The beacon goes to ONE address (--to; use 127.0.0.1 without a network): one PC heard from two addresses makes
// the app reconnect every time the address changes, exactly like the Android app.
import dgram from 'node:dgram';
import http from 'node:http';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '5099' },
    scene: { type: 'string' },
    interval: { type: 'string', default: '8' },
    cors: { type: 'boolean', default: false },
    to: { type: 'string', default: '255.255.255.255' },
  },
});
const PORT = Number(values.port);
const BEACON_PORT = 47610;

const rect = (x, y, width, height) => ({ x, y, width, height });
const baseConfig = {
  v: 1, enabled: true, pcName: 'FAKE-PC', mode: 'cover', textScale: 100, boxOpacity: 0.75, stripBottom: 8,
  calibration: { scale: 1, offsetX: 0, offsetY: 0 }, calibrating: false,
};
const view = (o) => ({
  placement: 'fit', captionBox: rect(0.3, 0.85, 0.4, 0.08), ocrBox: rect(0.1, 0.7, 0.8, 0.25),
  bounds: rect(0.3, 0.8, 0.4, 0.1), fontSize: 30, provisional: false, rows: [], ...o,
});

const SCENES = [
  {
    name: 'cover-fit-rows',
    config: {},
    zones: {
      z1: view({ rows: [
        { speaker: { name: 'Lucia', color: '#4FC3F7' }, text: 'เราต้องรีบออกไปจากที่นี่', cover: rect(0.3, 0.8, 0.4, 0.04) },
        { speaker: null, text: 'ก่อนที่พวกมันจะตามมาทัน', cover: rect(0.3, 0.85, 0.4, 0.04) },
      ] }),
    },
  },
  {
    name: 'cover-fit-block',
    config: {},
    zones: {
      z1: view({ provisional: true, rows: [
        { speaker: { name: 'Bo', color: null }, text: 'แปลชั่วคราว รอ AI ตรวจ', cover: rect(0.3, 0.8, 0.4, 0.04) },
        { speaker: null, text: 'บรรทัดนี้ไม่มีตำแหน่งของตัวเอง', cover: null },
      ] }),
    },
  },
  {
    name: 'cover-custom-shrink',
    config: {},
    zones: {
      z1: view({ placement: 'custom', fontSize: 40, rows: [
        { speaker: { name: 'Narrator', color: '#A5D6A7' }, text: 'ซับยาวสามบรรทัดในกล่องที่ผู้ใช้กำหนดเอง', cover: null },
        { speaker: null, text: 'ตัวอักษรต้องหดลงก่อนที่กล่องจะขยายขึ้นด้านบน', cover: null },
        { speaker: null, text: 'บรรทัดที่สามเพื่อให้สูงเกินกล่อง', cover: null },
      ] }),
    },
  },
  {
    name: 'strip',
    config: { mode: 'strip', stripBottom: 10 },
    zones: {
      z1: view({ rows: [{ speaker: { name: 'Lucia', color: '#4FC3F7' }, text: 'โหมดแถบด้านล่าง', cover: null }] }),
      z2: view({ placement: 'custom', provisional: true, rows: [{ speaker: null, text: 'โซนที่สอง (ชั่วคราว)', cover: null }] }),
    },
  },
  {
    name: 'calibrate',
    config: { enabled: false, calibrating: true, calibration: { scale: 0.9, offsetX: 0.02, offsetY: -0.01 } },
    zones: {},
  },
  {
    name: 'disabled',
    config: { enabled: false },
    zones: { z1: view({ rows: [{ speaker: null, text: 'ต้องไม่เห็นข้อความนี้', cover: null }] }) },
  },
];

let current = values.scene ? SCENES.find((s) => s.name === values.scene) : SCENES[0];
if (!current) {
  console.error(`unknown scene "${values.scene}"; choose one of: ${SCENES.map((s) => s.name).join(', ')}`);
  process.exit(1);
}

const clients = new Set();
const send = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

function sendScene(res, scene, previous) {
  send(res, 'config', { ...baseConfig, ...scene.config });
  if (previous) {
    for (const id of Object.keys(previous.zones)) if (!(id in scene.zones)) send(res, 'zone', { zoneId: id, view: null });
  }
  for (const [zoneId, v] of Object.entries(scene.zones)) send(res, 'zone', { zoneId, view: v });
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' || req.url !== '/tv/events') {
    res.writeHead(404).end();
    return;
  }
  const headers = { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' };
  if (values.cors) headers['Access-Control-Allow-Origin'] = '*';
  res.writeHead(200, headers);
  sendScene(res, current, null);
  clients.add(res);
  console.log(`client connected from ${req.socket.remoteAddress} (${clients.size})`);
  req.on('close', () => {
    clients.delete(res);
    console.log(`client left (${clients.size})`);
  });
});
server.listen(PORT, () => console.log(`fake PC on :${PORT}/tv/events, scene ${current.name}${values.cors ? ', CORS on' : ''}`));

setInterval(() => {
  for (const res of clients) res.write(': ping\n\n');
}, 15_000);

if (!values.scene) {
  setInterval(() => {
    const previous = current;
    current = SCENES[(SCENES.indexOf(current) + 1) % SCENES.length];
    console.log(`scene: ${current.name}`);
    for (const res of clients) sendScene(res, current, previous);
  }, Number(values.interval) * 1000);
}

const udp = dgram.createSocket('udp4');
udp.bind(() => {
  udp.setBroadcast(true);
  const beacon = Buffer.from(JSON.stringify({ app: 'psrs', v: 1, id: 'fake-pc-1', name: 'FAKE-PC', port: PORT }));
  const tick = () => {
    udp.send(beacon, BEACON_PORT, values.to, (err) => {
      if (err) console.warn(`beacon to ${values.to}: ${err.message}`);
    });
  };
  tick();
  setInterval(tick, 2_000);
});
