import type { SectionView, TermView } from "@/features/catalog/types";
import { hasEnded } from "@/lib/format";

export interface TermGroup {
  readonly isPast: boolean;
  readonly sections: SectionView[];
  readonly term: TermView;
}

/** Terms a student can still choose from, soonest first, then the past. */
export function groupByTerm(
  terms: readonly TermView[],
  sections: readonly SectionView[]
): TermGroup[] {
  const groups = terms
    .map((term) => ({
      isPast: hasEnded(term),
      sections: sections.filter(({ termCode }) => termCode === term.code),
      term,
    }))
    .filter((group) => group.sections.length > 0);

  return [
    ...groups.filter(({ isPast }) => !isPast),
    ...groups.filter(({ isPast }) => isPast).toReversed(),
  ];
}
