import { CopyIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useScheduleActions } from "@/features/schedule/components/use-schedule-actions";
import { copyText } from "@/lib/copy";
import type { ScheduleView } from "@/server/schedule/service";

export const ShareDialog = ({
  isOpen,
  onOpenChange,
  schedule,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  schedule: ScheduleView;
}) => {
  const { share } = useScheduleActions();
  const url =
    schedule.shareToken === null
      ? null
      : `${globalThis.location?.origin ?? ""}/s/${schedule.shareToken}`;

  return (
    <Dialog onOpenChange={onOpenChange} open={isOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Share “{schedule.name}”</DialogTitle>
          <DialogDescription>
            Anyone with the link can see these classes, and later changes to
            them. Your name isn&apos;t shown.
          </DialogDescription>
        </DialogHeader>
        {url === null ? null : (
          <DialogPanel>
            <div className="flex gap-2">
              <Input
                aria-label="Link to this schedule"
                onFocus={(event) => {
                  event.target.select();
                }}
                readOnly
                value={url}
              />
              <Button
                onClick={() => {
                  void copyText(url, "Link copied");
                }}
              >
                <CopyIcon />
                Copy
              </Button>
            </div>
          </DialogPanel>
        )}
        <DialogFooter>
          {url === null ? (
            <Button
              disabled={share.isPending}
              onClick={() => {
                share.mutate({ isShared: true, scheduleId: schedule.id });
              }}
            >
              Create link
            </Button>
          ) : (
            <Button
              disabled={share.isPending}
              onClick={() => {
                share.mutate({ isShared: false, scheduleId: schedule.id });
              }}
              variant="outline"
            >
              Turn off link
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
