export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

/** A flattened cell: scalars, or arrays which are kept intact until serialised. */
export type Cell = string | number | boolean | null | Json[];

export function isPlainObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Flatten nested objects into a single level using dot paths, e.g.
 * `{ address: { city: 'Oslo' } }` -> `{ 'address.city': 'Oslo' }`.
 * Arrays are kept as values (serialised as JSON strings in CSV output) and
 * empty objects become an empty-object cell so nothing silently disappears.
 */
export function flatten(value: JsonObject, prefix = '', out: Record<string, Cell> = {}): Record<string, Cell> {
  for (const [key, v] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isPlainObject(v)) {
      if (Object.keys(v).length === 0) out[path] = '{}';
      else flatten(v, path, out);
    } else {
      out[path] = v;
    }
  }
  return out;
}

/**
 * Inverse of {@link flatten}: rebuild nested objects from dot-path keys.
 * When a key is also a prefix of another key (`a` and `a.b`), nesting would
 * lose data, so every key under that prefix is kept verbatim instead. Keys
 * with empty segments (`a..b`, `.x`) are also kept verbatim.
 */
export function unflatten(record: Record<string, Cell>): JsonObject {
  const keys = new Set(Object.keys(record));
  // Every proper prefix of every key, e.g. 'a' and 'a.b' for 'a.b.c'.
  const prefixes = new Set<string>();
  for (const k of keys) {
    let dot = k.indexOf('.');
    while (dot !== -1) {
      prefixes.add(k.slice(0, dot));
      dot = k.indexOf('.', dot + 1);
    }
  }
  const out: JsonObject = {};
  for (const [path, value] of Object.entries(record)) {
    const parts = path.split('.');
    const verbatim =
      parts.some((p) => p === '') ||
      parts.slice(0, -1).some((_, i) => keys.has(parts.slice(0, i + 1).join('.'))) ||
      prefixes.has(path);
    if (verbatim || parts.length === 1) {
      out[path] = value;
      continue;
    }
    let target: JsonObject = out;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i]!;
      const existing = target[part];
      if (isPlainObject(existing)) {
        target = existing;
      } else {
        const next: JsonObject = {};
        target[part] = next;
        target = next;
      }
    }
    target[parts[parts.length - 1]!] = value;
  }
  return out;
}

/** Ordered union of keys across all records (first-seen order). */
export function unionKeys(records: readonly Record<string, unknown>[]): string[] {
  const seen = new Set<string>();
  for (const r of records) for (const k of Object.keys(r)) seen.add(k);
  return [...seen];
}
