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

export interface CourseRequisite {
  readonly text: string;
  /** Course codes mentioned in `text`, for linking. */
  readonly codes: string[];
  readonly timing: "before" | "together" | "either";
}

export interface CourseSummary {
  readonly id: CourseId;
  readonly code: string;
  readonly title: string;
  readonly description: string | null;
  readonly departmentPrefix: string;
  readonly credits: number;
  readonly isLab: boolean;
  readonly level: number;
  readonly requisites: CourseRequisite[];
  readonly rating: RatingSummary;
  readonly sections: SectionView[];
}

export interface TermView {
  readonly code: string;
  readonly name: string;
  readonly startDate: Date;
  readonly endDate: Date;
}
