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
}) => (
  <Dialog onOpenChange={onOpenChange} open={isOpen}>
    <DialogContent className="sm:max-w-sm">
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
              checked={remember}
              className="mt-0.5"
              id="remember-password"
              onCheckedChange={(checked) => {
                onRememberChange(checked);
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
          <Button disabled={isPending} type="submit">
            {isPending ? "Signing in…" : "Sign in"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
);
