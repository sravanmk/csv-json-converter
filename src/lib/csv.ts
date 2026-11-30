import { ParseError } from './errors';

export interface CsvParseOptions {
  /** Field separator. Defaults to a comma. */
  delimiter?: string;
  /** Skip records that are completely empty (a blank line). Defaults to true. */
  skipEmptyLines?: boolean;
}

export interface CsvSerializeOptions {
  delimiter?: string;
  /** Record separator. RFC 4180 specifies CRLF, which is the default. */
  newline?: string;
}

const QUOTE = '"';

/** Remove a leading UTF-8 byte order mark if present. */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Parse CSV text into rows of string fields, following RFC 4180:
 * - fields may be wrapped in double quotes;
 * - inside quotes, delimiters, CR, LF and CRLF are literal;
 * - a doubled quote ("") inside a quoted field is an escaped quote.
 * It is also lenient where real-world files demand it: LF, CRLF and lone CR
 * are all accepted as record separators, a BOM is ignored and a trailing
 * newline does not produce an extra empty record.
 *
 * Malformed input throws a {@link ParseError} carrying line and column.
 */
export function parseCsv(input: string, options: CsvParseOptions = {}): string[][] {
  const delimiter = options.delimiter ?? ',';
  const skipEmptyLines = options.skipEmptyLines ?? true;
  if (delimiter.length !== 1 || delimiter === QUOTE || delimiter === '\n' || delimiter === '\r') {
    throw new Error(`Invalid delimiter ${JSON.stringify(delimiter)}`);
  }

  const text = stripBom(input);
  const len = text.length;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let i = 0;
  let line = 1;
  let lineStart = 0;
  // True once the current record has seen any content or delimiter.
  let recordStarted = false;
  // True when the next character is the first character of a field.
  let atFieldStart = true;

  const endRecord = () => {
    row.push(field);
    field = '';
    if (!(skipEmptyLines && row.length === 1 && row[0] === '' && !recordStarted)) {
      rows.push(row);
    }
    row = [];
    recordStarted = false;
    atFieldStart = true;
  };

  const newline = (at: number): number => {
    // Returns the index just after the newline sequence starting at `at`.
    const next = text[at] === '\r' && text[at + 1] === '\n' ? at + 2 : at + 1;
    line++;
    lineStart = next;
    return next;
  };

  while (i < len) {
    const ch = text[i]!;

    if (ch === QUOTE && atFieldStart) {
      // Quoted field.
      const openLine = line;
      const openColumn = i - lineStart + 1;
      recordStarted = true;
      atFieldStart = false;
      i++;
      let closed = false;
      while (i < len) {
        const c = text[i]!;
        if (c === QUOTE) {
          if (text[i + 1] === QUOTE) {
            field += QUOTE;
            i += 2;
            continue;
          }
          i++;
          closed = true;
          break;
        }
        if (c === '\r' || c === '\n') {
          // Embedded newline: preserve it exactly, but keep line tracking accurate.
          if (c === '\r' && text[i + 1] === '\n') {
            field += '\r\n';
          } else {
            field += c;
          }
          i = newline(i);
          continue;
        }
        field += c;
        i++;
      }
      if (!closed) {
        throw new ParseError('Unterminated quoted field (missing closing ")', openLine, openColumn);
      }
      // After a closing quote only a delimiter, a newline or EOF may follow.
      if (i < len) {
        const after = text[i]!;
        if (after !== delimiter && after !== '\r' && after !== '\n') {
          throw new ParseError(
            `Unexpected character ${JSON.stringify(after)} after closing quote; expected delimiter or end of line`,
            line,
            i - lineStart + 1,
          );
        }
      }
      continue;
    }

    if (ch === delimiter) {
      row.push(field);
      field = '';
      recordStarted = true;
      atFieldStart = true;
      i++;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      endRecord();
      i = newline(i);
      continue;
    }

    if (ch === QUOTE) {
      throw new ParseError(
        'Unexpected quote inside an unquoted field; wrap the field in quotes and double any quotes inside it',
        line,
        i - lineStart + 1,
      );
    }

    field += ch;
    recordStarted = true;
    atFieldStart = false;
    i++;
  }

  // Flush the last record unless the input ended with a newline.
  if (recordStarted || field !== '' || row.length > 0) {
    endRecord();
  }

  return rows;
}

/** Quote a single field if (and only if) it needs quoting. */
export function escapeCsvField(value: string, delimiter = ','): string {
  const needsQuotes =
    value.includes(delimiter) ||
    value.includes(QUOTE) ||
    value.includes('\n') ||
    value.includes('\r') ||
    // Preserve significant surrounding whitespace for tools that trim.
    (value.length > 0 && (value[0] === ' ' || value[value.length - 1] === ' '));
  if (!needsQuotes) return value;
  return QUOTE + value.replaceAll(QUOTE, QUOTE + QUOTE) + QUOTE;
}

/** Serialise rows of strings into RFC 4180 CSV text (no trailing newline). */
export function serializeCsv(rows: readonly (readonly string[])[], options: CsvSerializeOptions = {}): string {
  const delimiter = options.delimiter ?? ',';
  const newline = options.newline ?? '\r\n';
  return rows.map((r) => r.map((f) => escapeCsvField(f, delimiter)).join(delimiter)).join(newline);
}
