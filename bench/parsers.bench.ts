/**
 * Parser throughput benchmarks.
 *
 * The `dollar-only` bench feeds inputs that use *only* `$...$` and
 * `$$...$$`, which is the intersection of delimiters supported by every
 * library under test. This is the fair apples-to-apples comparison.
 *
 * The `full-mix` bench uses every delimiter flavour modern LLMs emit
 * (`\(…\)`, `\[…\]`, `\begin{env}…\end{env}`). micromark-extension-math and
 * markdown-it-texmath **silently drop** these delimiters — they complete the
 * parse without emitting math — so on these inputs they are effectively
 * benchmarking a broken no-op. yalt and the regex baseline are the only
 * participants that actually extract the math.
 *
 * The `streaming` bench simulates progressive LLM output by feeding a long
 * input in small chunks. yalt's push-based API processes each chunk in
 * constant extra work, whereas the markdown-first parsers have no streaming
 * API and must re-parse the whole buffer each time a new chunk arrives —
 * O(total²) in the worst case.
 */
import { bench, describe } from 'vitest';
import { parse as yaltParse, YaltTokeniser } from '../src/index.js';
import { micromark } from 'micromark';
// @ts-expect-error — upstream has no types for this entry point.
import { math as micromarkMath } from 'micromark-extension-math';
import MarkdownIt from 'markdown-it';
// @ts-expect-error — markdown-it-texmath has no bundled types.
import texmath from 'markdown-it-texmath';
import * as smd from 'streaming-markdown';
import {
  DOLLAR_ONLY_FIXTURES,
  FULL_MEDIUM,
  FULL_LARGE,
  DOLLAR_ONLY_MEDIUM,
  DOLLAR_ONLY_LARGE,
  type DollarOnlyFixtureName,
} from './fixtures.js';

// ---------------------------------------------------------------------------
// Competitor setups
// ---------------------------------------------------------------------------

/**
 * Minimal micromark html extension that consumes every math token without
 * running a renderer. Lets us measure micromark's parsing cost in isolation,
 * for a cleaner comparison against yalt (which also does not render).
 */
const stubMathHtml = {
  enter: {
    mathFlow(this: { buffer: () => void }) {
      this.buffer();
    },
    mathFlowFenceMeta(this: { buffer: () => void }) {
      this.buffer();
    },
    mathText(this: { buffer: () => void }) {
      this.buffer();
    },
  },
  exit: {
    mathFlow(this: { resume: () => string }) {
      this.resume();
    },
    mathFlowFence() {
      /* noop */
    },
    mathFlowFenceMeta(this: { resume: () => string }) {
      this.resume();
    },
    mathFlowValue() {
      /* noop */
    },
    mathText(this: { resume: () => string }) {
      this.resume();
    },
    mathTextData() {
      /* noop */
    },
  },
};

function micromarkParse(input: string): string {
  return micromark(input, {
    extensions: [micromarkMath()],
    htmlExtensions: [stubMathHtml],
  });
}

// markdown-it-texmath needs a "katex engine" — give it a stub that just
// returns the raw TeX so we measure parsing, not rendering.
const stubKatex = {
  renderToString(tex: string): string {
    return tex;
  },
};

const md = new MarkdownIt().use(texmath, {
  engine: stubKatex,
  delimiters: 'dollars',
});

function markdownItTexmathParse(input: string): string {
  return md.render(input);
}

/**
 * Naive regex baseline — the kind of approach developers reach for before
 * realising how many edge cases exist. Does not handle escaped delimiters,
 * code fences, or currency disambiguation. Included purely as an upper-bound
 * on "pure regex" throughput.
 */
const BLOCK_DOLLAR_RE = /\$\$([^$]|\$(?!\$))+\$\$/g;
const INLINE_DOLLAR_RE = /(?<![\\$])\$([^$\n]+?)(?<!\\)\$/g;
const PAREN_RE = /\\\(([\s\S]+?)\\\)/g;
const BRACKET_RE = /\\\[([\s\S]+?)\\\]/g;
const ENVIRONMENT_RE =
  /\\begin\{([a-zA-Z*]+)\}([\s\S]*?)\\end\{\1\}/g;

function regexBaseline(input: string): string[] {
  const found: string[] = [];
  for (const m of input.matchAll(BLOCK_DOLLAR_RE)) found.push(m[0]);
  for (const m of input.matchAll(INLINE_DOLLAR_RE)) found.push(m[0]);
  for (const m of input.matchAll(PAREN_RE)) found.push(m[0]);
  for (const m of input.matchAll(BRACKET_RE)) found.push(m[0]);
  for (const m of input.matchAll(ENVIRONMENT_RE)) found.push(m[0]);
  return found;
}

/**
 * streaming-markdown - the only other push-based markdown parser
 * that also recognises math delimiters. Configured with a no-op renderer so
 * we measure its pure tokenisation cost, not DOM mutation.
 */
const smdNoopRenderer: smd.Any_Renderer = {
  data: undefined,
  add_token: () => {},
  end_token: () => {},
  add_text: () => {},
  set_attr: () => {},
};

function smdParseOneShot(input: string): void {
  const p = smd.parser(smdNoopRenderer);
  smd.parser_write(p, input);
  smd.parser_end(p);
}

