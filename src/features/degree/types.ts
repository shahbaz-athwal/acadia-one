export type CourseStatus =
  | "completed"
  | "in_progress"
  | "failed"
  | "withdrawn"
  | "dropped";

export type RequirementStatus = "done" | "in_progress" | "not_started";

export interface AppliedCourse {
  readonly code: string;
  readonly title: string;
  readonly credits: number;
  readonly grade: string | null;
  readonly status: "completed" | "in_progress" | "planned";
}

/** The smallest unit of a degree: "take 6h from this list". */
export interface RequirementGroup {
  readonly id: string;
  readonly text: string;
  readonly status: RequirementStatus;
  readonly applied: AppliedCourse[];
  /** Named courses that satisfy the group. Empty when it is a rule instead. */
  readonly options: { readonly code: string; readonly title: string }[];
  readonly subjects: string[];
  readonly levels: number[];
}

export interface Requirement {
  readonly id: string;
  readonly title: string;
  readonly status: RequirementStatus;
  readonly parts: {
    readonly id: string;
    readonly title: string;
    readonly status: RequirementStatus;
    readonly groups: RequirementGroup[];
  }[];
}

export interface ProgramProgress {
  readonly code: string;
  readonly title: string;
  readonly credits: {
    readonly required: number;
    readonly completed: number;
    readonly inProgress: number;
  };
  readonly gpa: string | null;
  readonly minimumGpa: string | null;
  readonly requirements: Requirement[];
}

export interface TermGrades {
  readonly name: string;
  readonly gpa: string | null;
  readonly courses: {
    readonly code: string;
    readonly title: string;
    readonly credits: string;
    readonly grade: string | null;
  }[];
}

export interface StudentRecord {
  readonly firstName: string;
  readonly programs: ProgramProgress[];
  readonly grades: TermGrades[];
  readonly courseStatuses: Partial<Record<string, CourseStatus>>;
}
