import { useNavigate } from "@tanstack/react-router";
import { SearchIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import type { CourseSearch } from "@/features/catalog/search-params";

const TYPING_DELAY_MS = 200;

/** Typing stays local and reaches the URL once it pauses. */
export const CourseSearchBox = ({ search }: { search: CourseSearch }) => {
  const value = search.q ?? "";
  const navigate = useNavigate({ from: "/courses/" });
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(value);
  const [pending, setPending] = useState<readonly string[]>([]);
  const [lastValue, setLastValue] = useState(value);

  // The query can also change from outside, such as Back or "Start over". Our
  // own changes arriving late or overlapping must not undo newer typed text.
  if (value !== lastValue) {
    setLastValue(value);

    const index = pending.indexOf(value);

    if (index === -1) {
      setPending([]);
      setText(value);
    } else {
      setPending(pending.slice(index + 1));
    }
  }

  const lastCommitted = pending.at(-1) ?? value;

  const commit = useCallback(
    (next: string) => {
      if (next === lastCommitted) {
        return;
      }

      setPending((queue) => [...queue, next]);
      void navigate({
        replace: true,
        resetScroll: false,
        search: (previous) => ({
          ...previous,
          page: undefined,
          q: next === "" ? undefined : next,
        }),
      });
    },
    [lastCommitted, navigate]
  );

  // Somebody can start typing before the page is ready to listen.
  useEffect(() => {
    if (input.current && input.current.value !== value) {
      setText(input.current.value);
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies -- once, for what was typed until now.
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      commit(text.trim());
    }, TYPING_DELAY_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [commit, text]);

  return (
    // A real form, so Enter also works before the page is ready.
    <search className="flex-1">
      <form
        action="/courses"
        onSubmit={(event) => {
          event.preventDefault();
          commit(text.trim());
          // Puts a phone's keyboard away, so the results can be seen.
          input.current?.blur();
        }}
      >
        {Object.entries({ ...search, page: undefined, q: undefined }).map(
          ([name, filter]) =>
            filter === undefined ? null : (
              <input
                key={name}
                name={name}
                type="hidden"
                value={String(filter)}
              />
            )
        )}
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search courses"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={120}
            name="q"
            onChange={(event) => {
              setText(event.target.value);
            }}
            placeholder="Code, title or instructor"
            ref={input}
            type="search"
            value={text}
          />
        </InputGroup>
      </form>
    </search>
  );
};
