/** Escape text for use inside a GitHub-flavoured Markdown table cell. */
export function escapeMarkdownCell(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('|', '\\|')
    .replace(/\r\n|\r|\n/g, '<br>');
}

/** Render a GFM table. Columns whose values are all numeric are right-aligned. */
export function toMarkdownTable(headers: readonly string[], rows: readonly (readonly string[])[], numeric: readonly boolean[] = []): string {
  if (headers.length === 0) return '';
  const head = `| ${headers.map((h) => escapeMarkdownCell(h) || ' ').join(' | ')} |`;
  const sep = `| ${headers.map((_, i) => (numeric[i] ? '---:' : '---')).join(' | ')} |`;
  const body = rows.map((r) => `| ${headers.map((_, i) => escapeMarkdownCell(r[i] ?? '')).join(' | ')} |`);
  return [head, sep, ...body].join('\n');
}
