import {
  Component,
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useState,
} from "react";
import type { ComponentType, ReactNode } from "react";

type Fallback = ReactNode | ((retry: () => void) => ReactNode);

interface BoundaryProps {
  readonly children: ReactNode;
  readonly fallback?: Fallback;
  readonly onError?: () => void;
  readonly onRetry: () => void;
}

class PartBoundary extends Component<BoundaryProps, { hasError: boolean }> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  override componentDidCatch() {
    this.props.onError?.();
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      const { fallback, onRetry } = this.props;

      return typeof fallback === "function"
        ? fallback(onRetry)
        : (fallback ?? null);
    }

    return this.props.children;
  }
}

const LoadErrorContext = createContext<(() => void) | undefined>(undefined);

/**
 * Wraps an optional lazy dialog so a failed chunk load resets the opener
 * instead of leaving it stuck or replacing the whole page.
 */
export const LazySlot = ({
  children,
  onError,
}: {
  children: ReactNode;
  onError?: () => void;
}) => (
  <LoadErrorContext value={onError}>
    <Suspense>{children}</Suspense>
  </LoadErrorContext>
);

function LazyInner<Props extends object>({
  getComponent,
  partProps,
}: {
  readonly getComponent: () => ComponentType<Props>;
  readonly partProps: Props;
}) {
  // Chosen once: changing it later would start the part over.
  // oxlint-disable-next-line react/hook-use-state
  const [PartComponent] = useState<ComponentType<Props>>(getComponent);

  return <PartComponent {...partProps} />;
}

function LazyPartRoot<Props extends object>({
  fallback,
  getComponent,
  partProps,
}: {
  readonly fallback?: Fallback;
  readonly getComponent: () => ComponentType<Props>;
  readonly partProps: Props;
}) {
  const onError = useContext(LoadErrorContext);
  const [attempt, setAttempt] = useState(0);

  return (
    <PartBoundary
      fallback={fallback}
      key={attempt}
      onError={onError}
      onRetry={() => {
        setAttempt((count) => count + 1);
      }}
    >
      <LazyInner getComponent={getComponent} partProps={partProps} />
    </PartBoundary>
  );
}

/**
 * A component whose code is not part of the first load. The first load decides
 * how soon the buttons on a page work, and dialogs are not needed for that.
 */
export function lazyPart<Props extends object>(
  load: () => Promise<ComponentType<Props>>,
  options?: { readonly fallback?: Fallback }
) {
  let loaded: ComponentType<Props> | undefined;
  let pending: Promise<ComponentType<Props>> | undefined;
  let Late: ComponentType<Props> | undefined;

  const fetchPart = async () => {
    try {
      const component = await load();

      loaded = component;
      pending = undefined;

      return component;
    } catch (error) {
      // Forget the failed attempt so a retry really loads again.
      pending = undefined;
      Late = undefined;
      throw error;
    }
  };

  const loadOnce = async () => {
    if (loaded) {
      return loaded;
    }

    pending ??= fetchPart();

    return await pending;
  };

  const getLate = () => {
    Late ??= lazy(async () => ({ default: await loadOnce() }));

    return Late;
  };

  // React shows a late part 0.3 s after its placeholder at the earliest, so
  // one that has already loaded must not count as late.
  const getComponent = () => loaded ?? getLate();

  const Part = (props: Props) => (
    <LazyPartRoot
      fallback={options?.fallback}
      getComponent={getComponent}
      partProps={props}
    />
  );

  return {
    Part,
    preload: () => {
      loadOnce().catch(() => {
        // Only a head start. Opening it tries again and reports the problem.
      });
    },
  };
}

const IDLE_TIMEOUT_MS = 3000;

/** Fetches code once the page works, so opening a dialog feels instant. */
export function usePreload(preload: () => void) {
  useEffect(() => {
    // Safari has no requestIdleCallback.
    if (!("requestIdleCallback" in globalThis)) {
      const timer = setTimeout(preload, IDLE_TIMEOUT_MS / 2);

      return () => {
        clearTimeout(timer);
      };
    }

    const handle = requestIdleCallback(preload, { timeout: IDLE_TIMEOUT_MS });

    return () => {
      cancelIdleCallback(handle);
    };
  }, [preload]);
}
