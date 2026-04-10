/**
 * Realistic LLM chat responses, tagged by the frontier model whose
 * default delimiter style they reflect. Each fixture carries the exact
 * math values we expect yalt to extract, so we can assert both "streamed
 * output matches one-shot" *and* "the right math was extracted".
 *
 * Delimiter style cheatsheet (as of early 2026):
 *   ChatGPT / GPT-4 / GPT-5 — prefers `\(…\)` inline and `\[…\]` block
 *   Claude                  — prefers `$…$` inline and `$$…$$` block
 *   Gemini                  — mixes both; often uses `$$` for display
 *   DeepSeek                — mostly `$…$` / `$$…$$`
 *   "academic" models       — emit `\begin{align}` / `\begin{equation}`
 */

export interface LlmFixture {
  /** Short identifier used in test names. */
  readonly name: string;
  /** Model whose style this fixture mimics. */
  readonly style:
    | 'chatgpt'
    | 'claude'
    | 'gemini'
    | 'deepseek'
    | 'academic'
    | 'mixed';
  /** A human-readable one-line summary of what the response covers. */
  readonly description: string;
  /** The raw response text, as if it had been fully streamed. */
  readonly input: string;
  /** Math values (inner TeX, not including delimiters) we expect to find. */
  readonly expectedMath: readonly string[];
}

// ---------------------------------------------------------------------------
// ChatGPT style — \(…\) inline, \[…\] block
// ---------------------------------------------------------------------------

const chatgptPythagoras: LlmFixture = {
  name: 'chatgpt-pythagoras',
  style: 'chatgpt',
  description: 'ChatGPT-style proof using \\(…\\) and \\[…\\]',
  input: `To prove the Pythagorean theorem, consider a right triangle with legs \\(a\\) and \\(b\\) and hypotenuse \\(c\\). The theorem states that

\\[
  a^2 + b^2 = c^2
\\]

which can be shown geometrically by rearranging four copies of the triangle inside a square of side \\(a + b\\). The total area is \\((a + b)^2\\), and it also equals \\(4 \\cdot \\tfrac{1}{2} a b + c^2\\), so \\((a + b)^2 = 2ab + c^2\\), giving \\(a^2 + b^2 = c^2\\).`,
  expectedMath: [
    'a',
    'b',
    'c',
    '\n  a^2 + b^2 = c^2\n',
    'a + b',
    '(a + b)^2',
    '4 \\cdot \\tfrac{1}{2} a b + c^2',
    '(a + b)^2 = 2ab + c^2',
    'a^2 + b^2 = c^2',
  ],
};

const chatgptDerivative: LlmFixture = {
  name: 'chatgpt-derivative',
  style: 'chatgpt',
  description: 'ChatGPT-style calculus with bracket block and inline paren',
  input: `To find the derivative of \\(f(x) = x^3 - 4x + 1\\), apply the power rule term by term:

\\[
  f'(x) = 3x^2 - 4
\\]

Setting \\(f'(x) = 0\\) gives \\(x = \\pm \\tfrac{2}{\\sqrt{3}}\\).`,
  expectedMath: [
    'f(x) = x^3 - 4x + 1',
    "\n  f'(x) = 3x^2 - 4\n",
    "f'(x) = 0",
    'x = \\pm \\tfrac{2}{\\sqrt{3}}',
  ],
};

// ---------------------------------------------------------------------------
// Claude style — $…$ inline, $$…$$ block
// ---------------------------------------------------------------------------

const claudeGaussian: LlmFixture = {
  name: 'claude-gaussian',
  style: 'claude',
  description: 'Claude-style probability with $ and $$',
  input: `The Gaussian (normal) distribution with mean $\\mu$ and standard deviation $\\sigma$ has probability density

$$
f(x) = \\frac{1}{\\sigma \\sqrt{2\\pi}} \\exp\\!\\left(-\\frac{(x - \\mu)^2}{2\\sigma^2}\\right)
$$

For the standard normal ($\\mu = 0$, $\\sigma = 1$) the CDF has no closed form, but you can evaluate $\\Phi(z)$ numerically.`,
  expectedMath: [
    '\\mu',
    '\\sigma',
    '\nf(x) = \\frac{1}{\\sigma \\sqrt{2\\pi}} \\exp\\!\\left(-\\frac{(x - \\mu)^2}{2\\sigma^2}\\right)\n',
    '\\mu = 0',
    '\\sigma = 1',
    '\\Phi(z)',
  ],
};

const claudeQuadratic: LlmFixture = {
  name: 'claude-quadratic',
  style: 'claude',
  description: 'Claude-style quadratic walkthrough with currency trap',
  input: `To solve $ax^2 + bx + c = 0$ we use the quadratic formula:

$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$

For example, if $a = 1$, $b = -5$, $c = 6$, the discriminant is $\\Delta = 1$, so the roots are $x = 3$ and $x = 2$. (Unrelated: the apples cost $3 and $2 respectively.)`,
  expectedMath: [
    'ax^2 + bx + c = 0',
    'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
    'a = 1',
    'b = -5',
    'c = 6',
    '\\Delta = 1',
    'x = 3',
    'x = 2',
  ],
};

