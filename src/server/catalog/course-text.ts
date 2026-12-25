import type { CalendarNote, TextPart } from "@/features/catalog/types";

/**
 * Makes sense of the free text Acadia writes requirements in, both the
 * portal's own rule and the calendar sentences at the end of a description.
 */

const CODE_PATTERN =
  /(?<![\p{L}\p{N}])(?:(?<subject>[A-Za-z]{3,4})[- ]?)?(?<number>\d{2}[A-Z\d]{2}[A-Z]?\d?)(?![\p{L}\p{N}])/gu;
/** What can stand between "BIOL 2813" and a bare "2853" that is also BIOL. */
const LIST_PATTERN = /^[\s,;/(]*(?:(?:and|or)[\s(]*)?$/u;

/**
 * Splits text at the course codes in it: `NUTR 3533`, `Math 1023` and the
 * second half of `THEO 5013, 5023`. Only courses that exist count.
 */
export function splitAtCourseCodes(
  text: string,
  courseCodes: ReadonlySet<string>
): TextPart[] {
  const parts: TextPart[] = [];
  let lastSubject = "";
  let lastCodeEnd = 0;
  let written = 0;

  for (const match of text.matchAll(CODE_PATTERN)) {
    const { number = "", subject = "" } = match.groups ?? {};
    const end = match.index + match[0].length;
    const own = `${subject.toUpperCase()}-${number}`;
    // `and 1123` also looks like a subject and a number.
    const numberStart = end - number.length;
    const isListed =
      lastSubject !== "" &&
      LIST_PATTERN.test(text.slice(lastCodeEnd, numberStart));
    let code: string | null = null;
    let start = match.index;

    if (courseCodes.has(own)) {
      code = own;
      lastSubject = subject.toUpperCase();
    } else if (isListed && courseCodes.has(`${lastSubject}-${number}`)) {
      code = `${lastSubject}-${number}`;
      start = numberStart;
    }

    if (code !== null) {
      if (start > written) {
        parts.push({ code: null, text: text.slice(written, start) });
      }

      parts.push({ code, text: text.slice(start, end) });
      written = end;
      lastCodeEnd = end;
    }
  }

  if (written < text.length) {
    parts.push({ code: null, text: text.slice(written) });
  }

  return parts;
}

export function courseCodesIn(parts: readonly TextPart[]) {
  return [...new Set(parts.flatMap(({ code }) => code ?? []))];
}

/** The portal's rules arrive as loose words with stray separators. */
export function tidyRule(words: readonly string[]) {
  return words
    .join(" ")
    .replaceAll(/\s+/gu, " ")
    .replaceAll(/ (?=[,;.])/gu, "")
    .replace(/[\s;,.]+$/u, "")
    .trim();
}

/** `Prerequisite(s): `, `Prereq or Coreq: `, or `Prerequisite PAST 5021`. */
const NOTE_PATTERN =
  /(?<=^|[\s.;)])(?<label>(?:pre|co|anti)-?req[a-z]*(?:\(s\))?(?:\s*(?:\/|or)\s*(?:(?:pre|co)-?req[a-z]*(?:\(s\))?|concurrent))?)(?:\s*:\s*|\s+(?=[A-Z]{3,4} \d{4}))/giu;
const ASIDE_PATTERN = /(?<=^|[\s.;)])note\s*:/iu;

function noteKind(label: string): CalendarNote["kind"] {
  if (/^anti/iu.test(label)) {
    return "exclusive";
  }

  const isBefore = /pre-?req/iu.test(label);
  const isTogether = /co-?req|concurrent/iu.test(label);

  if (isBefore && isTogether) {
    return "either";
  }

  return isTogether ? "together" : "before";
}

/**
 * Descriptions end with sentences such as "Prerequisite(s): …". For about 180
 * courses that is the only place a prerequisite is written down, so they are
 * taken out and shown with the other requirements.
 */
export function splitDescription(description: string | null) {
  const text = (description ?? "").replaceAll("\r\n", "\n").trim();
  const labels = [...text.matchAll(NOTE_PATTERN)];
  const aboutParts = [text.slice(0, labels[0]?.index).trim()];
  const notes: { kind: CalendarNote["kind"]; text: string }[] = [];

  for (const [index, match] of labels.entries()) {
    const body = text.slice(
      match.index + match[0].length,
      labels[index + 1]?.index
    );
    const aside = ASIDE_PATTERN.exec(body);
    const requirement = (aside ? body.slice(0, aside.index) : body)
      .replaceAll(/\s+/gu, " ")
      .trim();

    if (aside) {
      aboutParts.push(body.slice(aside.index).replaceAll(/\s+/gu, " ").trim());
    }

    if (requirement !== "") {
      notes.push({
        kind: noteKind(match.groups?.label ?? ""),
        text: requirement,
      });
    }
  }

  const about = aboutParts.filter(Boolean).join(" ");

  return { about: about === "" ? null : about, notes };
}
