import type {
  YaltEvent,
  YaltOptions,
  DelimiterKind,
  Display,
  MathEvent,
  MathStartEvent,
  MathEndEvent,
} from './types.js';
import { DEFAULT_MATH_ENVIRONMENTS } from './types.js';
import { canOpenDollar, canCloseDollar, isEscaped } from './heuristics.js';

// Character code shortcuts. Using charCodeAt for every comparison is measurably
// faster than string equality on V8 and keeps the hot loops branch-friendly.
const CH_LF = 10;
const CH_SPACE = 32;
const CH_DOLLAR = 36;
const CH_LPAREN = 40;
const CH_STAR = 42;
const CH_LBRACKET = 91;
const CH_BACKSLASH = 92;
const CH_BACKTICK = 96;
const CH_RBRACE = 125;

type State =
  | 'text'
  | 'inline_dollar'
  | 'block_dollar'
  | 'inline_paren'
  | 'block_bracket'
  | 'environment';

interface ResolvedOptions {
  dollar: boolean;
  paren: boolean;
  bracket: boolean;
  environment: boolean;
  environmentWhitelist: ReadonlySet<string>;
  skipCode: boolean;
  dollarCurrencyHeuristic: boolean;
  progressive: boolean;
}

const DEFAULT_ENV_SET: ReadonlySet<string> = new Set(
  DEFAULT_MATH_ENVIRONMENTS,
);

function resolveOptions(opts: YaltOptions = {}): ResolvedOptions {
  return {
    dollar: opts.dollar ?? true,
    paren: opts.paren ?? true,
    bracket: opts.bracket ?? true,
    environment: opts.environment ?? true,
    environmentWhitelist: opts.environmentWhitelist
      ? new Set(opts.environmentWhitelist)
      : DEFAULT_ENV_SET,
    skipCode: opts.skipCode ?? true,
    dollarCurrencyHeuristic: opts.dollarCurrencyHeuristic ?? true,
    progressive: opts.progressive ?? false,
  };
}

const BEGIN_PREFIX = '\\begin{';

/**
 * Push-based streaming LaTeX tokeniser.
 *
 * Feed chunks with {@link YaltTokeniser.write}; call {@link YaltTokeniser.end}
 * once the stream is exhausted. Both methods return any events that have
 * become committed as a result of the call.
 *
 * The tokeniser holds at most one partial delimiter in its internal buffer
 * across writes, so memory is bounded regardless of stream length.
 */
export class YaltTokeniser {
  private buffer = '';
  private pos = 0;
  private state: State = 'text';
  private rawStart = 0;
  private mathStart = 0;
  private mathEmitted = 0;
  private envName: string | null = null;
  private delim: DelimiterKind | null = null;
  private display: Display | null = null;
  private ended = false;
  private readonly options: ResolvedOptions;

  constructor(options: YaltOptions = {}) {
    this.options = resolveOptions(options);
  }

  /**
   * Feed a chunk of input. Returns any events that became committed as a
   * result of appending this chunk.
   *
   * Throws if called after {@link end}.
   */
  write(chunk: string): YaltEvent[] {
    if (this.ended) {
      throw new Error('YaltTokeniser: write() called after end()');
    }
    if (chunk.length === 0) return [];
    this.buffer += chunk;
    const events: YaltEvent[] = [];
    this.run(events);
    this.compact();
    return events;
  }

  /**
   * Signal that no more input will arrive. Flushes any held-back text and,
   * in non-progressive mode, reverts unterminated math to text; in
   * progressive mode emits a `mathEnd` with `aborted: true`.
   */
  end(): YaltEvent[] {
    if (this.ended) return [];
    this.ended = true;
    const events: YaltEvent[] = [];
    this.run(events);

    if (this.state !== 'text') {
      if (this.options.progressive) {
        const tail = this.buffer.length;
        if (tail > this.mathEmitted) {
          events.push({
            type: 'mathAppend',
            value: this.buffer.slice(this.mathEmitted, tail),
          });
          this.mathEmitted = tail;
        }
        const endEvent: MathEndEvent = {
          type: 'mathEnd',
          value: this.buffer.slice(this.mathStart),
          raw: this.buffer.slice(this.rawStart),
          display: this.display!,
          delimiter: this.delim!,
          aborted: true,
        };
        if (this.envName) endEvent.environment = this.envName;
        events.push(endEvent);
      } else {
        const trailing = this.buffer.slice(this.rawStart);
        if (trailing) events.push({ type: 'text', value: trailing });
      }
      this.resetMathState();
      this.pos = this.buffer.length;
    } else if (this.pos < this.buffer.length) {
      const trailing = this.buffer.slice(this.pos);
      if (trailing) events.push({ type: 'text', value: trailing });
      this.pos = this.buffer.length;
    }

    this.compact();
    return events;
  }

