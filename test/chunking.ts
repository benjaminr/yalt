/**
 * Strategies for slicing an input string into chunks. Each strategy
 * returns chunks whose concatenation equals the original input, so
 * feeding them through a streaming tokeniser must produce the same
 * events as a one-shot parse.
 */

export interface ChunkStrategy {
  readonly name: string;
  readonly split: (input: string) => string[];
}

const CH_LF = 10;
const CH_SPACE = 32;
const CH_DOLLAR = 36;
const CH_BACKSLASH = 92;

/** The whole input as a single chunk — equivalent to a one-shot parse. */
export const oneShot: ChunkStrategy = {
  name: 'one-shot',
  split: input => (input.length === 0 ? [] : [input]),
};

/** One character per chunk — the pathological worst case. */
export const charByChar: ChunkStrategy = {
  name: 'char-by-char',
  split: input => input.split(''),
};

/** Fixed-size chunks of `size` characters. */
export function fixedSize(size: number): ChunkStrategy {
  if (size <= 0) throw new Error(`fixedSize: size must be positive, got ${size}`);
  return {
    name: `fixed-${size}`,
    split: input => {
      const out: string[] = [];
      for (let i = 0; i < input.length; i += size) {
        out.push(input.slice(i, i + size));
      }
      return out;
    },
  };
}

/**
 * Reproducible pseudo-random chunk sizes in `[minSize, maxSize]`. Uses a
 * tiny mulberry32 PRNG so tests are deterministic across machines.
 */
export function randomSizes(
  seed: number,
  minSize = 1,
  maxSize = 40,
): ChunkStrategy {
  if (minSize < 1 || maxSize < minSize) {
    throw new Error(`randomSizes: bad size range ${minSize}..${maxSize}`);
  }
  return {
    name: `random-${seed}`,
    split: input => {
      const rand = mulberry32(seed);
      const out: string[] = [];
      let i = 0;
      while (i < input.length) {
        const range = maxSize - minSize + 1;
        const size = minSize + Math.floor(rand() * range);
        out.push(input.slice(i, i + size));
        i += size;
      }
      return out;
    },
  };
}

/**
 * Word-boundary chunks, mimicking how an LLM streams tokens: each chunk is
 * roughly one whitespace-delimited word including its trailing space or
 * newline.
 */
export const tokenLike: ChunkStrategy = {
  name: 'token-like',
  split: input => {
    const out: string[] = [];
    let start = 0;
    for (let i = 0; i < input.length; i++) {
      const ch = input.charCodeAt(i);
      if (ch === CH_SPACE || ch === CH_LF) {
        out.push(input.slice(start, i + 1));
        start = i + 1;
      }
    }
    if (start < input.length) out.push(input.slice(start));
    return out;
  },
};

/**
 * Adversarial splits between the characters of compound delimiters
 * (`$$`, `\(`, `\)`, `\[`, `\]`, and the letters of `\begin{…}` /
 * `\end{…}`). Exercises held-back-text logic for partial delimiters.
 */
export const delimiterCruel: ChunkStrategy = {
  name: 'delimiter-cruel',
  split: input => {
    // Collect indices at which to cut. A cut at `k` means the next
    // chunk starts at position `k`.
    const cuts = new Set<number>();
    for (let i = 0; i < input.length; i++) {
      const ch = input.charCodeAt(i);
      if (ch === CH_DOLLAR && input.charCodeAt(i + 1) === CH_DOLLAR) {
        cuts.add(i + 1);
      }
      if (ch === CH_BACKSLASH) {
        cuts.add(i + 1);
        // Also split inside `\begin{align}` / `\end{align}` at each letter.
        const envMatch = /^\\(begin|end)\{([a-zA-Z*]+)\}/.exec(
          input.slice(i, i + 16),
        );
        if (envMatch) {
          const nameStart = i + 1 + envMatch[1].length + 1; // after `\begin{`
          const nameEnd = nameStart + envMatch[2].length;
          for (let k = nameStart; k <= nameEnd; k++) cuts.add(k);
        }
      }
    }
    const sorted = [...cuts].filter(k => k > 0 && k < input.length).sort(
      (a, b) => a - b,
    );
    const out: string[] = [];
    let prev = 0;
    for (const k of sorted) {
      out.push(input.slice(prev, k));
      prev = k;
    }
    if (prev < input.length) out.push(input.slice(prev));
    return out;
  },
};

/** All strategies used by the streaming cross-product test. */
export const CHUNK_STRATEGIES: readonly ChunkStrategy[] = [
  oneShot,
  charByChar,
  fixedSize(1),
  fixedSize(3),
  fixedSize(8),
  fixedSize(32),
  fixedSize(128),
  randomSizes(0xc0ffee),
  randomSizes(0xdeadbeef, 1, 12),
  tokenLike,
  delimiterCruel,
];

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Mulberry32: a tiny, fast, seedable 32-bit PRNG. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
