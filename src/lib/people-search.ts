/** Turn what someone typed into a safe fragment for a PostgREST ilike filter. */
export function escapeSearch(query: string): string {
  return query
    .trim()
    .slice(0, 60)
    // These characters have meaning in filters or ilike patterns
    .replace(/[\\%_,()*"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type Person = { email: string; name: string };
