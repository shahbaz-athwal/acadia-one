import { renderToString } from "react-dom/server";

import { lazyPart } from "@/lib/lazy-part";

import { expect, test } from "bun:test";

test("a preloaded lazy part renders its loaded component", async () => {
  const { Part, preload } = lazyPart(async () => {
    return function LoadedPart({ label }: { label: string }) {
      return <button type="button">{label}</button>;
    };
  });

  await preload();

  expect(renderToString(<Part label="Watch this section" />)).toContain(
    "Watch this section"
  );
});