// ---------------------------------------------------------------------------
// Gemini style — mixed, often with display blocks on their own lines
// ---------------------------------------------------------------------------

const geminiLimits: LlmFixture = {
  name: 'gemini-limits',
  style: 'gemini',
  description: 'Gemini-style mix of $…$ and \\[…\\]',
  input: `The limit $\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1$ is foundational. A quick way to see it is the squeeze theorem with

\\[
  \\cos x \\le \\frac{\\sin x}{x} \\le 1
\\]

for small positive $x$. Taking $x \\to 0$ on both sides, both bounds converge to the same value.`,
  expectedMath: [
    '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1',
    '\n  \\cos x \\le \\frac{\\sin x}{x} \\le 1\n',
    'x',
    'x \\to 0',
  ],
};

// ---------------------------------------------------------------------------
// DeepSeek style — heavy on $…$
// ---------------------------------------------------------------------------

const deepseekPhysics: LlmFixture = {
  name: 'deepseek-physics',
  style: 'deepseek',
  description: 'DeepSeek-style physics problem with inline math',
  input: `A ball of mass $m = 2$ kg is dropped from height $h = 10$ m. Ignoring drag, its velocity when it hits the ground is $v = \\sqrt{2gh}$, where $g = 9.81$ m/s². Plugging in: $v \\approx 14.01$ m/s.`,
  expectedMath: [
    'm = 2',
    'h = 10',
    'v = \\sqrt{2gh}',
    'g = 9.81',
    'v \\approx 14.01',
  ],
};

// ---------------------------------------------------------------------------
// Academic / LaTeX-native — uses \begin{align}, \begin{equation}
// ---------------------------------------------------------------------------

const academicAlign: LlmFixture = {
  name: 'academic-align',
  style: 'academic',
  description: 'Multi-line \\begin{align} proof',
  input: `Solving the quadratic $x^2 - 5x + 6 = 0$ step by step:

\\begin{align}
x^2 - 5x + 6 &= 0 \\\\
(x - 2)(x - 3) &= 0 \\\\
x &= 2 \\text{ or } x = 3
\\end{align}

So the roots are $x = 2$ and $x = 3$.`,
  expectedMath: [
    'x^2 - 5x + 6 = 0',
    '\nx^2 - 5x + 6 &= 0 \\\\\n(x - 2)(x - 3) &= 0 \\\\\nx &= 2 \\text{ or } x = 3\n',
    'x = 2',
    'x = 3',
  ],
};

const academicEquationStar: LlmFixture = {
  name: 'academic-equation-star',
  style: 'academic',
  description: 'Starred environment (equation*) plus surrounding prose',
  input: `Einstein's mass-energy relation is

\\begin{equation*}
E = mc^2
\\end{equation*}

where $c$ is the speed of light in vacuum.`,
  expectedMath: ['\nE = mc^2\n', 'c'],
};

// ---------------------------------------------------------------------------
// Mixed delimiter flavours in one response (real in the wild)
// ---------------------------------------------------------------------------

const mixedEveryDelimiter: LlmFixture = {
  name: 'mixed-all-delimiters',
  style: 'mixed',
  description: 'One response using all delimiter kinds',
  input: `A quick grab-bag of notation:

- Inline dollar: $a + b$
- Block dollar: $$c + d$$
- ChatGPT inline: \\(e + f\\)
- ChatGPT block: \\[g + h\\]
- Environment: \\begin{equation}i + j\\end{equation}

All five should parse.`,
  expectedMath: ['a + b', 'c + d', 'e + f', 'g + h', 'i + j'],
};

// ---------------------------------------------------------------------------
// Currency + math — the classic false-positive trap
// ---------------------------------------------------------------------------

const currencyAndMath: LlmFixture = {
  name: 'currency-and-math',
  style: 'mixed',
  description:
    'Dollars used as currency must not be misread as math (KaTeX-style heuristic: `$` followed by a digit never opens math)',
  input: `If you buy 5 apples at $3 each and 2 oranges at $2 each, the total is $19. The cost per item averages out to $c \\approx 2.71$ dollars. Compare that with the ideal price $p = \\frac{\\text{budget}}{n}$.`,
  expectedMath: ['c \\approx 2.71', 'p = \\frac{\\text{budget}}{n}'],
};

// ---------------------------------------------------------------------------
// Code blocks — math inside code must NOT be extracted
// ---------------------------------------------------------------------------

