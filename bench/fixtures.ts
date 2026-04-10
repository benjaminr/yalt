/**
 * Benchmark fixtures — representative slices of LLM text output, sized from
 * "just a sentence" up to a realistic long-form answer. Each string is a
 * plausible chunk that a renderer might have to process in one pass.
 *
 * We split the fixtures into two coverage tiers:
 *
 *  - **DOLLAR_ONLY_*** — uses only `$...$` and `$$...$$`. This is the
 *    intersection of delimiters supported by every library under test, and
 *    gives an apples-to-apples comparison.
 *
 *  - **FULL_*** — mixes every delimiter flavour a modern LLM emits
 *    (`$`, `$$`, `\(…\)`, `\[…\]`, `\begin{env}…\end{env}`). Included to
 *    surface that micromark-extension-math and markdown-it-texmath silently
 *    ignore everything except `$` and `$$`, so they will produce fewer math
 *    results on these inputs even though the parse completes.
 */

// ---------------------------------------------------------------------------
// Dollar-only (apples-to-apples across libraries)
// ---------------------------------------------------------------------------

export const DOLLAR_ONLY_TINY =
  'Let $x^2 + y^2 = r^2$ be the equation of a circle.';

export const DOLLAR_ONLY_SMALL = `The quadratic formula is $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$.
If you pay $100 for 5 apples, each costs $20.
Evaluate $$\\int_0^1 x^2\\,dx = \\tfrac{1}{3}$$ carefully.`;

export const DOLLAR_ONLY_MEDIUM = `# Solving a quadratic

To solve $ax^2 + bx + c = 0$, we use the quadratic formula:

$$
  x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}
$$

The discriminant $\\Delta = b^2 - 4ac$ tells us how many real roots
there are:

- If $\\Delta > 0$, two distinct real roots.
- If $\\Delta = 0$, one repeated root.
- If $\\Delta < 0$, two complex conjugate roots.

For example, take $x^2 - 5x + 6 = 0$. Here $a = 1$, $b = -5$, $c = 6$,
so $\\Delta = 25 - 24 = 1$ and the roots are $x = 3$ or $x = 2$.

The prices were $3 and $2 respectively — pure currency, not math.

$$\\int_{-\\infty}^{\\infty} e^{-x^2} \\, dx = \\sqrt{\\pi}$$

is the Gaussian integral.`;

export const DOLLAR_ONLY_LARGE = Array.from(
  { length: 20 },
  () => DOLLAR_ONLY_MEDIUM,
).join('\n\n');

// ---------------------------------------------------------------------------
// Full delimiter mix (realistic LLM output — yalt-only territory)
// ---------------------------------------------------------------------------

export const FULL_MEDIUM = `# Solving a quadratic

To solve \\(ax^2 + bx + c = 0\\), we use the quadratic formula:

\\[
  x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}
\\]

The discriminant \\(\\Delta = b^2 - 4ac\\) tells us how many real roots
there are:

- If $\\Delta > 0$, two distinct real roots.
- If $\\Delta = 0$, one repeated root.
- If $\\Delta < 0$, two complex conjugate roots.

For example, let's take $x^2 - 5x + 6 = 0$.
Here $a = 1$, $b = -5$, $c = 6$, so $\\Delta = 25 - 24 = 1$.

\\begin{align}
x &= \\frac{5 \\pm 1}{2} \\\\
  &= 3 \\text{ or } 2
\\end{align}

Note the prices were $3 and $2 respectively. Also try
$$\\int_{-\\infty}^{\\infty} e^{-x^2} \\, dx = \\sqrt{\\pi}$$
which is the Gaussian integral.

\`\`\`
# raw code — \\(not math\\) inside a fence
$x = 1$
\`\`\`

Done.`;

export const FULL_LARGE = Array.from(
  { length: 20 },
  () => FULL_MEDIUM,
).join('\n\n');

export const DOLLAR_ONLY_FIXTURES = {
  tiny: DOLLAR_ONLY_TINY,
  small: DOLLAR_ONLY_SMALL,
  medium: DOLLAR_ONLY_MEDIUM,
  large: DOLLAR_ONLY_LARGE,
} as const;

export type DollarOnlyFixtureName = keyof typeof DOLLAR_ONLY_FIXTURES;
