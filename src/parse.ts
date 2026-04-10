import { YaltTokeniser } from './tokeniser.js';
import type { YaltEvent, YaltOptions } from './types.js';

/**
 * Parse a complete string in one shot.
 *
 * Equivalent to creating a {@link YaltTokeniser}, feeding the whole input,
 * and calling `end()`.
 */
export function parse(input: string, options?: YaltOptions): YaltEvent[] {
  const tokeniser = new YaltTokeniser(options);
  const events = tokeniser.write(input);
  events.push(...tokeniser.end());
  return events;
}
