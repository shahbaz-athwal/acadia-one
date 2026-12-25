/**
 * Writes the search part of a link, with lists comma-joined.
 *
 * The server redirects a link that isn't written the way the page would write
 * it. It compares text before and after lists are read, so a list and its
 * comma-joined text must come out the same, or the redirect never ends.
 */
export function stringifySearch(search: Record<string, unknown>) {
  const query = Object.entries(search)
    .filter(([, value]) => value !== undefined)
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(String(value)).replaceAll("%2C", ",").replaceAll("%3A", ":")}`
    )
    .join("&");

  return query && `?${query}`;
}