function smdParseChunks(chunks: readonly string[]): void {
  const p = smd.parser(smdNoopRenderer);
  for (const chunk of chunks) smd.parser_write(p, chunk);
  smd.parser_end(p);
}

// ---------------------------------------------------------------------------
// Dollar-only benches (apples-to-apples)
// ---------------------------------------------------------------------------

const dollarNames: DollarOnlyFixtureName[] = [
  'tiny',
  'small',
  'medium',
  'large',
];

for (const name of dollarNames) {
  const input = DOLLAR_ONLY_FIXTURES[name];
  const sizeLabel = `${name} (${input.length} chars)`;

  describe(`dollar-only — ${sizeLabel}`, () => {
    bench('yalt', () => {
      yaltParse(input);
    });

    bench('streaming-markdown (push, noop renderer)', () => {
      smdParseOneShot(input);
    });

    bench('micromark (+math, stub render)', () => {
      micromarkParse(input);
    });

    bench('markdown-it + texmath (stub render)', () => {
      markdownItTexmathParse(input);
    });

    bench('regex baseline', () => {
      regexBaseline(input);
    });
  });
}

// ---------------------------------------------------------------------------
// Full delimiter mix — only yalt and the regex baseline actually find the
// math; the others parse but emit nothing. Useful for showing coverage.
// ---------------------------------------------------------------------------

describe(`full-mix — medium (${FULL_MEDIUM.length} chars)`, () => {
  bench('yalt', () => {
    yaltParse(FULL_MEDIUM);
  });

  bench('regex baseline', () => {
    regexBaseline(FULL_MEDIUM);
  });

  bench('micromark (drops \\(, \\[, \\begin)', () => {
    micromarkParse(FULL_MEDIUM);
  });

  bench('markdown-it + texmath (drops \\(, \\[, \\begin)', () => {
    markdownItTexmathParse(FULL_MEDIUM);
  });
});

describe(`full-mix — large (${FULL_LARGE.length} chars)`, () => {
  bench('yalt', () => {
    yaltParse(FULL_LARGE);
  });

  bench('regex baseline', () => {
    regexBaseline(FULL_LARGE);
  });
});

// ---------------------------------------------------------------------------
// Streaming — yalt-exclusive territory
// ---------------------------------------------------------------------------

/** Slice an input into equal-ish chunks of `chunkSize` characters. */
function chunkify(input: string, chunkSize: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < input.length; i += chunkSize) {
    out.push(input.slice(i, i + chunkSize));
  }
  return out;
}

const STREAM_INPUT = DOLLAR_ONLY_LARGE;
const STREAM_CHUNKS_LARGE = chunkify(STREAM_INPUT, 32);

describe(`streaming — ${STREAM_INPUT.length} chars, 32-char chunks (${STREAM_CHUNKS_LARGE.length} chunks)`, () => {
  bench('yalt (push-based, incremental)', () => {
    const tok = new YaltTokeniser();
    for (const chunk of STREAM_CHUNKS_LARGE) tok.write(chunk);
    tok.end();
  });

  bench('streaming-markdown (push-based, incremental)', () => {
    smdParseChunks(STREAM_CHUNKS_LARGE);
  });

  // For a markdown-first library with no streaming API, the only way to
  // "update" on each chunk is to re-parse the accumulated buffer. This is
  // what a naïve progressive renderer (Streamdown's remend included) ends
  // up doing per chunk — O(total²) across the whole stream.
  bench('micromark (re-parse on each chunk)', () => {
    let buffer = '';
    for (const chunk of STREAM_CHUNKS_LARGE) {
      buffer += chunk;
      micromarkParse(buffer);
    }
  });

  bench('markdown-it + texmath (re-parse on each chunk)', () => {
    let buffer = '';
    for (const chunk of STREAM_CHUNKS_LARGE) {
      buffer += chunk;
      markdownItTexmathParse(buffer);
    }
  });
});

// ---------------------------------------------------------------------------
// Scaling — does cost grow linearly or quadratically with chunk count?
//
// Holds the total payload constant (`DOLLAR_ONLY_MEDIUM` repeated once) and
// varies only the chunk granularity. A streaming parser should be flat; a
// re-parse-on-each-chunk approach should get worse as chunks get finer.
// ---------------------------------------------------------------------------

const SCALING_INPUT = DOLLAR_ONLY_MEDIUM;

for (const chunkSize of [512, 128, 32, 8]) {
  const chunks = chunkify(SCALING_INPUT, chunkSize);
  const label = `scaling — ${SCALING_INPUT.length} chars in ${chunks.length}×${chunkSize}-char chunks`;

  describe(label, () => {
    bench('yalt (push-based)', () => {
      const tok = new YaltTokeniser();
      for (const chunk of chunks) tok.write(chunk);
      tok.end();
    });

    bench('streaming-markdown (push-based)', () => {
      smdParseChunks(chunks);
    });

    bench('markdown-it + texmath (re-parse each chunk)', () => {
      let buffer = '';
      for (const chunk of chunks) {
        buffer += chunk;
        markdownItTexmathParse(buffer);
      }
    });
  });
}
