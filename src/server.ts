import {
  createStartHandler,
  defaultStreamHandler,
} from "@tanstack/react-start/server";

import { startScheduler } from "@/server/jobs/scheduler";

startScheduler();

const handler = createStartHandler(defaultStreamHandler);

export default {
  async fetch(request: Request) {
    return await handler(request);
  },
};
