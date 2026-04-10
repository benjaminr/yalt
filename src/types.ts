/**
 * Which flavour of delimiter surrounded a piece of math.
 *
 *  - `dollar` — `$…$` or `$$…$$`
 *  - `paren` — `\(…\)`
 *  - `bracket` — `\[…\]`
 *  - `environment` — `\begin{name}…\end{name}`
 */
export type DelimiterKind = 'dollar' | 'paren' | 'bracket' | 'environment';

/** Whether the math should render inline with text or as a centred block. */
export type Display = 'inline' | 'block';

/** Ordinary text outside of any math construct. */
export interface TextEvent {
  type: 'text';
  value: string;
}

/** A complete math expression. Emitted in the default (non-progressive) mode. */
export interface MathEvent {
  type: 'math';
  /** Inner TeX content (what you'd pass to `katex.render`). */
  value: string;
  /** The full source including opening and closing delimiters. */
  raw: string;
  display: Display;
  delimiter: DelimiterKind;
  /** Present when `delimiter === 'environment'`. */
  environment?: string;
}

/** Emitted in progressive mode the moment an opening delimiter is seen. */
export interface MathStartEvent {
  type: 'mathStart';
  display: Display;
  delimiter: DelimiterKind;
  environment?: string;
}

/**
 * Emitted in progressive mode for each committed slice of math body text.
 * Consumers should concatenate `value`s across `mathAppend` events to build
 * up the inner content.
 */
export interface MathAppendEvent {
  type: 'mathAppend';
  value: string;
}

/**
 * Emitted in progressive mode when the closing delimiter is seen — or, if the
 * stream ends mid-math, with `aborted: true`.
 */
export interface MathEndEvent {
  type: 'mathEnd';
  /** The full canonical inner content (equivalent to concatenated appends). */
  value: string;
  /** The full raw source including delimiters. */
  raw: string;
  display: Display;
  delimiter: DelimiterKind;
  environment?: string;
  /** True when the stream ended without a matching close. */
  aborted?: boolean;
}

export type YaltEvent =
  | TextEvent
  | MathEvent
  | MathStartEvent
  | MathAppendEvent
  | MathEndEvent;

/** Options accepted by {@link YaltTokeniser} and {@link parse}. */
export interface YaltOptions {
  /** Enable `$...$` and `$$...$$` detection. Default: `true`. */
  dollar?: boolean;
  /** Enable `\(...\)` detection. Default: `true`. */
  paren?: boolean;
  /** Enable `\[...\]` detection. Default: `true`. */
  bracket?: boolean;
  /** Enable `\begin{env}...\end{env}` detection. Default: `true`. */
  environment?: boolean;
  /**
   * Environments treated as math. Defaults to
   * {@link DEFAULT_MATH_ENVIRONMENTS}. Supply your own list to extend or
   * restrict.
   */
  environmentWhitelist?: readonly string[];
  /**
   * Skip over fenced code blocks and inline code spans so that delimiters
   * inside them are not misinterpreted as math. Default: `true`.
   */
  skipCode?: boolean;
  /**
   * Apply KaTeX-style heuristics to `$` so that currency text like `$100` is
   * not misread as inline math. Default: `true`.
   */
  dollarCurrencyHeuristic?: boolean;
  /**
   * When `true`, emit `mathStart` / `mathAppend` / `mathEnd` events during
   * streaming instead of a single `math` event on close. Useful for
   * progressively rendering partial TeX to KaTeX with
   * `throwOnError: false`. Default: `false`.
   */
  progressive?: boolean;
}

/**
 * Default set of LaTeX environments recognised as math by the tokeniser.
 *
 * These are the environments emitted by current frontier LLMs when producing
 * multi-line equations. Extend or replace via
 * `YaltOptions.environmentWhitelist`.
 */
export const DEFAULT_MATH_ENVIRONMENTS: readonly string[] = [
  'equation',
  'equation*',
  'align',
  'align*',
  'alignat',
  'alignat*',
  'gather',
  'gather*',
  'multline',
  'multline*',
  'flalign',
  'flalign*',
  'eqnarray',
  'eqnarray*',
  'math',
  'displaymath',
  'CD',
];
