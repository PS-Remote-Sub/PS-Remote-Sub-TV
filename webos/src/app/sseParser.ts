/**
 * Server-Sent Events line parser: port of SseClient.readOnce's line handling. Lines end with \n, \r\n or \r;
 * `event:` names the next event, `data:` lines join with \n (one leading space dropped), `:` lines are comments,
 * and a blank line dispatches the event when it has data.
 */
export class SseParser {
  private buf = '';
  private event = 'message';
  private data = '';

  constructor(private readonly onEvent: (name: string, data: string) => void) {}

  push(chunk: string): void {
    this.buf += chunk;
    for (;;) {
      const i = this.buf.search(/[\r\n]/);
      if (i < 0) return;
      // A trailing \r may be the first half of \r\n: wait for the next chunk.
      if (this.buf[i] === '\r' && i === this.buf.length - 1) return;
      const line = this.buf.slice(0, i);
      const skip = this.buf[i] === '\r' && this.buf[i + 1] === '\n' ? 2 : 1;
      this.buf = this.buf.slice(i + skip);
      this.line(line);
    }
  }

  private line(line: string): void {
    if (line === '') {
      if (this.data !== '') this.onEvent(this.event, this.data);
      this.event = 'message';
      this.data = '';
    } else if (line.startsWith(':')) {
      // ping / comment
    } else if (line.startsWith('event:')) {
      this.event = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      if (this.data !== '') this.data += '\n';
      const v = line.slice(5);
      this.data += v.startsWith(' ') ? v.slice(1) : v;
    }
  }
}
