import { useEffect, useState } from "react";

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

const KEYBOARD_MIN_INSET_PX = 60;

/**
 * Measures software-keyboard overlap on mobile browsers where `visualViewport`
 * shrinks independently of `fixed inset-0` (e.g. iOS Safari), so the bottom-
 * anchored sign-in sheet stays visible above the keyboard.
 */
function useKeyboardInset(isOpen: boolean): number {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    const viewport = isOpen ? window.visualViewport : null;

    if (viewport === null) {
      return () => {
        // Nothing attached while closed or without visualViewport.
      };
    }

    const update = () => {
      if (viewport.scale !== 1) {
        setInset(0);

        return;
      }

      const overlap = Math.max(
        0,
        Math.round(window.innerHeight - viewport.height - viewport.offsetTop)
      );

      setInset(overlap > KEYBOARD_MIN_INSET_PX ? overlap : 0);
    };

    const frameId = window.requestAnimationFrame(update);

    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    window.addEventListener("resize", update);

    return () => {
      window.cancelAnimationFrame(frameId);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [isOpen]);

  return isOpen ? inset : 0;
}

/** What the dialog looks like. `SignInProvider` holds everything typed in it. */
export const SignInForm = ({
  isOpen,
  isPending,
  onOpenChange,
  onPasswordChange,
  onRememberChange,
  onSubmit,
  onUsernameChange,
  password,
  problem,
  reason,
  remember,
  username,
}: {
  isOpen: boolean;
  isPending: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onPasswordChange: (password: string) => void;
  onRememberChange: (remember: boolean) => void;
  onSubmit: () => void;
  onUsernameChange: (username: string) => void;
  password: string;
  problem: string | null;
  reason: SignInReason;
  remember: boolean;
  username: string;
}) => {
  const keyboardInset = useKeyboardInset(isOpen);

  return (
    <Dialog onOpenChange={onOpenChange} open={isOpen}>
      <DialogContent
        className="sm:max-w-sm"
        style={
          keyboardInset > 0
            ? {
                marginBottom: `${keyboardInset}px`,
                maxHeight: `calc(100dvh - ${keyboardInset}px - 1rem)`,
              }
            : undefined
        }
      >
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{REASON_TEXT[reason].title}</DialogTitle>
            <DialogDescription>{REASON_TEXT[reason].body}</DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="acadia-username">Acadia username</FieldLabel>
              <Input
                autoCapitalize="none"
                autoComplete="username"
                id="acadia-username"
                onChange={(event) => {
                  onUsernameChange(event.target.value);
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
                  onPasswordChange(event.target.value);
                }}
                required
                type="password"
                value={password}
              />
            </Field>
            <div className="flex items-start gap-2">
              <Checkbox
                aria-describedby="remember-password-description"
                checked={remember}
                className="mt-0.5"
                id="remember-password"
                onCheckedChange={(checked) => {
                  onRememberChange(checked);
                }}
              />
              <div className="flex min-w-0 flex-col gap-0.5">
                <Label htmlFor="remember-password">Remember password</Label>
                <p
                  className="text-muted-foreground text-xs leading-relaxed"
                  id="remember-password-description"
                >
                  Leave off to sign out when you close the browser; tick to stay
                  signed in and save your password encrypted.
                </p>
              </div>
            </div>
            {problem === null ? null : (
              <p className="text-destructive-foreground text-sm" role="alert">
                {problem}
              </p>
            )}
          </DialogPanel>
          <DialogFooter className="max-sm:pb-[max(--spacing(4),env(safe-area-inset-bottom))]">
            <DialogClose render={<Button variant="outline" />}>
              Cancel
            </DialogClose>
            <Button disabled={isPending} type="submit">
              {isPending ? "Signing in…" : "Sign in"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
