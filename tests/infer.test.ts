import { describe, expect, it } from 'vitest';
import { inferValue } from '../src/lib/infer';

describe('inferValue', () => {
  it('converts plain numbers', () => {
    expect(inferValue('42')).toBe(42);
    expect(inferValue('-3.5')).toBe(-3.5);
    expect(inferValue('0')).toBe(0);
    expect(inferValue('0.25')).toBe(0.25);
    expect(inferValue('1e3')).toBe(1000);
    expect(inferValue('2.5E-2')).toBe(0.025);
  });

  it('keeps leading zeros, signs and padding as strings', () => {
    for (const s of ['007', '+1', ' 1', '1 ', '1.', '.5', '1,000', '0x1F', 'NaN', 'Infinity', '-']) {
      expect(inferValue(s)).toBe(s);
    }
  });

  it('keeps integers that would lose precision as strings', () => {
    expect(inferValue('12345678901234567890')).toBe('12345678901234567890');
    expect(inferValue('9007199254740991')).toBe(9007199254740991);
  });

  it('converts booleans and null', () => {
    expect(inferValue('true')).toBe(true);
    expect(inferValue('FALSE')).toBe(false);
    expect(inferValue('null')).toBe(null);
    expect(inferValue('')).toBe(null);
  });

  it('leaves other text alone', () => {
    expect(inferValue('yes')).toBe('yes');
    expect(inferValue('tRuE')).toBe('tRuE');
    expect(inferValue('2024-01-01')).toBe('2024-01-01');
  });
});
