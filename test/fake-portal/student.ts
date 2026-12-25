import type { z } from "zod";

import type { DegreePlanResponseSchema } from "@/server/acadia/endpoints/degree-plan/schema";
import type {
  ActiveProgramsResponseSchema,
  ProgramEvaluationResponseSchema,
  StudentGradesResponseSchema,
  StudentProgramsResponseSchema,
} from "@/server/acadia/endpoints/student-record/schema";

/**
 * Robin Sample does not exist. Every value here is made up; only the course
 * codes and titles are real, because the app looks them up in its catalog.
 */
export const STUDENT = {
  id: "000000001",
  newPassword: "demo-password-2",
  password: "demo-password",
  username: "000000001s",
} as const;

/** What the app's own read-only account signs in with, for seat counts. */
export const SERVICE_LOGIN = {
  password: "demo-service-password",
  username: "demo-service",
} as const;

type PlanTerm = z.input<
  typeof DegreePlanResponseSchema
>["DegreePlan"]["Terms"][number];
export type PlannedCourse = PlanTerm["PlannedCourses"][number];
export type Evaluation = z.input<
  typeof ProgramEvaluationResponseSchema
>["Program"];

type Outcome = "completed" | "failed" | "in_progress" | "withdrawn";

const taken = (
  code: string,
  title: string,
  grade: string,
  outcome: Outcome = "completed"
) => ({ code, grade, outcome, title });

const HISTORY = [
  {
    code: "2025FA",
    courses: [
      taken("COMP-1113", "Computer Programming 1", "A-"),
      taken("MATH-1013", "Introductory Calculus 1", "B"),
      taken("ENGL-1413", "Writing & Reading Critically 1", "B+"),
      taken("PSYC-1013", "Introductory Psychology 1", "A"),
      taken("PHYS-1013", "Introductory Physics 1", "W", "withdrawn"),
    ],
    gpa: "3.50",
    name: "2025 Fall",
  },
  {
    code: "2026WI",
    courses: [
      taken("COMP-1123", "Computer Programming 2", "B+"),
      taken("MATH-1023", "Introductory Calculus 2", "F", "failed"),
      taken("MATH-1413", "Discrete Mathematics", "B-"),
      taken("ENGL-1423", "Writing & Reading Critically 2", "A-"),
    ],
    gpa: "2.42",
    name: "2026 Winter",
  },
  {
    code: "2026FA",
    courses: [
      taken("COMP-2113", "Data Structures and Algorithms", "", "in_progress"),
      taken("COMP-2203", "Comp Architect./Organization 1", "", "in_progress"),
      taken("MATH-1323", "Matrix Algebra", "", "in_progress"),
    ],
    gpa: null,
    name: "2026 Fall",
  },
] as const;

const COURSES_TAKEN = HISTORY.flatMap(({ courses }) => courses);

export function createPlanTerms(registeredSectionId: string): PlanTerm[] {
  const past = HISTORY.map(({ code, courses }) => ({
    AllowRegistration: false,
    Code: code,
    IsTermProtected: false,
    PlannedCourses: courses.map((course) => ({
      AcademicHistory: {
        GradeDisplay: course.grade,
        IsCompletedCredit: course.outcome === "completed",
        IsWithdrawn: course.outcome === "withdrawn",
      },
      CourseName: course.code,
      IsCompleted: course.outcome === "completed",
      IsInProgress: course.outcome === "in_progress",
    })),
  }));

  return [
    ...past,
    {
      AllowRegistration: true,
      Code: "2027WI",
      IsTermProtected: false,
      PlannedCourses: [
        {
          CourseName: "COMP-2903",
          HasRegisteredSection: true,
          Section: { Id: registeredSectionId, IsActive: true },
        },
        // Planned as a course, with no section chosen yet.
        { CourseName: "COMP-2213", HasRegisteredSection: false, Section: null },
      ],
    },
  ];
}

export const GRADES = {
  StudentTermGrades: HISTORY.toReversed().map(({ courses, gpa, name }) => ({
    CompletedGpaDisplay: gpa,
    StudentGrades: courses.map(({ code, grade, title }) => ({
      CourseNameSort: `${code}-01`,
      CreditsCeus: "3.00",
      FinalGrade: grade,
      Title: title,
    })),
    TermName: name,
  })),
} satisfies z.input<typeof StudentGradesResponseSchema>;

export const PROGRAMS = [
  {
    Code: "BCS.DEMO",
    Degree: "BCS",
    IsActive: true,
    Title: "Bachelor of Computer Science",
  },
  {
    Code: "BSCM.MATH.DEMO",
    Degree: "BSC",
    IsActive: true,
    Title: "Bachelor of Science, Major in Mathematics",
  },
  {
    Code: "MINOR.PSYC.DEMO",
    Degree: null,
    IsActive: true,
    Title: "Minor in Psychology",
  },
  { Code: "OLD.DEMO", Degree: "BA", IsActive: false, Title: "Retired Program" },
] satisfies z.input<typeof ActiveProgramsResponseSchema>;

export const STUDENT_PROGRAMS = {
  StudentPrograms: [{ HasGraduated: false, ProgramCode: PROGRAMS[0].Code }],
  StudentProfile: { ChosenFirstName: "Robin", FirstName: "Robert" },
} satisfies z.input<typeof StudentProgramsResponseSchema>;

