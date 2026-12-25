import { Suspense, useEffect, useRef } from "react";
import type { ReactNode, RefObject } from "react";

/**
 * A page can be read before its code has arrived, and until then its buttons
 * do nothing. Links and the search box work by themselves; for buttons and
 * checkboxes inside the app shell, this remembers what was pressed and presses
 * it again once it works.
 */
declare global {
  // oxlint-disable-next-line vars-on-top, no-var -- how a global is declared.
  var earlyClicks: HTMLElement[] | undefined;
}

const SHELL = "[data-early-clicks]";
const LATE = "[data-late]";
const TARGET = 'button,[role="checkbox"],input[type="checkbox"]';

/**
 * Runs before the page is shown. Pressed twice still counts once. The press
 * itself goes no further, because React may just be starting, and then it
 * would be handled both now and when it is repeated. Only runs inside the app
 * shell, so pages without it (admin, root error page) work normally.
 */
export const EARLY_CLICKS_SCRIPT = `window.earlyClicks=[];addEventListener("click",function(e){var t=e.target,b=t&&t.closest&&t.closest('${TARGET}'),q=window.earlyClicks;if(b&&b.type!=="submit"&&b.closest("${SHELL}")&&(!window.isPageReady||b.closest("${LATE}"))){if(b.type==="checkbox")e.preventDefault();e.stopImmediatePropagation();if(q.indexOf(b)<0)q.push(b)}},true)`;

function replay(isReady: (control: HTMLElement) => boolean) {
  const waiting = (globalThis.earlyClicks ?? []).filter(
    (control) => control.isConnected
  );
  const ready = waiting.filter(isReady);

  globalThis.earlyClicks = waiting.filter(
    (control) => !ready.includes(control)
  );

  for (const control of ready) {
    if (control.isConnected) {
      control.click();
    }
  }
}

/**
 * Once, around every page. Not in the root: React starts the root first and
 * the pages in it later, and a click in between would still be lost.
 */
export function useEarlyClicks() {
  useEffect(() => {
    Object.assign(globalThis, { isPageReady: true });
    replay((control) => control.closest(LATE) === null);
  }, []);
}

const ReplayLate = ({
  container,
}: {
  container: RefObject<HTMLDivElement | null>;
}) => {
  useEffect(() => {
    // oxlint-disable-next-line unicorn/prefer-dom-node-dataset -- React Compiler rejects deleting from dataset.
    container.current?.removeAttribute("data-late");
    replay(
      (control) =>
        control.closest(LATE) === null &&
        container.current?.contains(control) === true
    );
  }, [container]);

  return null;
};

/** Around a part whose code comes after the rest of the page. */
export const LatePart = ({ children }: { children: ReactNode }) => {
  const container = useRef<HTMLDivElement>(null);

  useEffect(
    () => () => {
      // Drop any clicks queued inside a part that left the document.
      replay(() => false);
    },
    []
  );

  return (
    <div className="contents" data-late ref={container}>
      <Suspense>
        {children}
        <ReplayLate container={container} />
      </Suspense>
    </div>
  );
};
