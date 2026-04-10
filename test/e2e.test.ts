/**
 * End-to-end pipeline tests: chunks → parseStream → toRenderInput →
 * KaTeX → HTML. Covers one-shot parse, parseStream under all chunking
 * strategies, and progressive-mode partial rendering.
 *
 * Also the only place `parseStream` and `toRenderInput` are exercised
 * against a real math renderer.
 */
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import {
  parse,
  parseStream,
  YaltTokeniser,
  toRenderInput,
  type MathEvent,
  type MathStartEvent,
  type YaltEvent,
} from '../src/index.js';
import { CHUNK_STRATEGIES } from './chunking.js';

// Covers all delimiter families, currency, and uses `align` (not
// `equation`) so the `&=` in the body is only valid when
// `toRenderInput` restores the `\begin{align}…\end{align}` wrapper.
const LLM_RESPONSE =
  'The Pythagorean theorem states \\(a^2 + b^2 = c^2\\).\n' +
  'Given sides $a$ and $b$, the hypotenuse $c$ satisfies:\n' +
  '\\begin{align}\nc^2 &= a^2 + b^2 \\\\ c &= \\sqrt{a^2 + b^2}\n\\end{align}\n' +
  'The textbook costs $20 and shipping is $5 extra.';

// Matches the renderMath pattern documented in the README.
function renderMath(event: MathEvent): string {
  const { tex, displayMode } = toRenderInput(event);
  return katex.renderToString(tex, { displayMode, throwOnError: false });
}

/** Wrap an array of chunks as an `AsyncIterable<string>`. */
async function* asAsyncIterable(chunks: string[]): AsyncIterable<string> {
  for (const chunk of chunks) yield chunk;
}

/** HTML-escape a text event so the HTML assertions are deterministic. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Render events to HTML. Shared by one-shot, streamed, and progressive tests. */
function renderEventsToHtml(events: Iterable<YaltEvent>): string {
  let out = '';
  for (const event of events) {
    if (event.type === 'text') out += escapeHtml(event.value);
    else if (event.type === 'math') out += renderMath(event);
  }
  return out;
}

/** Shared assertions for all e2e paths. */
function expectRenderedPipeline(html: string): void {
  // 4 inline (\(…\), $a$, $b$, $c$) + 1 block (\begin{align}) = 5 math.
  const katexSpans = html.match(/<span class="katex[" ]/g) ?? [];
  expect(katexSpans).toHaveLength(5);
  const katexDisplays = html.match(/class="katex-display"/g) ?? [];
  expect(katexDisplays).toHaveLength(1);

  // Text preserved around math.
  expect(html).toContain('The Pythagorean theorem states ');
  expect(html).toContain('Given sides ');
  expect(html).toContain(', the hypotenuse ');
  expect(html).toContain(' satisfies:');
  // Currency stays as text.
  expect(html).toContain('The textbook costs $20 and shipping is $5 extra.');

  // KaTeX produced real output, not an empty shell.
  expect(html).toContain('<math');
  for (const ch of ['a', 'b', 'c']) {
    expect(html).toContain(`>${ch}<`);
  }
}

describe('e2e — one-shot parse → KaTeX → HTML', () => {
  it('renders the README example correctly', () => {
    expectRenderedPipeline(renderEventsToHtml(parse(LLM_RESPONSE)));
  });
});

describe('e2e — parseStream → KaTeX → HTML', () => {
  // Rendered HTML must be identical regardless of chunk boundaries.
  for (const strategy of CHUNK_STRATEGIES) {
    it(`${strategy.name} produces identical rendered HTML`, async () => {
      const chunks = strategy.split(LLM_RESPONSE);
      expect(chunks.join('')).toBe(LLM_RESPONSE);

      const events: YaltEvent[] = [];
      for await (const event of parseStream(asAsyncIterable(chunks))) {
        events.push(event);
      }

      expectRenderedPipeline(renderEventsToHtml(events));
    });
  }

  it('delimiter-cruel is byte-identical with one-shot parse', async () => {
    // Adversarial chunker must produce the same HTML as one-shot parse.
    const cruel = CHUNK_STRATEGIES.find(s => s.name === 'delimiter-cruel')!;
    const chunks = cruel.split(LLM_RESPONSE);

    const events: YaltEvent[] = [];
    for await (const event of parseStream(asAsyncIterable(chunks))) {
      events.push(event);
    }

    expect(renderEventsToHtml(events)).toBe(
      renderEventsToHtml(parse(LLM_RESPONSE)),
    );
  });
});

describe('e2e — progressive mode → KaTeX → HTML', () => {
  // Each `mathAppend` re-renders with `throwOnError: false`; `mathEnd`
  // finalises with strict mode. `toRenderInput` wraps both partial and
  // final buffers so environment bodies get their `\begin{…}…\end{…}`.
  it('renders partial TeX on each append and finalises with strict mode', async () => {
    const chunks = CHUNK_STRATEGIES.find(s => s.name === 'fixed-8')!.split(
      LLM_RESPONSE,
    );

    const tokeniser = new YaltTokeniser({ progressive: true });
    const segments: string[] = [];
    let start: MathStartEvent | null = null;
    let buffer = '';
    let placeholder: number | null = null;
    let appendRenders = 0;
    let finalRenders = 0;

    for (const chunk of chunks) {
      for (const event of tokeniser.write(chunk)) {
        if (event.type === 'text') {
          segments.push(escapeHtml(event.value));
        } else if (event.type === 'mathStart') {
          start = event;
          buffer = '';
          placeholder = segments.length;
          segments.push(''); // reserve the slot
        } else if (event.type === 'mathAppend' && start) {
          buffer += event.value;
          appendRenders++;
          const { tex, displayMode } = toRenderInput({ ...start, value: buffer });
          segments[placeholder!] = katex.renderToString(tex, {
            displayMode,
            throwOnError: false,
          });
        } else if (event.type === 'mathEnd') {
          if (!event.aborted) {
            finalRenders++;
            const { tex, displayMode } = toRenderInput(event);
            segments[placeholder!] = katex.renderToString(tex, {
              displayMode,
              throwOnError: true,
            });
          }
          start = null;
          placeholder = null;
        }
      }
    }
    for (const event of tokeniser.end()) {
      if (event.type === 'text') segments.push(escapeHtml(event.value));
    }

    // At least one partial render per math span — confirms progressive
    // mode actually streamed intermediate states.
    expect(appendRenders).toBeGreaterThanOrEqual(5);
    expect(finalRenders).toBe(5);

    expectRenderedPipeline(segments.join(''));
  });
});
