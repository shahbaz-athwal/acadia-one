import { TriangleAlertIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DetailLink } from "@/features/catalog/components/detail-link";
import { SeatCount } from "@/features/catalog/components/section-list";
import { DOT_COLORS } from "@/features/schedule/colors";
import { overlappingSectionIds } from "@/features/schedule/rules";
import { formatMeeting, formatPlace } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ScheduleEntry } from "@/server/schedule/service";

export const EntryList = ({
  entries,
  onRemove,
}: {
  entries: readonly ScheduleEntry[];
  onRemove?: (entry: ScheduleEntry) => void;
}) => {
  const overlapping = overlappingSectionIds(
    entries.flatMap(({ section }) => (section ? [section] : []))
  );

  return (
    <ul className="divide-y">
      {entries.map((entry) => {
        const { color, label, section, sectionId } = entry;

        return (
          <li className="flex items-start gap-3 py-3" key={sectionId}>
            <span
              aria-hidden
              className={cn(
                "mt-1.5 size-2.5 shrink-0 rounded-full",
                DOT_COLORS[color]
              )}
            />
            <div className="min-w-0 flex-1 text-sm">
              {section ? (
                <>
                  <DetailLink
                    className="font-medium hover:underline"
                    target={{ code: section.courseCode, kind: "course" }}
                  >
                    {label}
                  </DetailLink>
                  <p className="truncate">{section.courseTitle}</p>
                  {section.meetings.map((meeting) => (
                    <p
                      className="text-muted-foreground"
                      key={`${meeting.days.join(",")}${meeting.start}${meeting.location}`}
                    >
                      {formatMeeting(meeting)}
                      {meeting.start === null
                        ? ""
                        : `, ${formatPlace(meeting)}`}
                    </p>
                  ))}
                  <p className="text-muted-foreground">
                    {section.professors.map(({ name }) => name).join(", ")}
                  </p>
                  <SeatCount section={section} />
                  {overlapping.has(sectionId) ? (
                    <p className="text-destructive-foreground mt-1 flex items-center gap-1">
                      <TriangleAlertIcon className="size-3.5" />
                      Overlaps another class
                    </p>
                  ) : null}
                </>
              ) : (
                <>
                  <p className="font-medium">{label}</p>
                  <p className="text-destructive-foreground">
                    Acadia no longer offers this section.
                  </p>
                </>
              )}
            </div>
            {onRemove ? (
              <Button
                aria-label={`Remove ${label}`}
                onClick={() => {
                  onRemove(entry);
                }}
                size="icon-sm"
                variant="ghost"
              >
                <XIcon />
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
};
