import { useQuery } from "@tanstack/react-query";
import { CloudOffIcon } from "lucide-react";
import {
  Component,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { courseQuery, professorQuery } from "@/features/catalog/api/catalog";
import { CourseDetail } from "@/features/catalog/components/course-detail";
import { DetailDrawerDesktop } from "@/features/catalog/components/detail-drawer-desktop";
import {
  DetailDrawerMobile,
  useLastClosedDetailPage,
} from "@/features/catalog/components/detail-drawer-mobile";
import {
  useActiveDetail,
  useDetailNavigation,
} from "@/features/catalog/components/detail-link";
import { ProfessorDetail } from "@/features/catalog/components/professor-detail";
import {
  detailTargetKey,
  MAX_DETAIL_CODE,
} from "@/features/catalog/detail-link";
import type { DetailTarget } from "@/features/catalog/detail-link";

type Viewport = "desktop" | "mobile";

/** Matches AppShell's `md` split between top nav (desktop) and bottom nav (phone). */
const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

function subscribeViewport(onChange: () => void) {
  const query = globalThis.matchMedia(DESKTOP_MEDIA_QUERY);

  query.addEventListener("change", onChange);

  return () => {
    query.removeEventListener("change", onChange);
  };
}

function getViewportSnapshot(): Viewport {
  return globalThis.matchMedia(DESKTOP_MEDIA_QUERY).matches
    ? "desktop"
    : "mobile";
}

function getServerViewportSnapshot(): Viewport | null {
  return null;
}

/**
 * Returns `null` during SSR and the initial hydration pass so neither drawer
 * flashes the wrong orientation or logs a hydration mismatch.
 */
function useDrawerViewport(): Viewport | null {
  return useSyncExternalStore(
    subscribeViewport,
    getViewportSnapshot,
    getServerViewportSnapshot
  );
}

interface ErrorBoundaryProps {
  readonly children: ReactNode;
  readonly onClose: () => void;
  readonly onRetry: () => void;
}

/** Keeps an unexpected render failure inside the drawer off the page under it. */
class DetailErrorBoundary extends Component<
  ErrorBoundaryProps,
  { readonly hasError: boolean }
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CloudOffIcon />
            </EmptyMedia>
            <EmptyTitle>Something went wrong</EmptyTitle>
            <EmptyDescription>
              This panel ran into a problem. The page behind it is safe.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row flex-wrap justify-center">
            <Button onClick={this.props.onRetry}>Try again</Button>
            <Button onClick={this.props.onClose} variant="outline">
              Close
            </Button>
          </EmptyContent>
        </Empty>
      );
    }

    return this.props.children;
  }
}

const DetailBoundary = ({
  children,
  onClose,
}: {
  readonly children: ReactNode;
  readonly onClose: () => void;
}) => {
  const [attempt, setAttempt] = useState(0);

  return (
    <DetailErrorBoundary
      key={attempt}
      onClose={onClose}
      onRetry={() => {
        setAttempt((count) => count + 1);
      }}
    >
      {children}
    </DetailErrorBoundary>
  );
};

function useDetailTitle(target: DetailTarget | null): {
  readonly isReady: boolean;
  readonly title: string;
} {
  const courseCode = target?.kind === "course" ? target.code : "";
  const professorId = target?.kind === "professor" ? target.id : "";
  // Reads from the query cache that the detail view populates; never fetches.
  const course = useQuery({
    ...courseQuery(courseCode),
    enabled: false,
  });
  const professor = useQuery({
    ...professorQuery(professorId),
    enabled: false,
  });

  if (target === null) {
    return { isReady: false, title: "" };
  }

  if (target.kind === "course") {
    if (course.data?.status === "found") {
      return {
        isReady: true,
        title: `${course.data.course.code} ${course.data.course.title}`,
      };
    }

    const shown = target.code.toUpperCase().slice(0, MAX_DETAIL_CODE);

    if (course.data?.status === "not_found") {
      return { isReady: true, title: `There is no course ${shown}` };
    }

    return {
      isReady: course.isError,
      title: shown,
    };
  }

  if (professor.data?.status === "found") {
    return { isReady: true, title: professor.data.name };
  }

  if (professor.data?.status === "not_found") {
    return { isReady: true, title: "This instructor isn't here" };
  }

  return { isReady: professor.isError, title: "Instructor" };
}

export const DetailDrawer = () => {
  const active = useActiveDetail();
  const { closeDetail } = useDetailNavigation();
  const viewport = useDrawerViewport();
  // Keeps the last shown content mounted while the drawer finishes sliding out.
  const [rendered, setRendered] = useState<DetailTarget | null>(active);
  const previousTitle = useRef<string | null>(null);
  const appliedTitle = useRef<string | null>(null);

  if (
    active !== null &&
    detailTargetKey(active) !== detailTargetKey(rendered)
  ) {
    setRendered(active);
  }

  const isOpen = active !== null;
  const lastClosedPageRef = useLastClosedDetailPage(isOpen);
  const { isReady: isTitleReady, title } = useDetailTitle(rendered);

  useEffect(() => {
    if (isOpen && title !== "") {
      previousTitle.current ??= document.title;

      const next = `${title} · Acadia One`;

      document.title = next;
      appliedTitle.current = next;

      return;
    }

    if (
      !isOpen &&
      previousTitle.current !== null &&
      document.title === appliedTitle.current
    ) {
      document.title = previousTitle.current;
    }

    if (!isOpen) {
      previousTitle.current = null;
      appliedTitle.current = null;
    }
  }, [isOpen, title]);

  if (viewport === null || rendered === null) {
    return null;
  }

  const dismiss = () => {
    void closeDetail();
  };
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      dismiss();
    }
  };
  const body = (
    <DetailBoundary
      key={detailTargetKey(rendered) ?? "empty"}
      onClose={dismiss}
    >
      {rendered.kind === "course" ? (
        <CourseDetail code={rendered.code} onDismiss={dismiss} />
      ) : (
        <ProfessorDetail id={rendered.id} onDismiss={dismiss} />
      )}
    </DetailBoundary>
  );

  if (viewport === "desktop") {
    return (
      <DetailDrawerDesktop
        isOpen={isOpen}
        onOpenChange={handleOpenChange}
        title={title}
      >
        {body}
      </DetailDrawerDesktop>
    );
  }

  return (
    <DetailDrawerMobile
      isOpen={isOpen}
      isTitleReady={isTitleReady}
      lastClosedPageRef={lastClosedPageRef}
      onOpenChange={handleOpenChange}
      target={rendered}
      title={title}
    >
      {body}
    </DetailDrawerMobile>
  );
};
