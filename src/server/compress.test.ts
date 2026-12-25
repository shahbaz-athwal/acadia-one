import { describe, expect, test } from "bun:test";
import { gunzipSync } from "node:zlib";

import { compress } from "./compress";

const encoder = new TextEncoder();

const htmlResponse = (
  body: BodyInit | null = "<html><body>hello world</body></html>",
  init: ResponseInit = {}
) => {
  const headers = new Headers(init.headers);

  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "text/html; charset=utf-8");
  }

  return new Response(body, { ...init, headers });
};

const requestWith = (headers: Record<string, string>, method = "GET") =>
  new Request("http://example.test/courses", { headers, method });

async function readRemaining(
  reader: ReadableStreamDefaultReader<Uint8Array>
): Promise<Uint8Array[]> {
  const next = await reader.read();

  if (next.done) {
    return [];
  }

  return [next.value, ...(await readRemaining(reader))];
}

describe("compress", () => {
  test("compresses responses without a cookie and flushes each chunk", async () => {
    const secondReady = Promise.withResolvers<undefined>();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(encoder.encode("first chunk "));
        await secondReady.promise;
        controller.enqueue(encoder.encode("second chunk"));
        controller.close();
      },
    });

    const response = compress(
      requestWith({ "Accept-Encoding": "gzip, deflate" }),
      htmlResponse(stream, { headers: { Vary: "Accept-Encoding" } })
    );

    expect(response.headers.get("Content-Encoding")).toBe("gzip");
    expect(response.headers.get("Vary")).toBe(
      "Accept-Encoding, Cookie, Sec-Fetch-Site"
    );

    const reader = response.body?.getReader();

    expect(reader).toBeDefined();

    if (!reader) {
      return;
    }

    // The first chunk must arrive before the second one is even produced.
    const first = await reader.read();

    expect(first.done).toBe(false);
    expect(first.value?.byteLength).toBeGreaterThan(0);

    secondReady.resolve(undefined);

    const rest = await readRemaining(reader);
    const total = Buffer.concat(first.value ? [first.value, ...rest] : rest);

    expect(gunzipSync(total).toString("utf-8")).toBe(
      "first chunk second chunk"
    );
  });

  test("propagates mid-stream errors instead of hanging", async () => {
    const failure = new Error("stream broke");
    let step = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        step += 1;

        if (step === 1) {
          controller.enqueue(encoder.encode("partial page"));
        } else {
          controller.error(failure);
        }
      },
    });

    const response = compress(
      requestWith({ "Accept-Encoding": "gzip" }),
      htmlResponse(stream)
    );
    const reader = response.body?.getReader();

    expect(reader).toBeDefined();

    if (!reader) {
      return;
    }

    const first = await reader.read();

    expect(first.done).toBe(false);

    let caught: unknown;

    try {
      await readRemaining(reader);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBe(failure);
  });

  test("cancelling the compressed response cancels the source stream", async () => {
    let wasCancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      cancel() {
        wasCancelled = true;
      },
      pull(controller) {
        controller.enqueue(encoder.encode("more html "));
      },
    });

    const response = compress(
      requestWith({ "Accept-Encoding": "gzip" }),
      htmlResponse(stream)
    );
    const reader = response.body?.getReader();

    await reader?.read();
    await reader?.cancel("client left");

    expect(wasCancelled).toBe(true);
  });

  test("BREACH: compresses cookie requests only for same-origin or none", async () => {
    const sameOrigin = compress(
      requestWith({
        "Accept-Encoding": "gzip",
        Cookie: "session=abc",
        "Sec-Fetch-Site": "same-origin",
      }),
      htmlResponse("hello same-origin")
    );

    expect(sameOrigin.headers.get("Content-Encoding")).toBe("gzip");
    expect(
      gunzipSync(Buffer.from(await sameOrigin.arrayBuffer())).toString("utf-8")
    ).toBe("hello same-origin");

    const direct = compress(
      requestWith({
        "Accept-Encoding": "gzip",
        Cookie: "session=abc",
        "Sec-Fetch-Site": "none",
      }),
      htmlResponse("hello direct")
    );

    expect(direct.headers.get("Content-Encoding")).toBe("gzip");

    const blockedHeaders: Record<string, string>[] = [
      {
        "Accept-Encoding": "gzip",
        Cookie: "session=abc",
        "Sec-Fetch-Site": "cross-site",
      },
      {
        "Accept-Encoding": "gzip",
        Cookie: "session=abc",
        "Sec-Fetch-Site": "same-site",
      },
      {
        "Accept-Encoding": "gzip",
        Cookie: "session=abc",
      },
    ];

    await Promise.all(
      blockedHeaders.map(async (headers) => {
        const response = compress(requestWith(headers), htmlResponse("secret"));

        expect(response.headers.get("Content-Encoding")).toBeNull();
        expect(response.headers.get("Vary")).toBe(
          "Accept-Encoding, Cookie, Sec-Fetch-Site"
        );
        expect(await response.text()).toBe("secret");
      })
    );
  });

  test("skips HEAD, 204, 304 and gzip;q=0, and does not duplicate Vary", async () => {
    const head = compress(
      requestWith({ "Accept-Encoding": "gzip" }, "HEAD"),
      htmlResponse("ignored")
    );

    expect(head.headers.get("Content-Encoding")).toBeNull();

    const noContent = compress(
      requestWith({ "Accept-Encoding": "gzip" }),
      new Response(null, {
        headers: { "Content-Type": "text/html" },
        status: 204,
      })
    );

    expect(noContent.headers.get("Content-Encoding")).toBeNull();

    const notModified = compress(
      requestWith({ "Accept-Encoding": "gzip" }),
      new Response(null, {
        headers: { "Content-Type": "text/html" },
        status: 304,
      })
    );

    expect(notModified.headers.get("Content-Encoding")).toBeNull();

    await Promise.all(
      ["gzip;q=0", "gzip; q=0.000, deflate", "br"].map(async (encoding) => {
        const rejected = compress(
          requestWith({ "Accept-Encoding": encoding }),
          htmlResponse("plain", {
            headers: { Vary: "accept-encoding, Cookie" },
          })
        );

        expect(rejected.headers.get("Content-Encoding")).toBeNull();
        expect(rejected.headers.get("Vary")).toBe(
          "accept-encoding, Cookie, Sec-Fetch-Site"
        );
        expect(await rejected.text()).toBe("plain");
      })
    );
  });
});

test("an empty piece in the middle does not stop the page", async () => {
  const pieces = ["one", "", "", "two", ""].map((text) =>
    new TextEncoder().encode(text)
  );
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const piece = pieces.shift();

      if (piece === undefined) {
        controller.close();
      } else {
        controller.enqueue(piece);
      }
    },
  });
  const response = compress(
    new Request("http://localhost/", {
      headers: { "Accept-Encoding": "gzip" },
    }),
    new Response(body, { headers: { "Content-Type": "text/html" } })
  );
  const text = new TextDecoder().decode(
    Bun.gunzipSync(await response.arrayBuffer())
  );

  expect(text).toBe("onetwo");
});
