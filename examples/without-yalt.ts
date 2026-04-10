/**
 * WITHOUT YALT - the typical approach to streaming LLM math output.
 *
 * This is how most chat UIs handle math today: accumulate the raw text
 * and either (a) regex it, (b) ignore it, or (c) re-parse the whole
 * buffer every chunk with a markdown parser.
 *
 * Run:  npx tsx --env-file=.env.local examples/without-yalt.ts
 */
import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic();

const PROMPT =
  'Derive the quadratic formula from ax^2 + bx + c = 0. ' +
  'Use LaTeX for all math. Keep it to 3-4 steps.';

// Approach 1: Just dump the raw text.
// This is what most chat UIs do. The math arrives as raw LaTeX source
// and the user sees \( and \begin{align*} literals in the output.

console.log('--- Approach 1: raw text (no math rendering) ---\n');

const stream = client.messages.stream({
  model: 'claude-sonnet-4-20250514',
  max_tokens: 1024,
  messages: [{ role: 'user', content: PROMPT }],
});

let fullText = '';
for await (const event of stream) {
  if (
    event.type === 'content_block_delta' &&
    event.delta.type === 'text_delta'
  ) {
    const chunk = event.delta.text;
    process.stdout.write(chunk);
    fullText += chunk;
  }
}

console.log('\n');

// Approach 2: Naive regex extraction.
// The next thing people try. Misses \(...\) and \begin{...}, and pairs
// currency $s into bogus math spans.

console.log('--- Approach 2: naive regex extraction ---\n');

const naiveMatches = fullText.match(/\$([^$]+)\$/g) ?? [];
console.log(`Found ${naiveMatches.length} "math" spans via $..$ regex:`);
for (const m of naiveMatches) {
  console.log(`  ${m}`);
}

console.log('\nProblems:');
console.log('  - Misses \\(...\\) delimiters entirely');
console.log('  - Misses \\begin{align}...\\end{align} entirely');
console.log('  - May pair currency $10 with a later $ into bogus math');
console.log(
  '  - Cannot stream - must wait for the full response before parsing',
);
