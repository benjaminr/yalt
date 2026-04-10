/**
 * PROGRESSIVE MODE - render partial math as tokens arrive.
 *
 * In default mode, yalt emits a `math` event only when the closing
 * delimiter arrives. For long block equations, progressive mode emits
 * `mathStart` -> `mathAppend*` -> `mathEnd` so a chat UI can render
 * partial TeX mid-stream (with KaTeX's throwOnError: false).
 *
 * Run:  npx tsx --env-file=.env.local examples/progressive.ts
 */
import Anthropic from '@anthropic-ai/sdk';
// --- yalt: import the push-based tokeniser and toRenderInput ---
import { YaltTokeniser, toRenderInput } from 'yalt';
import type { MathStartEvent } from 'yalt';

const client = new Anthropic();

const PROMPT =
  'Write a multi-line aligned derivation of the quadratic formula ' +
  'using \\begin{align*}. Make it at least 5 lines.';

const stream = client.messages.stream({
  model: 'claude-sonnet-4-20250514',
  max_tokens: 1024,
  messages: [{ role: 'user', content: PROMPT }],
});

// --- yalt: create a tokeniser with progressive: true ---
// This gives mathStart / mathAppend / mathEnd instead of a single math event.
const tokeniser = new YaltTokeniser({ progressive: true });

let currentStart: MathStartEvent | null = null;
let buffer = '';

console.log('--- Progressive streaming ---\n');

for await (const event of stream) {
  if (
    event.type !== 'content_block_delta' ||
    event.delta.type !== 'text_delta'
  ) {
    continue;
  }

  // --- yalt: feed each chunk to the tokeniser ---
  for (const yaltEvent of tokeniser.write(event.delta.text)) {
    if (yaltEvent.type === 'text') {
      process.stdout.write(yaltEvent.value);

    } else if (yaltEvent.type === 'mathStart') {
      // --- yalt: opening delimiter detected ---
      currentStart = yaltEvent;
      buffer = '';
      const mode = yaltEvent.display === 'block' ? 'BLOCK' : 'INLINE';
      process.stdout.write(`\x1b[33m[${mode} math opening...]\x1b[0m`);

    } else if (yaltEvent.type === 'mathAppend' && currentStart) {
      // --- yalt: more math content arrived ---
      buffer += yaltEvent.value;
      // In a browser you'd re-render the placeholder here:
      //   const { tex, displayMode } = toRenderInput({ ...currentStart, value: buffer });
      //   placeholder.innerHTML = katex.renderToString(tex, {
      //     displayMode, throwOnError: false,
      //   });
      process.stdout.write(`\x1b[36m${yaltEvent.value}\x1b[0m`);

    } else if (yaltEvent.type === 'mathEnd') {
      // --- yalt: closing delimiter detected (or stream aborted) ---
      if (!yaltEvent.aborted) {
        const { tex, displayMode } = toRenderInput(yaltEvent);
        const mode = displayMode ? 'block' : 'inline';
        process.stdout.write(
          `\x1b[32m [complete, ${mode}, ${tex.length} chars]\x1b[0m`,
        );
      } else {
        process.stdout.write(`\x1b[31m [aborted]\x1b[0m`);
      }
      currentStart = null;
      buffer = '';
    }
  }
}

// --- yalt: flush any remaining content ---
for (const yaltEvent of tokeniser.end()) {
  if (yaltEvent.type === 'text') {
    process.stdout.write(yaltEvent.value);
  } else if (yaltEvent.type === 'mathEnd' && yaltEvent.aborted) {
    process.stdout.write(`\x1b[31m [stream ended mid-math]\x1b[0m`);
  }
}

console.log('\n');
