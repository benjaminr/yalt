/**
 * Negative / contract tests. Each test deliberately breaks one
 * assumption and confirms the assertion catches it — proving the
 * happy-path tests are not passing on broken output.
 */
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import { YaltTokeniser, parse, toRenderInput } from '../src/index.js';
import type { MathEndEvent } from '../src/index.js';
import { CHUNK_STRATEGIES, delimiterCruel, fixedSize } from './chunking.js';
import {
  drain,
  findFixture,
  mathEvents,
  normaliseText,
  reconstructInput,
  textOf,
} from './helpers.js';

describe('negative — KaTeX strict mode actually throws', () => {
  it('throws on an undefined control sequence', () => {
    expect(() =>
      katex.renderToString('\\thisMacroDoesNotExist{x}', {
        throwOnError: true,
        strict: 'error',
      }),
    ).toThrow();
  });

  it('throws on mismatched braces', () => {
    expect(() =>
      katex.renderToString('\\frac{1}{', {
        throwOnError: true,
        strict: 'error',
      }),
    ).toThrow();
  });

  it('throws on an unclosed environment', () => {
    expect(() =>
      katex.renderToString('\\begin{align} x &= 1', {
        throwOnError: true,
        strict: 'error',
      }),
    ).toThrow();
  });

  it('produces an error span (not a throw) when throwOnError:false', () => {
    // Progressive-mode rendering relies on this: KaTeX emits
    // `<span class="katex-error">` for invalid TeX instead of throwing.
    const html = katex.renderToString('\\frac{1}{', { throwOnError: false });
    expect(html).toContain('katex-error');
  });
});

describe('negative — environment body alone is not renderable', () => {
  // The bare align body fails strict-mode render without the
  // `toRenderInput` wrap. If this stopped being true, the rendering
  // tests could pass with a no-op wrap.
  const fx = findFixture('academic-align');
  const envEvent = mathEvents(parse(fx.input)).find(
    e => e.delimiter === 'environment',
  )!;

  it('strict render rejects bare align body without the wrap', () => {
    expect(() =>
      katex.renderToString(envEvent.value, {
        throwOnError: true,
        strict: 'error',
        displayMode: true,
      }),
    ).toThrow();
  });

  it('same body renders fine once wrapped by toRenderInput', () => {
    const { tex, displayMode } = toRenderInput(envEvent);
    expect(() =>
      katex.renderToString(tex, {
        throwOnError: true,
        strict: 'error',
        displayMode,
      }),
    ).not.toThrow();
  });
});

describe('negative — currency heuristic is doing real work', () => {
  it('pure currency prose emits zero math events', () => {
    const input = 'Apples cost $3, oranges $2, bananas $19. Total $24 today.';
    expect(mathEvents(parse(input))).toHaveLength(0);
  });

  it('disabling the heuristic picks `$100` up as math', () => {
    // Differential: with the heuristic off, the same input extracts a
    // span. If this collapsed, the heuristic would no longer be the
    // thing gating currency.
    const input = 'Cost $100 and $200 total';
    expect(mathEvents(parse(input))).toHaveLength(0);
    expect(
      mathEvents(parse(input, { dollarCurrencyHeuristic: false })).length,
    ).toBeGreaterThan(0);
  });
});

describe('negative — code fences actually suppress math extraction', () => {
  it('math inside a fenced code block emits zero math events', () => {
    const input = '```markdown\nInline: $x^2$\nBlock: $$a + b$$\n```';
    expect(mathEvents(parse(input))).toHaveLength(0);
  });

  it('math inside inline code is masked', () => {
    const input = 'The syntax is `$x^2$` and that is all.';
    expect(mathEvents(parse(input))).toHaveLength(0);
  });

  it('disabling skipCode exposes the math inside code fences', () => {
    // Confirms the masking comes from skipCode, not something else.
    const input = 'The syntax is `$x^2$` and that is all.';
    expect(
      mathEvents(parse(input, { skipCode: false })).length,
    ).toBeGreaterThan(0);
  });
});

