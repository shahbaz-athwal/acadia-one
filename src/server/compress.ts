import { constants, createGzip } from "node:zlib";
import type { Gzip } from "node:zlib";

const TEXT = /^(?:text\/|application\/(?:json|x-ndjson))/u;
const NO_BODY_STATUSES = new Set([204, 304]);
const QUALITY_PARAM = /^q\s*=\s*(?<value>.+)$/u;
const VARY_HEADERS = ["Accept-Encoding", "Cookie", "Sec-Fetch-Site"] as const;

function acceptsGzip(header: string | null) {
  if (header === null) {
    return false;
  }

  for (const entry of header.split(",")) {
    const [rawCoding = "", ...params] = entry.split(";");

    if (rawCoding.trim().toLowerCase() !== "gzip") {
      continue;
    }

    for (const param of params) {
      const match = QUALITY_PARAM.exec(param.trim().toLowerCase());

      if (match?.groups?.value !== undefined) {
        const quality = Number(match.groups.value);

        return Number.isFinite(quality) && quality > 0;
      }
    }

    return true;
  }

  return false;
}

/**
 * BREACH: responses to requests with a cookie mix private data (such as share
 * tokens and the student's name) with text reflected from the address. Only
 * compress them when the browser marks the request as same-origin or direct
 * navigation.
 */
function canCompressForVisitor(request: Request) {
  if (!request.headers.has("Cookie")) {
    return true;
  }

  const fetchSite = request.headers.get("Sec-Fetch-Site")?.trim().toLowerCase();

  return fetchSite === "same-origin" || fetchSite === "none";
}

function addVary(headers: Headers, names: readonly string[]) {
  const existing = (headers.get("Vary") ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");

  if (existing.includes("*")) {
    return;
  }

  const seen = new Set(existing.map((item) => item.toLowerCase()));

  for (const name of names) {
    const key = name.toLowerCase();

    if (!seen.has(key)) {
      seen.add(key);
      existing.push(name);
    }
  }

  headers.set("Vary", existing.join(", "));
}

async function cancelQuietly(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  reason: unknown
) {
  try {
    await reader.cancel(reason);
  } catch {
    // The source already failed or closed.
  }
}

/** An empty piece gives no output, and then nobody would ask for the next. */
async function readPiece(
  reader: ReadableStreamDefaultReader<Uint8Array>
): Promise<Uint8Array | undefined> {
  const { done, value } = await reader.read();

  if (done) {
    return undefined;
  }

  return value.byteLength === 0 ? await readPiece(reader) : value;
}

async function writeGzipChunk(zip: Gzip, chunk: Uint8Array) {
  const written = Promise.withResolvers<undefined>();

  // oxlint-disable-next-line promise/prefer-await-to-callbacks -- Node's Gzip.write signals flush completion via callback.
  zip.write(chunk, (error) => {
    if (error) {
      written.reject(error);
    } else {
      written.resolve(undefined);
    }
  });

  await written.promise;
}

async function endGzip(zip: Gzip) {
  const finished = Promise.withResolvers<undefined>();
  const resolve = () => {
    finished.resolve(undefined);
  };

  zip.once("end", resolve);
  zip.once("close", resolve);
  zip.end();

  await finished.promise;
}

function gzipStream(
  body: ReadableStream<Uint8Array>
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  // Flushing each piece keeps the page appearing while the rest is made.
  const zip = createGzip({ flush: constants.Z_SYNC_FLUSH });
  let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
  let isDone = false;

  const fail = (error: unknown) => {
    if (isDone) {
      return;
    }

    isDone = true;
    zip.destroy();
    streamController?.error(error);
    void cancelQuietly(reader, error);
  };

  return new ReadableStream<Uint8Array>({
    async cancel(reason) {
      isDone = true;
      zip.destroy();
      await cancelQuietly(reader, reason);
    },
    async pull() {
      try {
        const value = await readPiece(reader);

        if (isDone) {
          return;
        }

        if (value === undefined) {
          await endGzip(zip);

          return;
        }

        await writeGzipChunk(zip, value);
      } catch (error) {
        fail(error);
      }
    },
    start(controller) {
      streamController = controller;
      zip.on("data", (chunk: Uint8Array) => {
        if (!isDone) {
          controller.enqueue(chunk);
        }
      });
      zip.on("end", () => {
        if (!isDone) {
          isDone = true;
          controller.close();
        }
      });
      zip.on("error", fail);
    },
  });
}

/**
 * Sends pages and answers compressed. The server only does this for files,
 * and the Courses page is 200 KB of very repetitive text.
 */
export function compress(request: Request, response: Response) {
  const { body, headers, status } = response;
  const isCompressible =
    request.method !== "HEAD" &&
    status >= 200 &&
    !NO_BODY_STATUSES.has(status) &&
    body !== null &&
    !headers.has("Content-Encoding") &&
    TEXT.test(headers.get("Content-Type") ?? "");

  if (!isCompressible) {
    return response;
  }

  const nextHeaders = new Headers(headers);

  // Compression depends on these three headers, so caches must separate them.
  addVary(nextHeaders, VARY_HEADERS);

  if (
    !acceptsGzip(request.headers.get("Accept-Encoding")) ||
    !canCompressForVisitor(request)
  ) {
    return new Response(body, {
      headers: nextHeaders,
      status,
      statusText: response.statusText,
    });
  }

  nextHeaders.set("Content-Encoding", "gzip");
  nextHeaders.delete("Content-Length");

  return new Response(gzipStream(body), {
    headers: nextHeaders,
    status,
    statusText: response.statusText,
  });
}
