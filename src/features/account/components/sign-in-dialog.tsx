import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";

import { toastManager } from "@/components/ui/toast";
import { accountQuery, signInFn } from "@/features/account/api/account";
import { describeSignInFailure } from "@/features/account/types";
import type { SignInReason } from "@/features/account/types";
import { lazyPart, LazySlot, usePreload } from "@/lib/lazy-part";

const { Part: SignInForm, preload } = lazyPart(async () => {
  const { SignInForm: component } = await import("./sign-in-form");

  return component;
});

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
  const [isUsed, setIsUsed] = useState(false);
  const [reason, setReason] = useState<SignInReason>("signed_out");
  const [resume, setResume] = useState<(() => void) | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);

  usePreload(preload);

  const signIn = useMutation({
    mutationFn: async () =>
      await signInFn({ data: { password, remember, username } }),
    onSuccess: async (outcome) => {
      if (outcome.status !== "signed_in") {
        return;
      }

      setIsOpen(false);
      setPassword("");
      setRemember(false);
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
          setRemember(false);
          setReason(nextReason);
          setResume(() => onDone ?? null);
          setIsUsed(true);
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
      {isUsed ? (
        <LazySlot
          onError={() => {
            setIsOpen(false);
            setIsUsed(false);
            toastManager.add({
              description: "Check your connection and try again.",
              title: "Sign-in didn't open",
              type: "error",
            });
          }}
        >
          <SignInForm
            isOpen={isOpen}
            isPending={signIn.isPending}
            onOpenChange={(open) => {
              setIsOpen(open);

              if (!open) {
                // Somebody else may be the next to open this.
                setPassword("");
                setRemember(false);
                setUsername("");
              }
            }}
            onPasswordChange={setPassword}
            onRememberChange={setRemember}
            onSubmit={() => {
              signIn.mutate();
            }}
            onUsernameChange={setUsername}
            password={password}
            problem={problem}
            reason={reason}
            remember={remember}
            username={username}
          />
        </LazySlot>
      ) : null}
    </SignInContext>
  );
};
