/**
 * Heuristics for disambiguating `$` as math vs currency, aligned with
 * KaTeX auto-render defaults. These prevent `$100 and $200` from being
 * mis-parsed as inline math while still allowing `$x^2$` to work.
 */

/**
 * True if the character at `i` is preceded by an odd number of unescaped
 * backslashes — i.e. the character at `i` is itself escaped.
 *
 * Correctly handles the LaTeX line-break `\\` case: `\\$` has two
 * backslashes before the `$`, so the `$` is *not* escaped.
 */
export function isEscaped(source: string, i: number): boolean {
  let count = 0;
  for (let j = i - 1; j >= 0 && source.charCodeAt(j) === 92 /* \ */; j--) {
    count++;
  }
  return (count & 1) === 1;
}

/**
 * Whether `$` at index `i` may open an inline math span.
 *
 * Requires:
 *  - `$` is not itself escaped;
 *  - the next character exists and is not whitespace;
 *  - the next character is not a decimal digit (blocks `$100`).
 */
export function canOpenDollar(source: string, i: number): boolean {
  if (isEscaped(source, i)) return false;
  const next = source.charCodeAt(i + 1);
  if (Number.isNaN(next)) return false;
  if (isWhitespace(next)) return false;
  if (isDigit(next)) return false;
  return true;
}

/**
 * Whether `$` at index `i` may close an inline math span.
 *
 * Requires:
 *  - `$` is not itself escaped;
 *  - the previous character exists and is not whitespace.
 */
export function canCloseDollar(source: string, i: number): boolean {
  if (isEscaped(source, i)) return false;
  const prev = source.charCodeAt(i - 1);
  if (Number.isNaN(prev)) return false;
  if (isWhitespace(prev)) return false;
  return true;
}

function isWhitespace(code: number): boolean {
  // space, tab, LF, VT, FF, CR
  return (
    code === 32 ||
    code === 9 ||
    code === 10 ||
    code === 11 ||
    code === 12 ||
    code === 13
  );
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}