  /**
   * Current size of the internal buffer in characters. Intended for tests and
   * diagnostics that want to verify the tokeniser keeps bounded memory across
   * long streams.
   */
  bufferSize(): number {
    return this.buffer.length;
  }

  /** Reset internal state so the tokeniser can be reused for another stream. */
  reset(): void {
    this.buffer = '';
    this.pos = 0;
    this.state = 'text';
    this.rawStart = 0;
    this.mathStart = 0;
    this.mathEmitted = 0;
    this.envName = null;
    this.delim = null;
    this.display = null;
    this.ended = false;
  }

  // -------------------------------------------------------------------------
  // Main loop
  // -------------------------------------------------------------------------

  private run(events: YaltEvent[]): void {
    // Run until neither pos nor state changes. Each scanner either advances
    // pos, transitions state, or returns without change (signalling "waiting
    // for more input").
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const prevPos = this.pos;
      const prevState = this.state;
      if (this.state === 'text') {
        this.scanText(events);
      } else {
        this.scanMath(events);
      }
      if (this.pos === prevPos && this.state === prevState) return;
    }
  }

  private compact(): void {
    const shift =
      this.state === 'text' ? this.pos : Math.min(this.pos, this.rawStart);
    if (shift <= 0) return;
    this.buffer = this.buffer.slice(shift);
    this.pos -= shift;
    this.rawStart -= shift;
    this.mathStart -= shift;
    this.mathEmitted -= shift;
  }

  // -------------------------------------------------------------------------
  // TEXT state
  // -------------------------------------------------------------------------

  private scanText(events: YaltEvent[]): void {
    const buf = this.buffer;
    const n = buf.length;
    let i = this.pos;

    while (i < n) {
      const ch = buf.charCodeAt(i);

      if (ch === CH_DOLLAR && this.options.dollar) {
        const next = buf.charCodeAt(i + 1);
        if (next === CH_DOLLAR) {
          this.flushText(events, i);
          this.enterMath(events, i, i + 2, 'block', 'dollar');
          return;
        }
        if (Number.isNaN(next) && !this.ended) {
          // Could still become `$$` once more arrives.
          this.flushText(events, i);
          this.pos = i;
          return;
        }
        const eligible = this.options.dollarCurrencyHeuristic
          ? canOpenDollar(buf, i)
          : !isEscaped(buf, i);
        if (eligible) {
          this.flushText(events, i);
          this.enterMath(events, i, i + 1, 'inline', 'dollar');
          return;
        }
        i++;
        continue;
      }

      if (ch === CH_BACKSLASH) {
        const next = buf.charCodeAt(i + 1);
        if (Number.isNaN(next)) {
          if (!this.ended) {
            this.flushText(events, i);
            this.pos = i;
            return;
          }
          i++;
          continue;
        }
        if (next === CH_LPAREN && this.options.paren) {
          this.flushText(events, i);
          this.enterMath(events, i, i + 2, 'inline', 'paren');
          return;
        }
        if (next === CH_LBRACKET && this.options.bracket) {
          this.flushText(events, i);
          this.enterMath(events, i, i + 2, 'block', 'bracket');
          return;
        }
        if (this.options.environment) {
          if (matchesPrefix(buf, i, BEGIN_PREFIX)) {
            const parsed = parseBraceName(buf, i + BEGIN_PREFIX.length);
            if (parsed === 'needMore') {
              if (!this.ended) {
                this.flushText(events, i);
                this.pos = i;
                return;
              }
              // Stream ended mid-name: give up on this `\`.
              i += 2;
              continue;
            }
            if (parsed === null) {
              // Malformed (empty or invalid) — skip past `\begin{` so we
              // don't keep re-matching this position.
              i += BEGIN_PREFIX.length;
              continue;
            }
            const fullLen =
              BEGIN_PREFIX.length + parsed.name.length + 1; // +1 for '}'
            if (this.options.environmentWhitelist.has(parsed.name)) {
              this.flushText(events, i);
              this.envName = parsed.name;
              this.enterMath(
                events,
                i,
                i + fullLen,
                isInlineEnvironment(parsed.name) ? 'inline' : 'block',
                'environment',
              );
              return;
            }
            i += fullLen;
            continue;
          }
          // Partial prefix of `\begin{` at buffer end?
          if (!this.ended && startsWithPrefixOf(buf, i, BEGIN_PREFIX)) {
            this.flushText(events, i);
            this.pos = i;
            return;
          }
        }
        // Unrelated backslash (e.g. `\t`, `\$`, `\\`): consume the escape
        // pair so the next char is not mis-scanned.
        i += 2;
        continue;
      }

      if (ch === CH_BACKTICK && this.options.skipCode) {
        const skipResult = skipCodeSpan(buf, i, this.ended);
        if (skipResult === 'needMore') {
          this.flushText(events, i);
          this.pos = i;
          return;
        }
        if (skipResult === 'notCode') {
          i++;
          continue;
        }
        i = skipResult;
        continue;
      }

      i++;
    }

    this.flushText(events, i);
    this.pos = i;
  }

  private flushText(events: YaltEvent[], upto: number): void {
    if (upto > this.pos) {
      events.push({ type: 'text', value: this.buffer.slice(this.pos, upto) });
      this.pos = upto;
    }
  }

  private enterMath(
    events: YaltEvent[],
    rawStart: number,
    contentStart: number,
    display: Display,
    delim: DelimiterKind,
  ): void {
    this.state = stateFor(delim, display);
    this.rawStart = rawStart;
    this.mathStart = contentStart;
    this.mathEmitted = contentStart;
    this.pos = contentStart;
    this.delim = delim;
    this.display = display;
    if (this.options.progressive) {
      const startEvent: MathStartEvent = {
        type: 'mathStart',
        display,
        delimiter: delim,
      };
      if (this.envName) startEvent.environment = this.envName;
      events.push(startEvent);
    }
  }

  private resetMathState(): void {
    this.state = 'text';
    this.envName = null;
    this.delim = null;
    this.display = null;
  }

  // -------------------------------------------------------------------------
  // MATH states
  // -------------------------------------------------------------------------

  private scanMath(events: YaltEvent[]): void {
    // `scanMath` is only reached from `run()` when state !== 'text', so the
    // 'text' case of the State union is unreachable here.
    const state = this.state;
    if (state === 'inline_dollar') this.scanInlineDollar(events);
    else if (state === 'block_dollar') this.scanBlockDollar(events);
    else if (state === 'inline_paren') this.scanCloseSequence(events, '\\)');
    else if (state === 'block_bracket') this.scanCloseSequence(events, '\\]');
    else if (state === 'environment') this.scanCloseEnvironment(events);
  }

  private scanInlineDollar(events: YaltEvent[]): void {
    const buf = this.buffer;
    const n = buf.length;
    let i = this.pos;
    while (i < n) {
      if (buf.charCodeAt(i) === CH_DOLLAR) {
        if (isEscaped(buf, i)) {
          i++;
          continue;
        }
        if (
          this.options.dollarCurrencyHeuristic &&
          !canCloseDollar(buf, i)
        ) {
          i++;
          continue;
        }
        this.finishMath(events, i, i + 1);
        return;
      }
      i++;
    }
    this.flushMathAppend(events, i);
    this.pos = i;
  }

  private scanBlockDollar(events: YaltEvent[]): void {
    const buf = this.buffer;
    const n = buf.length;
    let i = this.pos;
    while (i < n) {
      if (buf.charCodeAt(i) === CH_DOLLAR) {
        const next = buf.charCodeAt(i + 1);
        if (Number.isNaN(next)) {
          if (!this.ended) {
            this.flushMathAppend(events, i);
            this.pos = i;
            return;
          }
          i++;
          continue;
        }
        if (next === CH_DOLLAR) {
          if (isEscaped(buf, i)) {
            // The first `$` of the pair is escaped; only skip that one — the
            // second `$` might still combine with a following `$` as a close.
            i++;
            continue;
          }
          this.finishMath(events, i, i + 2);
          return;
        }
        i++;
        continue;
      }
      i++;
    }
    this.flushMathAppend(events, i);
    this.pos = i;
  }

  private scanCloseSequence(events: YaltEvent[], seq: string): void {
    const buf = this.buffer;
    const n = buf.length;
    const first = seq.charCodeAt(0);
    let i = this.pos;
    while (i < n) {
      if (buf.charCodeAt(i) === first) {
        if (isEscaped(buf, i)) {
          i++;
          continue;
        }
        let matched = true;
        let needMore = false;
        for (let k = 1; k < seq.length; k++) {
          if (i + k >= n) {
            needMore = !this.ended;
            matched = false;
            break;
          }
          if (buf.charCodeAt(i + k) !== seq.charCodeAt(k)) {
            matched = false;
            break;
          }
        }
        if (matched) {
          this.finishMath(events, i, i + seq.length);
          return;
        }
        if (needMore) {
          this.flushMathAppend(events, i);
          this.pos = i;
          return;
        }
      }
      i++;
    }
    this.flushMathAppend(events, i);
    this.pos = i;
  }

  private scanCloseEnvironment(events: YaltEvent[]): void {
    const buf = this.buffer;
    const n = buf.length;
    const marker = `\\end{${this.envName!}}`;
    const markerLen = marker.length;
    let i = this.pos;
    while (i < n) {
      if (buf.charCodeAt(i) === CH_BACKSLASH) {
        if (isEscaped(buf, i)) {
          i++;
          continue;
        }
        if (i + markerLen <= n) {
          if (matchesPrefix(buf, i, marker)) {
            this.finishMath(events, i, i + markerLen);
            return;
          }
          i++;
          continue;
        }
        // Tail: might still be a marker once more data arrives.
        if (!this.ended && startsWithPrefixOf(buf, i, marker)) {
          this.flushMathAppend(events, i);
          this.pos = i;
          return;
        }
        i++;
        continue;
      }
      i++;
    }
    this.flushMathAppend(events, i);
    this.pos = i;
  }

  private flushMathAppend(events: YaltEvent[], upto: number): void {
    if (!this.options.progressive) return;
    if (upto > this.mathEmitted) {
      events.push({
        type: 'mathAppend',
        value: this.buffer.slice(this.mathEmitted, upto),
      });
      this.mathEmitted = upto;
    }
  }

  private finishMath(
    events: YaltEvent[],
    closeStart: number,
    closeEnd: number,
  ): void {
    const value = this.buffer.slice(this.mathStart, closeStart);
    const raw = this.buffer.slice(this.rawStart, closeEnd);
    const display = this.display!;
    const delim = this.delim!;
    const env = this.envName;

    if (this.options.progressive) {
      if (closeStart > this.mathEmitted) {
        events.push({
          type: 'mathAppend',
          value: this.buffer.slice(this.mathEmitted, closeStart),
        });
      }
      const endEvent: MathEndEvent = {
        type: 'mathEnd',
        value,
        raw,
        display,
        delimiter: delim,
      };
      if (env) endEvent.environment = env;
      events.push(endEvent);
    } else {
      const mathEvent: MathEvent = {
        type: 'math',
        value,
        raw,
        display,
        delimiter: delim,
      };
      if (env) mathEvent.environment = env;
      events.push(mathEvent);
    }

    this.pos = closeEnd;
    this.rawStart = closeEnd;
    this.mathStart = closeEnd;
    this.mathEmitted = closeEnd;
    this.resetMathState();
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function stateFor(delim: DelimiterKind, display: Display): State {
  if (delim === 'dollar') {
    return display === 'block' ? 'block_dollar' : 'inline_dollar';
  }
  if (delim === 'paren') return 'inline_paren';
  if (delim === 'bracket') return 'block_bracket';
  return 'environment';
}

function matchesPrefix(buf: string, i: number, s: string): boolean {
  if (i + s.length > buf.length) return false;
  for (let k = 0; k < s.length; k++) {
    if (buf.charCodeAt(i + k) !== s.charCodeAt(k)) return false;
  }
  return true;
}

function startsWithPrefixOf(buf: string, i: number, s: string): boolean {
  const available = buf.length - i;
  if (available <= 0) return false;
  const max = available < s.length ? available : s.length;
  for (let k = 0; k < max; k++) {
    if (buf.charCodeAt(i + k) !== s.charCodeAt(k)) return false;
  }
  return true;
}

function parseBraceName(
  buf: string,
  i: number,
): { name: string } | null | 'needMore' {
  let j = i;
  while (j < buf.length) {
    const ch = buf.charCodeAt(j);
    const isAlpha =
      (ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122);
    if (!isAlpha) break;
    j++;
  }
  if (j < buf.length && buf.charCodeAt(j) === CH_STAR) j++;
  if (j >= buf.length) return 'needMore';
  if (buf.charCodeAt(j) !== CH_RBRACE) return null;
  if (j === i) return null;
  return { name: buf.slice(i, j) };
}

function isInlineEnvironment(name: string): boolean {
  return name === 'math';
}

// CommonMark-ish code skipping: inline run-length matched backticks, plus
// fenced code blocks (3+ backticks at line start, optionally indented up to
// 3 spaces). Good enough to prevent math false positives inside code; a host
// markdown parser will do this more accurately if integrated upstream.
function skipCodeSpan(
  buf: string,
  start: number,
  ended: boolean,
): number | 'needMore' | 'notCode' {
  let openLen = 0;
  while (buf.charCodeAt(start + openLen) === CH_BACKTICK) openLen++;
  if (openLen === 0) return 'notCode';

  if (openLen >= 3 && isLineStart(buf, start)) {
    return skipFencedBlock(buf, start, openLen, ended);
  }
  return skipInlineCodeSpan(buf, start, openLen, ended);
}

function isLineStart(buf: string, i: number): boolean {
  let j = i;
  while (j > 0 && buf.charCodeAt(j - 1) === CH_SPACE && i - j < 3) j--;
  return j === 0 || buf.charCodeAt(j - 1) === CH_LF;
}

function skipInlineCodeSpan(
  buf: string,
  start: number,
  openLen: number,
  ended: boolean,
): number | 'needMore' | 'notCode' {
  let i = start + openLen;
  while (i < buf.length) {
    if (buf.charCodeAt(i) === CH_BACKTICK) {
      let runLen = 0;
      while (buf.charCodeAt(i + runLen) === CH_BACKTICK) runLen++;
      if (i + runLen >= buf.length && !ended) return 'needMore';
      if (runLen === openLen) return i + runLen;
      i += runLen;
      continue;
    }
    i++;
  }
  return ended ? 'notCode' : 'needMore';
}

function skipFencedBlock(
  buf: string,
  start: number,
  openLen: number,
  ended: boolean,
): number | 'needMore' {
  const lineEnd = buf.indexOf('\n', start + openLen);
  if (lineEnd === -1) return ended ? buf.length : 'needMore';
  let p = lineEnd + 1;
  while (p < buf.length) {
    let q = p;
    let spaces = 0;
    while (buf.charCodeAt(q) === CH_SPACE && spaces < 3) {
      q++;
      spaces++;
    }
    let runLen = 0;
    while (buf.charCodeAt(q + runLen) === CH_BACKTICK) runLen++;
    if (runLen >= openLen) {
      const nextLine = buf.indexOf('\n', q + runLen);
      if (nextLine === -1) return ended ? buf.length : 'needMore';
      return nextLine + 1;
    }
    const nl = buf.indexOf('\n', p);
    if (nl === -1) return ended ? buf.length : 'needMore';
    p = nl + 1;
  }
  return ended ? buf.length : 'needMore';
}