describe('negative — streamed-vs-oneshot comparison detects real drift', () => {
  const fx = findFixture('claude-gaussian');

  it('a corrupted event stream is NOT considered equal to a clean parse', () => {
    const expected = normaliseText(parse(fx.input));

    // Corrupting one text event must make the comparison fail — if it
    // silently still passed, our 595-test cross-product would be lying.
    const corrupted = expected.map(e =>
      e.type === 'text' ? { ...e, value: e.value + 'X' } : e,
    );
    expect(corrupted).not.toEqual(expected);
  });

  it('dropping one math event from the event list is detected', () => {
    const events = normaliseText(parse(fx.input));
    const firstMathIndex = events.findIndex(e => e.type === 'math');
    expect(firstMathIndex).toBeGreaterThanOrEqual(0);
    const truncated = events.filter((_, i) => i !== firstMathIndex);
    expect(truncated).not.toEqual(events);
  });
});

describe('negative — input reconstruction detects dropped characters', () => {
  // Pick a fixture with at least one math event — the unterminated-tail
  // fixture extracts no math so there's nothing whose `raw` could be
  // mutated to test this with.
  const fx = findFixture('chatgpt-pythagoras');

  it('dropping any character from any event breaks round-trip equality', () => {
    const events = parse(fx.input);
    expect(reconstructInput(events)).toBe(fx.input);

    const mutated = events.map(e =>
      e.type === 'math' ? { ...e, raw: e.raw.slice(1) } : e,
    );
    expect(reconstructInput(mutated)).not.toBe(fx.input);
  });
});

describe('negative — chunking strategies are not silently one-shots', () => {
  const sample =
    'mix $a$ and \\(b\\) and \\[c\\] and \\begin{align}d &= 1\\end{align}';

  for (const strategy of CHUNK_STRATEGIES) {
    it(`${strategy.name} joins back to the original input`, () => {
      expect(strategy.split(sample).join('')).toBe(sample);
    });
  }

  it('fixedSize(1) actually produces length-1 chunks', () => {
    const chunks = fixedSize(1).split(sample);
    expect(chunks).toHaveLength(sample.length);
    for (const c of chunks) expect(c).toHaveLength(1);
  });

  it('delimiterCruel actually splits `$$` between the two dollars', () => {
    const chunks = delimiterCruel.split('pre $$x$$ post');
    // A chunk ending in a single `$` (not `$$`) followed by a chunk
    // starting with `$` proves the split landed between the two dollars.
    // Without this, every adversarial boundary test in
    // llm-streaming.test.ts would be benign.
    const hasSplitDollarPair = chunks.some(
      (c, i) =>
        c.endsWith('$') &&
        !c.endsWith('$$') &&
        chunks[i + 1]?.startsWith('$'),
    );
    expect(hasSplitDollarPair).toBe(true);
  });

  it('delimiterCruel actually splits mid-environment-name', () => {
    const chunks = delimiterCruel.split('\\begin{align}x\\end{align}');
    // No single chunk should contain the intact `\begin{align}` opener —
    // otherwise the tokeniser would never see a partial env name and the
    // `\be`+`gin{al`+`ign}` boundary tests would all collapse into the
    // one-shot case.
    expect(chunks.some(c => c.includes('\\begin{align}'))).toBe(false);
    for (const letter of ['a', 'l', 'i', 'g', 'n']) {
      expect(chunks).toContain(letter);
    }
  });
});

describe('negative — unterminated math does NOT silently become valid', () => {
  const fx = findFixture('unterminated-tail');

  it('non-progressive parse emits zero math events for a truncated stream', () => {
    expect(mathEvents(parse(fx.input))).toHaveLength(0);
  });

  it('the unterminated text is flushed as a text event, not dropped', () => {
    expect(textOf(parse(fx.input))).toBe(fx.input);
  });

  it('progressive mode emits mathEnd with aborted:true', () => {
    const tok = new YaltTokeniser({ progressive: true });
    const events = drain(tok, ['$x + y = ']);
    const end = events.find(
      (e): e is MathEndEvent => e.type === 'mathEnd',
    );
    expect(end).toBeDefined();
    expect(end!.aborted).toBe(true);
  });
});
