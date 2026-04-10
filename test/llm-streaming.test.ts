/**
 * Cross-product: LLM fixtures × chunking strategies.
 *
 * Asserts three invariants:
 *   1. Extracted math matches hand-written `expectedMath` per fixture.
 *   2. Chunked parsing produces the same events as one-shot parse.
 *   3. Progressive-mode `mathAppend` values concatenate to `mathEnd.value`.
 */
import { describe, it, expect } from 'vitest';
import { YaltTokeniser, parse } from '../src/index.js';
import type { MathStartEvent, MathEndEvent } from '../src/index.js';
import { LLM_FIXTURES } from './llm-fixtures.js';
import { CHUNK_STRATEGIES } from './chunking.js';
import {
  drain,
  mathEvents,
  normaliseText,
  reconstructInput,
  textOf,
} from './helpers.js';

describe('llm-streaming — expectedMath matches one-shot', () => {
  for (const fx of LLM_FIXTURES) {
    it(`${fx.name} (${fx.style})`, () => {
      const extracted = mathEvents(parse(fx.input)).map(m => m.value);
      expect(extracted).toEqual([...fx.expectedMath]);
    });
  }
});

describe('llm-streaming — text round-trip', () => {
  // text values + math raws must reconstruct the original input.
  for (const fx of LLM_FIXTURES) {
    it(`${fx.name} reconstructs original input`, () => {
      expect(reconstructInput(parse(fx.input))).toBe(fx.input);
    });
  }
});

describe('llm-streaming — streaming invariance across chunking strategies', () => {
  for (const fx of LLM_FIXTURES) {
    const oneShotEvents = normaliseText(parse(fx.input));

    for (const strategy of CHUNK_STRATEGIES) {
      it(`${fx.name} × ${strategy.name}`, () => {
        const chunks = strategy.split(fx.input);
        expect(chunks.join('')).toBe(fx.input); // sanity check the strategy

        const streamed = normaliseText(drain(new YaltTokeniser(), chunks));
        expect(streamed).toEqual(oneShotEvents);
      });
    }
  }
});

describe('llm-streaming — progressive mode consistency', () => {
  for (const fx of LLM_FIXTURES) {
    // Hoisted outside the strategy loop to avoid re-parsing per strategy.
    const nonProgressiveMathCount = mathEvents(parse(fx.input)).length;

    for (const strategy of CHUNK_STRATEGIES) {
      it(`${fx.name} × ${strategy.name}`, () => {
        const chunks = strategy.split(fx.input);
        const tok = new YaltTokeniser({ progressive: true });
        const events = drain(tok, chunks);

        // Must not emit any non-progressive `math` events.
        expect(events.some(e => e.type === 'math')).toBe(false);

        // mathStart / mathEnd must be balanced.
        const starts = events.filter(
          (e): e is MathStartEvent => e.type === 'mathStart',
        );
        const ends = events.filter(
          (e): e is MathEndEvent => e.type === 'mathEnd',
        );
        expect(starts).toHaveLength(ends.length);

        // Concatenated mathAppend values must equal the mathEnd value.
        let inMath = false;
        let appendsBuffer = '';
        let completedSpans = 0;
        for (const e of events) {
          if (e.type === 'mathStart') {
            inMath = true;
            appendsBuffer = '';
          } else if (e.type === 'mathAppend' && inMath) {
            appendsBuffer += e.value;
          } else if (e.type === 'mathEnd') {
            expect(appendsBuffer).toBe(e.value);
            completedSpans++;
            inMath = false;
            appendsBuffer = '';
          }
        }

        // Completed (non-aborted) spans must equal the non-progressive count.
        const abortedCount = ends.filter(e => e.aborted).length;
        expect(completedSpans - abortedCount).toBe(nonProgressiveMathCount);
      });
    }
  }
});

describe('llm-streaming — text content preserved verbatim', () => {
  // Streamed text events (+ math raws) must equal the original input.
  for (const fx of LLM_FIXTURES) {
    const oneShotText = textOf(parse(fx.input));

    for (const strategy of CHUNK_STRATEGIES) {
      it(`${fx.name} × ${strategy.name}`, () => {
        const chunks = strategy.split(fx.input);
        const events = drain(new YaltTokeniser(), chunks);
        expect(reconstructInput(events)).toBe(fx.input);
        expect(textOf(events)).toBe(oneShotText);
      });
    }
  }
});
