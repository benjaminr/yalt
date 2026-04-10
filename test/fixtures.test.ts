import { describe, it, expect } from 'vitest';
import { parse } from '../src/index.js';
import { mathEvents } from './helpers.js';

describe('real-world LLM output fixtures', () => {
  it('ChatGPT-style response with \\( \\) and \\[ \\]', () => {
    const input = `To solve this, note that \\(a^2 + b^2 = c^2\\).

This gives us:
\\[
  c = \\sqrt{a^2 + b^2}
\\]
which is the Pythagorean theorem.`;
    const math = mathEvents(parse(input));
    expect(math).toHaveLength(2);
    expect(math[0]).toMatchObject({ delimiter: 'paren', display: 'inline' });
    expect(math[1]).toMatchObject({ delimiter: 'bracket', display: 'block' });
  });

  it('Claude-style response with $ and $$', () => {
    const input = `The quadratic formula is $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$.

For the general case, we write:

$$
\\int_{-\\infty}^{\\infty} e^{-x^2} \\, dx = \\sqrt{\\pi}
$$

which is the Gaussian integral.`;
    const math = mathEvents(parse(input));
    expect(math).toHaveLength(2);
    expect(math[0].display).toBe('inline');
    expect(math[1].display).toBe('block');
  });

  it('response using a multi-line align environment', () => {
    const input = `Solving step by step:

\\begin{align}
x^2 - 5x + 6 &= 0 \\\\
(x - 2)(x - 3) &= 0 \\\\
x &= 2 \\text{ or } x = 3
\\end{align}

Therefore the roots are 2 and 3.`;
    const math = mathEvents(parse(input));
    expect(math).toHaveLength(1);
    expect(math[0]).toMatchObject({
      environment: 'align',
      display: 'block',
      delimiter: 'environment',
    });
  });

  it('mixes currency and math in one response', () => {
    const input =
      'If you pay $100 for 5 apples, each costs $20. ' +
      'We can compute \\(\\frac{100}{5} = 20\\).';
    const math = mathEvents(parse(input));
    expect(math).toHaveLength(1);
    expect(math[0].delimiter).toBe('paren');
  });

  it('does not touch math written inside fenced code', () => {
    const input =
      'Here is how you write math in markdown:\n\n' +
      '```\n' +
      '$x^2 + y^2 = z^2$\n' +
      '```\n\n' +
      'And here is actual math: $a + b$.';
    const math = mathEvents(parse(input));
    expect(math).toHaveLength(1);
    expect(math[0].value).toBe('a + b');
  });

  it('handles a model response using all delimiter flavours', () => {
    const input =
      'Inline dollar: $a$, block dollar: $$b$$, ' +
      'paren: \\(c\\), bracket: \\[d\\], ' +
      'and an environment: \\begin{equation}e\\end{equation}.';
    const math = mathEvents(parse(input));
    expect(math.map(m => [m.delimiter, m.display, m.value])).toEqual([
      ['dollar', 'inline', 'a'],
      ['dollar', 'block', 'b'],
      ['paren', 'inline', 'c'],
      ['bracket', 'block', 'd'],
      ['environment', 'block', 'e'],
    ]);
  });
});
