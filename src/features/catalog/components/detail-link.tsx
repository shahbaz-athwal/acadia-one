import { Link, useMatch, useNavigate, useSearch } from "@tanstack/react-router";
import type { ComponentPropsWithoutRef, Ref } from "react";

import {
  formatDetailParam,
  parseDetailParam,
} from "@/features/catalog/detail-link";
import type { DetailTarget } from "@/features/catalog/detail-link";

function useIsLegacyDetailRoute() {
  const course = useMatch({ from: "/_app/courses/$code", shouldThrow: false });
  const professor = useMatch({
    from: "/_app/professors/$id",
    shouldThrow: false,
  });

  return course !== undefined || professor !== undefined;
}

/** The course or instructor currently open in the drawer, if any. */
export function useActiveDetail(): DetailTarget | null {
  const { detail } = useSearch({ from: "/_app" });
  const course = useMatch({ from: "/_app/courses/$code", shouldThrow: false });
  const professor = useMatch({
    from: "/_app/professors/$id",
    shouldThrow: false,
  });
  const fromSearch = parseDetailParam(detail);

  if (fromSearch !== null) {
    return fromSearch;
  }

  if (course !== undefined) {
    return { code: course.params.code, kind: "course" };
  }

  if (professor !== undefined) {
    return { id: professor.params.id, kind: "professor" };
  }

  return null;
}

/** Imperative open/close for places that cannot use a `<Link>` (e.g. Cmd+K). */
export function useDetailNavigation() {
  const navigate = useNavigate();
  const isLegacy = useIsLegacyDetailRoute();

  const openDetail = async (target: DetailTarget) => {
    const encoded = formatDetailParam(target);

    if (isLegacy) {
      await navigate({
        resetScroll: false,
        search: (previous) => ({ ...previous, detail: encoded }),
        to: "/courses",
      });

      return;
    }

    await navigate({
      resetScroll: false,
      search: (previous) => ({ ...previous, detail: encoded }),
      to: ".",
    });
  };

  const closeDetail = async () => {
    if (isLegacy) {
      await navigate({
        resetScroll: false,
        search: (previous) => ({ ...previous, detail: undefined }),
        to: "/courses",
      });

      return;
    }

    await navigate({
      resetScroll: false,
      search: (previous) => ({ ...previous, detail: undefined }),
      to: ".",
    });
  };

  return { closeDetail, openDetail };
}

type DetailLinkProps = Omit<
  ComponentPropsWithoutRef<"a">,
  "href" | "target"
> & {
  readonly ref?: Ref<HTMLAnchorElement>;
  readonly target: DetailTarget;
};

/**
 * Opens a course or instructor in the drawer over the current page without
 * preloading or resetting scroll. On legacy `/courses/$code` or
 * `/professors/$id` routes, moves to `/courses` while keeping any filters.
 */
export const DetailLink = ({ target, ...props }: DetailLinkProps) => {
  const isLegacy = useIsLegacyDetailRoute();
  const encoded = formatDetailParam(target);

  if (isLegacy) {
    return (
      <Link
        {...props}
        preload={false}
        resetScroll={false}
        search={(previous) => ({ ...previous, detail: encoded })}
        to="/courses"
      />
    );
  }

  return (
    <Link
      {...props}
      preload={false}
      resetScroll={false}
      search={(previous) => ({ ...previous, detail: encoded })}
      to="."
    />
  );
};
