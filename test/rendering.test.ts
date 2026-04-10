/**
 * Rendering check: extracted math events must render through KaTeX in
 * strict mode without errors. Confirms the output is valid TeX that
 * can be passed straight to a renderer.
 */
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import { parse, toRenderInput, type RenderInput } from '../src/index.js';
import { LLM_FIXTURES } from './llm-fixtures.js';
import { mathEvents } from './helpers.js';

function render({ tex, displayMode }: RenderInput): string {
  return katex.renderToString(tex, {
    throwOnError: true,
    strict: 'error',
    displayMode,
  });
}

describe('rendering — every extracted math renders cleanly with KaTeX', () => {
  for (const fx of LLM_FIXTURES) {
    it(`${fx.name} (${fx.style})`, () => {
      const events = mathEvents(parse(fx.input));

      for (const event of events) {
        const input = toRenderInput(event);
        const html = render(input);

        expect(html).toMatch(/^<span class="katex/);
        // Verify displayMode round-trips: katex-display appears iff block.
        if (input.displayMode) {
          expect(html).toContain('katex-display');
        } else {
          expect(html).not.toContain('katex-display');
        }
      }
    });
  }
});

describe('rendering — progressive partial TeX tolerates throwOnError:false', () => {
  // With `throwOnError: false`, KaTeX emits error HTML for partial TeX
  // instead of throwing. Progressive mode relies on this behaviour.
  for (const fx of LLM_FIXTURES) {
    it(`${fx.name} prefixes never throw`, () => {
      const events = mathEvents(parse(fx.input));

      for (const event of events) {
        const full = toRenderInput(event).tex;
        // Sample a handful of prefixes per span so the test stays fast
        // on long display equations.
        const samplePoints = Math.min(full.length, 8);
        for (let s = 1; s <= samplePoints; s++) {
          const prefix = full.slice(
            0,
            Math.ceil((full.length * s) / samplePoints),
          );
          expect(() =>
            katex.renderToString(prefix, {
              throwOnError: false,
              displayMode: event.display === 'block',
            }),
          ).not.toThrow();
        }
      }
    });
  }
});
