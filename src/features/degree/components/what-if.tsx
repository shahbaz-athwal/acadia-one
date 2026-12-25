import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from "@/components/ui/combobox";
import { Spinner } from "@/components/ui/spinner";
import { useSignIn } from "@/features/account/components/sign-in-dialog";
import {
  evaluateProgramFn,
  fetchProgramsFn,
} from "@/features/degree/api/degree";
import { ProgramView } from "@/features/degree/components/program-view";
import type { CourseStatus } from "@/features/degree/types";

interface Choice {
  readonly label: string;
  readonly value: string;
}

const UNREACHABLE = "Self-Service isn't responding right now.";

export const WhatIf = ({
  courseStatuses,
  offered,
  termCode,
  termName,
}: {
  courseStatuses: Partial<Record<string, CourseStatus>>;
  offered: ReadonlySet<string>;
  termCode: string;
  termName: string;
}) => {
  const { askToSignIn } = useSignIn();
  const programs = useMutation({
    mutationFn: async () => await fetchProgramsFn(),
    onSuccess: (result) => {
      if (result.status === "sign_in") {
        askToSignIn(result.reason, () => {
          programs.mutate();
        });
      }
    },
  });
  const evaluation = useMutation({
    mutationFn: async (programCode: string) =>
      await evaluateProgramFn({ data: { programCode } }),
    onSuccess: (result, programCode) => {
      if (result.status === "sign_in") {
        askToSignIn(result.reason, () => {
          evaluation.mutate(programCode);
        });
      }
    },
  });
  const hasStarted = useRef(false);
  const { mutate: loadPrograms } = programs;

  useEffect(() => {
    if (!hasStarted.current) {
      hasStarted.current = true;
      loadPrograms();
    }
  }, [loadPrograms]);

  if (programs.data?.status !== "ok") {
    return programs.isPending ? (
      <p className="text-muted-foreground flex items-center gap-2 text-sm">
        <Spinner /> Loading Acadia&apos;s programs…
      </p>
    ) : (
      <div className="flex flex-col items-start gap-3">
        <p className="text-muted-foreground text-sm">
          {programs.isError || programs.data?.status === "portal_unreachable"
            ? UNREACHABLE
            : "See how your courses would count toward another program."}
        </p>
        <Button
          onClick={() => {
            programs.mutate();
          }}
          variant="outline"
        >
          Load programs
        </Button>
      </div>
    );
  }

  const choices: Choice[] = programs.data.value.map(({ code, title }) => ({
    label: title,
    value: code,
  }));
  const result = evaluation.data;

  return (
    <div className="flex flex-col gap-6">
      <div className="max-w-md">
        <p className="text-muted-foreground mb-2 text-sm">
          See how your courses would count toward another program. This
          doesn&apos;t change your program.
        </p>
        <Combobox
          items={choices}
          onValueChange={(choice: Choice | null) => {
            if (choice) {
              evaluation.mutate(choice.value);
            }
          }}
        >
          <ComboboxInput
            aria-label="Program"
            placeholder="Search programs, minors and certificates"
          />
          <ComboboxPopup>
            <ComboboxEmpty>No program matches.</ComboboxEmpty>
            <ComboboxList>
              {(choice: Choice) => (
                <ComboboxItem key={choice.value} value={choice}>
                  {choice.label}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxPopup>
        </Combobox>
      </div>
      {evaluation.isPending ? (
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <Spinner /> Checking your courses against it…
        </p>
      ) : null}
      {evaluation.isError || result?.status === "portal_unreachable" ? (
        <p className="text-destructive-foreground text-sm" role="alert">
          {UNREACHABLE} Pick the program again to retry.
        </p>
      ) : null}
      {!evaluation.isPending && result?.status === "ok" ? (
        <ProgramView
          courseStatuses={courseStatuses}
          key={result.value.code}
          offered={offered}
          program={result.value}
          termCode={termCode}
          termName={termName}
        />
      ) : null}
    </div>
  );
};
