import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellIcon } from "lucide-react";
import { useState } from "react";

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
import { DetailLink } from "@/features/catalog/components/detail-link";
import { parseLegacyDetailHref } from "@/features/catalog/detail-link";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export const NotificationsMenu = () => {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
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

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);

    // On close, so new alerts stay highlighted while they are being read.
    if (!open && unread > 0) {
      markRead.mutate();
    }
  };

  return (
    <Popover onOpenChange={handleOpenChange} open={isOpen}>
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
          <span className="bg-brand absolute top-1.5 right-1.5 size-2 rounded-full" />
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <PopoverTitle className="text-base">Seat alerts</PopoverTitle>
        {items.length === 0 ? (
          <p className="text-muted-foreground mt-2 text-sm">
            {data?.areSeatChecksOn === true
              ? "Tap the bell next to a full section and we'll tell you here when a seat opens."
              : "Seat alerts are off right now."}
          </p>
        ) : (
          <ul className="-mx-2 mt-2 flex max-h-80 flex-col overflow-y-auto">
            {items.map((item) => {
              const target = parseLegacyDetailHref(item.href);
              const content = (
                <>
                  <span
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      item.readAt === null ? "bg-brand" : "bg-transparent"
                    )}
                  />
                  <span>
                    <span className="block font-medium">{item.title}</span>
                    <span className="text-muted-foreground block">
                      {item.body}
                    </span>
                    <span className="text-muted-foreground block text-xs">
                      {formatDate(item.createdAt)}
                    </span>
                  </span>
                </>
              );

              return (
                <li key={item.id}>
                  {target === null ? (
                    // oxlint-disable-next-line jsx-a11y/control-has-associated-label -- the text is inside.
                    <a
                      className="hover:bg-accent flex gap-2 rounded-md p-2 text-sm"
                      href={item.href}
                    >
                      {content}
                    </a>
                  ) : (
                    <DetailLink
                      className="hover:bg-accent flex gap-2 rounded-md p-2 text-sm"
                      onClick={() => {
                        handleOpenChange(false);
                      }}
                      target={target}
                    >
                      {content}
                    </DetailLink>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
};
