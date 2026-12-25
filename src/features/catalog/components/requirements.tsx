import { CheckIcon } from "lucide-react";

import { DetailLink } from "@/features/catalog/components/detail-link";
import type {
  CalendarNote,
  CourseRequisite,
  TextPart,
} from "@/features/catalog/types";

/** In the order a student has to think of them. */
const KINDS = [
  "before",
  "either",
  "together",
  "recommended",
  "exclusive",
] as const;
const LABEL: Record<CalendarNote["kind"] | CourseRequisite["timing"], string> =
  {
    before: "Before this course",
    either: "Before or at the same time",
    exclusive: "Counts only once",
    recommended: "Recommended first",
    together: "At the same time",
  };

const LinkedText = ({
  completed,
  courseCode,
  parts,
}: {
  completed: ReadonlySet<string>;
  courseCode: string;
  parts: readonly TextPart[];
}) =>
  parts.map(({ code, text }, index) =>
    code === null || code === courseCode ? (
      text
    ) : (
      // The same code can appear twice in one sentence.
      // oxlint-disable-next-line react/no-array-index-key
      <span className="whitespace-nowrap" key={`${code}${index}`}>
        <DetailLink
          className="font-medium underline underline-offset-2"
          target={{ code, kind: "course" }}
        >
          {text}
        </DetailLink>
        {completed.has(code) ? (
          <>
            <CheckIcon
              aria-hidden
              className="text-success-foreground ml-0.5 inline size-3.5"
            />
            <span className="sr-only"> (completed)</span>
          </>
        ) : null}
      </span>
    )
  );

/**
 * Acadia writes requirements down twice: as a rule in Self-Service and as a
 * sentence in the calendar. They do not always agree, and either can be
 * missing, so both are shown and the rule comes first.
 */
export const Requirements = ({
  completed,
  courseCode,
  notes,
  requisites,
}: {
  /** Codes the signed-in student has finished. */
  completed: ReadonlySet<string>;
  courseCode: string;
  notes: readonly CalendarNote[];
  requisites: readonly CourseRequisite[];
}) => {
  const rows = KINDS.map((kind) => {
    const rules = requisites.filter(({ timing }) => timing === kind);
    const said = notes.filter((note) => note.kind === kind);

    return {
      label: LABEL[kind],
      notes: rules.length > 0 ? said : [],
      rules: rules.length > 0 ? rules : said,
    };
  }).filter(({ rules }) => rules.length > 0);
  const hasCompleted = [...requisites, ...notes].some(({ parts }) =>
    parts.some(
      ({ code }) => code !== null && code !== courseCode && completed.has(code)
    )
  );

  return (
    <section className="@container">
      <h2 className="text-lg font-semibold">Requirements</h2>
      {rows.length === 0 ? (
        <p className="text-muted-foreground mt-2 text-sm">None listed.</p>
      ) : (
        <dl className="mt-2 flex flex-col gap-3 text-sm">
          {rows.map((row) => (
            <div
              className="grid gap-x-4 gap-y-0.5 @lg:grid-cols-[11rem_1fr] @2xl:grid-cols-[12rem_1fr]"
              key={row.label}
            >
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="flex max-w-prose flex-col gap-1">
                {row.rules.map(({ parts }) => (
                  <p key={parts.map(({ text }) => text).join("")}>
                    <LinkedText
                      completed={completed}
                      courseCode={courseCode}
                      parts={parts}
                    />
                  </p>
                ))}
                {row.notes.map(({ parts }) => (
                  <p
                    className="text-muted-foreground"
                    key={parts.map(({ text }) => text).join("")}
                  >
                    In the calendar:{" "}
                    <LinkedText
                      completed={completed}
                      courseCode={courseCode}
                      parts={parts}
                    />
                  </p>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {hasCompleted ? (
        <p className="text-muted-foreground mt-3 flex items-center gap-1 text-xs">
          <CheckIcon aria-hidden className="text-success-foreground size-3.5" />
          Courses you&apos;ve completed
        </p>
      ) : null}
    </section>
  );
};
