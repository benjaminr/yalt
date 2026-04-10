import { describe, it, expect } from 'vitest';
import { parse } from '../src/index.js';
import { textOf, mathEvents, reconstructInput } from './helpers.js';

describe('parse — inline dollar', () => {
  it('parses a single inline math expression', () => {
    const events = parse('Let $x^2 + y^2 = r^2$ be the equation.');
    expect(events).toEqual([
      { type: 'text', value: 'Let ' },
      {
        type: 'math',
        value: 'x^2 + y^2 = r^2',
        raw: '$x^2 + y^2 = r^2$',
        display: 'inline',
        delimiter: 'dollar',
      },
      { type: 'text', value: ' be the equation.' },
    ]);
  });

  it('parses multiple inline math expressions in one string', () => {
    const events = parse('$a$ and $b$ and $c$');
    expect(mathEvents(events).map(m => m.value)).toEqual(['a', 'b', 'c']);
  });
});

describe('parse — block dollar', () => {
  it('parses a block dollar expression', () => {
    const events = parse('$$\\int_0^1 f(x)\\,dx$$');
    expect(mathEvents(events)).toEqual([
      {
        type: 'math',
        value: '\\int_0^1 f(x)\\,dx',
        raw: '$$\\int_0^1 f(x)\\,dx$$',
        display: 'block',
        delimiter: 'dollar',
      },
    ]);
  });

  it('handles block math surrounded by text', () => {
    const events = parse('before $$x$$ after');
    expect(textOf(events)).toBe('before  after');
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0].value).toBe('x');
    expect(math[0].display).toBe('block');
  });

  it('handles two adjacent block math expressions', () => {
    const events = parse('$$a$$ and $$b$$');
    expect(mathEvents(events).map(m => m.value)).toEqual(['a', 'b']);
  });
});

describe('parse — ChatGPT delimiters', () => {
  it('parses \\(...\\) as inline', () => {
    const events = parse('Let \\(a + b\\) be anything.');
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0]).toMatchObject({
      value: 'a + b',
      display: 'inline',
      delimiter: 'paren',
    });
  });

  it('parses \\[...\\] as block', () => {
    const events = parse('Then \\[a^2 + b^2 = c^2\\] holds.');
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0]).toMatchObject({
      value: 'a^2 + b^2 = c^2',
      display: 'block',
      delimiter: 'bracket',
    });
  });

  it('mixes bracket and paren delimiters in one string', () => {
    const events = parse('\\(a\\) then \\[b\\]');
    const math = mathEvents(events);
    expect(math.map(m => [m.delimiter, m.display, m.value])).toEqual([
      ['paren', 'inline', 'a'],
      ['bracket', 'block', 'b'],
    ]);
  });
});

describe('parse — environments', () => {
  it('parses \\begin{align}...\\end{align}', () => {
    const events = parse('\\begin{align}x &= 1 \\\\ y &= 2\\end{align}');
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0]).toMatchObject({
      display: 'block',
      delimiter: 'environment',
      environment: 'align',
      value: 'x &= 1 \\\\ y &= 2',
    });
  });

  it('parses starred environments like equation*', () => {
    const events = parse('\\begin{equation*}E = mc^2\\end{equation*}');
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0].environment).toBe('equation*');
    expect(math[0].value).toBe('E = mc^2');
  });

  it('ignores non-math environments (e.g. itemize)', () => {
    const events = parse('\\begin{itemize}\\item x\\end{itemize}');
    expect(mathEvents(events)).toEqual([]);
    expect(textOf(events)).toBe('\\begin{itemize}\\item x\\end{itemize}');
  });

  it('allows a custom environment whitelist', () => {
    const events = parse('\\begin{custom}x\\end{custom}', {
      environmentWhitelist: ['custom'],
    });
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0].environment).toBe('custom');
  });
});

