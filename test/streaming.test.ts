import { describe, it, expect } from 'vitest';
import { YaltTokeniser } from '../src/index.js';
import type {
  YaltEvent,
  MathEndEvent,
  MathAppendEvent,
} from '../src/index.js';
import { drain, mathEvents, normaliseText } from './helpers.js';

function feedCharByChar(input: string, opts = {}): YaltEvent[] {
  return drain(new YaltTokeniser(opts), input.split(''));
}

describe('streaming — chunk boundaries', () => {
  it('handles inline math split across chunks', () => {
    const tok = new YaltTokeniser();
    const events = drain(tok, ['Let $x +', ' y = z$ ok']);
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0].value).toBe('x + y = z');
  });

  it('handles character-by-character streaming', () => {
    const events = feedCharByChar('Let $x^2$ be it');
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0].value).toBe('x^2');
  });

  it('holds back a trailing $ to disambiguate inline vs block', () => {
    const tok = new YaltTokeniser();
    const first = tok.write('hello $');
    expect(mathEvents(first)).toEqual([]);

    const second = tok.write('$x$$');
    const all = [...first, ...second, ...tok.end()];
    const math = mathEvents(all);
    expect(math).toHaveLength(1);
    expect(math[0].display).toBe('block');
    expect(math[0].value).toBe('x');
  });

  it('holds back a trailing backslash waiting for \\( or \\[', () => {
    const tok = new YaltTokeniser();
    const first = tok.write('hello \\');
    expect(mathEvents(first)).toEqual([]);

    const second = tok.write('(x + y\\) done');
    const all = [...first, ...second, ...tok.end()];
    const math = mathEvents(all);
    expect(math).toHaveLength(1);
    expect(math[0].delimiter).toBe('paren');
    expect(math[0].value).toBe('x + y');
  });

  it('handles \\begin split across multiple chunks', () => {
    const chunks = ['\\be', 'gin{al', 'ign}x + y', '\\end{al', 'ign}'];
    const events = drain(new YaltTokeniser(), chunks);
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0].environment).toBe('align');
    expect(math[0].value).toBe('x + y');
  });

  it('handles \\end split across multiple chunks within an environment', () => {
    const chunks = ['\\begin{equation}E = mc^2\\en', 'd{equation}'];
    const events = drain(new YaltTokeniser(), chunks);
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0].value).toBe('E = mc^2');
  });

  it('character-stream matches one-shot for a complex mixed input', () => {
    const input =
      'Intro $a$ and $$b$$ and \\(c\\) and \\[d\\] and ' +
      '\\begin{align}e &= f\\end{align} done. Cost $100.';
    const streamed = feedCharByChar(input);
    const tok = new YaltTokeniser();
    const oneShot = [...tok.write(input), ...tok.end()];
    expect(normaliseText(streamed)).toEqual(normaliseText(oneShot));
  });
});

describe('streaming — progressive mode', () => {
  it('emits mathStart / mathAppend / mathEnd instead of math', () => {
    const tok = new YaltTokeniser({ progressive: true });
    const events = drain(tok, ['Intro $x ', '+ y = ', 'z$ done']);
    const kinds = events.map(e => e.type);
    expect(kinds).toContain('mathStart');
    expect(kinds).toContain('mathAppend');
    expect(kinds).toContain('mathEnd');
    expect(kinds).not.toContain('math');

    const appends = events
      .filter((e): e is MathAppendEvent => e.type === 'mathAppend')
      .map(e => e.value)
      .join('');
    const end = events.find(
      (e): e is MathEndEvent => e.type === 'mathEnd',
    )!;
    expect(appends).toBe(end.value);
    expect(end.value).toBe('x + y = z');
    expect(end.aborted).toBeUndefined();
  });

  it('emits mathEnd with aborted:true for unterminated math', () => {
    const tok = new YaltTokeniser({ progressive: true });
    const events = drain(tok, ['$x + y = ']);
    const end = events.find(
      (e): e is MathEndEvent => e.type === 'mathEnd',
    );
    expect(end).toBeDefined();
    expect(end!.aborted).toBe(true);
    expect(end!.value).toBe('x + y = ');
  });

  it('emits progressive events for environment math', () => {
    const tok = new YaltTokeniser({ progressive: true });
    const events = drain(tok, [
      '\\begin{align}',
      'x &= 1 \\\\',
      ' y &= 2',
      '\\end{align}',
    ]);
    const kinds = events.map(e => e.type);
    expect(kinds).toContain('mathStart');
    expect(kinds).toContain('mathEnd');
    const end = events.find(
      (e): e is MathEndEvent => e.type === 'mathEnd',
    )!;
    expect(end.environment).toBe('align');
    expect(end.value).toBe('x &= 1 \\\\ y &= 2');
  });
});

describe('streaming — memory bounds', () => {
  it('compacts its buffer after text-only writes', () => {
    const tok = new YaltTokeniser();
    // Repeatedly write with no math. Internal buffer should not grow unbounded.
    for (let i = 0; i < 1000; i++) tok.write('hello world ');
    expect(tok.bufferSize()).toBeLessThanOrEqual(64);
    tok.end();
  });

  it('compacts its buffer after math is closed', () => {
    const tok = new YaltTokeniser();
    for (let i = 0; i < 100; i++) tok.write('pre $x$ post ');
    expect(tok.bufferSize()).toBeLessThanOrEqual(64);
    tok.end();
  });
});

describe('streaming — reset()', () => {
  it('allows reuse of a tokeniser across streams', () => {
    const tok = new YaltTokeniser();
    const first = drain(tok, ['$a$']);
    tok.reset();
    const second = drain(tok, ['$b$']);
    expect(mathEvents(first).map(m => m.value)).toEqual(['a']);
    expect(mathEvents(second).map(m => m.value)).toEqual(['b']);
  });
});

describe('streaming — error handling', () => {
  it('throws if write() is called after end()', () => {
    const tok = new YaltTokeniser();
    tok.end();
    expect(() => tok.write('anything')).toThrow(/after end/);
  });

  it('end() is idempotent', () => {
    const tok = new YaltTokeniser();
    // Use a trailing `$` so there is held-back text for end() to flush.
    tok.write('hello $');
    const first = tok.end();
    const second = tok.end();
    expect(first.length).toBeGreaterThanOrEqual(1);
    expect(second).toHaveLength(0);
  });
});
