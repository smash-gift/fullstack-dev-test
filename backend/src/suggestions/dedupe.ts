/** Lowercase words only, so punctuation, case and spacing do not hide a repeat. */
function words(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []);
}

/** Share of words two messages have in common (Jaccard index), from 0 to 1. */
function similarity(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  const total = a.size + b.size - shared;
  return total === 0 ? 1 : shared / total;
}

/** At or above this share of common words, two messages count as the same one. */
const SAME_MESSAGE_THRESHOLD = 0.8;

/**
 * Keeps the candidates that are not the same as, or nearly the same as, a known message or an
 * earlier candidate.
 */
export function dropRepeats(candidates: string[], known: string[]): string[] {
  const seen = known.map(words);
  const kept: string[] = [];
  for (const candidate of candidates) {
    const candidateWords = words(candidate);
    if (seen.some((other) => similarity(candidateWords, other) >= SAME_MESSAGE_THRESHOLD)) continue;
    seen.push(candidateWords);
    kept.push(candidate);
  }
  return kept;
}
