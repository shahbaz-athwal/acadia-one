import type { CourseId, ProfessorId, SectionId } from "@/db/schema";

export interface Meeting {
  /** 0 is Sunday, as the portal sends it. Empty when unscheduled. */
  readonly days: number[];
  /** Minutes from midnight. Null when the time is to be announced. */
  readonly start: number | null;
  readonly end: number | null;
  readonly location: string | null;
  readonly isOnline: boolean;
}

export interface SeatCounts {
  readonly available: number | null;
  readonly capacity: number | null;
  readonly waitlisted: number | null;
  readonly checkedAt: Date;
}

export interface SectionView {
  readonly id: SectionId;
  readonly termCode: string;
  readonly courseId: CourseId;
  readonly courseCode: string;
  readonly courseTitle: string;
  readonly credits: number;
  readonly sectionCode: string;
  readonly meetings: Meeting[];
  readonly professors: { readonly id: ProfessorId; readonly name: string }[];
  readonly seats: SeatCounts | null;
}

export interface RatingSummary {
  readonly count: number;
  readonly quality: number | null;
  readonly difficulty: number | null;
}

/** A stretch of text. With a code, it names a course that exists. */
export interface TextPart {
  readonly code: string | null;
  readonly text: string;
}

export interface CourseRequisite {
  readonly parts: TextPart[];
  readonly timing: "before" | "together" | "either" | "recommended";
}

/** What the calendar says about who can take a course, in its own words. */
export interface CalendarNote {
  /** `exclusive`: credit is given for this course or another, not both. */
  readonly kind: "before" | "together" | "either" | "exclusive";
  readonly parts: TextPart[];
}

export interface CourseSummary {
  readonly id: CourseId;
  readonly code: string;
  readonly title: string;
  /** Without the requirements at its end, which are `calendarNotes`. */
  readonly description: string | null;
  readonly calendarNotes: CalendarNote[];
  readonly departmentPrefix: string;
  readonly credits: number;
  readonly isLab: boolean;
  readonly level: number;
  readonly requisites: CourseRequisite[];
  readonly rating: RatingSummary;
  readonly sections: SectionView[];
}

/** What a list of courses shows. The rest is only sent with the course. */
export type CourseListItem = Pick<
  CourseSummary,
  "code" | "credits" | "rating" | "sections" | "title"
>;

export interface InstructorChoice {
  readonly id: ProfessorId;
  readonly name: string;
}

/** One instructor of a course, next to the others who teach it. */
export interface InstructorComparison extends InstructorChoice {
  readonly inThisCourse: RatingSummary;
  readonly overall: RatingSummary;
  /** Out of 100. Null when nobody answered. */
  readonly wouldTakeAgain: number | null;
}

export interface ReviewView {
  readonly comment: string | null;
  readonly difficulty: number;
  /** Ready to read, such as "Got A-". Null when it isn't known. */
  readonly grade: string | null;
  readonly id: string;
  readonly postedAt: Date;
  readonly quality: number;
  readonly tags: string[];
  readonly wouldTakeAgain: boolean | null;
}

export interface TermView {
  readonly code: string;
  readonly name: string;
  readonly startDate: Date;
  readonly endDate: Date;
}
