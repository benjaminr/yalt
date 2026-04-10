/**
 * WITH YALT - proper streaming math extraction from an Anthropic stream.
 *
 * Same prompt as without-yalt.ts, but each chunk is fed through yalt as
 * it arrives. Math events come out with the TeX already isolated, ready
 * to pass to KaTeX / Temml / MathJax.
 *
 * Run:  npx tsx --env-file=.env.local examples/with-yalt.ts
 */
import Anthropic from '@anthropic-ai/sdk';
// --- yalt: import parseStream and toRenderInput ---
import { parseStream, toRenderInput } from 'yalt';

const client = new Anthropic();

const PROMPT =
  'Derive the quadratic formula from ax^2 + bx + c = 0. ' +
  'Use LaTeX for all math. Keep it to 3-4 steps.';

// Step 1: Turn Anthropic's chunk objects into a string iterable.
// parseStream accepts AsyncIterable<string>. Anthropic's SDK yields
// event objects, so we extract the text deltas.

const stream = client.messages.stream({
  model: 'claude-sonnet-4-20250514',
  max_tokens: 1024,
  messages: [{ role: 'user', content: PROMPT }],
});

async function* textDeltas() {
  for await (const event of stream) {
    if (
      event.type === 'content_block_delta' &&
      event.delta.type === 'text_delta'
    ) {
      yield event.delta.text;
    }
  }
}

// Step 2: Pipe through yalt and handle events.
// --- yalt: parseStream consumes the text deltas and yields events ---
// In a real UI you'd render text as text and math through KaTeX.
// Here we log what a renderer would receive.

console.log('--- Streaming with yalt ---\n');

let mathCount = 0;
let textLength = 0;

for await (const event of parseStream(textDeltas())) {
  if (event.type === 'text') {
    process.stdout.write(event.value);
    textLength += event.value.length;
  } else if (event.type === 'math') {
    // --- yalt: toRenderInput returns { tex, displayMode } ---
    // In a browser, this is where you'd call:
    //   katex.renderToString(tex, { displayMode, throwOnError: false })
    const { tex, displayMode } = toRenderInput(event);
    const mode = displayMode ? 'block' : 'inline';
    process.stdout.write(`\x1b[36m[${mode}: ${tex}]\x1b[0m`);
    mathCount++;
  }
}

console.log('\n');
console.log('--- Summary ---\n');
console.log(`  Text characters: ${textLength}`);
console.log(`  Math expressions extracted: ${mathCount}`);
console.log('  Delimiters handled: $, $$, \\(...\\), \\[...\\], \\begin{env}');
console.log('  Streaming: each event emitted as soon as its delimiter closes');
console.log('  No re-parsing: O(n) in total input, regardless of chunk size');
