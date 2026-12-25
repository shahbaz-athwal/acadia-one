/* oxlint-disable promise/valid-params -- Zod's catch() takes a schema and a fallback; no promise is involved. */
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  getRouteApi,
  Link,
  useNavigate,
} from "@tanstack/react-router";
import {
  CalendarPlusIcon,
  CopyPlusIcon,
  EllipsisIcon,
  PencilIcon,
  PlusIcon,
  Share2Icon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { z } from "zod/mini";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { filterOptionsQuery } from "@/features/catalog/api/catalog";
import { pageTitle } from "@/features/catalog/detail-link";
import { schedulesQuery } from "@/features/schedule/api/schedules";
import { buildCalendar } from "@/features/schedule/calendar-file";
import { useSectionActions } from "@/features/schedule/components/add-section-provider";
import { EntryList } from "@/features/schedule/components/entry-list";
import { NameDialog } from "@/features/schedule/components/name-dialog";
import type { NameRequest } from "@/features/schedule/components/name-dialog";
import { RegisterDialog } from "@/features/schedule/components/register-dialog";
import { ShareDialog } from "@/features/schedule/components/share-dialog";
import {
  setActiveSchedule,
  useActiveSchedule,
} from "@/features/schedule/components/use-active-schedule";
import { useScheduleActions } from "@/features/schedule/components/use-schedule-actions";
import { WeekGrid } from "@/features/schedule/components/week-grid";
import { formatCredits, formatTerm, pickCurrentTerm } from "@/lib/format";
import { cn } from "@/lib/utils";

/** A malformed value in a shared link is ignored, not an error page. */
const UNSET = undefined;
const route = getRouteApi("/_app/schedule");

function downloadCalendar(name: string, content: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/calendar" })
  );
  const link = document.createElement("a");

  link.href = url;
  link.download = `${name}.ics`;
  link.click();
  URL.revokeObjectURL(url);
}

