import { ParseError, positionToLineColumn } from './errors';
import type { Json } from './flatten';

/**
 * JSON.parse with a {@link ParseError} that has a line and column. Engines
 * report positions differently (V8: "at position N", sometimes with
 * "(line L column C)"; Firefox: "at line L column C"), so try each.
 */
export function parseJson(text: string, lineOffset = 0): Json {
  try {
    return JSON.parse(text) as Json;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const { line, column } = locateJsonError(text, message);
    const clean = message
      .replace(/^JSON\.parse: /, '')
      .replace(/\s*\(line \d+ column \d+\)/, '')
      .replace(/ at line \d+ column \d+ of the JSON data$/, '')
      .replace(/,? (?:in JSON )?at position \d+$/, '')
      .replace(/ in JSON$/, '');
    throw new ParseError(`Invalid JSON: ${clean}`, line + lineOffset, column);
  }
}

function locateJsonError(text: string, message: string): { line: number; column: number } {
  const lc = /line (\d+) column (\d+)/.exec(message);
  if (lc) return { line: Number(lc[1]), column: Number(lc[2]) };
  const pos = /position (\d+)/.exec(message);
  if (pos) return positionToLineColumn(text, Number(pos[1]));
  // "Unexpected end of JSON input" has no position: point at the end.
  return positionToLineColumn(text, text.length);
}

/** Parse JSON Lines: one JSON value per non-blank line. */
export function parseJsonLines(text: string): Json[] {
  const out: Json[] = [];
  const lines = text.split(/\r\n|\r|\n/);
  lines.forEach((line, idx) => {
    if (line.trim() === '') return;
    out.push(parseJson(line, idx));
  });
  return out;
}
