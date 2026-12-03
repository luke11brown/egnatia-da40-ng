import { describe, expect, it } from 'vitest';
import { evaluate, show } from './calc';

describe('practice calculator', () => {
  it('order of operations, brackets, signs', () => {
    expect(evaluate('625 × 1.1 × 1.15')).toBeCloseTo(790.625, 9);
    expect(evaluate('2+3*4')).toBe(14);
    expect(evaluate('(2+3)*4')).toBe(20);
    expect(evaluate('10 − 4 − 3')).toBe(3);
    expect(evaluate('100 ÷ 4 ÷ 5')).toBe(5);
    expect(evaluate('-3^2')).toBe(-9);
    expect(evaluate('2^-1')).toBe(0.5);
    expect(evaluate('−5 + 2')).toBe(-3);
    expect(evaluate('3 x 4')).toBe(12);
  });
  it('square root and decimal comma', () => {
    expect(evaluate('√16')).toBe(4);
    expect(evaluate('87 ÷ √0.8')).toBeCloseTo(97.27, 2);
    expect(evaluate('sqrt(9)+1')).toBe(4);
    expect(evaluate('1,5 × 2')).toBe(3);
    expect(evaluate('2,25+1')).toBe(3.25);
  });
  it('thousands commas as printed in the exercises', () => {
    expect(evaluate('1,750 − 1,612')).toBe(138);
    expect(evaluate('3,350 × 2')).toBe(6700);
    expect(evaluate('12,500.5')).toBe(12500.5);
    expect(evaluate('1,234,567')).toBe(1234567);
    expect(evaluate('1,7505')).toBe(1.7505);
  });
  it('incomplete or invalid input gives no result', () => {
    for (const bad of ['', '2+', '(2', '2)', '√-4', '1/0', '2**3', 'alert(1)', '1..2']) expect(evaluate(bad)).toBeNull();
  });
  it('display', () => {
    expect(show(790.625)).toBe('790.625');
    expect(show(-74)).toBe('−74');
    expect(show(1 / 3)).toBe('0.333333');
  });
});

import { parseNumber } from './calc';
describe('answer box numbers', () => {
  it('reads thousands commas, decimal commas and minus signs like the calculator', () => {
    expect(parseNumber('1,750')).toBe(1750);
    expect(parseNumber('12,500.5')).toBe(12500.5);
    expect(parseNumber('2,350')).toBe(2350);
    expect(parseNumber('1,5')).toBe(1.5);
    expect(parseNumber('0,75')).toBe(0.75);
    expect(parseNumber('1750')).toBe(1750);
    expect(parseNumber('−74')).toBe(-74);
    expect(parseNumber('–1,250')).toBe(-1250);
    expect(parseNumber(' 97.3 ')).toBe(97.3);
    expect(parseNumber('1 750')).toBe(1750);
  });
  it('empty or not a number gives NaN', () => {
    for (const bad of ['', '  ', 'abc', '1,2,3', '12-3', '1..2']) expect(parseNumber(bad)).toBeNaN();
  });
});
