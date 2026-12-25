import { z } from "zod";

import type { SectionId } from "@/db/schema";

import type { AcadiaEndpoint } from "../../fetch-client";

const Messages = z.array(z.unknown()).nullish();

/**
 * Loose on purpose. The portal's warning lists hold strings in some versions
 * and `{ Message }` or `{ DisplayText }` objects in others, and an unreadable
 * warning must never turn a successful add into a reported failure.
 */
export function toMessages(value: z.infer<typeof Messages>): string[] {
  return (value ?? []).flatMap((item) => {
    if (typeof item === "string") {
      return item.trim() ? [item.trim()] : [];
    }

    if (typeof item === "object" && item !== null) {
      for (const key of ["Message", "DisplayText", "Text"] as const) {
        const text: unknown = Reflect.get(item, key);

        if (typeof text === "string" && text.trim()) {
          return [text.trim()];
        }
      }
    }

    return [];
  });
}

const PlannedSection = z.object({
  Id: z.string(),
  IsActive: z.boolean().nullish(),
  MeetingTimeConflict: z.boolean().nullish(),
  MeetingTimeConflictMessage: z.string().nullish(),
  RegistrationStartsMessage: z.string().nullish(),
});

const PlannedCourse = z.object({
  AcademicHistory: z
    .object({
      GradeDisplay: z.string().nullish(),
      IsCompletedCredit: z.boolean().nullish(),
      IsDropped: z.boolean().nullish(),
      IsWithdrawn: z.boolean().nullish(),
      Section: PlannedSection.nullish(),
    })
    .nullish(),
  CorequisiteCourseWarnings: Messages,
  CorequisiteSectionWarnings: Messages,
  CourseName: z.string().nullish(),
  HasRegisteredSection: z.boolean().nullish(),
  Id: z.string().nullish(),
  IsCompleted: z.boolean().nullish(),
  IsDropped: z.boolean().nullish(),
  IsInProgress: z.boolean().nullish(),
  IsWithdrawn: z.boolean().nullish(),
  RequiresAddAuthorizationCode: z.boolean().nullish(),
  RequisiteWarnings: Messages,
  Section: PlannedSection.nullish(),
  Warnings: Messages,
});

export type PortalPlannedCourse = z.infer<typeof PlannedCourse>;

const PlanTerm = z.object({
  AllowRegistration: z.boolean().nullish(),
  Code: z.string(),
  IsTermProtected: z.boolean().nullish(),
  PlannedCourses: z.array(PlannedCourse),
});

export const DegreePlanResponseSchema = z
  .object({
    DegreePlan: z.object({
      /** Sent back untouched on a write; the portal checks its `Version`. */
      DegreePlanDto: z.record(z.string(), z.unknown()),
      IsPlanProtected: z.boolean().nullish(),
      Notifications: Messages,
      PersonId: z.string(),
      Terms: z.array(PlanTerm),
    }),
  })
  .transform(({ DegreePlan }) => ({
    dto: DegreePlan.DegreePlanDto,
    isProtected: DegreePlan.IsPlanProtected ?? false,
    notifications: toMessages(DegreePlan.Notifications),
    terms: DegreePlan.Terms,
  }));

export type PortalDegreePlan = z.infer<typeof DegreePlanResponseSchema>;

export const GetDegreePlanEndpoint = {
  createQuery: (studentId: string) => ({ studentId }),
  method: "GET",
  operation: "plan.get",
  path: "/student/Planning/DegreePlans/Current",
  responseSchema: DegreePlanResponseSchema,
} satisfies AcadiaEndpoint<string, typeof DegreePlanResponseSchema>;

export interface AddPlanSectionRequest {
  readonly courseId: string;
  readonly credits: number;
  readonly degreePlan: Record<string, unknown>;
  readonly gradingType: "Graded";
  readonly sectionId: SectionId;
  readonly termId: string;
}

export const AddPlanSectionEndpoint = {
  createBody: (request: AddPlanSectionRequest) => ({ ...request }),
  operation: "plan.add_section",
  path: "/student/Planning/DegreePlans/AddSection",
  responseSchema: DegreePlanResponseSchema,
} satisfies AcadiaEndpoint<
  AddPlanSectionRequest,
  typeof DegreePlanResponseSchema
>;
