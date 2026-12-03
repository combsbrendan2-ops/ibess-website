import { CLUB_NAMES } from './clubs';

const LOWER = CLUB_NAMES.map((name) => name.toLowerCase());

/**
 * Clubs matching what someone has typed, best first:
 * exact name, then names starting with the text, then names with a word starting with it,
 * then names containing it. Ties keep the alphabetical list order. Clubs in `exclude` are skipped.
 */
export function searchClubs(query: string, exclude: string[] = [], limit = 8): string[] {
  const q = query.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!q) return [];
  const skip = new Set(exclude.map((c) => c.toLowerCase()));
  const ranked: { rank: number; index: number }[] = [];
  LOWER.forEach((name, index) => {
    if (skip.has(name)) return;
    let rank: number;
    if (name === q) rank = 0;
    else if (name.startsWith(q)) rank = 1;
    else if (name.split(/[^a-z0-9]+/).some((word) => word.startsWith(q))) rank = 2;
    else if (name.includes(q)) rank = 3;
    else return;
    ranked.push({ rank, index });
  });
  ranked.sort((a, b) => a.rank - b.rank || a.index - b.index);
  return ranked.slice(0, limit).map((r) => CLUB_NAMES[r.index]);
}
