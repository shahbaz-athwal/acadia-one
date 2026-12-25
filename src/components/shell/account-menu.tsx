import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { KeyRoundIcon, LogOutIcon, Trash2Icon, UserIcon } from "lucide-react";
import { useState } from "react";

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
import { toastManager } from "@/components/ui/toast";
import {
  accountQuery,
  deleteMyDataFn,
  forgetPasswordFn,
  signOutFn,
} from "@/features/account/api/account";
import { useSignIn } from "@/features/account/components/sign-in-dialog";

const ACTIONS = {
  delete: { done: "Your data was deleted", run: deleteMyDataFn },
  forget: { done: "Saved password deleted", run: forgetPasswordFn },
  signOut: { done: "Signed out", run: signOutFn },
} as const;

export const AccountMenu = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { askToSignIn } = useSignIn();
  const [isDeleting, setIsDeleting] = useState(false);
  const { data } = useQuery(accountQuery());
  const action = useMutation({
    mutationFn: async (kind: keyof typeof ACTIONS) => {
      await ACTIONS[kind].run();
    },
    onError: () => {
      toastManager.add({
        description: "Check your connection and try again.",
        title: "That didn't work",
        type: "error",
      });
    },
    onSuccess: async (_result, kind) => {
      setIsDeleting(false);
      toastManager.add({ title: ACTIONS[kind].done, type: "success" });

      if (kind !== "forget") {
        await navigate({ to: "/courses" });
      }

      await queryClient.invalidateQueries();
    },
  });

  if (data?.isSignedIn !== true) {
    return (
      <Button
        onClick={() => {
          askToSignIn("signed_out");
        }}
        variant="outline"
      >
        Sign in
      </Button>
    );
  }

  return (
    <>
      <Menu>
        <MenuTrigger render={<Button variant="outline" />}>
          <UserIcon />
          <span className="max-w-28 truncate max-sm:hidden">
            {data.displayName ?? "Account"}
          </span>
        </MenuTrigger>
        <MenuPopup align="end">
          {data.isPasswordRemembered ? (
            <MenuItem
              onClick={() => {
                action.mutate("forget");
              }}
            >
              <KeyRoundIcon />
              Forget saved password
            </MenuItem>
          ) : null}
          <MenuItem
            onClick={() => {
              action.mutate("signOut");
            }}
          >
            <LogOutIcon />
            Sign out
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            onClick={() => {
              setIsDeleting(true);
            }}
            variant="destructive"
          >
            <Trash2Icon />
            Delete my data
          </MenuItem>
        </MenuPopup>
      </Menu>
      <AlertDialog onOpenChange={setIsDeleting} open={isDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your Acadia One data?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes your schedules, seat alerts, degree data and saved
              password from Acadia One. Nothing changes in Self-Service.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>
              Cancel
            </AlertDialogClose>
            <Button
              disabled={action.isPending}
              onClick={() => {
                action.mutate("delete");
              }}
              variant="destructive"
            >
              Delete my data
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
