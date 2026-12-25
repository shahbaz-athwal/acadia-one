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
import { describeConflict } from "@/features/schedule/messages";
import type {
  AddConflict,
  ConflictResolution,
} from "@/features/schedule/rules";

export const ConflictDialog = ({
  conflicts,
  isOpen,
  onOpenChange,
  onResolve,
}: {
  conflicts: readonly AddConflict[];
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onResolve: (resolution: ConflictResolution) => void;
}) => {
  const isSwap = conflicts.some(({ kind }) => kind === "same_course");

  return (
    <AlertDialog onOpenChange={onOpenChange} open={isOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isSwap ? "Switch sections?" : "This overlaps your schedule"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {conflicts.map(describeConflict).join(" ")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>
            Cancel
          </AlertDialogClose>
          <Button
            onClick={() => {
              onResolve("keep_both");
            }}
            variant="outline"
          >
            Keep both
          </Button>
          <Button
            onClick={() => {
              onResolve("replace");
            }}
          >
            {isSwap ? "Switch" : "Replace"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
