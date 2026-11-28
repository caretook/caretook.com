import type { ErrorCode } from "../errors";

import { newError } from "../errors";

// A service's refusal of input that fails its Zod schema: the service's
// `…:invalid` code, with each issue's path joined by dots beside its message.
// Every service builds this error the same way; build it here.

/** A registered `…:invalid` error code. */
export type InvalidCode = Extract<ErrorCode, `${string}:invalid`>;

type Issue = { readonly path: readonly PropertyKey[]; readonly message: string };

/** A Zod error, or anything carrying its issues, or the issues themselves. */
export type InvalidSource = { readonly issues: readonly Issue[] } | readonly Issue[];

/** The issues as the error's meta carries them: `path` joined by dots. */
export const issuesOf = (source: InvalidSource): { path: string; message: string }[] =>
  ("issues" in source ? source.issues : source).map(({ path, message }) => ({
    path: path.join("."),
    message,
  }));

/** The `code` error for a failed parse, with its issues in `meta.issues`. */
export const invalid = <C extends InvalidCode>(code: C, error: InvalidSource) =>
  newError({ code, meta: { issues: issuesOf(error) } });
