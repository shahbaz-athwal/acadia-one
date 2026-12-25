import { formatTime } from "@/lib/format";

const HOUR = 60;

/**
 * Earliest start (7:30 am) and latest end (9:30 pm) of classes in the catalog.
 * Kept on 30-minute steps so both ends land cleanly on the slider track.
 */
export const TIME_SLIDER_MIN = 7 * HOUR + 30;
export const TIME_SLIDER_MAX = 21 * HOUR + 30;
export const TIME_SLIDER_STEP = 30;
export const TIME_SLIDER_LARGE_STEP = HOUR;

export type TimeRange = readonly [start: number, end: number];

const clamp = (value: number) =>
  Math.max(TIME_SLIDER_MIN, Math.min(TIME_SLIDER_MAX, value));

/**
 * Turns `from` and `to` from a link into slider handle positions. Values past
 * the ends are clamped for the track, and inverted links stay ordered so the
 * handles never cross.
 */
export function toSliderRange(
  from: number | undefined,
  to: number | undefined
): TimeRange {
  const start = clamp(from ?? TIME_SLIDER_MIN);
  const end = clamp(to ?? TIME_SLIDER_MAX);

  return start <= end ? [start, end] : [end, start];
}

/**
 * Turns slider handle positions into URL parameters. A handle sitting at its
 * end means no bound on that side.
 */
export function fromSliderRange([start, end]: TimeRange): {
  readonly from: number | undefined;
  readonly to: number | undefined;
} {
  const low = Math.min(clamp(start), clamp(end));
  const high = Math.max(clamp(start), clamp(end));

  return {
    from: low <= TIME_SLIDER_MIN ? undefined : low,
    to: high >= TIME_SLIDER_MAX ? undefined : high,
  };
}

/** Plain-words label for a live drag position. */
export function formatSliderRange([start, end]: TimeRange): string {
  const low = Math.min(start, end);
  const high = Math.max(start, end);

  if (low <= TIME_SLIDER_MIN && high >= TIME_SLIDER_MAX) {
    return "Any time";
  }

  return `${formatTime(low)} to ${formatTime(high)}`;
}

/** Plain-words label for the active URL parameters, including old links. */
export function formatTimeFilter(
  from: number | undefined,
  to: number | undefined
): string {
  if (from === undefined && to === undefined) {
    return "Any time";
  }

  return `${formatTime(from ?? TIME_SLIDER_MIN)} to ${formatTime(to ?? TIME_SLIDER_MAX)}`;
}
