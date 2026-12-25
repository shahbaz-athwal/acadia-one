import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";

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
import { toastManager } from "@/components/ui/toast";
import type { SectionView } from "@/features/catalog/types";
import {
  addSectionFn,
  removeSectionFn,
  schedulesQuery,
} from "@/features/schedule/api/schedules";
import {
  describeConflict,
  describeRejection,
  describeWarning,
} from "@/features/schedule/messages";
import { sectionLabel } from "@/features/schedule/rules";
import type {
  AddConflict,
  ConflictResolution,
} from "@/features/schedule/rules";

interface AddRequest {
  readonly resolution?: ConflictResolution;
  readonly scheduleId: string | null;
  readonly section: SectionView;
}

interface PendingConflict {
  readonly conflicts: AddConflict[];
  readonly request: AddRequest;
}

interface AddSectionContextValue {
  readonly add: (section: SectionView, scheduleId: string | null) => void;
  readonly pendingId: string | null;
  readonly remove: (scheduleId: string, sectionId: string) => void;
}

const AddSectionContext = createContext<AddSectionContextValue | null>(null);

export function useSectionActions() {
  const value = useContext(AddSectionContext);

  if (!value) {
    throw new Error("useSectionActions needs AddSectionProvider above it.");
  }

  return value;
}

/** Every Add button in the app goes through here, so they all fail alike. */
export const AddSectionProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<PendingConflict | null>(null);
  const [isAsking, setIsAsking] = useState(false);

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: schedulesQuery().queryKey,
    });
  };

  const removeMutation = useMutation({
    mutationFn: async (data: { scheduleId: string; sectionId: string }) => {
      await removeSectionFn({ data });
    },
    onError: () => {
      toastManager.add({
        description: "Check your connection and try again.",
        title: "Couldn't remove that section",
        type: "error",
      });
    },
    onSettled: refresh,
  });

  const addMutation = useMutation({
    mutationFn: async ({ resolution, scheduleId, section }: AddRequest) =>
      await addSectionFn({
        data: {
          resolution,
          scheduleId,
          sectionId: section.id,
          termCode: section.termCode,
        },
      }),
    onError: (_error, request) => {
      // Adding is safe to repeat: a second copy is rejected as a duplicate.
      toastManager.add({
        actionProps: {
          children: "Try again",
          onClick: () => {
            addMutation.mutate(request);
          },
        },
        description:
          "The server didn't respond. Your schedule may not be saved.",
        title: `Couldn't add ${sectionLabel(request.section)}`,
        type: "error",
      });
    },
    onSettled: refresh,
    onSuccess: ({ outcome, scheduleId }, request) => {
      const label = sectionLabel(request.section);

      if (outcome.status === "needs_confirmation") {
        setPending({
          conflicts: outcome.conflicts,
          request: { ...request, scheduleId },
        });
        setIsAsking(true);

        return;
      }

      if (outcome.status === "rejected") {
        toastManager.add({
          ...describeRejection(outcome.reason),
          type: "error",
        });

        return;
      }

      const notes = [
        ...outcome.removed.map((section) => `Replaced ${section.label}.`),
        ...outcome.warnings.map(describeWarning),
      ];

      toastManager.add({
        actionProps: {
          children: "Undo",
          onClick: () => {
            removeMutation.mutate({
              scheduleId,
              sectionId: request.section.id,
            });
          },
        },
        description: notes.join(" ") || undefined,
        title: `Added ${label}`,
        type: outcome.warnings.length > 0 ? "warning" : "success",
      });
    },
  });

  const resolve = (resolution: ConflictResolution) => {
    if (pending) {
      addMutation.mutate({ ...pending.request, resolution });
    }

    setIsAsking(false);
  };

  const isSwap =
    pending?.conflicts.some(({ kind }) => kind === "same_course") ?? false;

  return (
    <AddSectionContext
      value={{
        add: (section, scheduleId) => {
          addMutation.mutate({ scheduleId, section });
        },
        pendingId: addMutation.isPending
          ? addMutation.variables.section.id
          : null,
        remove: (scheduleId, sectionId) => {
          removeMutation.mutate({ scheduleId, sectionId });
        },
      }}
    >
      {children}
      <AlertDialog onOpenChange={setIsAsking} open={isAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {isSwap ? "Switch sections?" : "This overlaps your schedule"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.conflicts.map(describeConflict).join(" ")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>
              Cancel
            </AlertDialogClose>
            <Button
              onClick={() => {
                resolve("keep_both");
              }}
              variant="outline"
            >
              Keep both
            </Button>
            <Button
              onClick={() => {
                resolve("replace");
              }}
            >
              {isSwap ? "Switch" : "Replace"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AddSectionContext>
  );
};
