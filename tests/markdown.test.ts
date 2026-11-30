import { describe, expect, it } from 'vitest';
import { escapeMarkdownCell, toMarkdownTable } from '../src/lib/markdown';

describe('escapeMarkdownCell', () => {
  it('escapes pipes so they do not split cells', () => {
    expect(escapeMarkdownCell('a|b')).toBe('a\\|b');
  });

  it('escapes backslashes before pipes so the escape is unambiguous', () => {
    expect(escapeMarkdownCell('C:\\path|x')).toBe('C:\\\\path\\|x');
  });

  it('turns newlines into <br>', () => {
    expect(escapeMarkdownCell('one\ntwo\r\nthree')).toBe('one<br>two<br>three');
  });
});

describe('toMarkdownTable', () => {
  it('renders a GFM table', () => {
    expect(toMarkdownTable(['name', 'qty'], [['apple', '3'], ['pear|nashi', '10']], [false, true])).toBe(
      ['| name | qty |', '| --- | ---: |', '| apple | 3 |', '| pear\\|nashi | 10 |'].join('\n'),
    );
  });

  it('keeps every row the same width', () => {
    const md = toMarkdownTable(['a', 'b', 'c'], [['1'], ['1', '2', '3']]);
    const pipes = md.split('\n').map((l) => (l.match(/(?<!\\)\|/g) ?? []).length);
    expect(new Set(pipes).size).toBe(1);
  });

  it('returns an empty string with no columns', () => {
    expect(toMarkdownTable([], [])).toBe('');
  });
});
