import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { createDatabase } from "@/db";
import { SectionIdSchema } from "@/db/ids";
import { courses, sections } from "@/db/schema";
import type { DegreePlanResponseSchema } from "@/server/acadia/endpoints/degree-plan/schema";

import { findSections, searchCourses } from "./catalog";
import { renderControlPage } from "./control-page";
import { isSituation } from "./situations";
import type { Situation } from "./situations";
import {
  createPlanTerms,
  evaluateProgram,
  GRADES,
  PROGRAMS,
  SERVICE_LOGIN,
  STUDENT,
  STUDENT_PROGRAMS,
} from "./student";

const SLOW_MS = 2000;
const HANGING_MS = 20_000;
/** Longer than `HANGING_MS`, or Bun drops the connection first. */
const IDLE_TIMEOUT_SECONDS = 60;
const REQUESTS_KEPT = 40;
const SESSION_COOKIE = "FakeSelfServiceAuth";
const LANDING_COOKIE = "FakeSelfServiceLanding";
const CURRENT_TERM = "2027WI";

const AddSectionBody = z.strictObject({
  courseId: z.string(),
  credits: z.number(),
  degreePlan: z.object({ Version: z.number() }),
  gradingType: z.literal("Graded"),
  sectionId: SectionIdSchema,
  termId: z.string(),
});
const EvaluationBody = z.strictObject({
  isWhatIfEvaluation: z.literal(true),
  program: z.string(),
  studentId: z.string(),
});
const SectionsBody = z.strictObject({
  courseId: z.string(),
  sectionIds: z.array(SectionIdSchema),
});
const SearchBody = z.object({
  quantityPerPage: z.number(),
  subjects: z.array(z.string()),
});

const html = (title: string, status = 200, headers?: Record<string, string>) =>
  new Response(
    `<!doctype html><html><head><title>${title}</title></head><body>${title}</body></html>`,
    { headers: { "Content-Type": "text/html", ...headers }, status }
  );

function readCookies(request: Request) {
  return new Map(
    (request.headers.get("cookie") ?? "").split("; ").map((pair) => {
      const [name = "", value = ""] = pair.split("=");

      return [name, value];
    })
  );
}

/**
 * A stand-in for Acadia's Self-Service that answers the requests in
 * `allowed-requests.ts` for one invented student. It only listens on this
 * machine and never makes a request itself.
 */
