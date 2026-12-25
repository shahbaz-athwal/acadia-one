const SEASONS = ["WI", "SU", "FA"] as const;
const SEASON_NAMES = { FA: "Fall", SU: "Summer", WI: "Winter" } as const;

/** Terms after `current` (such as `2027WI`), which need not be published yet. */
export function followingTerms(current: string, count: number): string[] {
  const match = /^(?<year>\d{4})(?<season>WI|SU|FA)$/u.exec(current)?.groups;

  if (!match) {
    return [];
  }

  const start = ["WI", "SU", "FA"].indexOf(match.season ?? "");

  return Array.from({ length: count }, (_, index) => {
    const position = start + index + 1;
    const year = Number(match.year) + Math.floor(position / SEASONS.length);

    return `${year}${SEASONS[position % SEASONS.length]}`;
  });
}

export function termKeyName(key: string) {
  const season = key.slice(4);

  return season === "WI" || season === "SU" || season === "FA"
    ? `${SEASON_NAMES[season]} ${key.slice(0, 4)}`
    : key;
}
