import { YaltTokeniser } from './tokeniser.js';
import type { YaltEvent, YaltOptions } from './types.js';

/**
 * Parse an async iterable of string chunks (e.g. a fetch `ReadableStream`
 * decoded with `TextDecoderStream`) and yield {@link YaltEvent}s as they
 * become committed.
 *
 * Typical usage:
 *
 * ```ts
 * const response = await fetch('/api/chat');
 * const reader = response.body!.pipeThrough(new TextDecoderStream());
 * for await (const event of parseStream(reader)) {
 *   // render event
 * }
 * ```
 */
export async function* parseStream(
  source: AsyncIterable<string>,
  options?: YaltOptions,
): AsyncIterable<YaltEvent> {
  const tokeniser = new YaltTokeniser(options);
  for await (const chunk of source) {
    for (const event of tokeniser.write(chunk)) yield event;
  }
  for (const event of tokeniser.end()) yield event;
}
