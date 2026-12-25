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
import { CourseDetail } from "@/features/catalog/components/course-detail";
import { DetailDrawerDesktop } from "@/features/catalog/components/detail-drawer-desktop";
import { DetailDrawerMobile } from "@/features/catalog/components/detail-drawer-mobile";
import {
  useActiveDetail,
  useDetailNavigation,
} from "@/features/catalog/components/detail-link";
import { ProfessorDetail } from "@/features/catalog/components/professor-detail";
import {
  useCachedDetailMeta,
  useDetailDrawerController,
} from "@/features/catalog/components/use-detail-drawer";
import { detailTargetKey } from "@/features/catalog/detail-link";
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
  const meta = useCachedDetailMeta(rendered);
  const controller = useDetailDrawerController({
    closeDetail,
    isOpen,
    meta,
    target: rendered,
  });

  useEffect(() => {
    if (isOpen && meta.title !== "") {
      previousTitle.current ??= document.title;

      const next = `${meta.title} · Acadia One`;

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
  }, [isOpen, meta.title]);

  // Keep the presentation mounted before the first open so Base UI's opening
  // transition plays cleanly on the very first click.
  if (viewport === null) {
    return null;
  }

  const Presentation =
    viewport === "desktop" ? DetailDrawerDesktop : DetailDrawerMobile;

  return (
    <Presentation
      announcement={controller.announcement}
      backLabel={controller.backLabel}
      consumedScrollRequestIdRef={controller.consumedScrollRequestIdRef}
      currentScrollTopRef={controller.currentScrollTopRef}
      getFinalFocus={controller.getFinalFocus}
      isOpen={controller.isOpen}
      onBack={controller.handleBack}
      onCloseWatcher={controller.handleCloseWatcher}
      onDismiss={controller.handleDismiss}
      onScrollChange={controller.handleScrollChange}
      scrollRequest={controller.scrollRequest}
      target={rendered}
      title={meta.title}
    >
      {rendered === null ? null : (
        <DetailBoundary
          key={detailTargetKey(rendered) ?? "empty"}
          onClose={controller.handleDismiss}
        >
          {rendered.kind === "course" ? (
            <CourseDetail
              code={rendered.code}
              onDismiss={controller.handleDismiss}
            />
          ) : (
            <ProfessorDetail
              id={rendered.id}
              onDismiss={controller.handleDismiss}
            />
          )}
        </DetailBoundary>
      )}
    </Presentation>
  );
};
