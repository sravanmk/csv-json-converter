import { describe, expect, it } from 'vitest';
import { detectDelimiter } from '../src/lib/detect';

describe('detectDelimiter', () => {
  it('detects comma, semicolon, tab and pipe', () => {
    expect(detectDelimiter('a,b,c\n1,2,3\n4,5,6')).toBe(',');
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
    expect(detectDelimiter('a|b|c\n1|2|3')).toBe('|');
  });

  it('prefers a consistent delimiter over a frequent but irregular one', () => {
    // European style: semicolons separate, commas are decimal separators.
    const text = 'name;price;qty\nApple;1,25;3\nPear;0,5;10\nPlum;2;1';
    expect(detectDelimiter(text)).toBe(';');
  });

  it('ignores delimiters inside quoted fields', () => {
    const text = 'name|bio\n"Ada"|"Mathematician, writer, poet, analyst"\n"Alan"|"a, b, c, d"';
    expect(detectDelimiter(text)).toBe('|');
  });

  it('ignores delimiters inside quoted multi-line fields', () => {
    const text = 'a;b\n"x,\ny,\nz,";1\n"p";2';
    expect(detectDelimiter(text)).toBe(';');
  });

  it('falls back to comma for single-column input', () => {
    expect(detectDelimiter('just\none\ncolumn')).toBe(',');
    expect(detectDelimiter('')).toBe(',');
  });

  it('handles a BOM and CRLF line endings', () => {
    expect(detectDelimiter('﻿a\tb\r\n1\t2\r\n')).toBe('\t');
  });
});
