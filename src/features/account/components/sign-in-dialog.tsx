import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toastManager } from "@/components/ui/toast";
import { accountQuery, signInFn } from "@/features/account/api/account";
import { describeSignInFailure } from "@/features/account/types";
import type { SignInReason } from "@/features/account/types";

const REASON_TEXT: Record<SignInReason, { title: string; body: string }> = {
  password_changed: {
    body: "Acadia no longer accepts the password you saved here, so it has been deleted. Enter your new one.",
    title: "Did you change your password?",
  },
  session_expired: {
    body: "Acadia signs you out after a while. Enter your password to continue.",
    title: "Sign in again",
  },
  signed_out: {
    body: "Use your Acadia account to see your degree progress and grades.",
    title: "Sign in with Acadia",
  },
};

interface SignInContextValue {
  /** `onDone` resumes whatever needed the sign-in. */
  readonly askToSignIn: (reason: SignInReason, onDone?: () => void) => void;
}

const SignInContext = createContext<SignInContextValue | null>(null);

export function useSignIn() {
  const value = useContext(SignInContext);

  if (!value) {
    throw new Error("useSignIn needs SignInProvider above it.");
  }

  return value;
}

export const SignInProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState<SignInReason>("signed_out");
  const [resume, setResume] = useState<(() => void) | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);

  const signIn = useMutation({
    mutationFn: async () =>
      await signInFn({ data: { password, remember, username } }),
    onSuccess: async (outcome) => {
      if (outcome.status !== "signed_in") {
        return;
      }

      setIsOpen(false);
      setPassword("");
      setUsername("");
      await queryClient.invalidateQueries();

      if (outcome.recordFailed) {
        toastManager.add({
          description: "Open My degree and refresh in a few minutes.",
          title: "Signed in, but your degree data didn't load",
          type: "warning",
        });
      }

      resume?.();
    },
  });

  let problem: string | null = null;

  if (signIn.isError) {
    problem = "Couldn't reach the server. Check your connection and try again.";
  } else if (signIn.data && signIn.data.status !== "signed_in") {
    problem = describeSignInFailure(signIn.data);
  }

  return (
    <SignInContext
      value={{
        askToSignIn: (nextReason, onDone) => {
          signIn.reset();
          setPassword("");
          setReason(nextReason);
          setResume(() => onDone ?? null);
          setIsOpen(true);

          if (nextReason === "signed_out") {
            // Perhaps signed out elsewhere. Then AccountGuard clears the page.
            void queryClient.invalidateQueries({
              queryKey: accountQuery().queryKey,
            });
          }
        },
      }}
    >
      {children}
      <Dialog
        onOpenChange={(open) => {
          setIsOpen(open);

          if (!open) {
            // Somebody else may be the next to open this.
            setPassword("");
            setUsername("");
          }
        }}
        open={isOpen}
      >
        <DialogContent className="sm:max-w-sm">
          <form
            className="contents"
            onSubmit={(event) => {
              event.preventDefault();
              signIn.mutate();
            }}
          >
            <DialogHeader>
              <DialogTitle>{REASON_TEXT[reason].title}</DialogTitle>
              <DialogDescription>{REASON_TEXT[reason].body}</DialogDescription>
            </DialogHeader>
            <DialogPanel className="flex flex-col gap-4">
              <Field>
                <FieldLabel htmlFor="acadia-username">
                  Acadia username
                </FieldLabel>
                <Input
                  autoCapitalize="none"
                  autoComplete="username"
                  id="acadia-username"
                  onChange={(event) => {
                    setUsername(event.target.value);
                  }}
                  required
                  value={username}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="acadia-password">Password</FieldLabel>
                <Input
                  autoComplete="current-password"
                  id="acadia-password"
                  onChange={(event) => {
                    setPassword(event.target.value);
                  }}
                  required
                  type="password"
                  value={password}
                />
              </Field>
              <div className="flex items-start gap-2">
                <Checkbox
                  checked={remember}
                  className="mt-0.5"
                  id="remember-password"
                  onCheckedChange={(checked) => {
                    setRemember(checked);
                  }}
                />
                <div className="flex flex-col gap-0.5">
                  <Label htmlFor="remember-password">Remember password</Label>
                  <p className="text-muted-foreground text-xs">
                    {remember
                      ? "Saved encrypted, and only this browser can unlock it. Signing out deletes it."
                      : "Off: your password is used once and never saved."}
                  </p>
                </div>
              </div>
              {problem === null ? null : (
                <p className="text-destructive-foreground text-sm" role="alert">
                  {problem}
                </p>
              )}
            </DialogPanel>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>
                Cancel
              </DialogClose>
              <Button disabled={signIn.isPending} type="submit">
                {signIn.isPending ? "Signing in…" : "Sign in"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </SignInContext>
  );
};
