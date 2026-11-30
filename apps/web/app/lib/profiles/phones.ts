import type { ContactPhone } from "@caretook/data/schema";

// Phones as the device has them, without the words of the pages that show them: the local tables load this.

/** A JSON text column, read; null for none or bad JSON. */
export const parseJson = (text: string | null | undefined): unknown => {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
};

/** Phones as JSON text on the device: the well-formed ones. */
export const parsePhones = (text: string | null | undefined): ContactPhone[] => {
  const value = parseJson(text);
  if (!Array.isArray(value)) return [];
  return value.flatMap((p: unknown) => {
    if (typeof p !== "object" || p === null) return [];
    const { label, number } = p as { label?: unknown; number?: unknown };
    return typeof number === "string" && number.trim()
      ? [{ label: typeof label === "string" ? label : "", number }]
      : [];
  });
};
