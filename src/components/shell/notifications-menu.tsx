import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  accountQuery,
  markNotificationsReadFn,
} from "@/features/account/api/account";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export const NotificationsMenu = () => {
  const queryClient = useQueryClient();
  const { data } = useQuery(accountQuery());
  const items = data?.notifications ?? [];
  const unread = items.filter(({ readAt }) => readAt === null).length;
  const markRead = useMutation({
    mutationFn: async () => {
      await markNotificationsReadFn();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: accountQuery().queryKey,
      });
    },
  });

  return (
    <Popover
      onOpenChange={(open) => {
        // On close, so new alerts stay highlighted while they are being read.
        if (!open && unread > 0) {
          markRead.mutate();
        }
      }}
    >
      <PopoverTrigger
        render={
          <Button
            aria-label={
              unread > 0 ? `${unread} new seat alerts` : "Seat alerts"
            }
            className="relative"
            size="icon"
            variant="ghost"
          />
        }
      >
        <BellIcon />
        {unread > 0 ? (
          <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-brand" />
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <PopoverTitle className="text-base">Seat alerts</PopoverTitle>
        {items.length === 0 ? (
          <p className="mt-2 text-muted-foreground text-sm">
            {data?.areSeatChecksOn === true
              ? "Tap the bell next to a full section and we'll tell you here when a seat opens."
              : "Seat alerts are off right now."}
          </p>
        ) : (
          <ul className="-mx-2 mt-2 flex max-h-80 flex-col overflow-y-auto">
            {items.map((item) => (
              <li key={item.id}>
                {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- the text is inside. */}
                <a
                  className="flex gap-2 rounded-md p-2 text-sm hover:bg-accent"
                  href={item.href}
                >
                  <span
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      item.readAt === null ? "bg-brand" : "bg-transparent"
                    )}
                  />
                  <span>
                    <span className="block font-medium">{item.title}</span>
                    <span className="block text-muted-foreground">
                      {item.body}
                    </span>
                    <span className="block text-muted-foreground text-xs">
                      {formatDate(item.createdAt)}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
};