const SchedulePage = () => {
  const search = route.useSearch();
  const navigate = useNavigate({ from: "/schedule" });
  const { data: options } = useSuspenseQuery(filterOptionsQuery());
  const { data } = useSuspenseQuery(schedulesQuery());
  const term =
    options.terms.find(({ code }) => code === search.term) ??
    pickCurrentTerm(options.terms) ??
    options.terms.at(0);
  const { active, forTerm } = useActiveSchedule(term?.code ?? null);
  const { remove: removeSection } = useSectionActions();
  const { create, remove, rename } = useScheduleActions();
  const [nameRequest, setNameRequest] = useState<NameRequest | null>(null);
  const [openDialog, setOpenDialog] = useState<
    "delete" | "register" | "share" | null
  >(null);

  if (!term) {
    return (
      <p className="text-muted-foreground">No terms have been loaded yet.</p>
    );
  }

  const entries = active?.entries ?? [];
  const sections = entries.flatMap(({ section }) => (section ? [section] : []));
  const credits = sections.reduce((sum, section) => sum + section.credits, 0);
  const termItems = options.terms.map(({ code, name }) => ({
    label: formatTerm(name),
    value: code,
  }));
  const closeDialog = (open: boolean) => {
    if (!open) {
      setOpenDialog(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="sr-only">Schedule</h1>
        <Select
          items={termItems}
          onValueChange={(value) => {
            void navigate({ search: { term: value ?? undefined } });
          }}
          value={term.code}
        >
          <SelectTrigger aria-label="Term" className="w-auto min-w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {termItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <fieldset className="flex min-w-0 flex-wrap items-center gap-1">
          <legend className="sr-only">Schedules in this term</legend>
          {forTerm.map((schedule) => (
            <Button
              aria-pressed={schedule.id === active?.id}
              className={cn(schedule.id === active?.id && "bg-accent")}
              key={schedule.id}
              onClick={() => {
                setActiveSchedule(term.code, schedule.id);
              }}
              variant="ghost"
            >
              <span className="max-w-40 truncate">{schedule.name}</span>
            </Button>
          ))}
          <Button
            aria-label="New schedule"
            onClick={() => {
              setNameRequest({
                initial:
                  forTerm.length === 0
                    ? "My schedule"
                    : `Schedule ${forTerm.length + 1}`,
                onSave: (name) => {
                  create.mutate({ name, termCode: term.code });
                },
                submitLabel: "Create",
                title: "New schedule",
              });
            }}
            size="icon"
            variant="ghost"
          >
            <PlusIcon />
          </Button>
        </fieldset>
        {active ? (
          <div className="ml-auto flex items-center gap-2">
            <Button
              onClick={() => {
                setOpenDialog("share");
              }}
              variant="outline"
            >
              <Share2Icon />
              Share
            </Button>
            <Button
              disabled={entries.length === 0}
              onClick={() => {
                setOpenDialog("register");
              }}
            >
              Register
            </Button>
            <Menu>
              <MenuTrigger
                render={
                  <Button
                    aria-label="More actions"
                    size="icon"
                    variant="ghost"
                  />
                }
              >
                <EllipsisIcon />
              </MenuTrigger>
              <MenuPopup align="end">
                <MenuItem
                  disabled={sections.length === 0}
                  onClick={() => {
                    downloadCalendar(
                      active.name,
                      buildCalendar(sections, term)
                    );
                  }}
                >
                  <CalendarPlusIcon />
                  Download for my calendar
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    setNameRequest({
                      initial: active.name,
                      onSave: (name) => {
                        rename.mutate({ name, scheduleId: active.id });
                      },
                      submitLabel: "Rename",
                      title: "Rename schedule",
                    });
                  }}
                >
                  <PencilIcon />
                  Rename
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    create.mutate({
                      copyFrom: active.id,
                      name: `${active.name} copy`.slice(0, 60),
                      termCode: term.code,
                    });
                  }}
                >
                  <CopyPlusIcon />
                  Duplicate
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  onClick={() => {
                    setOpenDialog("delete");
                  }}
                  variant="destructive"
                >
                  <Trash2Icon />
                  Delete
                </MenuItem>
              </MenuPopup>
            </Menu>
          </div>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_19rem]">
        <WeekGrid entries={entries} />
        <aside>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">Classes</h2>
            <span className="text-muted-foreground text-sm">
              {formatCredits(credits)}
            </span>
          </div>
          {entries.length === 0 ? (
            <p className="text-muted-foreground mt-2 text-sm">
              Nothing here yet. Classes you add from Courses show up on this
              week.
            </p>
          ) : (
            <EntryList
              entries={entries}
              onRemove={(entry) => {
                if (active) {
                  removeSection(active.id, entry.sectionId);
                }
              }}
            />
          )}
          <Button
            className="mt-3 w-full"
            render={<Link search={{ term: term.code }} to="/courses" />}
            variant="outline"
          >
            <PlusIcon />
            Find classes
          </Button>
        </aside>
      </div>

      <NameDialog
        onClose={() => {
          setNameRequest(null);
        }}
        request={nameRequest}
      />
      {active ? (
        <>
          <RegisterDialog
            canSendToPlan={data.canSendToPlan}
            isOpen={openDialog === "register"}
            onOpenChange={closeDialog}
            schedule={active}
            selfServiceUrl={data.selfServiceUrl}
          />
          <ShareDialog
            isOpen={openDialog === "share"}
            onOpenChange={closeDialog}
            schedule={active}
          />
          <AlertDialog
            onOpenChange={closeDialog}
            open={openDialog === "delete"}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete “{active.name}”?</AlertDialogTitle>
                <AlertDialogDescription>
                  {active.shareToken === null
                    ? ""
                    : "Its shared link stops working too. "}
                  Nothing changes in Self-Service.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogClose render={<Button variant="outline" />}>
                  Cancel
                </AlertDialogClose>
                <Button
                  disabled={remove.isPending}
                  onClick={() => {
                    remove.mutate(
                      { scheduleId: active.id },
                      {
                        onSuccess: () => {
                          setOpenDialog(null);
                        },
                      }
                    );
                  }}
                  variant="destructive"
                >
                  Delete
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : null}
    </div>
  );
};

export const Route = createFileRoute("/_app/schedule")({
  component: SchedulePage,
  head: ({ matches }) => ({
    meta: [{ title: pageTitle(matches, "Schedule · Acadia One") }],
  }),
  validateSearch: z.object({
    term: z.catch(z.optional(z.string().check(z.maxLength(20))), UNSET),
  }),
});
