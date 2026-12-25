import { useMutation } from "@tanstack/react-query";
import {
  CheckIcon,
  CircleAlertIcon,
  CopyIcon,
  ExternalLinkIcon,
  MinusIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSignIn } from "@/features/account/components/sign-in-dialog";
import { sendToPlanFn } from "@/features/schedule/api/schedules";
import type { SendToPlanOutcome } from "@/features/schedule/api/schedules";
import { describePlanSyncFailure } from "@/features/schedule/plan-sync";
import type { PlanSectionResult } from "@/features/schedule/plan-sync";
import { copyText } from "@/lib/copy";
import type { ScheduleView } from "@/server/schedule/service";

const SendResult = ({ result }: { result: PlanSectionResult }) => {
  let icon = <CheckIcon className="text-success" />;
  let text = "Added to your plan.";

  if (result.status === "already_there") {
    text = result.isRegistered
      ? "You're already registered."
      : "Already in your plan.";
  } else if (result.status === "added" && result.warnings.length > 0) {
    icon = <CircleAlertIcon className="text-warning" />;
    text = `Added to your plan. ${result.warnings.join(" ")}`;
  } else if (result.status === "failed") {
    icon = <CircleAlertIcon className="text-destructive" />;
    text = describePlanSyncFailure(result.failure);
  } else if (result.status === "not_attempted") {
    icon = <MinusIcon className="text-muted-foreground" />;
    text = "Not sent, because an earlier one failed.";
  }

  return (
    <li className="flex gap-2 text-sm [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0">
      {icon}
      <span>
        <span className="font-medium">{result.label}</span>{" "}
        <span className="text-muted-foreground">{text}</span>
      </span>
    </li>
  );
};

function describeProblem(
  outcome: SendToPlanOutcome | undefined
): string | null {
  switch (outcome?.status) {
    case "portal_unreachable": {
      return "Self-Service isn't responding right now. Nothing was sent.";
    }
    case "already_sending": {
      return "Your plan is already being sent from another tab or device. Wait for it to finish, then send again to see the result.";
    }
    case "disabled": {
      return "Sending to Self-Service is turned off on this server.";
    }
    case "schedule_not_found": {
      return "This schedule no longer exists. Reload the page.";
    }
    case "sent":
    case "sign_in":
    case undefined: {
      return null;
    }
    default: {
      return outcome satisfies never;
    }
  }
}

export const RegisterDialog = ({
  canSendToPlan,
  isOpen,
  onOpenChange,
  schedule,
  selfServiceUrl,
}: {
  canSendToPlan: boolean;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  schedule: ScheduleView;
  selfServiceUrl: string;
}) => {
  const { askToSignIn } = useSignIn();
  const send = useMutation({
    mutationFn: async () =>
      await sendToPlanFn({ data: { scheduleId: schedule.id } }),
    onSuccess: (outcome) => {
      if (outcome.status === "sign_in") {
        askToSignIn(outcome.reason, () => {
          send.mutate();
        });
      }
    },
  });
  const labels = schedule.entries.map(({ label }) => label);
  const problem = send.isError
    ? "The connection dropped. Check your plan in Self-Service before sending again."
    : describeProblem(send.data);
  const results = send.data?.status === "sent" ? send.data.results : null;
  // Safe to repeat: whatever is already in the plan is not sent again.
  const canRetry =
    results?.some(
      ({ status }) => status === "failed" || status === "not_attempted"
    ) ?? false;

  const sendLabel = canRetry ? "Try again" : "Send to my plan";

  return (
    <Dialog
      onOpenChange={(open) => {
        onOpenChange(open);

        if (!open) {
          send.reset();
        }
      }}
      open={isOpen}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Register in Self-Service</DialogTitle>
          <DialogDescription>
            Acadia One never registers you.{" "}
            {canSendToPlan
              ? "Send these to your Self-Service plan, then press Register there."
              : "Search for each section in Self-Service and register there."}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {results ? (
            <ul className="flex flex-col gap-2.5">
              {results.map((result) => (
                <SendResult key={result.sectionId} result={result} />
              ))}
            </ul>
          ) : (
            <ul className="flex flex-col gap-1.5 text-sm">
              {schedule.entries.map((entry) => (
                <li key={entry.sectionId}>
                  <span className="font-medium">{entry.label}</span>{" "}
                  <span className="text-muted-foreground">
                    {entry.section?.courseTitle ?? "No longer offered"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {problem === null ? null : (
            <p
              className="mt-4 text-destructive-foreground text-sm"
              role="alert"
            >
              {problem}
            </p>
          )}
        </DialogPanel>
        <DialogFooter>
          <Button
            onClick={() => {
              void copyText(labels.join("\n"), "Codes copied");
            }}
            variant="outline"
          >
            <CopyIcon />
            Copy codes
          </Button>
          {canSendToPlan && !results ? null : (
            <Button
              render={
                <a
                  aria-label="Open Self-Service"
                  href={selfServiceUrl}
                  rel="noreferrer"
                  target="_blank"
                />
              }
              variant={canRetry ? "outline" : "default"}
            >
              Open Self-Service
              <ExternalLinkIcon />
            </Button>
          )}
          {canSendToPlan && (!results || canRetry) ? (
            <Button
              disabled={send.isPending}
              onClick={() => {
                send.mutate();
              }}
            >
              {send.isPending ? "Sending…" : sendLabel}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
