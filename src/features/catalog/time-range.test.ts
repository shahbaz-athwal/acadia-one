import { describe, expect, test } from "bun:test";

import {
  formatSliderRange,
  formatTimeFilter,
  fromSliderRange,
  TIME_SLIDER_MAX,
  TIME_SLIDER_MIN,
  TIME_SLIDER_STEP,
  toSliderRange,
} from "./time-range";

describe("time range slider", () => {
  test("covers the class day in exact 30-minute steps", () => {
    expect(TIME_SLIDER_MIN).toBe(7 * 60 + 30);
    expect(TIME_SLIDER_MAX).toBe(21 * 60 + 30);
    expect((TIME_SLIDER_MAX - TIME_SLIDER_MIN) % TIME_SLIDER_STEP).toBe(0);
  });

  test("clears filters when handles sit at the ends", () => {
    expect(fromSliderRange([TIME_SLIDER_MIN, TIME_SLIDER_MAX])).toEqual({
      from: undefined,
      to: undefined,
    });
    expect(fromSliderRange([600, TIME_SLIDER_MAX])).toEqual({
      from: 600,
      to: undefined,
    });
    expect(fromSliderRange([TIME_SLIDER_MIN, 930])).toEqual({
      from: undefined,
      to: 930,
    });
    expect(fromSliderRange([600, 930])).toEqual({
      from: 600,
      to: 930,
    });
  });

  test("handles old links outside the range, off the steps, or inverted", () => {
    expect(toSliderRange(undefined, undefined)).toEqual([
      TIME_SLIDER_MIN,
      TIME_SLIDER_MAX,
    ]);
    // Out-of-range values clamp to the track ends.
    expect(toSliderRange(360, 1380)).toEqual([
      TIME_SLIDER_MIN,
      TIME_SLIDER_MAX,
    ]);
    // Off-step values stay at their exact time until dragged.
    expect(toSliderRange(515, 940)).toEqual([515, 940]);
    // Inverted links do not cross the handles.
    expect(toSliderRange(1000, 600)).toEqual([600, 1000]);
  });

  test("formats the chosen range in plain words", () => {
    expect(formatSliderRange([TIME_SLIDER_MIN, TIME_SLIDER_MAX])).toBe(
      "Any time"
    );
    expect(formatSliderRange([600, 930])).toBe("10:00 am to 3:30 pm");
    expect(formatTimeFilter(undefined, undefined)).toBe("Any time");
    expect(formatTimeFilter(600, 930)).toBe("10:00 am to 3:30 pm");
    expect(formatTimeFilter(360, 1380)).toBe("6:00 am to 11:00 pm");
    expect(formatTimeFilter(515, 940)).toBe("8:35 am to 3:40 pm");
  });
});
