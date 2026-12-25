import { z } from "zod";

import type { ProfessorId, ScheduleId, SectionId } from "@/db/schema";

const MAX_ID_LENGTH = 60;
const text = z.string().min(1).max(MAX_ID_LENGTH);

/** Ids arriving from the browser. Whether they exist is the caller's check. */
export const SectionIdSchema = text.pipe(z.custom<SectionId>());
export const ProfessorIdSchema = text.pipe(z.custom<ProfessorId>());
export const ScheduleIdSchema = text.pipe(z.custom<ScheduleId>());
