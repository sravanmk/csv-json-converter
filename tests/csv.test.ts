import { describe, expect, it } from 'vitest';
import { escapeCsvField, parseCsv, serializeCsv } from '../src/lib/csv';
import { ParseError } from '../src/lib/errors';

describe('parseCsv: RFC 4180 basics', () => {
  it('parses simple records', () => {
    expect(parseCsv('a,b,c\n1,2,3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('accepts CRLF, LF and lone CR line endings', () => {
    const expected = [['a', 'b'], ['1', '2'], ['3', '4']];
    expect(parseCsv('a,b\r\n1,2\r\n3,4')).toEqual(expected);
    expect(parseCsv('a,b\n1,2\n3,4')).toEqual(expected);
    expect(parseCsv('a,b\r1,2\r3,4')).toEqual(expected);
  });

  it('does not emit an empty record for a trailing newline', () => {
    expect(parseCsv('a,b\r\n1,2\r\n')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('strips a UTF-8 BOM', () => {
    expect(parseCsv('﻿name,age\nAda,36')[0]).toEqual(['name', 'age']);
  });

  it('strips a BOM before a quoted first field', () => {
    expect(parseCsv('﻿"name",age')).toEqual([['name', 'age']]);
  });

  it('keeps empty fields, including trailing ones', () => {
    expect(parseCsv('a,,c,\n,,,')).toEqual([
      ['a', '', 'c', ''],
      ['', '', '', ''],
    ]);
  });

  it('skips blank lines by default but can keep them', () => {
    expect(parseCsv('a\n\nb')).toEqual([['a'], ['b']]);
    expect(parseCsv('a\n\nb', { skipEmptyLines: false })).toEqual([['a'], [''], ['b']]);
  });

  it('returns no rows for empty input', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('﻿')).toEqual([]);
  });

  it('preserves surrounding whitespace in unquoted fields', () => {
    expect(parseCsv(' a , b ')).toEqual([[' a ', ' b ']]);
  });
});

describe('parseCsv: quoted fields', () => {
  it('handles delimiters inside quotes', () => {
    expect(parseCsv('"Smith, John",42')).toEqual([['Smith, John', '42']]);
  });

  it('unescapes doubled quotes', () => {
    expect(parseCsv('"She said ""hi""",x')).toEqual([['She said "hi"', 'x']]);
  });

  it('keeps embedded LF and CRLF newlines verbatim', () => {
    expect(parseCsv('"line1\nline2",b\r\n"x\r\ny",z')).toEqual([
      ['line1\nline2', 'b'],
      ['x\r\ny', 'z'],
    ]);
  });

  it('distinguishes a quoted empty field from a blank line', () => {
    expect(parseCsv('""\n\n""')).toEqual([[''], ['']]);
  });

  it('parses a field made only of an escaped quote', () => {
    expect(parseCsv('""""')).toEqual([['"']]);
  });

  it('handles quoted fields at the end of the input with no newline', () => {
    expect(parseCsv('a,"b"')).toEqual([['a', 'b']]);
  });

  it('works with other delimiters', () => {
    expect(parseCsv('a;"b;c"\n1;2', { delimiter: ';' })).toEqual([['a', 'b;c'], ['1', '2']]);
    expect(parseCsv('a\t"b\tc"', { delimiter: '\t' })).toEqual([['a', 'b\tc']]);
  });
});

describe('parseCsv: errors carry line and column', () => {
  const catchError = (fn: () => unknown): ParseError => {
    try {
      fn();
    } catch (e) {
      if (e instanceof ParseError) return e;
      throw e;
    }
    throw new Error('expected a ParseError');
  };

  it('reports an unterminated quote at its opening position', () => {
    const err = catchError(() => parseCsv('a,b\n1,"oops\n2,3'));
    expect(err.line).toBe(2);
    expect(err.column).toBe(3);
    expect(err.message).toMatch(/Unterminated/);
  });

  it('reports text after a closing quote', () => {
    const err = catchError(() => parseCsv('a,b\n"x"y,2'));
    expect([err.line, err.column]).toEqual([2, 4]);
  });

  it('reports a stray quote in an unquoted field', () => {
    const err = catchError(() => parseCsv('a,b\n1,2\nab"c,d'));
    expect([err.line, err.column]).toEqual([3, 3]);
  });

  it('counts lines correctly after embedded newlines', () => {
    const err = catchError(() => parseCsv('"multi\nline",ok\nbad"quote'));
    expect(err.line).toBe(3);
    expect(err.column).toBe(4);
  });

  it('rejects an invalid delimiter', () => {
    expect(() => parseCsv('a', { delimiter: '"' })).toThrow(/Invalid delimiter/);
  });
});

describe('serializeCsv', () => {
  it('quotes only when necessary', () => {
    expect(escapeCsvField('plain')).toBe('plain');
    expect(escapeCsvField('a,b')).toBe('"a,b"');
    expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvField('two\nlines')).toBe('"two\nlines"');
    expect(escapeCsvField(' padded ')).toBe('" padded "');
    expect(escapeCsvField('a;b', ';')).toBe('"a;b"');
    expect(escapeCsvField('a;b', ',')).toBe('a;b');
  });

  it('uses CRLF between records by default', () => {
    expect(serializeCsv([['a', 'b'], ['1', '2']])).toBe('a,b\r\n1,2');
  });

  it('round-trips tricky content', () => {
    const rows = [
      ['id', 'note', 'quote'],
      ['1', 'comma, inside', 'He said "yes"'],
      ['2', 'multi\nline\r\ntext', ''],
      ['3', '|pipe|', '""'],
    ];
    for (const delimiter of [',', ';', '\t', '|']) {
      expect(parseCsv(serializeCsv(rows, { delimiter }), { delimiter })).toEqual(rows);
    }
  });
});
