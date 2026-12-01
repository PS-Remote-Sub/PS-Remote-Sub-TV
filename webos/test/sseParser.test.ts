import { describe, expect, it } from 'vitest';
import { SseParser } from '../src/app/sseParser';

function collect() {
  const events: Array<[string, string]> = [];
  const parser = new SseParser((n, d) => events.push([n, d]));
  return { events, parser };
}

describe('SseParser', () => {
  it('dispatches named events on a blank line', () => {
    const { events, parser } = collect();
    parser.push('event: config\ndata: {"a":1}\n\n');
    expect(events).toEqual([['config', '{"a":1}']]);
  });

  it('defaults the name to message and resets it after each event', () => {
    const { events, parser } = collect();
    parser.push('event: zone\ndata: 1\n\ndata: 2\n\n');
    expect(events).toEqual([['zone', '1'], ['message', '2']]);
  });

  it('joins multi-line data with \\n and strips one leading space', () => {
    const { events, parser } = collect();
    parser.push('data:  two spaces\ndata:none\n\n');
    expect(events).toEqual([['message', ' two spaces\nnone']]);
  });

  it('ignores comments and blank lines without data', () => {
    const { events, parser } = collect();
    parser.push(': ping\n\n\n');
    expect(events).toEqual([]);
  });

  it('accepts \\r\\n and \\r line ends, including \\r\\n split across chunks', () => {
    const { events, parser } = collect();
    parser.push('event: a\r\ndata: 1\r');
    parser.push('\n\r\n');
    parser.push('event: b\rdata: 2\r\r');
    // A chunk-final \r is held back (it could be half of \r\n) until more input arrives.
    parser.push(': next\n');
    expect(events).toEqual([['a', '1'], ['b', '2']]);
  });

  it('handles a line split across chunks', () => {
    const { events, parser } = collect();
    parser.push('event: con');
    parser.push('fig\ndata: {"x"');
    parser.push(':1}\n\n');
    expect(events).toEqual([['config', '{"x":1}']]);
  });
});
