/* oxlint-disable promise/valid-params -- Zod's catch() takes a schema and a fallback; no promise is involved. */
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";
import { CloudOffIcon, GraduationCapIcon, RefreshCwIcon } from "lucide-react";
import { useMemo } from "react";
import { z } from "zod/mini";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { toastManager } from "@/components/ui/toast";
import { accountQuery } from "@/features/account/api/account";
import { useSignIn } from "@/features/account/components/sign-in-dialog";
import { filterOptionsQuery } from "@/features/catalog/api/catalog";
import { pageTitle } from "@/features/catalog/detail-link";
import {
  degreeQuery,
  offeredQuery,
  refreshDegreeFn,
} from "@/features/degree/api/degree";
import { ProgramView } from "@/features/degree/components/program-view";
import { TermPlanner } from "@/features/degree/components/term-planner";
import { WhatIf } from "@/features/degree/components/what-if";
import type { TermGrades } from "@/features/degree/types";
import { formatDate, formatTerm, pickCurrentTerm } from "@/lib/format";
import { cn } from "@/lib/utils";

/** A malformed value in a shared link is ignored, not an error page. */
const UNSET = undefined;
const route = getRouteApi("/_app/degree");

const VIEWS = [
  { label: "Progress", value: "progress" },
  { label: "Future terms", value: "plan" },
  { label: "Grades", value: "grades" },
  { label: "What if", value: "what-if" },
] as const;

const Grades = ({ terms }: { terms: readonly TermGrades[] }) =>
  terms.length === 0 ? (
    <p className="text-muted-foreground text-sm">No grades yet.</p>
  ) : (
    <div className="flex max-w-3xl flex-col gap-8">
      {terms.map((term) => (
        <section key={term.name}>
          <div className="flex items-baseline justify-between border-b pb-2">
            <h2 className="font-semibold">{formatTerm(term.name)}</h2>
            {term.gpa === null ? null : (
              <span className="text-muted-foreground text-sm">
                GPA {term.gpa}
              </span>
            )}
          </div>
          <ul className="divide-y text-sm">
            {term.courses.map((course) => (
              <li
                className="flex items-baseline gap-3 py-2"
                key={`${course.code}${course.title}`}
              >
                <span className="text-muted-foreground w-24 shrink-0">
                  {course.code}
                </span>
                <span className="min-w-0 flex-1">{course.title}</span>
                <span className="font-medium">
                  {course.grade ?? "Not posted"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );

const SignInPrompt = () => {
  const { askToSignIn } = useSignIn();

  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <GraduationCapIcon />
        </EmptyMedia>
        <EmptyTitle>See what&apos;s left in your degree</EmptyTitle>
        <EmptyDescription>
          Sign in with Acadia to see your requirements, your grades, and which
          of the courses you still need are running next.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          onClick={() => {
            askToSignIn("signed_out");
          }}
        >
          Sign in with Acadia
        </Button>
      </EmptyContent>
    </Empty>
  );
};

/** Signed in, but Self-Service failed while the record was being read. */
const MissingRecord = ({
  isLoading,
  onLoad,
}: {
  isLoading: boolean;
  onLoad: () => void;
}) => (
  <Empty>
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <CloudOffIcon />
      </EmptyMedia>
      <EmptyTitle>Your degree data hasn&apos;t loaded yet</EmptyTitle>
      <EmptyDescription>
        You&apos;re signed in, but Self-Service didn&apos;t send your record.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <Button disabled={isLoading} onClick={onLoad}>
        {isLoading ? "Loading…" : "Load my degree"}
      </Button>
    </EmptyContent>
  </Empty>
);

const DegreePage = () => {
  const { view } = route.useSearch();
  const queryClient = useQueryClient();
  const { askToSignIn } = useSignIn();
  const {
    data: { saved },
  } = useSuspenseQuery(degreeQuery());
  const { data: account } = useSuspenseQuery(accountQuery());
  const { data: options } = useSuspenseQuery(filterOptionsQuery());
  const term = pickCurrentTerm(options.terms);
  const termCode = term?.code ?? "";
  const termName = formatTerm(term?.name ?? "");
  const { data: offeredCourses } = useQuery(offeredQuery(termCode));
  const offered = useMemo(
    () => new Set(offeredCourses?.map(({ code }) => code)),
    [offeredCourses]
  );
  const refresh = useMutation({
    mutationFn: async () => await refreshDegreeFn(),
    onError: () => {
      toastManager.add({
        description: "Check your connection and try again.",
        title: "Couldn't refresh",
        type: "error",
      });
    },
    onSuccess: async (result) => {
      if (result.status === "sign_in") {
        askToSignIn(result.reason);
      } else if (result.status === "portal_unreachable") {
        toastManager.add({
          description: saved
            ? "What you see here is from your last refresh."
            : "Try again in a few minutes.",
          title: "Self-Service isn't responding",
          type: "error",
        });
      } else {
        // The student's name comes with the record, so the account changes too.
        await queryClient.invalidateQueries();
      }
    },
  });
  const active = view ?? "progress";
  let content = account.isSignedIn ? (
    <MissingRecord
      isLoading={refresh.isPending}
      onLoad={() => {
        refresh.mutate();
      }}
    />
  ) : (
    <SignInPrompt />
  );

  if (active === "plan") {
    content = <TermPlanner currentTerm={termCode} />;
  } else if (saved && active === "grades") {
    content = <Grades terms={saved.record.grades} />;
  } else if (saved && active === "what-if") {
    content = (
      <WhatIf
        courseStatuses={saved.record.courseStatuses}
        offered={offered}
        termCode={termCode}
        termName={termName}
      />
    );
  } else if (saved) {
    content = (
      <div className="flex max-w-3xl flex-col gap-10">
        {saved.record.programs.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Self-Service doesn&apos;t list an active program for you.
          </p>
        ) : (
          saved.record.programs.map((program) => (
            <ProgramView
              courseStatuses={saved.record.courseStatuses}
              key={program.code}
              offered={offered}
              program={program}
              termCode={termCode}
              termName={termName}
            />
          ))
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">My degree</h1>
        {saved ? (
          <div className="text-muted-foreground flex items-center gap-2 text-sm">
            From Self-Service, {formatDate(saved.fetchedAt)}
            <Button
              disabled={refresh.isPending}
              onClick={() => {
                refresh.mutate();
              }}
              size="sm"
              variant="outline"
            >
              <RefreshCwIcon
                className={cn(refresh.isPending && "animate-spin")}
              />
              Refresh
            </Button>
          </div>
        ) : null}
      </div>
      <nav
        aria-label="My degree"
        className="flex gap-5 overflow-x-auto border-b"
      >
        {VIEWS.map(({ label, value }) => (
          <Link
            aria-current={active === value ? "page" : undefined}
            className={cn(
              "text-muted-foreground hover:text-foreground -mb-px border-b-2 border-transparent pb-2 text-sm font-medium whitespace-nowrap",
              active === value && "border-brand text-foreground"
            )}
            key={value}
            search={{ view: value === "progress" ? undefined : value }}
            to="/degree"
          >
            {label}
          </Link>
        ))}
      </nav>
      {content}
    </div>
  );
};

export const Route = createFileRoute("/_app/degree")({
  component: DegreePage,
  head: ({ matches }) => ({
    meta: [{ title: pageTitle(matches, "My degree · Acadia One") }],
  }),
  loader: async ({ context: { queryClient } }) => {
    await queryClient.query({ ...degreeQuery(), staleTime: "static" });
  },
  validateSearch: z.object({
    view: z.catch(z.optional(z.enum(["plan", "grades", "what-if"])), UNSET),
  }),
});
