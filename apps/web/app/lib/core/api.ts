import type { Language } from "@caretook/data/language";

import { ORPCError } from "@orpc/client";
import { common } from "@caretook/data/i18n";
import { data, redirect } from "react-router";
import { errorText } from "../i18n/errorText";
import { activeLanguage, textOf } from "../i18n/text";
import { signInUrl } from "./redirect";

export type FieldIssue = { path: string; message: string };
export type ActionResult = { ok: true } | { ok: false; error: string; issues: FieldIssue[] };
/** A refused action: what a form shows, with the fields it marks. */
export type Refusal = Extract<ActionResult, { ok: false }>;
/**
 * An action that adds a row: a save gives its id, so the sheet can open what it made. `entry`: the timeline entry
 * written with it, when there is one, for an Undo that takes both back. `beside`: what the same save made more,
 * as it was written: `links`, a medication's own tags and conditions, and `made`, the ids of the contacts, med
 * times and tags made with it. That Undo takes them back too, but for one used since, which stays and is said.
 */
export type CreateResult = { ok: true; id: string; entry?: string; beside?: SavedBeside } | Refusal;
/** Ids. */
export type MadeBeside = { contacts: string[]; medTimes: string[] };
export type SavedBeside = {
  links: { tagIds: string[]; conditionIds: string[] };
  made: MadeBeside & { tags: string[] };
};

/** A refusal with this message, marking the given fields (none by default). */
export const refuse = (error: string, issues: FieldIssue[] = []): Refusal => ({ ok: false, error, issues });

/** What a schema check fails with: its issues, each at a path of keys. */
export type SchemaFailure = { issues: { path: PropertyKey[]; message: string }[] };

/** A failed schema check as a refusal: the message, and each issue at its dotted path ("phones.0.number"). */
export const invalid = (message: string, error: SchemaFailure): Refusal =>
  refuse(
    message,
    error.issues.map(({ path, message }) => ({ path: path.map(String).join("."), message })),
  );

/**
 * Await an API call in a clientLoader. A lost session goes to sign-in;
 * missing or forbidden data is a 404 (don't reveal that it exists).
 */
export const load = async <T>(request: Request, call: Promise<T>): Promise<T> => {
  try {
    return await call;
  } catch (e) {
    if (e instanceof ORPCError) {
      if (e.code === "UNAUTHORIZED") throw redirect(signInUrl(request));
      if (e.code === "NOT_FOUND" || e.code === "FORBIDDEN") throw data("Not found", { status: 404 });
    }
    throw e;
  }
};

/**
 * Issues arrive in two shapes: our services send `path: "details.name"`,
 * while oRPC's input validation sends Standard Schema paths
 * (`["details", "name"]`, or `[{ key: "details" }, …]`). Both become "details.name".
 */
const issuePath = (path: unknown): string => {
  if (typeof path === "string") return path;
  if (!Array.isArray(path)) return "";
  return path
    .map((part: unknown) =>
      typeof part === "object" && part !== null && "key" in part ? String(part.key) : String(part),
    )
    .join(".");
};

/**
 * What a call refused for want of two-factor sign-in says: the server's words,
 * which tell the person how to go on. Null for every other error.
 */
export const twoFactorRefusal = (e: unknown, language: Language = activeLanguage()): string | null =>
  e instanceof ORPCError && (e.data as { code?: unknown } | undefined)?.code === "twoFactor:required"
    ? errorText(e, language)
    : null;

/** An API error as something a form can show, in `language`. Anything unexpected still throws. */
export const toActionResult = (e: unknown, language: Language = activeLanguage()): ActionResult => {
  if (!(e instanceof ORPCError)) throw e;
  const raw = (e.data as { issues?: { path?: unknown; message?: unknown }[] } | undefined)?.issues ?? [];
  const issues = raw.map((i) => ({
    path: issuePath(i.path),
    message: typeof i.message === "string" ? i.message : "",
  }));
  const message =
    e.code === "FORBIDDEN"
      ? (twoFactorRefusal(e, language) ?? textOf(common)("errors.forbidden", { lng: language }))
      : e.code === "UNAUTHORIZED"
        ? textOf(common)("errors.signedOut", { lng: language })
        : errorText(e, language);
  return { ok: false, error: message, issues };
};
