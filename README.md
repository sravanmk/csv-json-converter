# CSV ⇄ JSON Converter

[![tests](https://github.com/sravanmk/csv-json-converter/actions/workflows/ci.yml/badge.svg)](https://github.com/sravanmk/csv-json-converter/actions/workflows/ci.yml)

Drop in a CSV or JSON file (or paste text), preview it as a sortable table, and convert between CSV, JSON (array of objects), JSON Lines and Markdown tables. Everything runs in the browser; nothing is uploaded.

**Live demo:** https://sravanmk.github.io/csv-json-converter/

## Features

- **Input:** file picker, drag and drop, or paste. Format (CSV / JSON / JSON Lines) and CSV delimiter (comma, semicolon, tab, pipe) are auto-detected, or you can pick them.
- **Output:** CSV (any of the four delimiters), JSON array of objects (pretty or compact), JSON Lines, or a GitHub-flavoured Markdown table.
- **Options:** header row on/off, type inference on/off (numbers, booleans, null), pretty-print.
- **Preview:** sortable table (click a header: ascending → descending → original order) with a row count. Numbers sort numerically, text sorts naturally (`item 9` before `item 10`), empty cells always go last. The sort carries through to the output.
- **Large files:** 50,000 rows parse and render in well under a second. The preview shows the first 500 rows and the output box shows the first 300 KB, with a note; Copy and Download always include everything.
- **Clear errors:** malformed input reports the exact line and column, e.g. `Line 2, column 3: Unterminated quoted field`.
- Copy to clipboard and download with the right extension (`.csv`, `.tsv`, `.json`, `.jsonl`, `.md`).
- Light and dark themes (follows your system), keyboard accessible, works at phone width.

## Supported edge cases

The CSV parser and serialiser are hand-written (no dependencies) and follow [RFC 4180](https://www.rfc-editor.org/rfc/rfc4180):

| Case | Handling |
| --- | --- |
| Quoted fields with commas, delimiters or newlines | Kept verbatim, including embedded `CRLF` |
| Escaped quotes (`""`) | Unescaped to `"`; re-escaped on output |
| Line endings | `CRLF`, `LF` and lone `CR` all accepted; output uses `CRLF` |
| UTF-8 BOM | Stripped |
| Trailing newline / blank lines | No phantom empty rows |
| Ragged rows | Short rows padded, extra cells get `column_N` headers |
| Blank or duplicate headers | Renamed to `column_N` / `name_2` |
| Stray quote, text after a closing quote, unterminated quote | Error with line and column |
| Delimiter detection | Picks the candidate with a consistent per-row count, ignoring quoted text (so `1,25` decimals in semicolon files are fine) |

JSON handling:

- Nested objects are flattened to dot paths (`address.city`) for CSV/Markdown and rebuilt into nested objects for JSON output.
- Arrays are written as JSON strings in CSV and kept as real arrays in JSON/JSON Lines output.
- Columns are the union of keys across all rows, in first-seen order; missing values become empty/null.
- If a key would collide with a nested path (`a` and `a.b`), both are kept as literal keys instead of losing data.
- Also accepts a single object, an array of primitives (`value` column), or an array of arrays (first row as header).

Type inference is deliberately conservative: `42`, `-3.5`, `1e3`, `true`/`false`, `null` and empty cells are converted, but `007`, `+1`, `1,000` and integers beyond `Number.MAX_SAFE_INTEGER` stay as text so IDs, zip codes and phone numbers are not mangled.

Markdown output escapes `|` (and `\`) in cells, turns newlines into `<br>`, and right-aligns numeric columns.

## Tech stack

- [Vite](https://vite.dev/) + TypeScript (strict), vanilla DOM, no runtime dependencies
- [Vitest](https://vitest.dev/) for unit tests (parser RFC cases, delimiter detection, flatten/unflatten, round trips, type inference, Markdown escaping, 50k-row input)
- GitHub Actions for CI and GitHub Pages deployment

## Getting started

```bash
npm install
npm run dev     # start the dev server
npm test        # run the test suite
npm run build   # type-check and build to dist/
```

## Project structure

```
src/lib/csv.ts       RFC 4180 parser and serialiser
src/lib/detect.ts    delimiter detection
src/lib/flatten.ts   dot-path flatten / unflatten
src/lib/infer.ts     type inference
src/lib/json.ts      JSON / JSON Lines parsing with line:column errors
src/lib/markdown.ts  Markdown table output
src/lib/convert.ts   table model, input parsing, output formatting, sorting
src/main.ts          UI
tests/               Vitest suites
```

## License

MIT, see [LICENSE](LICENSE).