type Subrequirement =
  Evaluation["Requirements"][number]["Subrequirements"][number];
type Group = Subrequirement["Groups"][number];

/** "Take these courses", filled in from what Robin has already taken. */
function takeAll(id: string, text: string, codes: [string, string][]): Group {
  const counted = COURSES_TAKEN.filter(
    ({ code, outcome }) =>
      (outcome === "completed" || outcome === "in_progress") &&
      codes.some(([wanted]) => wanted === code)
  );
  const isDone =
    counted.length === codes.length &&
    counted.every(({ outcome }) => outcome === "completed");
  let status = counted.length > 0 ? "PartiallyCompleted" : "NotStarted";

  if (isDone) {
    status = "Completed";
  }

  return {
    AppliedAcademicCredits: counted.map(({ code, grade, outcome, title }) => ({
      CourseName: code,
      Credit: 3,
      DisplayStatus: outcome === "completed" ? "Completed" : "InProgress",
      IsCompletedCredit: outcome === "completed",
      Title: title,
      VerifiedGrade: grade,
    })),
    CompletionStatus: status,
    Courses: codes.map(([code, title]) => ({
      Number: code.slice(5),
      SubjectCode: code.slice(0, 4),
      Title: title,
    })),
    Directive: text,
    Id: id,
  };
}

function takeAny(
  id: string,
  text: string,
  subjects: string[],
  levels: string[] = []
): Group {
  return {
    CompletionStatus: "NotStarted",
    Directive: text,
    FromLevels: levels,
    FromSubjects: subjects.map((Code) => ({ Code })),
    Id: id,
  };
}

function requirement(id: string, title: string, groups: Group[]) {
  const statuses = new Set(groups.map((group) => group.CompletionStatus));
  let status = "PartiallyCompleted";

  if (statuses.size === 1) {
    status = groups[0]?.CompletionStatus ?? "NotStarted";
  }

  return {
    CompletionStatus: status,
    Description: title,
    Id: id,
    Subrequirements: [
      { CompletionStatus: status, DisplayText: title, Groups: groups, Id: id },
    ],
  };
}

const REQUIREMENTS: Partial<Record<string, Evaluation["Requirements"]>> = {
  "BCS.DEMO": [
    requirement("core", "Computer Science core", [
      takeAll("core-1", "Take COMP-1113 and COMP-1123.", [
        ["COMP-1113", "Computer Programming 1"],
        ["COMP-1123", "Computer Programming 2"],
      ]),
      takeAll("core-2", "Take 5 courses from the second-year core.", [
        ["COMP-2103", "Computer Programming 3"],
        ["COMP-2113", "Data Structures and Algorithms"],
        ["COMP-2203", "Comp Architect./Organization 1"],
        ["COMP-2213", "Comp Architect./Organization 2"],
        ["COMP-2903", "Computers and Society"],
      ]),
      takeAny(
        "core-3",
        "Take 12h of COMP at the 3000 or 4000 level.",
        ["COMP"],
        ["3000", "4000"]
      ),
    ]),
    requirement("math", "Mathematics", [
      takeAll("math-1", "Take 5 courses in mathematics.", [
        ["MATH-1013", "Introductory Calculus 1"],
        ["MATH-1023", "Introductory Calculus 2"],
        ["MATH-1323", "Matrix Algebra"],
        ["MATH-1413", "Discrete Mathematics"],
        ["MATH-2213", "Appl Probability Sci/Engi"],
      ]),
    ]),
    requirement("english", "Writing", [
      takeAll("english-1", "Take ENGL-1413 and ENGL-1423.", [
        ["ENGL-1413", "Writing & Reading Critically 1"],
        ["ENGL-1423", "Writing & Reading Critically 2"],
      ]),
    ]),
  ],
  "BSCM.MATH.DEMO": [
    requirement("math", "Mathematics core", [
      takeAll("math-1", "Take 4 first-year courses.", [
        ["MATH-1013", "Introductory Calculus 1"],
        ["MATH-1023", "Introductory Calculus 2"],
        ["MATH-1323", "Matrix Algebra"],
        ["MATH-1413", "Discrete Mathematics"],
      ]),
      takeAny(
        "math-2",
        "Take 24h of MATH above the 1000 level.",
        ["MATH"],
        ["2000", "3000", "4000"]
      ),
    ]),
  ],
  "MINOR.PSYC.DEMO": [
    requirement("psyc", "Psychology", [
      takeAll("psyc-1", "Take PSYC-1013 and PSYC-1023.", [
        ["PSYC-1013", "Introductory Psychology 1"],
        ["PSYC-1023", "Introductory Psychology 2"],
      ]),
      takeAny("psyc-2", "Take 18h of PSYC.", ["PSYC"]),
    ]),
  ],
};

export function evaluateProgram(code: string): Evaluation | null {
  const program = PROGRAMS.find(({ Code }) => Code === code);
  const requirements = REQUIREMENTS[code];

  return program && requirements
    ? {
        Code: program.Code,
        CompletedCredits: 21,
        CumulativeGpa: "2.96",
        InProgressCredits: 9,
        MinimumCredits: code.startsWith("MINOR") ? 24 : 120,
        MinimumOverallGpa: "2.00",
        Requirements: requirements,
        Title: program.Title,
      }
    : null;
}
