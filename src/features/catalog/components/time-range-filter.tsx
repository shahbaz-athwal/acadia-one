import { useId, useState } from "react";

import { Slider } from "@/components/ui/slider";
import {
  formatSliderRange,
  formatTimeFilter,
  fromSliderRange,
  TIME_SLIDER_LARGE_STEP,
  TIME_SLIDER_MAX,
  TIME_SLIDER_MIN,
  TIME_SLIDER_STEP,
  toSliderRange,
} from "@/features/catalog/time-range";
import type { TimeRange } from "@/features/catalog/time-range";
import { formatTime } from "@/lib/format";

const isRange = (value: number | readonly number[]): value is TimeRange =>
  Array.isArray(value) && value.length === 2;

const getHandleLabel = (index: number) =>
  index === 0 ? "Starts after" : "Ends before";

const getHandleValueText = (
  _formatted: string,
  value: number,
  index: number
) => {
  const time = formatTime(value);

  if (index === 0 && value <= TIME_SLIDER_MIN) {
    return `${time}, no start limit`;
  }

  if (index === 1 && value >= TIME_SLIDER_MAX) {
    return `${time}, no end limit`;
  }

  return time;
};

/**
 * Two-handle time-of-day filter. Dragging updates the text immediately; results
 * only change when a handle is released or moved with the keyboard.
 */
export const TimeRangeFilter = ({
  from,
  onChange,
  to,
}: {
  from: number | undefined;
  onChange: (next: {
    readonly from: number | undefined;
    readonly to: number | undefined;
  }) => void;
  to: number | undefined;
}) => {
  const labelId = useId();
  const urlKey = `${from ?? ""}:${to ?? ""}`;
  // Keeps the released position until the async navigation updates `from`/`to`,
  // while resetting immediately if the URL changes from outside (e.g. Clear).
  const [drag, setDrag] = useState<{
    readonly range: TimeRange;
    readonly urlKey: string;
  } | null>(null);

  const activeDrag = drag?.urlKey === urlKey ? drag.range : null;
  const value = activeDrag ?? toSliderRange(from, to);
  const summary =
    activeDrag === null
      ? formatTimeFilter(from, to)
      : formatSliderRange(activeDrag);
  const isFiltered = from !== undefined || to !== undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <h3 className="text-sm font-medium" id={labelId}>
          Between
        </h3>
        <span className="text-muted-foreground text-xs tabular-nums">
          {summary}
        </span>
      </div>
      <div className="touch-none px-1 select-none" data-base-ui-swipe-ignore="">
        <Slider
          aria-labelledby={labelId}
          className="**:data-[slot=slider-control]:min-w-0 **:data-[slot=slider-thumb]:touch-none **:data-[slot=slider-control]:max-md:min-h-11 **:data-[slot=slider-control]:max-md:py-0 **:data-[slot=slider-thumb]:max-md:size-6 **:data-[slot=slider-thumb]:max-md:after:absolute **:data-[slot=slider-thumb]:max-md:after:top-1/2 **:data-[slot=slider-thumb]:max-md:after:left-1/2 **:data-[slot=slider-thumb]:max-md:after:size-11 **:data-[slot=slider-thumb]:max-md:after:-translate-1/2 **:data-[slot=slider-thumb]:max-md:after:rounded-full **:data-[slot=slider-track]:max-md:h-1.5"
          getAriaLabel={getHandleLabel}
          getAriaValueText={getHandleValueText}
          largeStep={TIME_SLIDER_LARGE_STEP}
          max={TIME_SLIDER_MAX}
          min={TIME_SLIDER_MIN}
          minStepsBetweenValues={1}
          onValueChange={(next) => {
            if (isRange(next)) {
              setDrag({ range: next, urlKey });
            }
          }}
          onValueCommitted={(next) => {
            if (!isRange(next)) {
              return;
            }

            const committed = fromSliderRange(next);

            if (committed.from === from && committed.to === to) {
              setDrag(null);

              return;
            }

            setDrag({ range: next, urlKey });
            onChange(committed);
          }}
          step={TIME_SLIDER_STEP}
          value={value}
        />
      </div>
      <div className="text-muted-foreground flex items-center justify-between text-xs tabular-nums">
        <span aria-hidden>{formatTime(TIME_SLIDER_MIN)}</span>
        {isFiltered ? (
          <button
            aria-label="Reset time filter"
            className="hover:text-foreground focus-visible:ring-ring rounded-xs underline underline-offset-2 outline-none focus-visible:ring-2 max-md:inline-flex max-md:min-h-11 max-md:min-w-11 max-md:items-center max-md:justify-center max-md:px-2"
            onClick={() => {
              setDrag(null);
              onChange({ from: undefined, to: undefined });
            }}
            type="button"
          >
            Reset
          </button>
        ) : null}
        <span aria-hidden>{formatTime(TIME_SLIDER_MAX)}</span>
      </div>
    </div>
  );
};
