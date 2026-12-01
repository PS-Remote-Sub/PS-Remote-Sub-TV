import { describe, expect, it } from 'vitest';
import { pcLine, versionLine } from '../src/app/panel';

const pc = { id: '1', name: 'DESK', host: '192.168.1.5', port: 5000 };

describe('panel text', () => {
  it('no PC', () =>
    expect(pcLine({ pc: null, sse: 'idle' })).toBe('คอม: ยังไม่พบคอม (เปิด PS Remote Sub บนคอม และเปิด "ส่งซับไปทีวี")'));
  it('connecting or failed', () => {
    expect(pcLine({ pc, sse: 'connecting' })).toBe('คอม: กำลังเชื่อมต่อกับ DESK (192.168.1.5)…');
    expect(pcLine({ pc, sse: 'failed' })).toBe('คอม: กำลังเชื่อมต่อกับ DESK (192.168.1.5)…');
  });
  it('connected', () => expect(pcLine({ pc, sse: 'open' })).toBe('คอม: เชื่อมต่อกับ DESK (192.168.1.5) แล้ว'));
  it('version', () => expect(versionLine('1.0.0')).toBe('เวอร์ชัน 1.0.0'));
});
