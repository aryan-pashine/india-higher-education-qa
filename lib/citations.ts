// Reads the source numbers in an answer, like [2] or [1, 3].

const CITATION = /\[\d+(?:\s*,\s*\d+)*\]/g;

export function citedNumbers(answer: string): Set<number> {
  const found = new Set<number>();
  for (const [group] of answer.matchAll(CITATION)) {
    for (const n of group.match(/\d+/g) ?? []) found.add(Number(n));
  }
  return found;
}

// A short "the passages do not cover this" has nothing to cite.
const NOT_COVERED = /\b(passages?|excerpts?)\b[^.]{0,80}\b(do|does) not\b|\bnot covered\b/i;

// True when an answer makes claims but points to none of the passages it was given.
export function lacksCitations(answer: string, passages: number): boolean {
  const text = answer.trim();
  if (!text) return false;
  if ([...citedNumbers(text)].some((n) => n >= 1 && n <= passages)) return false;
  return !(text.length < 300 && NOT_COVERED.test(text));
}
