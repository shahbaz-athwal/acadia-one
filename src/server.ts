import {
  createStartHandler,
  defaultStreamHandler,
} from "@tanstack/react-start/server";

import { compress } from "@/server/compress";
import { startScheduler } from "@/server/jobs/scheduler";

startScheduler();

const handler = createStartHandler(defaultStreamHandler);

export default {
  async fetch(request: Request) {
    const response = await handler(request);
    // Every page and every answer holds what this one visitor may see. Without
    // this, Back can bring a signed-out student's grades up from the browser.
    const headers = new Headers(response.headers);

    headers.set("Cache-Control", "private, no-store");

    return compress(
      request,
      new Response(response.body, {
        headers,
        status: response.status,
        statusText: response.statusText,
      })
    );
  },
};
