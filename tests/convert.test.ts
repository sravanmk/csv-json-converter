import { describe, expect, it } from 'vitest';
import { detectFormat, formatOutput, normaliseHeaders, parseInput, sortRows } from '../src/lib/convert';
import { ParseError } from '../src/lib/errors';
import { parseJsonLines } from '../src/lib/json';

describe('detectFormat', () => {
  it('recognises JSON, JSON Lines and CSV', () => {
    expect(detectFormat('[{"a":1}]')).toBe('json');
    expect(detectFormat('  {"a":1}')).toBe('json');
    expect(detectFormat('{"a":1}\n{"a":2}\n')).toBe('jsonl');
    expect(detectFormat('a,b\n1,2')).toBe('csv');
    expect(detectFormat('﻿[1]')).toBe('json');
  });
});

describe('CSV -> table', () => {
  it('uses the header row and infers types', () => {
    const { table, delimiter } = parseInput('name;age;active\nAda;36;true\nAlan;;false');
    expect(delimiter).toBe(';');
    expect(table.headers).toEqual(['name', 'age', 'active']);
    expect(table.rows).toEqual([
      ['Ada', 36, true],
      ['Alan', null, false],
    ]);
  });

  it('can disable type inference', () => {
    const { table } = parseInput('n\n1', { inferTypes: false });
    expect(table.rows).toEqual([['1']]);
  });

  it('generates column names without a header row', () => {
    const { table } = parseInput('1,2\n3,4', { header: false });
    expect(table.headers).toEqual(['column_1', 'column_2']);
    expect(table.rows).toHaveLength(2);
  });

  it('pads ragged rows and names extra columns', () => {
    const { table } = parseInput('a,b\n1\n1,2,3', { inferTypes: false });
    expect(table.headers).toEqual(['a', 'b', 'column_3']);
    expect(table.rows).toEqual([
      ['1', '', ''],
      ['1', '2', '3'],
    ]);
  });

  it('deduplicates and fills header names', () => {
    expect(normaliseHeaders(['id', 'id', '', 'id'])).toEqual(['id', 'id_2', 'column_3', 'id_3']);
  });
});

describe('JSON -> table', () => {
  it('flattens nested objects and unions keys across rows', () => {
    const { table } = parseInput(
      JSON.stringify([
        { id: 1, address: { city: 'Oslo' } },
        { id: 2, tags: ['x', 'y'], address: { zip: '0150' } },
      ]),
    );
    expect(table.headers).toEqual(['id', 'address.city', 'tags', 'address.zip']);
    expect(table.rows).toEqual([
      [1, 'Oslo', null, null],
      [2, null, ['x', 'y'], '0150'],
    ]);
  });

  it('writes arrays as JSON strings in CSV', () => {
    const { table } = parseInput('[{"id":1,"tags":["a","b"]}]');
    expect(formatOutput(table, 'csv')).toBe('id,tags\r\n1,"[""a"",""b""]"');
  });

  it('accepts a single object, primitives and arrays of arrays', () => {
    expect(parseInput('{"a":1}').table.rows).toEqual([[1]]);
    expect(parseInput('[1,"x",null]').table).toEqual({ headers: ['value'], rows: [[1], ['x'], [null]] });
    expect(parseInput('[["a","b"],[1,2]]').table).toEqual({ headers: ['a', 'b'], rows: [[1, 2]] });
  });

  it('reads JSON Lines', () => {
    const { table, format } = parseInput('{"a":1}\n\n{"a":2,"b":true}\n');
    expect(format).toBe('jsonl');
    expect(table).toEqual({ headers: ['a', 'b'], rows: [[1, null], [2, true]] });
  });
});

describe('errors', () => {
  it('reports JSON syntax errors with line and column', () => {
    try {
      parseInput('[\n  {"a": 1},\n  {"a": 2,}\n]');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ParseError);
      const err = e as ParseError;
      expect(err.line).toBe(3);
      expect(err.column).toBeGreaterThan(1);
      expect(err.message).toMatch(/^Line 3, column \d+: Invalid JSON/);
    }
  });

  it('reports the failing line in JSON Lines', () => {
    try {
      parseJsonLines('{"a":1}\n{"a":2}\n{"a":}');
      expect.unreachable();
    } catch (e) {
      expect((e as ParseError).line).toBe(3);
    }
  });

  it('rejects a top-level scalar', () => {
    expect(() => parseInput('42', { format: 'json' })).toThrow(ParseError);
  });
});

