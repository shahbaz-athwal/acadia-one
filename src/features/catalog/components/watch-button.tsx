import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellIcon, BellRingIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toastManager } from "@/components/ui/toast";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  accountQuery,
  toggleSeatWatchFn,
} from "@/features/account/api/account";
import type { SectionView } from "@/features/catalog/types";
import { sectionLabel } from "@/features/schedule/rules";

export const WatchButton = ({ section }: { section: SectionView }) => {
  const queryClient = useQueryClient();
  const { data } = useQuery(accountQuery());
  const isWatching = data?.watchedSectionIds.includes(section.id) ?? false;
  const label = sectionLabel(section);
  const toggle = useMutation({
    mutationFn: async () =>
      await toggleSeatWatchFn({ data: { sectionId: section.id } }),
    onError: () => {
      toastManager.add({
        description: "Check your connection and try again.",
        title: "Couldn't change that alert",
        type: "error",
      });
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({
        queryKey: accountQuery().queryKey,
      });

      if (result === "limit_reached") {
        toastManager.add({
          description: "Turn one off to add another.",
          title: "You're already watching 20 sections",
          type: "error",
        });
      } else if (result === "has_seats") {
        toastManager.add({
          description: "Reload the page to see how many are left.",
          title: `${label} has space now`,
          type: "success",
        });
      } else if (result === "alerts_off") {
        toastManager.add({
          description: "Check back here or in Self-Service instead.",
          title: "Seat alerts are off right now",
          type: "error",
        });
      } else if (result === "section_not_found") {
        toastManager.add({
          title: "This section is no longer offered",
          type: "error",
        });
      } else if (result === "watching") {
        toastManager.add({
          description: "The bell at the top lights up when a seat opens.",
          title: `Watching ${label}`,
          type: "success",
        });
      }
    },
  });

  // Without seat checks no alert can arrive, so none can be started.
  if (!isWatching && data?.areSeatChecksOn !== true) {
    return null;
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={
              isWatching ? `Stop watching ${label}` : `Watch ${label} for seats`
            }
            aria-pressed={isWatching}
            className="in-data-[slot=detail-drawer-mobile]:size-11"
            disabled={toggle.isPending}
            onClick={() => {
              toggle.mutate();
            }}
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        {isWatching ? <BellRingIcon className="text-brand" /> : <BellIcon />}
      </TooltipTrigger>
      <TooltipContent>
        {isWatching ? "Stop watching" : "Tell me when a seat opens"}
      </TooltipContent>
    </Tooltip>
  );
};