describe('parse — currency heuristic', () => {
  it('does not treat $100 as math', () => {
    const events = parse('The price is $100 dollars');
    expect(mathEvents(events)).toEqual([]);
    expect(textOf(events)).toBe('The price is $100 dollars');
  });

  it('does not treat "$ not math $" as math', () => {
    const events = parse('Here: $ not math $');
    expect(mathEvents(events)).toEqual([]);
  });

  it('handles multiple currency dollars in one sentence', () => {
    const events = parse('$5 and $10 for apples');
    expect(mathEvents(events)).toEqual([]);
  });

  it('still recognises $x$ between currency references', () => {
    const events = parse('Let $x$ be 5 and $10 is a price');
    expect(mathEvents(events).map(m => m.value)).toEqual(['x']);
  });

  it('can be disabled', () => {
    // With the heuristic off, `$100` still won't match because there is no
    // closing `$`, but `$a$` with surrounding whitespace will.
    const events = parse('foo $ bar $ baz', {
      dollarCurrencyHeuristic: false,
    });
    expect(mathEvents(events).map(m => m.value)).toEqual([' bar ']);
  });
});

describe('parse — escaping', () => {
  it('ignores escaped $ in text', () => {
    const events = parse('cost: \\$5');
    expect(mathEvents(events)).toEqual([]);
  });

  it('does not close on escaped $ inside math', () => {
    const events = parse('$x = \\$ + y$');
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0].value).toBe('x = \\$ + y');
  });

  it('double backslash followed by $ closes math (LaTeX line break)', () => {
    const events = parse('$a\\\\$');
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0].value).toBe('a\\\\');
  });

  it('handles \\\\( as escaped backslash then literal paren', () => {
    const events = parse('text \\\\(not math)');
    expect(mathEvents(events)).toEqual([]);
  });

  it('handles \\\\\\( as escaped backslash then inline math open', () => {
    const events = parse('text \\\\\\(a\\) end');
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0].value).toBe('a');
  });
});

describe('parse — unterminated constructs', () => {
  it('treats unterminated inline math as text', () => {
    const events = parse('Hello $x + y');
    expect(mathEvents(events)).toEqual([]);
    expect(textOf(events)).toBe('Hello $x + y');
  });

  it('treats unterminated block math as text', () => {
    const events = parse('$$x + y');
    expect(mathEvents(events)).toEqual([]);
    expect(textOf(events)).toBe('$$x + y');
  });

  it('treats unterminated environment as text', () => {
    const events = parse('\\begin{align}x + y');
    expect(mathEvents(events)).toEqual([]);
    expect(textOf(events)).toBe('\\begin{align}x + y');
  });

  it('treats unterminated \\(...\\) as text', () => {
    const events = parse('\\(x + y');
    expect(mathEvents(events)).toEqual([]);
    expect(textOf(events)).toBe('\\(x + y');
  });
});

describe('parse — code spans and fences', () => {
  it('does not parse math inside inline code', () => {
    const events = parse('Use `$x + y$` to write math');
    expect(mathEvents(events)).toEqual([]);
  });

  it('does not parse math inside fenced code blocks', () => {
    const events = parse('```\n$x + y$\n```\nafter');
    expect(mathEvents(events)).toEqual([]);
  });

  it('parses math outside a fenced block', () => {
    const events = parse('```\n$code$\n```\n$real$');
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0].value).toBe('real');
  });

  it('can have code skipping disabled', () => {
    const events = parse('`$a$`', { skipCode: false });
    const math = mathEvents(events);
    expect(math).toHaveLength(1);
    expect(math[0].value).toBe('a');
  });
});

describe('parse — round-trip preservation', () => {
  it('reconstructs the original text from concatenated events', () => {
    const inputs = [
      'Hello world',
      'Let $x + y = z$ be an equation',
      '$$x$$ and $y$ mix',
      '\\begin{align}a = b\\end{align}',
      '\\(inline\\) \\[block\\]',
      'Mixed: $a$ \\(b\\) \\[c\\] \\begin{equation}d\\end{equation}',
      'Currency $100 and math $x$ together',
      'Code `$x$` and math $y$',
    ];
    for (const input of inputs) {
      expect(reconstructInput(parse(input))).toBe(input);
    }
  });
});