describe('output formats', () => {
  const { table } = parseInput('name,address.city,score\nAda,London,9.5\n"Bob | Jr",,7');

  it('JSON nests dot paths, with or without pretty printing', () => {
    expect(JSON.parse(formatOutput(table, 'json'))).toEqual([
      { name: 'Ada', address: { city: 'London' }, score: 9.5 },
      { name: 'Bob | Jr', address: { city: null }, score: 7 },
    ]);
    expect(formatOutput(table, 'json', { pretty: false })).not.toContain('\n');
    expect(formatOutput(table, 'json', { pretty: true })).toContain('\n  ');
  });

  it('JSON Lines writes one compact object per line', () => {
    const lines = formatOutput(table, 'jsonl').split('\n');
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0]!)).toEqual({ name: 'Ada', address: { city: 'London' }, score: 9.5 });
  });

  it('Markdown escapes pipes and right-aligns numeric columns', () => {
    expect(formatOutput(table, 'markdown')).toBe(
      [
        '| name | address.city | score |',
        '| --- | --- | ---: |',
        '| Ada | London | 9.5 |',
        '| Bob \\| Jr |  | 7 |',
      ].join('\n'),
    );
  });

  it('CSV honours delimiter and header options', () => {
    expect(formatOutput(table, 'csv', { delimiter: '\t', header: false })).toBe('Ada\tLondon\t9.5\r\nBob | Jr\t\t7');
  });
});

describe('round trips', () => {
  const tricky = [
    'id,text,nested.value',
    '1,"comma, here",a',
    '2,"quote ""q""",b',
    '3,"multi\r\nline",',
    '4,| pipe |,"d"',
  ].join('\r\n');

  it('CSV -> CSV is stable', () => {
    const once = formatOutput(parseInput(tricky, { inferTypes: false }).table, 'csv');
    const twice = formatOutput(parseInput(once, { inferTypes: false }).table, 'csv');
    expect(twice).toBe(once);
    expect(parseInput(once, { inferTypes: false }).table).toEqual(parseInput(tricky, { inferTypes: false }).table);
  });

  it('JSON -> CSV -> JSON preserves nested objects and scalars', () => {
    const data = [
      { id: 1, user: { name: 'Ada', meta: { admin: true } }, score: 1.5 },
      { id: 2, user: { name: 'Line\nbreak, "quoted"', meta: { admin: false } }, score: null },
    ];
    const csv = formatOutput(parseInput(JSON.stringify(data)).table, 'csv');
    const back = JSON.parse(formatOutput(parseInput(csv).table, 'json'));
    expect(back).toEqual(data);
  });

  it('JSON -> JSON Lines -> JSON is lossless, including arrays', () => {
    const data = [{ a: [1, { b: 2 }], c: { d: 'x' } }, { a: [], c: { d: null } }];
    const jsonl = formatOutput(parseInput(JSON.stringify(data)).table, 'jsonl');
    expect(JSON.parse(formatOutput(parseInput(jsonl).table, 'json'))).toEqual(data);
  });
});

describe('sortRows', () => {
  const rows = [['b', 10], ['a', 2], [null, 1], ['C', null], ['item 10', 3], ['item 9', 4]];

  it('sorts numbers numerically and keeps empty cells last', () => {
    expect(sortRows(rows, 1, 'asc').map((r) => r[1])).toEqual([1, 2, 3, 4, 10, null]);
    expect(sortRows(rows, 1, 'desc').map((r) => r[1])).toEqual([10, 4, 3, 2, 1, null]);
  });

  it('sorts text naturally and case-insensitively', () => {
    expect(sortRows(rows, 0, 'asc').map((r) => r[0])).toEqual(['a', 'b', 'C', 'item 9', 'item 10', null]);
  });

  it('does not mutate the input', () => {
    const copy = rows.map((r) => [...r]);
    sortRows(rows, 0, 'asc');
    expect(rows).toEqual(copy);
  });
});

describe('large input', () => {
  it('parses and converts 50,000 rows', () => {
    const lines = ['id,name,price,active'];
    for (let i = 0; i < 50_000; i++) lines.push(`${i},"Item ${i}, deluxe",${(i * 1.25).toFixed(2)},${i % 2 === 0}`);
    const { table } = parseInput(lines.join('\n'));
    expect(table.rows).toHaveLength(50_000);
    expect(table.rows[49_999]).toEqual([49_999, 'Item 49999, deluxe', 62498.75, false]);
    expect(formatOutput(table, 'jsonl').split('\n')).toHaveLength(50_000);
  });
});
