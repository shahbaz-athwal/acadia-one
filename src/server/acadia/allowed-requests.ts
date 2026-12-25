/**
 * Every portal request this app is able to make. Requests run as a real
 * student, so anything not listed here is refused before it leaves the process.
 *
 * Registering and dropping are absent on purpose: Acadia One plans, and the
 * student registers in Self-Service. Do not add them.
 */
const READS: ReadonlySet<string> = new Set([
  "GET /student/Planning/DegreePlans/Current",
  "GET /student/Planning/DegreePlans/CheckRegistrationEligibility",
  "GET /student/Planning/Programs/GetActivePrograms",
  "GET /student/Student/Grades/GetStudentGradeInformation",
  "GET /student/Student/Grades/GetStudentProgramsInformation",
  // These three are POST only because their query is a JSON body.
  "POST /student/Planning/Programs/ProgramEvaluation",
  "POST /student/Student/Courses/PostSearchCriteria",
  "POST /student/Student/Courses/Sections",
]);

/** Changes the student's plan, never their registration. */
const PLAN_WRITES: ReadonlySet<string> = new Set([
  "POST /student/Planning/DegreePlans/AddSection",
]);

/** Off unless explicitly enabled, so no environment writes by accident. */
export function isPlanSyncEnabled() {
  return process.env.ACADIA_PLAN_SYNC === "enabled";
}

export class ForbiddenPortalRequestError extends Error {
  constructor(request: string) {
    super(`Refused to send "${request}" to the Acadia portal.`);
    this.name = "ForbiddenPortalRequestError";
  }
}

export function assertPortalRequestAllowed(
  method: "GET" | "POST",
  path: string
) {
  const [pathname] = path.split("?");
  const request = `${method} ${pathname}`;

  if (READS.has(request) || (PLAN_WRITES.has(request) && isPlanSyncEnabled())) {
    return;
  }

  throw new ForbiddenPortalRequestError(request);
}
