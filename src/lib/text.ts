/** Trims, and treats blank the same as missing, as the portal does. */
export function nonBlank(value: string | null | undefined): string | null {
  const text = value?.trim() ?? "";

  return text === "" ? null : text;
}
