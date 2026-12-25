import type { CourseId, SectionId } from "@/db/schema";

import {
  AddPlanSectionEndpoint,
  GetDegreePlanEndpoint,
} from "./endpoints/degree-plan/schema";
import type { AddPlanSectionRequest } from "./endpoints/degree-plan/schema";
import { PostSearchCriteriaEndpoint } from "./endpoints/post-search-criteria/schema";
import type { PostSearchCriteriaRequest } from "./endpoints/post-search-criteria/schema";
import { SectionDetailsEndpoint } from "./endpoints/section-details/schema";
import {
  ActiveProgramsEndpoint,
  ProgramEvaluationEndpoint,
  StudentGradesEndpoint,
  StudentProgramsEndpoint,
} from "./endpoints/student-record/schema";
import { AcadiaClient } from "./fetch-client";

export type { AcadiaProfessor } from "./endpoints/post-search-criteria/schema";

const DEFAULT_SEARCH_CRITERIA = {
  courseIds: null,
  faculty: [],
  keyword: null,
  pageNumber: 1,
  quantityPerPage: 50,
  sectionIds: null,
  subjects: [],
  terms: [],
} satisfies PostSearchCriteriaRequest;

export class AcadiaExtractor {
  private readonly client: AcadiaClient;

  constructor(cookies: string) {
    this.client = new AcadiaClient(cookies);
  }

  postSearchCriteria(searchCriteria?: Partial<PostSearchCriteriaRequest>) {
    const criteria = {
      ...DEFAULT_SEARCH_CRITERIA,
      ...searchCriteria,
    };

    return this.client.execute(PostSearchCriteriaEndpoint, criteria);
  }

  getAllCourses() {
    return this.postSearchCriteria({ quantityPerPage: 3000 }).map(
      (data) => data.courses
    );
  }

  getProfessorsByDepartment(departmentPrefix: string) {
    return this.postSearchCriteria({
      quantityPerPage: 1,
      subjects: [departmentPrefix],
    }).map((data) => data.professors);
  }

  getSectionDetails(courseId: CourseId, sectionIds: SectionId[]) {
    return this.client.execute(SectionDetailsEndpoint, {
      courseId,
      sectionIds,
    });
  }

  getDegreePlan(studentId: string) {
    return this.client.execute(GetDegreePlanEndpoint, studentId);
  }

  /** Changes the student's plan. Refused unless plan sync is switched on. */
  addPlanSection(request: AddPlanSectionRequest) {
    return this.client.execute(AddPlanSectionEndpoint, request);
  }

  getStudentPrograms(studentId: string) {
    return this.client.execute(StudentProgramsEndpoint, studentId);
  }

  getStudentGrades(studentId: string) {
    return this.client.execute(StudentGradesEndpoint, studentId);
  }

  evaluateProgram(studentId: string, programCode: string) {
    return this.client.execute(ProgramEvaluationEndpoint, {
      programCode,
      studentId,
    });
  }

  getActivePrograms() {
    return this.client.execute(ActiveProgramsEndpoint, null);
  }
}
