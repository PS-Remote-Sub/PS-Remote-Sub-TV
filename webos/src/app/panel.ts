import type { FeedStatus } from './feed';
import type { TvInput } from './tvPlatform';

export const TITLE = 'PSRS TV Overlay';
export const NO_INPUTS = 'สลับช่องไม่ได้ในเครื่องนี้';
export const SWITCH_FAILED = 'สลับช่องไม่สำเร็จ';
export const CLOSE_LABEL = 'ปิด';
export const HINT = 'เลือกช่อง HDMI ที่ต่อ PS5 · กด Back เพื่อซ่อน/แสดงแผงนี้';

const KEY_UP = 38;
const KEY_DOWN = 40;

export function pcLine(s: FeedStatus): string {
  if (s.pc === null) return 'คอม: ยังไม่พบคอม (เปิด PS Remote Sub บนคอม และเปิด "ส่งซับไปทีวี")';
  if (s.sse === 'open') return `คอม: เชื่อมต่อกับ ${s.pc.name} (${s.pc.host}) แล้ว`;
  return `คอม: กำลังเชื่อมต่อกับ ${s.pc.name} (${s.pc.host})…`;
}

export const versionLine = (v: string): string => `เวอร์ชัน ${v}`;

function p(className = ''): HTMLParagraphElement {
  const el = document.createElement('p');
  if (className !== '') el.className = className;
  return el;
}

/** The status panel shown on a normal launch: PC status, version, HDMI inputs, close. */
export class Panel {
  private readonly statusEl = p();
  private readonly versionEl = p('hint');
  private readonly inputsEl = document.createElement('div');
  private readonly messageEl = p('message');
  private readonly hintEl = p('hint');

  constructor(
    private readonly root: HTMLElement,
    private readonly handlers: { onPick(appId: string): void; onClose(): void },
  ) {
    root.textContent = '';
    const title = document.createElement('h1');
    title.textContent = TITLE;
    this.hintEl.textContent = HINT;
    const close = document.createElement('button');
    close.textContent = CLOSE_LABEL;
    close.addEventListener('click', () => this.handlers.onClose());
    root.append(title, this.statusEl, this.versionEl, this.inputsEl, this.messageEl, this.hintEl, close);
    this.setMessage(null);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(): void {
    this.root.hidden = false;
    this.root.querySelector('button')?.focus();
  }

  hide(): void {
    this.root.hidden = true;
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  setStatus(s: FeedStatus): void {
    this.statusEl.textContent = pcLine(s);
  }

  setVersion(v: string): void {
    this.versionEl.textContent = versionLine(v);
  }

  setInputs(inputs: TvInput[] | null): void {
    this.inputsEl.textContent = '';
    if (inputs === null) {
      const none = p('hint');
      none.textContent = NO_INPUTS;
      this.inputsEl.appendChild(none);
    } else {
      for (const input of inputs) {
        const b = document.createElement('button');
        b.textContent = input.label;
        b.addEventListener('click', () => this.handlers.onPick(input.appId));
        this.inputsEl.appendChild(b);
      }
    }
    if (this.visible) this.root.querySelector('button')?.focus();
  }

  setMessage(text: string | null): void {
    this.messageEl.textContent = text ?? '';
    this.messageEl.hidden = text === null;
  }

  /** Up/Down move focus between the panel's buttons (OK clicks the focused one natively). */
  handleKey(e: KeyboardEvent): boolean {
    if (e.keyCode !== KEY_UP && e.keyCode !== KEY_DOWN) return false;
    const buttons = Array.from(this.root.querySelectorAll('button'));
    if (buttons.length === 0) return true;
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.keyCode === KEY_DOWN ? Math.min(i + 1, buttons.length - 1) : Math.max(i - 1, 0);
    buttons[next].focus();
    return true;
  }
}
