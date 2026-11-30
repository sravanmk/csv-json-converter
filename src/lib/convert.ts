import { parseCsv, serializeCsv, stripBom } from './csv';
import { detectDelimiter } from './detect';
import { flatten, isPlainObject, unflatten, unionKeys, type Cell, type Json, type JsonObject } from './flatten';
import { inferValue } from './infer';
import { parseJson, parseJsonLines } from './json';
import { toMarkdownTable } from './markdown';
import { ParseError } from './errors';

export type InputFormat = 'csv' | 'json' | 'jsonl';
export type OutputFormat = 'csv' | 'json' | 'jsonl' | 'markdown';

export interface Table {
  headers: string[];
  rows: Cell[][];
}

export interface ParseOptions {
  /** 'auto' sniffs the text. */
  format?: InputFormat | 'auto';
  /** CSV delimiter, or 'auto' to detect. */
  delimiter?: string;
  /** Treat the first CSV row as column names. */
  header?: boolean;
  /** Convert CSV cells that look like numbers/booleans/null. */
  inferTypes?: boolean;
}

export interface ParseResult {
  table: Table;
  format: InputFormat;
  /** Delimiter used when the input was CSV. */
  delimiter?: string;
}

export interface FormatOptions {
  delimiter?: string;
  header?: boolean;
  pretty?: boolean;
}

/** Guess the input format from its first non-whitespace characters. */
export function detectFormat(text: string): InputFormat {
  const t = stripBom(text).trimStart();
  if (t.startsWith('[')) return 'json';
  if (t.startsWith('{')) {
    // A single object, or one object per line?
    try {
      JSON.parse(t);
      return 'json';
    } catch {
      const lines = t.split(/\r?\n/).filter((l) => l.trim() !== '');
      return lines.length > 1 && lines.every((l) => l.trimStart().startsWith('{')) ? 'jsonl' : 'json';
    }
  }
  return 'csv';
}

/** Generate a unique, non-empty column name list from a header row. */
export function normaliseHeaders(raw: readonly string[]): string[] {
  const used = new Set<string>();
  return raw.map((h, i) => {
    const base = h.trim() === '' ? `column_${i + 1}` : h;
    let name = base;
    let n = 2;
    while (used.has(name)) name = `${base}_${n++}`;
    used.add(name);
    return name;
  });
}

export function parseInput(text: string, options: ParseOptions = {}): ParseResult {
  const { header = true, inferTypes = true } = options;
  const format = !options.format || options.format === 'auto' ? detectFormat(text) : options.format;

  if (format === 'csv') {
    const delimiter = !options.delimiter || options.delimiter === 'auto' ? detectDelimiter(text) : options.delimiter;
    const records = parseCsv(text, { delimiter });
    const width = records.reduce((m, r) => Math.max(m, r.length), 0);
    let headers: string[];
    let body: string[][];
    if (header && records.length > 0) {
      const first = records[0]!;
      headers = normaliseHeaders(Array.from({ length: width }, (_, i) => first[i] ?? ''));
      body = records.slice(1);
    } else {
      headers = Array.from({ length: width }, (_, i) => `column_${i + 1}`);
      body = records;
    }
    const rows = body.map((r) =>
      headers.map((_, i) => {
        const v = r[i] ?? '';
        return inferTypes ? inferValue(v) : v;
      }),
    );
    return { table: { headers, rows }, format, delimiter };
  }

  const values: Json[] = format === 'jsonl' ? parseJsonLines(stripBom(text)) : toArray(parseJson(stripBom(text)));
  return { table: tableFromJson(values, header), format };
}

function toArray(value: Json): Json[] {
  if (Array.isArray(value)) return value;
  if (isPlainObject(value)) return [value];
  throw new ParseError('Expected a JSON array or object at the top level', 1, 1);
}

/** Build a table from parsed JSON records, flattening nested objects. */
export function tableFromJson(values: readonly Json[], header = true): Table {
  if (values.length > 0 && values.every((v) => Array.isArray(v))) {
    // Array of arrays: treat like CSV records.
    const arrays = values as Json[][];
    const width = arrays.reduce((m, r) => Math.max(m, r.length), 0);
    const toCell = (v: Json | undefined): Cell => (v === undefined ? null : isPlainObject(v) ? JSON.stringify(v) : v);
    if (header) {
      const headers = normaliseHeaders(Array.from({ length: width }, (_, i) => String(arrays[0]![i] ?? '')));
      return { headers, rows: arrays.slice(1).map((r) => headers.map((_, i) => toCell(r[i]))) };
    }
    const headers = Array.from({ length: width }, (_, i) => `column_${i + 1}`);
    return { headers, rows: arrays.map((r) => headers.map((_, i) => toCell(r[i]))) };
  }

  const records = values.map((v) => (isPlainObject(v) ? flatten(v) : { value: v as Cell }));
  const headers = unionKeys(records);
  return { headers, rows: records.map((r) => headers.map((h) => (h in r ? r[h]! : null))) };
}

/** Text shown in a table cell or written to CSV/Markdown. */
export function cellToString(cell: Cell): string {
  if (cell === null) return '';
  if (Array.isArray(cell)) return JSON.stringify(cell);
  return String(cell);
}

function tableToObjects(table: Table): JsonObject[] {
  return table.rows.map((row) => {
    const record: Record<string, Cell> = {};
    table.headers.forEach((h, i) => {
      record[h] = row[i] ?? null;
    });
    return unflatten(record);
  });
}

export function formatOutput(table: Table, format: OutputFormat, options: FormatOptions = {}): string {
  const { delimiter = ',', header = true, pretty = true } = options;
  switch (format) {
    case 'csv': {
      const body = table.rows.map((r) => r.map(cellToString));
      return serializeCsv(header ? [table.headers, ...body] : body, { delimiter });
    }
    case 'json':
      return JSON.stringify(tableToObjects(table), null, pretty ? 2 : undefined);
    case 'jsonl':
      return tableToObjects(table)
        .map((o) => JSON.stringify(o))
        .join('\n');
    case 'markdown': {
      const numeric = table.headers.map(
        (_, i) => table.rows.length > 0 && table.rows.every((r) => typeof r[i] === 'number' || r[i] === null) && table.rows.some((r) => typeof r[i] === 'number'),
      );
      return toMarkdownTable(table.headers, table.rows.map((r) => r.map(cellToString)), numeric);
    }
  }
}

/** Compare two cells for sorting: numbers numerically, text naturally, empty last. */
export function compareCells(a: Cell, b: Cell): number {
  const aEmpty = a === null || a === '';
  const bEmpty = b === null || b === '';
  if (aEmpty || bEmpty) return aEmpty === bEmpty ? 0 : aEmpty ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return collator.compare(cellToString(a), cellToString(b));
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Return a new array of rows sorted by a column; empty cells always sort last. */
export function sortRows(rows: readonly Cell[][], column: number, direction: 'asc' | 'desc'): Cell[][] {
  const sign = direction === 'asc' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((x, y) => {
      const a = x.row[column] ?? null;
      const b = y.row[column] ?? null;
      const aEmpty = a === null || a === '';
      const bEmpty = b === null || b === '';
      if (aEmpty || bEmpty) {
        if (aEmpty !== bEmpty) return aEmpty ? 1 : -1;
        return x.index - y.index;
      }
      return sign * compareCells(a, b) || x.index - y.index;
    })
    .map((e) => e.row);
}
