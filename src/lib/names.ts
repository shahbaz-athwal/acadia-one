const SALUTATION_PATTERN = /^(?:(?:mr|mrs|ms|dr|prof)\.?\s+)+/iu;

export function cleanProfessorName(name: string) {
  return name.trim().replace(SALUTATION_PATTERN, "") || name.trim();
}
