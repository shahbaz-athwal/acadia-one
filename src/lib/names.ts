const SALUTATION_PATTERN =
  /^(?:(?:mr|mrs|ms|miss|dr|prof|professor|rev|reverend)\.?\s+)+/iu;

export function cleanProfessorName(name: string) {
  return name.trim().replace(SALUTATION_PATTERN, "") || name.trim();
}
