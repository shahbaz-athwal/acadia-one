// oxlint-disable typescript/no-unsafe-type-assertion
import { drizzle } from "drizzle-orm/bun-sqlite";

import { enableForeignKeys } from "@/db";
import type { Database } from "@/db";
import {
  courses,
  departments,
  professors,
  sectionProfessors,
  sections,
  sectionSeats,
  terms,
} from "@/db/schema";
import type { CourseId, ProfessorId, SectionId } from "@/db/schema";

import { migratedClient } from "./apply-migrations";

export function createDatabaseFixture(): Database {
  const client = migratedClient();

  enableForeignKeys(client);

  return drizzle({ client, jit: true });
}

interface SectionSeed {
  readonly available?: number;
  readonly course: string;
  readonly days?: number[];
  readonly end?: number;
  readonly id: string;
  readonly start?: number;
  readonly term?: string;
}

export const sectionId = (id: string) => id as SectionId;

const NOON = 12 * 60;

/** Course ids equal their codes, which keeps the assertions readable. */
export function seedCatalog(
  database: Database,
  sectionSeeds: readonly SectionSeed[],
  togetherWith: Record<string, string> = {}
) {
  const now = new Date("2026-12-25T12:00:00Z");

  database
    .insert(terms)
    .values(
      ["2026FA", "2027WI"].map((termCode) => ({
        endDate: new Date("2027-04-20"),
        name: termCode,
        startDate: new Date("2027-01-05"),
        termCode,
      }))
    )
    .onConflictDoNothing()
    .run();
  database
    .insert(departments)
    .values({ facultyUrl: "", name: "Computer Science", prefix: "COMP" })
    // Migrations already seed the department list.
    .onConflictDoNothing()
    .run();
  database
    .insert(professors)
    .values({ id: "p1" as ProfessorId, name: "Dr. Ada Lovelace" })
    .run();

  for (const code of new Set(sectionSeeds.map(({ course }) => course))) {
    const together = togetherWith[code];

    database
      .insert(courses)
      .values({
        academicLevel: Number(code.charAt(5)),
        code,
        credits: 3,
        departmentPrefix: "COMP",
        description: `About ${code}`,
        id: code as CourseId,
        isLab: code.endsWith("L"),
        requisites: together
          ? [
              {
                codes: [together],
                textExtension: "- Must be taken at the same time",
              },
            ]
          : [],
        title: `Title ${code}`,
      })
      .run();
  }

  for (const seed of sectionSeeds) {
    const id = sectionId(seed.id);

    database
      .insert(sections)
      .values({
        classEnd: seed.end ?? (seed.start === undefined ? null : NOON),
        classStart: seed.start ?? null,
        courseId: seed.course as CourseId,
        days: seed.days ?? [],
        id,
        isOnline: false,
        sectionCode: seed.id.toUpperCase(),
        sectionSearchName: `${seed.course}-${seed.id}`,
        showTBD: seed.start === undefined,
        termCode: seed.term ?? "2027WI",
      })
      .run();
    database
      .insert(sectionProfessors)
      .values({ professorId: "p1" as ProfessorId, sectionId: id })
      .run();

    if (seed.available !== undefined) {
      database
        .insert(sectionSeats)
        .values({
          available: seed.available,
          capacity: 30,
          checkedAt: now,
          courseId: seed.course as CourseId,
          sectionId: id,
          waitlisted: seed.available > 0 ? 0 : 4,
        })
        .run();
    }
  }
}
