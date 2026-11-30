import { stripBom } from './csv';

export const DELIMITER_CANDIDATES = [',', ';', '\t', '|'] as const;
export type Delimiter = (typeof DELIMITER_CANDIDATES)[number];

const SAMPLE_RECORDS = 25;

/**
 * Count, per record, how many times each candidate delimiter appears outside
 * quoted sections. Only the first few records are examined.
 */
function countPerRecord(text: string): Map<string, number[]> {
  const counts = new Map<string, number[]>(DELIMITER_CANDIDATES.map((d) => [d, []]));
  let current = new Map<string, number>(DELIMITER_CANDIDATES.map((d) => [d, 0]));
  let inQuotes = false;
  let records = 0;
  let sawContent = false;

  const flush = () => {
    if (sawContent) {
      for (const d of DELIMITER_CANDIDATES) counts.get(d)!.push(current.get(d)!);
      records++;
    }
    current = new Map(DELIMITER_CANDIDATES.map((d) => [d, 0]));
    sawContent = false;
  };

  for (let i = 0; i < text.length && records < SAMPLE_RECORDS; i++) {
    const ch = text[i]!;
    if (ch === '"') {
      inQuotes = !inQuotes; // "" toggles twice, which is exactly right
      sawContent = true;
    } else if (!inQuotes && (ch === '\n' || ch === '\r')) {
      flush();
    } else if (!inQuotes && current.has(ch)) {
      current.set(ch, current.get(ch)! + 1);
      sawContent = true;
    } else if (ch !== ' ') {
      sawContent = true;
    }
  }
  if (records < SAMPLE_RECORDS) flush();
  return counts;
}

/**
 * Guess the delimiter of a CSV-like text by looking for the candidate that
 * appears a consistent, non-zero number of times on every sampled record.
 * Falls back to a comma when nothing stands out.
 */
export function detectDelimiter(input: string): Delimiter {
  const text = stripBom(input);
  const counts = countPerRecord(text);
  let best: Delimiter = ',';
  let bestScore = 0;

  for (const d of DELIMITER_CANDIDATES) {
    const perRecord = counts.get(d)!;
    if (perRecord.length === 0) continue;
    // Most common non-zero count (the likely field count - 1).
    const freq = new Map<number, number>();
    for (const c of perRecord) if (c > 0) freq.set(c, (freq.get(c) ?? 0) + 1);
    let mode = 0;
    let modeFreq = 0;
    for (const [c, f] of freq) {
      if (f > modeFreq || (f === modeFreq && c > mode)) {
        mode = c;
        modeFreq = f;
      }
    }
    if (mode === 0) continue;
    const consistency = modeFreq / perRecord.length;
    // Consistency dominates; the count breaks ties between equally consistent candidates.
    const score = consistency * 1000 + Math.min(mode, 999);
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}
