import { PROBLEM_ERROR_CODE_PATTERN, PROBLEM_ERROR_CODES_MAX } from "@caretook/data/domain";

// The last few errors' codes, in memory, for a problem report's details: from
// failed calls (core/rpc.ts) and from the error screen. Never a message.

const codes: string[] = [];

const text = (value: unknown) => (typeof value === "string" ? value : undefined);

/** An oRPC error's `data.code`, else its `code`, else any error's `name`. */
const codeOf = (error: unknown) => {
  const { data, code, name } = (error ?? {}) as { data?: { code?: unknown }; code?: unknown; name?: unknown };
  return text(data?.code) ?? text(code) ?? text(name);
};

/** Notes an error's code. A code that doesn't fit the details' pattern, and an abort, are left out. */
export const noteError = (error: unknown) => {
  const code = codeOf(error);
  if (code === undefined || !PROBLEM_ERROR_CODE_PATTERN.test(code) || code === "AbortError") return;
  codes.push(code);
  if (codes.length > PROBLEM_ERROR_CODES_MAX) codes.shift();
};

/** The noted codes, the oldest first. */
export const recentErrorCodes = () => [...codes];
