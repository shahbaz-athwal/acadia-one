import { expect, test } from "bun:test";

import { renderToString } from "react-dom/server";

import { lazyPart } from "@/lib/lazy-part";

function LoadedPart({ label }: { label: string }) {
  return <button type="button">{label}</button>;
}

test("a preloaded lazy part renders its loaded component", async () => {
  const { Part, preload } = lazyPart(async () => {
    await Promise.resolve();
    return LoadedPart;
  });

  preload();
  await Promise.resolve();
  await Promise.resolve();

  expect(renderToString(<Part label="Watch this section" />)).toContain(
    "Watch this section"
  );
});
