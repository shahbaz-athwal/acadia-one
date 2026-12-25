import { z } from "zod";

import type {
  AppliedCourse,
  CourseStatus,
  RequirementStatus,
} from "@/features/degree/types";
import { nonBlank } from "@/lib/text";

import type { AcadiaEndpoint } from "../../fetch-client";
import type { PortalDegreePlan } from "../degree-plan/schema";

const FIRST_LEVEL_DIGIT = 1;
const HUNDREDS = 100;
const THOUSANDS = 1000;

/** `COMP*1113`, `COMP 1113` and `COMP-1113-01` all mean `COMP-1113`. */
export function toCourseCode(value: string): string | null {
  const match = /(?<subject>[A-Z]{4})[\s*-]*(?<number>\d{4}[A-Z]?\d?)/u.exec(
    value.toUpperCase()
  )?.groups;

  return match ? `${match.subject}-${match.number}` : null;
}

function toStatus(value: string | null | undefined): RequirementStatus {
  if (value === "Completed" || value === "Waived") {
    return "done";
  }

  return value === "PartiallyCompleted" ? "in_progress" : "not_started";
}

/** Levels arrive as `100`, `1000` or `1` depending on the program. */
function toLevel(value: string): number[] {
  // oxlint-disable-next-line unicorn/prefer-number-coercion -- Number() would drop a level with text after it, such as "1000-level".
  const number = Number.parseInt(value, 10);

  if (Number.isNaN(number) || number < FIRST_LEVEL_DIGIT) {
    return [];
  }

  if (number >= THOUSANDS) {
    return [Math.floor(number / THOUSANDS)];
  }

  return [number >= HUNDREDS ? Math.floor(number / HUNDREDS) : number];
}

const AppliedCredit = z.object({
  CourseName: z.string().nullish(),
  Credit: z.number().nullish(),
  DisplayStatus: z.string().nullish(),
  IsCompletedCredit: z.boolean().nullish(),
  Title: z.string().nullish(),
  VerifiedGrade: z.string().nullish(),
});

function toApplied(credit: z.infer<typeof AppliedCredit>): AppliedCourse {
  const name = credit.CourseName ?? "";
  let status: AppliedCourse["status"] = "planned";

  if (
    credit.IsCompletedCredit === true ||
    credit.DisplayStatus === "Completed"
  ) {
    status = "completed";
  } else if (
    credit.DisplayStatus === "InProgress" ||
    credit.DisplayStatus === "Preregistered"
  ) {
    status = "in_progress";
  }

  return {
    code: toCourseCode(name) ?? name,
    credits: credit.Credit ?? 0,
    grade: nonBlank(credit.VerifiedGrade),
    status,
    title: credit.Title ?? "",
  };
}

const Group = z.object({
  AppliedAcademicCredits: z.array(AppliedCredit).nullish(),
  CompletionStatus: z.string().nullish(),
  Courses: z
    .array(
      z.object({
        Number: z.string(),
        SubjectCode: z.string(),
        Title: z.string().nullish(),
      })
    )
    .nullish(),
  Directive: z.string().nullish(),
  DisplayText: z.string().nullish(),
  FromLevels: z.array(z.string()).nullish(),
  FromSubjects: z.array(z.object({ Code: z.string() })).nullish(),
  Id: z.string(),
});

const Subrequirement = z.object({
  Code: z.string().nullish(),
  CompletionStatus: z.string().nullish(),
  Directive: z.string().nullish(),
  DisplayText: z.string().nullish(),
  Groups: z.array(Group),
  Id: z.string(),
});

export const ProgramEvaluationResponseSchema = z
  .object({
    Program: z.object({
      Code: z.string(),
      CompletedCredits: z.number().nullish(),
      CumulativeGpa: z.string().nullish(),
      InProgressCredits: z.number().nullish(),
      MinimumCredits: z.number().nullish(),
      MinimumOverallGpa: z.string().nullish(),
      Requirements: z.array(
        z.object({
          Code: z.string().nullish(),
          CompletionStatus: z.string().nullish(),
          Description: z.string().nullish(),
          Id: z.string(),
          Subrequirements: z.array(Subrequirement),
        })
      ),
      Title: z.string(),
    }),
  })
  .transform(({ Program }) => ({
    code: Program.Code,
    credits: {
      completed: Program.CompletedCredits ?? 0,
      inProgress: Program.InProgressCredits ?? 0,
      required: Program.MinimumCredits ?? 0,
    },
    gpa: nonBlank(Program.CumulativeGpa),
    minimumGpa: nonBlank(Program.MinimumOverallGpa),
    requirements: Program.Requirements.map((requirement) => ({
      id: requirement.Id,
      parts: requirement.Subrequirements.map((part) => ({
        groups: part.Groups.map((group) => ({
          applied: (group.AppliedAcademicCredits ?? []).map(toApplied),
          id: group.Id,
          levels: [...new Set((group.FromLevels ?? []).flatMap(toLevel))],
          options: (group.Courses ?? []).map((course) => ({
            code: `${course.SubjectCode}-${course.Number}`,
            title: course.Title ?? "",
          })),
          status: toStatus(group.CompletionStatus),
          subjects: (group.FromSubjects ?? []).map(({ Code }) => Code),
          text:
            nonBlank(group.Directive) ??
            nonBlank(group.DisplayText) ??
            "Courses",
        })),
        id: part.Id,
        status: toStatus(part.CompletionStatus),
        title: nonBlank(part.DisplayText) ?? nonBlank(part.Code) ?? "",
      })),
      status: toStatus(requirement.CompletionStatus),
      title:
        nonBlank(requirement.Description) ??
        nonBlank(requirement.Code) ??
        "Requirement",
    })),
    title: Program.Title,
  }));

