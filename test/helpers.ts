import type { YaltTokeniser } from '../src/index.js';
import type {
  YaltEvent,
  TextEvent,
  MathEvent,
} from '../src/index.js';
import { LLM_FIXTURES, type LlmFixture } from './llm-fixtures.js';

/** Concatenate all `text` event values into a single string. */
export function textOf(events: YaltEvent[]): string {
  return events
    .filter((e): e is TextEvent => e.type === 'text')
    .map(e => e.value)
    .join('');
}

/** Filter a stream of events down to just the `math` events. */
export function mathEvents(events: YaltEvent[]): MathEvent[] {
  return events.filter((e): e is MathEvent => e.type === 'math');
}

/** Feed a sequence of chunks through a tokeniser and collect all events. */
export function drain(
  tokeniser: YaltTokeniser,
  chunks: string[],
): YaltEvent[] {
  const events: YaltEvent[] = [];
  for (const chunk of chunks) events.push(...tokeniser.write(chunk));
  events.push(...tokeniser.end());
  return events;
}

/**
 * Merge consecutive `text` events so streamed output can be compared against
 * a one-shot parse regardless of where chunk boundaries landed.
 */
export function normaliseText(events: YaltEvent[]): YaltEvent[] {
  const out: YaltEvent[] = [];
  for (const e of events) {
    const last = out[out.length - 1];
    if (e.type === 'text' && last && last.type === 'text') {
      last.value += e.value;
    } else {
      out.push({ ...e });
    }
  }
  return out;
}

/** Reconstruct the original input from `text` values and math `raw` values. */
export function reconstructInput(events: YaltEvent[]): string {
  let out = '';
  for (const e of events) {
    if (e.type === 'text') out += e.value;
    else if (e.type === 'math') out += e.raw;
  }
  return out;
}

/** Look up an LLM fixture by name, throwing if not found. */
export function findFixture(name: string): LlmFixture {
  const fx = LLM_FIXTURES.find(f => f.name === name);
  if (!fx) throw new Error(`LLM fixture not found: ${name}`);
  return fx;
}
