import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { XIcon } from "lucide-react";
import { useDeferredValue, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from "@/components/ui/combobox";
import { toastManager } from "@/components/ui/toast";
import { quickSearchQuery } from "@/features/catalog/api/catalog";
import { DetailLink } from "@/features/catalog/components/detail-link";
import { degreeQuery, setPlannedCourseFn } from "@/features/degree/api/degree";
import { followingTerms, termKeyName } from "@/features/degree/terms";
import { formatCredits } from "@/lib/format";

const TERMS_SHOWN = 6;
const MIN_QUERY = 2;

interface Choice {
  readonly label: string;
  readonly value: string;
}

const CoursePicker = ({
  label,
  onPick,
}: {
  label: string;
  onPick: (code: string) => void;
}) => {
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query.trim());
  const { data } = useQuery({
    ...quickSearchQuery(deferred),
    enabled: deferred.length >= MIN_QUERY,
  });
  const choices: Choice[] =
    deferred.length < MIN_QUERY || !data
      ? []
      : data.courses.map(({ code, title }) => ({
          label: `${code} ${title}`,
          value: code,
        }));

  return (
    <Combobox<Choice>
      filter={null}
      inputValue={query}
      items={choices}
      onInputValueChange={setQuery}
      onValueChange={(choice: Choice | null) => {
        if (choice) {
          onPick(choice.value);
          setQuery("");
        }
      }}
      value={null}
    >
      <ComboboxInput
        aria-label={label}
        placeholder="Add a course"
        showTrigger={false}
      />
      <ComboboxPopup>
        <ComboboxEmpty>
          {deferred.length < MIN_QUERY
            ? "Type a code or title."
            : "No course matches."}
        </ComboboxEmpty>
        <ComboboxList>
          {(choice: Choice) => (
            <ComboboxItem key={choice.value} value={choice}>
              {choice.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
};

export const TermPlanner = ({ currentTerm }: { currentTerm: string }) => {
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(degreeQuery());
  const setPlanned = useMutation({
    mutationFn: async (input: { courseCode: string; termKey: string | null }) =>
      await setPlannedCourseFn({ data: input }),
    onSuccess: (outcome) => {
      if (outcome !== "saved") {
        toastManager.add({
          description:
            outcome === "limit_reached"
              ? "Remove one you no longer need, then add this again."
              : "Acadia may have retired it. Pick another course.",
          title:
            outcome === "limit_reached"
              ? "Your plan is full"
              : "This course no longer exists",
          type: "error",
        });
      }
    },
    onError: () => {
      toastManager.add({
        description: "Check your connection and try again.",
        title: "Couldn't save your plan",
        type: "error",
      });
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: degreeQuery().queryKey });
    },
  });
  const upcoming = followingTerms(currentTerm, TERMS_SHOWN);
  // Earlier plans stay visible so nothing silently disappears.
  const terms = [
    ...new Set([...data.planned.map(({ termKey }) => termKey), ...upcoming]),
  ].toSorted(
    (left, right) =>
      Number(left.slice(0, 4)) - Number(right.slice(0, 4)) ||
      ["WI", "SU", "FA"].indexOf(left.slice(4)) -
        ["WI", "SU", "FA"].indexOf(right.slice(4))
  );

  return (
    <section>
      <p className="text-muted-foreground max-w-prose text-sm">
        Sketch the terms Acadia hasn&apos;t published yet. This stays in Acadia
        One and doesn&apos;t change your Self-Service plan.
      </p>
      <div className="mt-5 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
        {terms.map((termKey) => {
          const courses = data.planned.filter(
            (course) => course.termKey === termKey
          );
          const credits = courses.reduce(
            (sum, course) => sum + course.credits,
            0
          );

          return (
            <div className="border-t pt-3" key={termKey}>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-medium">{termKeyName(termKey)}</h2>
                {credits > 0 ? (
                  <span className="text-muted-foreground text-sm">
                    {formatCredits(credits)}
                  </span>
                ) : null}
              </div>
              <ul className="my-2">
                {courses.map(({ code, title }) => (
                  <li className="flex items-center gap-2 text-sm" key={code}>
                    <DetailLink
                      className="min-w-0 flex-1 truncate hover:underline"
                      target={{ code, kind: "course" }}
                    >
                      <span className="font-medium">{code}</span>{" "}
                      <span className="text-muted-foreground">{title}</span>
                    </DetailLink>
                    <Button
                      aria-label={`Remove ${code} from ${termKeyName(termKey)}`}
                      onClick={() => {
                        setPlanned.mutate({ courseCode: code, termKey: null });
                      }}
                      size="icon-sm"
                      variant="ghost"
                    >
                      <XIcon />
                    </Button>
                  </li>
                ))}
              </ul>
              <CoursePicker
                label={`Add a course to ${termKeyName(termKey)}`}
                onPick={(courseCode) => {
                  setPlanned.mutate({ courseCode, termKey });
                }}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
};