const mathInCode: LlmFixture = {
  name: 'math-in-code',
  style: 'mixed',
  description: 'Code fences and inline code should mask their contents',
  input: `Here is how you write inline math in markdown:

\`\`\`markdown
Inline: $x^2 + y^2 = z^2$
Block:  $$\\int_0^1 f(x)\\,dx$$
\`\`\`

And here is \`$real$\` inline code. But actual math like $a + b = c$ should still parse.`,
  expectedMath: ['a + b = c'],
};

// ---------------------------------------------------------------------------
// Escaped dollars inside and outside math
// ---------------------------------------------------------------------------

const escapedDollars: LlmFixture = {
  name: 'escaped-dollars',
  style: 'mixed',
  description: 'Escaped \\$ in text and inside math should not close math',
  input: `Prices are written with an escaped dollar sign like \\$5. Inside math, escaping still works: $x = \\$ + y$ stays one expression.`,
  expectedMath: ['x = \\$ + y'],
};

// ---------------------------------------------------------------------------
// Unterminated math at end of stream (aborted response)
// ---------------------------------------------------------------------------

const unterminatedTail: LlmFixture = {
  name: 'unterminated-tail',
  style: 'mixed',
  description: 'Model got cut off mid-equation — no math should be emitted',
  input: `The formula begins as $x = \\frac{1}{2}`,
  expectedMath: [],
};

// ---------------------------------------------------------------------------
// Long display equation — single formula many chunks wide
// ---------------------------------------------------------------------------

const longDisplayEquation: LlmFixture = {
  name: 'long-display-equation',
  style: 'mixed',
  description: 'One long display equation exercising chunk stretching',
  input: `Here is a mouthful of an identity:

$$
\\sum_{k=0}^{n} \\binom{n}{k} x^k (1-x)^{n-k} = 1, \\quad \\sum_{k=0}^{n} k \\binom{n}{k} x^k (1-x)^{n-k} = n x, \\quad \\operatorname{Var}(X) = n x (1 - x).
$$

This is the binomial distribution's mean and variance.`,
  expectedMath: [
    '\n\\sum_{k=0}^{n} \\binom{n}{k} x^k (1-x)^{n-k} = 1, \\quad \\sum_{k=0}^{n} k \\binom{n}{k} x^k (1-x)^{n-k} = n x, \\quad \\operatorname{Var}(X) = n x (1 - x).\n',
  ],
};

// ---------------------------------------------------------------------------
// Back-to-back adjacent math
// ---------------------------------------------------------------------------

const adjacentMath: LlmFixture = {
  name: 'adjacent-math',
  style: 'mixed',
  description: 'Multiple math expressions with nothing between them',
  input: `We can write $a$$b$$c$ next to each other.`,
  // `$a$` then `$b$` then `$c$`. Note that `$a$$b$` is NOT parsed as
  // block dollar because after the first `$a$` closes, `$b$` opens.
  expectedMath: ['a', 'b', 'c'],
};

// ---------------------------------------------------------------------------
// Math inside a markdown list with headings
// ---------------------------------------------------------------------------

const listWithMath: LlmFixture = {
  name: 'list-with-math',
  style: 'chatgpt',
  description: 'Bulleted list where each bullet contains inline math',
  input: `### Key identities

- Sum of first \\(n\\) integers: \\(\\tfrac{n(n+1)}{2}\\)
- Sum of squares: \\(\\tfrac{n(n+1)(2n+1)}{6}\\)
- Sum of cubes: \\(\\bigl(\\tfrac{n(n+1)}{2}\\bigr)^2\\)

These appear repeatedly in discrete math.`,
  expectedMath: [
    'n',
    '\\tfrac{n(n+1)}{2}',
    '\\tfrac{n(n+1)(2n+1)}{6}',
    '\\bigl(\\tfrac{n(n+1)}{2}\\bigr)^2',
  ],
};

// ---------------------------------------------------------------------------
// Double-backslash line breaks inside math (common in align)
// ---------------------------------------------------------------------------

const lineBreaksInMath: LlmFixture = {
  name: 'line-breaks-in-math',
  style: 'academic',
  description: 'LaTeX \\\\ line breaks inside an inline and block context',
  input: `Short inline with line break: $a \\\\ b$. And a block:

\\begin{align}
x &= 1 \\\\
y &= 2 \\\\
z &= 3
\\end{align}`,
  expectedMath: [
    'a \\\\ b',
    '\nx &= 1 \\\\\ny &= 2 \\\\\nz &= 3\n',
  ],
};

// ---------------------------------------------------------------------------
// Export set
// ---------------------------------------------------------------------------

export const LLM_FIXTURES: readonly LlmFixture[] = [
  chatgptPythagoras,
  chatgptDerivative,
  claudeGaussian,
  claudeQuadratic,
  geminiLimits,
  deepseekPhysics,
  academicAlign,
  academicEquationStar,
  mixedEveryDelimiter,
  currencyAndMath,
  mathInCode,
  escapedDollars,
  unterminatedTail,
  longDisplayEquation,
  adjacentMath,
  listWithMath,
  lineBreaksInMath,
];
