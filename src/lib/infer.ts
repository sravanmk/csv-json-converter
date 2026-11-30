export type Scalar = string | number | boolean | null;

// Plain decimal numbers without leading zeros ("007" and "+1" stay strings,
// which keeps zip codes, phone numbers and IDs intact).
const NUMBER_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

/** Turn a CSV cell into a number, boolean or null when it unambiguously is one. */
export function inferValue(raw: string): Scalar {
  if (raw === '') return null;
  if (raw === 'null' || raw === 'NULL') return null;
  if (raw === 'true' || raw === 'TRUE' || raw === 'True') return true;
  if (raw === 'false' || raw === 'FALSE' || raw === 'False') return false;
  if (NUMBER_RE.test(raw)) {
    const n = Number(raw);
    // Keep integers that would lose precision as strings.
    if (!Number.isFinite(n)) return raw;
    if (Number.isInteger(n) && !raw.includes('.') && !/[eE]/.test(raw) && !Number.isSafeInteger(n)) return raw;
    return n;
  }
  return raw;
}
