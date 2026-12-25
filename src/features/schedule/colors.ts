import type { ScheduleColor } from "@/server/schedule/service";

/** Written out in full because Tailwind only finds literal class names. */
export const BLOCK_COLORS: Record<ScheduleColor, string> = {
  amber:
    "border-amber-500 bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100",
  blue: "border-blue-500 bg-blue-100 text-blue-950 dark:bg-blue-950 dark:text-blue-100",
  cyan: "border-cyan-500 bg-cyan-100 text-cyan-950 dark:bg-cyan-950 dark:text-cyan-100",
  emerald:
    "border-emerald-500 bg-emerald-100 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100",
  lime: "border-lime-500 bg-lime-100 text-lime-950 dark:bg-lime-950 dark:text-lime-100",
  orange:
    "border-orange-500 bg-orange-100 text-orange-950 dark:bg-orange-950 dark:text-orange-100",
  rose: "border-rose-500 bg-rose-100 text-rose-950 dark:bg-rose-950 dark:text-rose-100",
  violet:
    "border-violet-500 bg-violet-100 text-violet-950 dark:bg-violet-950 dark:text-violet-100",
};

export const DOT_COLORS: Record<ScheduleColor, string> = {
  amber: "bg-amber-500",
  blue: "bg-blue-500",
  cyan: "bg-cyan-500",
  emerald: "bg-emerald-500",
  lime: "bg-lime-500",
  orange: "bg-orange-500",
  rose: "bg-rose-500",
  violet: "bg-violet-500",
};
