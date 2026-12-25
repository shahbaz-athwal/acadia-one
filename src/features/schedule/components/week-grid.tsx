import { DetailLink } from "@/features/catalog/components/detail-link";
import type { Meeting } from "@/features/catalog/types";
import { BLOCK_COLORS } from "@/features/schedule/colors";
import { formatPlace, formatTime, LONG_DAYS } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ScheduleEntry } from "@/server/schedule/service";

const HOUR = 60;
const DEFAULT_START = 8 * HOUR;
const DEFAULT_END = 17 * HOUR;
const HOUR_HEIGHT_REM = 4.25;
const WEEKDAYS = [1, 2, 3, 4, 5];

interface Block {
  readonly end: number;
  readonly entry: ScheduleEntry;
  readonly meeting: Meeting;
  readonly start: number;
}

const isOverlapping = (block: Block, day: readonly Block[]) =>
  day.some(
    (other) =>
      other !== block && other.start < block.end && block.start < other.end
  );

/** Splits a day into columns so overlapping classes sit side by side. */
function placeBlocks(blocks: Block[]) {
  const sorted = blocks.toSorted(
    (left, right) => left.start - right.start || right.end - left.end
  );
  const placed: { block: Block; column: number; columns: number }[] = [];
  let cluster: { block: Block; column: number }[] = [];
  let clusterEnd = 0;

  const flush = () => {
    const columns = Math.max(0, ...cluster.map(({ column }) => column)) + 1;

    placed.push(...cluster.map((item) => ({ ...item, columns })));
    cluster = [];
  };

  for (const block of sorted) {
    if (block.start >= clusterEnd) {
      flush();
      clusterEnd = 0;
    }

    const taken = new Set(
      cluster
        .filter((item) => item.block.end > block.start)
        .map(({ column }) => column)
    );
    let column = 0;

    while (taken.has(column)) {
      column += 1;
    }

    cluster.push({ block, column });
    clusterEnd = Math.max(clusterEnd, block.end);
  }

  flush();

  return placed;
}

export const WeekGrid = ({
  entries,
}: {
  entries: readonly ScheduleEntry[];
}) => {
  const byDay = new Map<number, Block[]>();

  for (const entry of entries) {
    for (const meeting of entry.section?.meetings ?? []) {
      const { end, start } = meeting;

      if (start === null || end === null) {
        continue;
      }

      for (const day of meeting.days) {
        byDay.set(day, [
          ...(byDay.get(day) ?? []),
          { end, entry, meeting, start },
        ]);
      }
    }
  }

  const blocks = [...byDay.values()].flat();
  const start =
    Math.floor(
      Math.min(DEFAULT_START, ...blocks.map((block) => block.start)) / HOUR
    ) * HOUR;
  const end =
    Math.ceil(
      Math.max(DEFAULT_END, ...blocks.map((block) => block.end)) / HOUR
    ) * HOUR;
  const hours = Array.from(
    { length: (end - start) / HOUR },
    (_, index) => start + index * HOUR
  );
  const days = [0, ...WEEKDAYS, 6].filter(
    (day) => WEEKDAYS.includes(day) || byDay.has(day)
  );
  const height = `${hours.length * HOUR_HEIGHT_REM}rem`;
  const toRem = (minutes: number) => `${(minutes / HOUR) * HOUR_HEIGHT_REM}rem`;

  return (
    <div className="self-start overflow-hidden rounded-lg border">
      <div
        className="grid [--gutter:2.75rem] sm:[--gutter:3.5rem]"
        style={{
          gridTemplateColumns: `var(--gutter) repeat(${days.length}, minmax(0, 1fr))`,
        }}
      >
        <div className="border-b" />
        {days.map((day) => (
          <div
            className="border-b border-l py-2 text-center text-sm font-medium"
            key={day}
          >
            {LONG_DAYS[day]?.slice(0, 3)}
          </div>
        ))}
        <div className="relative" style={{ height }}>
          {hours.map((hour, index) => (
            <span
              className={cn(
                "text-muted-foreground absolute right-1.5 text-[0.6875rem] whitespace-nowrap tabular-nums sm:right-2 sm:text-xs",
                index === 0 ? "translate-y-1" : "-translate-y-1/2"
              )}
              key={hour}
              style={{ top: toRem(hour - start) }}
            >
              {formatTime(hour).replace(":00", "")}
            </span>
          ))}
        </div>
        {days.map((day) => (
          <div
            className="relative border-l"
            key={day}
            style={{
              backgroundImage:
                "linear-gradient(to bottom, var(--border) 1px, transparent 1px)",
              backgroundSize: `100% ${HOUR_HEIGHT_REM}rem`,
              height,
            }}
          >
            {placeBlocks(byDay.get(day) ?? []).map(
              ({ block, column, columns }) => (
                <DetailLink
                  className={cn(
                    "focus-visible:ring-ring absolute overflow-hidden rounded-md border-l-3 px-1 py-1 text-[0.6875rem] leading-tight outline-none focus-visible:ring-2 sm:px-1.5 sm:text-xs",
                    BLOCK_COLORS[block.entry.color],
                    isOverlapping(block, byDay.get(day) ?? []) &&
                      "ring-destructive ring-1"
                  )}
                  key={`${block.entry.sectionId}${block.start}${block.meeting.location}`}
                  style={{
                    height: `calc(${toRem(block.end - block.start)} - 2px)`,
                    left: `calc(${(column / columns) * 100}% + 2px)`,
                    top: toRem(block.start - start),
                    width: `calc(${100 / columns}% - 4px)`,
                  }}
                  target={{
                    code: block.entry.label.split(" ")[0] ?? "",
                    kind: "course",
                  }}
                >
                  <span className="block font-semibold sm:hidden">
                    {block.entry.label.replaceAll(/[- ]/gu, " ")}
                  </span>
                  <span className="block truncate font-semibold max-sm:hidden">
                    {block.entry.label}
                  </span>
                  <span className="block truncate max-sm:hidden">
                    {formatTime(block.start)} – {formatTime(block.end)}
                  </span>
                  <span className="block truncate opacity-80 max-sm:hidden">
                    {formatPlace(block.meeting)}
                  </span>
                </DetailLink>
              )
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
