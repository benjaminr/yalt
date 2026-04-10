import type { DelimiterKind, Display } from './types.js';

/**
 * A TeX expression and display-mode flag — the two inputs KaTeX, Temml,
 * and MathJax all accept.
 */
export interface RenderInput {
  /** TeX source ready to hand straight to a math renderer. */
  tex: string;
  /** `true` if the math should render as a centred block equation. */
  displayMode: boolean;
}

/**
 * Structural shape `toRenderInput` accepts. Satisfied by `MathEvent`,
 * `MathEndEvent`, and `{ ...mathStartEvent, value: buffer }` for
 * progressive partial renders.
 */
export interface MathRenderSource {
  value: string;
  display: Display;
  delimiter: DelimiterKind;
  environment?: string;
}

/**
 * Turn a math event into `{ tex, displayMode }` for a math renderer.
 *
 * For dollar / paren / bracket math, `tex` is `source.value`. For
 * environment math, this restores the `\begin{name}…\end{name}`
 * wrapper that yalt strips from `value` — renderers do not accept a
 * bare environment body.
 */
export function toRenderInput(source: MathRenderSource): RenderInput {
  const displayMode = source.display === 'block';
  if (source.delimiter === 'environment') {
    const name = source.environment!;
    return {
      tex: `\\begin{${name}}${source.value}\\end{${name}}`,
      displayMode,
    };
  }
  return { tex: source.value, displayMode };
}