interface EvaluationRequest {
  readonly programCode: string;
  readonly studentId: string;
}

/** Despite being a POST this only computes a result; nothing is saved. */
export const ProgramEvaluationEndpoint = {
  createBody: ({ programCode, studentId }: EvaluationRequest) => ({
    isWhatIfEvaluation: true,
    program: programCode,
    studentId,
  }),
  operation: "program.evaluate",
  path: "/student/Planning/Programs/ProgramEvaluation",
  responseSchema: ProgramEvaluationResponseSchema,
} satisfies AcadiaEndpoint<
  EvaluationRequest,
  typeof ProgramEvaluationResponseSchema
>;

/**
 * This response also carries birth date, address and phone. Only what is named
 * here survives parsing, so none of that can reach our database.
 */
export const StudentProgramsResponseSchema = z
  .object({
    StudentPrograms: z.array(
      z.object({
        EndDate: z.string().nullish(),
        HasGraduated: z.boolean().nullish(),
        ProgramCode: z.string(),
      })
    ),
    StudentProfile: z.object({
      ChosenFirstName: z.string().nullish(),
      FirstName: z.string(),
    }),
  })
  .transform((data) => ({
    firstName:
      nonBlank(data.StudentProfile.ChosenFirstName) ??
      data.StudentProfile.FirstName,
    programCodes: data.StudentPrograms.filter(
      (program) => program.HasGraduated !== true
    ).map(({ ProgramCode }) => ProgramCode),
  }));

export const StudentProgramsEndpoint = {
  createQuery: (studentId: string) => ({ studentId }),
  method: "GET",
  operation: "student.programs",
  path: "/student/Student/Grades/GetStudentProgramsInformation",
  responseSchema: StudentProgramsResponseSchema,
} satisfies AcadiaEndpoint<string, typeof StudentProgramsResponseSchema>;

export const StudentGradesResponseSchema = z
  .object({
    StudentTermGrades: z.array(
      z.object({
        CompletedGpaDisplay: z.string().nullish(),
        StudentGrades: z.array(
          z.object({
            CourseNameSort: z.string(),
            CreditsCeus: z.string().nullish(),
            FinalGrade: z.string().nullish(),
            Title: z.string().nullish(),
          })
        ),
        TermName: z.string(),
      })
    ),
  })
  .transform((data) =>
    data.StudentTermGrades.map((term) => ({
      courses: term.StudentGrades.map((course) => ({
        code: toCourseCode(course.CourseNameSort) ?? course.CourseNameSort,
        credits: course.CreditsCeus ?? "",
        grade: nonBlank(course.FinalGrade),
        title: course.Title ?? "",
      })),
      gpa: nonBlank(term.CompletedGpaDisplay),
      name: term.TermName,
    }))
  );

export const StudentGradesEndpoint = {
  createQuery: (studentId: string) => ({ studentId }),
  method: "GET",
  operation: "student.grades",
  path: "/student/Student/Grades/GetStudentGradeInformation",
  responseSchema: StudentGradesResponseSchema,
} satisfies AcadiaEndpoint<string, typeof StudentGradesResponseSchema>;

export const ActiveProgramsResponseSchema = z
  .array(
    z.object({
      Code: z.string(),
      Degree: z.string().nullish(),
      IsActive: z.boolean().nullish(),
      Title: z.string(),
    })
  )
  .transform((programs) =>
    programs
      .filter(({ IsActive }) => IsActive !== false)
      .map(({ Code, Title }) => ({ code: Code, title: Title }))
  );

export const ActiveProgramsEndpoint = {
  createQuery: () => ({}),
  method: "GET",
  operation: "programs.list",
  path: "/student/Planning/Programs/GetActivePrograms",
  responseSchema: ActiveProgramsResponseSchema,
} satisfies AcadiaEndpoint<null, typeof ActiveProgramsResponseSchema>;

type PlannedCourse =
  PortalDegreePlan["terms"][number]["PlannedCourses"][number];

function plannedStatus(course: PlannedCourse): CourseStatus | null {
  const history = course.AcademicHistory;
  const grade = history?.GradeDisplay?.trim().toUpperCase();

  if (
    grade === "W" ||
    course.IsWithdrawn === true ||
    history?.IsWithdrawn === true
  ) {
    return "withdrawn";
  }

  if (course.IsDropped === true || history?.IsDropped === true) {
    return "dropped";
  }

  if (course.IsInProgress === true) {
    return "in_progress";
  }

  if (grade === "F" || grade === "WF") {
    return "failed";
  }

  return course.IsCompleted === true || history?.IsCompletedCredit === true
    ? "completed"
    : null;
}

const STATUS_RANK: Record<CourseStatus, number> = {
  completed: 4,
  in_progress: 3,
  failed: 2,
  withdrawn: 1,
  dropped: 0,
};

/** A retake keeps the best outcome: passing later beats failing earlier. */
export function toCourseStatuses(plan: PortalDegreePlan) {
  const statuses: Partial<Record<string, CourseStatus>> = {};

  for (const { PlannedCourses } of plan.terms) {
    for (const course of PlannedCourses) {
      const code = toCourseCode(course.CourseName ?? "");
      const status = plannedStatus(course);

      if (code === null || status === null) {
        continue;
      }

      const known = statuses[code];

      if (!known || STATUS_RANK[status] > STATUS_RANK[known]) {
        statuses[code] = status;
      }
    }
  }

  return statuses;
}