export function startFakePortal(databasePath: string) {
  const database = createDatabase(databasePath);
  const findSection = (id: string) =>
    database
      .select({
        code: courses.code,
        courseId: sections.courseId,
        id: sections.id,
        termCode: sections.termCode,
      })
      .from(sections)
      .innerJoin(courses, eq(courses.id, sections.courseId))
      .all()
      .find((section) => section.id === id);
  const registeredId =
    database
      .select({ id: sections.id, termCode: sections.termCode })
      .from(sections)
      .innerJoin(courses, eq(courses.id, sections.courseId))
      .where(eq(courses.code, "COMP-2903"))
      .all()
      .find(({ termCode }) => termCode === CURRENT_TERM)?.id ?? "0";

  const freshState = () => ({
    addsSinceSwitch: 0,
    password: STUDENT.password as string,
    planTerms: createPlanTerms(registeredId),
    planVersion: 1,
    sessions: new Set<string>(),
    situation: "normal" as Situation,
  });
  let state = freshState();
  const requests: string[] = [];

  function switchTo(situation: Situation) {
    state.situation = situation;
    state.addsSinceSwitch = 0;

    if (situation === "password-changed") {
      state.password = STUDENT.newPassword;
    }

    if (
      situation === "password-changed" ||
      situation === "server-login-rejected" ||
      situation === "session-expired"
    ) {
      state.sessions.clear();
    }
  }

  function planResponse(notifications: string[] = []) {
    const isLocked = state.situation === "plan-locked";
    const terms = state.planTerms.filter(
      ({ AllowRegistration }) =>
        state.situation !== "term-missing" || AllowRegistration !== true
    );

    return Response.json({
      DegreePlan: {
        DegreePlanDto: {
          Id: 1,
          PersonId: STUDENT.id,
          Version: state.planVersion,
        },
        IsPlanProtected: isLocked,
        Notifications: notifications.map((Message) => ({ Message })),
        PersonId: STUDENT.id,
        Terms: terms,
      },
    } satisfies z.input<typeof DegreePlanResponseSchema>);
  }

  function addSection(body: z.infer<typeof AddSectionBody>) {
    const { situation } = state;

    if (situation === "too-many-requests") {
      return html("Too many requests", 429);
    }

    if (state.addsSinceSwitch > 0 && situation === "fails-part-way") {
      return html("Something went wrong", 500);
    }

    if (state.addsSinceSwitch === 1 && situation === "expires-part-way") {
      state.addsSinceSwitch += 1;
      state.sessions.clear();

      return Response.json({ InvalidSession: "true" });
    }

    if (
      situation === "plan-changed" ||
      (situation === "plan-changed-once" && state.addsSinceSwitch === 0)
    ) {
      state.planVersion += 1;
    }

    state.addsSinceSwitch += 1;

    if (body.degreePlan.Version !== state.planVersion) {
      return html("Conflict", 409);
    }

    const section = findSection(body.sectionId);
    const term = state.planTerms.find(({ Code }) => Code === body.termId);

    if (
      !section ||
      !term ||
      section.courseId !== body.courseId ||
      section.termCode !== body.termId
    ) {
      return html("Bad request", 400);
    }

    if (situation === "section-refused") {
      return planResponse([
        `${section.code} needs permission from the department.`,
      ]);
    }

    const hasWarnings = situation === "section-warnings";

    term.PlannedCourses.push({
      CourseName: section.code,
      HasRegisteredSection: false,
      Id: section.courseId,
      RequiresAddAuthorizationCode: hasWarnings,
      RequisiteWarnings: hasWarnings
        ? [{ Message: "You haven't completed a prerequisite." }]
        : [],
      Section: {
        Id: section.id,
        IsActive: true,
        MeetingTimeConflict: hasWarnings,
      },
      Warnings: [],
    });
    state.planVersion += 1;

    return planResponse();
  }

  function signIn(form: URLSearchParams) {
    const username = form.get("UserName");
    const password = form.get("Password");
    const isStudent =
      username === STUDENT.username &&
      password === state.password &&
      state.situation !== "wrong-password";
    const isService =
      username === SERVICE_LOGIN.username &&
      password === SERVICE_LOGIN.password &&
      state.situation !== "server-login-rejected";

    if (!(isStudent || isService)) {
      return html("Sign In - Acadia University Self-Service");
    }

    const session = randomUUID();

    state.sessions.add(session);

    return html("Moved", 302, {
      Location: "/student/",
      "Set-Cookie": `${SESSION_COOKIE}=${session}; path=/; HttpOnly`,
    });
  }

  function controlRequest(request: Request, path: string) {
    const name = /^\/fake\/situation\/(?<name>[\w-]+)$/u.exec(path)?.groups
      ?.name;

    if (request.method === "POST" && name !== undefined && isSituation(name)) {
      switchTo(name);
    } else if (request.method === "POST" && path === "/fake/start-over") {
      state = freshState();
      requests.length = 0;
    } else if (
      path !== "/" &&
      !(request.method === "GET" && path === "/student/Planning/DegreePlans")
    ) {
      return null;
    }

    return new Response(renderControlPage({ ...state, requests }), {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  function answer(request: Request, url: URL, body: string) {
    const route = `${request.method} ${url.pathname}`;

    if (route === "POST /student/Account/Login") {
      return signIn(new URLSearchParams(body));
    }

    const cookies = readCookies(request);

    if (!state.sessions.has(cookies.get(SESSION_COOKIE) ?? "")) {
      return Response.json({ InvalidSession: "true" });
    }

    if (route === "GET /student/") {
      return html("Acadia University Self-Service", 200, {
        "Set-Cookie": `${LANDING_COOKIE}=1; path=/`,
      });
    }

    if (!cookies.has(LANDING_COOKIE)) {
      return html("Bad request", 400);
    }

    const readBody = <Schema extends z.ZodType>(schema: Schema) =>
      schema.parse(JSON.parse(body));

    // The two reads of public data, which any signed-in account may make.
    if (route === "POST /student/Student/Courses/Sections") {
      return Response.json(
        findSections(
          database,
          readBody(SectionsBody).sectionIds,
          state.situation === "seats-open"
        )
      );
    }

    if (route === "POST /student/Student/Courses/PostSearchCriteria") {
      return Response.json(searchCourses(database, readBody(SearchBody)));
    }

    if (route === "GET /student/Planning/Programs/GetActivePrograms") {
      return Response.json(PROGRAMS);
    }

    if (route === "POST /student/Planning/DegreePlans/AddSection") {
      return addSection(readBody(AddSectionBody));
    }

    if (route === "POST /student/Planning/Programs/ProgramEvaluation") {
      const { program, studentId } = readBody(EvaluationBody);
      const evaluation =
        studentId === STUDENT.id ? evaluateProgram(program) : null;

      return evaluation
        ? Response.json({ Program: evaluation })
        : html("Bad request", 400);
    }

    if (url.searchParams.get("studentId") !== STUDENT.id) {
      return html("Bad request", 400);
    }

    switch (route) {
      case "GET /student/Planning/DegreePlans/Current": {
        return planResponse();
      }
      case "GET /student/Student/Grades/GetStudentGradeInformation": {
        return state.situation === "record-unavailable"
          ? html("Something went wrong", 500)
          : Response.json(GRADES);
      }
      case "GET /student/Student/Grades/GetStudentProgramsInformation": {
        return Response.json(STUDENT_PROGRAMS);
      }
      default: {
        return html("Not found", 404);
      }
    }
  }

  const server = Bun.serve({
    async fetch(request) {
      const url = new URL(request.url);
      const control = controlRequest(request, url.pathname);

      if (control) {
        return control;
      }

      const body = await request.text();
      const label = `${request.method} ${url.pathname}`;

      // A 1Password reference here means a value from `.env` got through.
      if (decodeURIComponent(request.url + body).includes("op://")) {
        console.error(`LEAK: "${label}" carried an op:// value from .env.`);

        return html("Bad request", 400);
      }

      if (state.situation === "slow" || state.situation === "hanging") {
        await Bun.sleep(state.situation === "slow" ? SLOW_MS : HANGING_MS);
      }

      const response =
        state.situation === "down"
          ? html("Self-Service is down for maintenance", 503)
          : answer(request, url, body);

      requests.unshift(`${response.status} ${label}`);
      requests.length = Math.min(requests.length, REQUESTS_KEPT);

      return response;
    },
    hostname: "127.0.0.1",
    idleTimeout: IDLE_TIMEOUT_SECONDS,
    port: 0,
  });

  return {
    stop: async () => {
      await server.stop(true);
      database.$client.close();
    },
    url: `http://127.0.0.1:${server.port}`,
  };
}
