import { toActionResult } from "~/lib/core/api";

// What a refused admin action shows.

export type AdminActionResult =
  | { ok: true; message: string }
  | {
      ok: false;
      error: string;
      issues: { path: string; message: string }[];
      /** The care groups in the way, each shown with a link to its page. */
      groups?: { id: string; name: string }[];
    };

/** An API error as a form result; anything that isn't one is rethrown. */
export const adminFailure = (e: unknown): AdminActionResult => {
  const result = toActionResult(e);
  if (result.ok) return { ok: true, message: "" };
  return { ...result, error: result.issues.length ? "Check the form and try again." : result.error };
};

export const issueFor = (result: AdminActionResult | undefined, path: string) =>
  result && !result.ok ? result.issues.find((i) => i.path === path)?.message : undefined;

/** Lines of a textarea, trimmed, without the empty ones. */
export const linesOf = (value: string) =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
