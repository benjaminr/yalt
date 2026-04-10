import { describe, it, expect } from 'vitest';
import {
  isEscaped,
  canOpenDollar,
  canCloseDollar,
} from '../src/heuristics.js';

describe('isEscaped', () => {
  it('returns false for unescaped characters', () => {
    expect(isEscaped('abc$', 3)).toBe(false);
  });

  it('returns true after a single backslash', () => {
    expect(isEscaped('a\\$', 2)).toBe(true);
  });

  it('returns false after a double backslash (LaTeX line break)', () => {
    expect(isEscaped('a\\\\$', 3)).toBe(false);
  });

  it('returns true after a triple backslash', () => {
    expect(isEscaped('a\\\\\\$', 4)).toBe(true);
  });

  it('handles backslashes at start of string', () => {
    expect(isEscaped('\\$', 1)).toBe(true);
    expect(isEscaped('\\\\$', 2)).toBe(false);
  });

  it('returns false at position 0', () => {
    expect(isEscaped('$', 0)).toBe(false);
  });
});

describe('canOpenDollar', () => {
  it('accepts $ followed by a letter', () => {
    expect(canOpenDollar('$x^2$', 0)).toBe(true);
  });

  it('rejects $ followed by a digit (currency)', () => {
    expect(canOpenDollar('$100', 0)).toBe(false);
  });

  it('rejects $ followed by whitespace', () => {
    expect(canOpenDollar('$ x', 0)).toBe(false);
    expect(canOpenDollar('$\tx', 0)).toBe(false);
    expect(canOpenDollar('$\nx', 0)).toBe(false);
  });

  it('rejects $ at end of string', () => {
    expect(canOpenDollar('foo$', 3)).toBe(false);
  });

  it('rejects escaped $', () => {
    expect(canOpenDollar('\\$x', 1)).toBe(false);
  });

  it('accepts $ after letters (no restriction on previous char)', () => {
    expect(canOpenDollar('abc$x$', 3)).toBe(true);
  });
});

describe('canCloseDollar', () => {
  it('accepts $ preceded by a letter', () => {
    expect(canCloseDollar('$x$', 2)).toBe(true);
  });

  it('rejects $ preceded by whitespace', () => {
    expect(canCloseDollar('$x $', 3)).toBe(false);
  });

  it('rejects escaped $', () => {
    expect(canCloseDollar('$x\\$', 3)).toBe(false);
  });

  it('accepts $ after double-backslash (LaTeX line break then close)', () => {
    expect(canCloseDollar('$x\\\\$', 4)).toBe(true);
  });

  it('rejects $ at start of string (no previous char)', () => {
    expect(canCloseDollar('$', 0)).toBe(false);
  });
});
