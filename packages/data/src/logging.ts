import { isError } from "./errors";

// Server logs are a copy of what we print, kept by the host (a vendor), so
// they carry codes and ids only, never care data (security review S-8).
//
// For an AppError: its code, never its message (callers can pass one built
// from values), `meta` (it holds the failing values and validation issues)
// or `cause`'s message. For anything else (a pg error, a thrown Error): the
// class name, a code when it's a constant (`23505`, `ECONNREFUSED`), and the
// stack frames without the message's lines, because messages carry values
// (pg's "Key (email)=(…) already exists"). Frames are file paths and function
// names, which are ours.

/** What a log line may say besides the error. Ids only, never values. */
export type LogFields = {
  /** The oRPC procedure, as its path (`careGroup.create`). */
  procedure?: string;
  /** The signed-in user's id. */
  actorId?: string | null;
  /** The care group the request was about, when known. */
  groupId?: string | null;
  /** The row the work was on (an outbox row, a document). */
  recordId?: string | null;
  /** A notification's registry name (`magicLink`), never its data. */
  notification?: string;
  attempts?: number;
};

const FIELD_KEYS: Record<keyof LogFields, string> = {
  procedure: "procedure",
  actorId: "actor",
  groupId: "group",
  recordId: "id",
  notification: "notification",
  attempts: "attempts",
};

const MAX_FRAMES = 8;
const MAX_CAUSES = 3;

/** A constant-looking code (SQLSTATE, errno names), never free text. */
const SAFE_CODE = /^[A-Z0-9_]{1,40}$/;

const className = (error: unknown) => {
  if (error === null) return "null";
  if (typeof error !== "object") return typeof error;
  const name = (error as { constructor?: { name?: unknown } }).constructor?.name;
  return typeof name === "string" && name ? name : "Object";
};

/** A frame's place: a path or URL with a line and column, or one of V8's own. */
const FRAME_PLACE = String.raw`(?:(?:/|[a-z][\w+.-]+:|[A-Z]:\\).*:\d+:\d+|eval at .+, <anonymous>:\d+:\d+|native|<anonymous>|index \d+)`;

/** A whole frame line, as V8 prints it. */
const FRAME = new RegExp(String.raw`^ {4}at (?:.+ \(${FRAME_PLACE}\)|(?:async )?${FRAME_PLACE})$`);

/** A class name, never free text. */
const SAFE_NAME = /^[A-Za-z_$][\w$]*$/;

/**
 * The names a stack's header can start with: the error's own, or a class's it
 * extends (the header is written at the throw, often before `name` is set),
 * each also as Node prints it, with a code or a DOMException's name.
 */
const headerNamesOf = (error: Error) => {
  const names = new Set<unknown>([error.name]);
  for (let at: unknown = Object.getPrototypeOf(error); at; at = Object.getPrototypeOf(at)) {
    // Not `at.name`: a getter (DOMException's) throws on its prototype.
    names.add(Object.getOwnPropertyDescriptor(at, "name")?.value).add(className(at));
  }
  const safe = [...names].filter((name): name is string => typeof name === "string" && SAFE_NAME.test(name));
  const code = (error as { code?: unknown }).code;
  const labels = [error.name, code].filter((label) => typeof label === "string");
  return safe.flatMap((name) => [name, ...labels.map((label) => `${name} [${label}]`)]);
};

/**
 * `stack` after its header (the name, then the message unless it was empty
 * when the stack was made), or undefined when the header isn't there: a
 * message changed since can't be told apart from frames.
 */
const afterHeader = (error: Error, stack: string) => {
  for (const name of headerNamesOf(error)) {
    for (const header of [`${name}: ${error.message}\n`, `${name}\n`]) {
      if (stack.startsWith(header)) return stack.slice(header.length);
    }
  }
  return undefined;
};

/**
 * Stack frames only, never a line of the message. All or none: a line that
 * isn't a frame may be the rest of a message that was cut short after the
 * throw, so nothing beside it is trusted either.
 */
const framesOf = (error: unknown) => {
  const stack = error instanceof Error ? error.stack : undefined;
  if (!(error instanceof Error) || typeof stack !== "string") return [];
  const lines = afterHeader(error, stack)?.trimEnd().split("\n") ?? [];
  return lines.every((line) => FRAME.test(line)) ? lines.slice(0, MAX_FRAMES) : [];
};

const describeOne = (error: unknown) => {
  if (isError(error)) return `code=${String(error.code)}`;
  const code = (error as { code?: unknown } | null)?.code;
  const safe = typeof code === "string" && SAFE_CODE.test(code) ? `(${code})` : "";
  return `error=${className(error)}${safe}`;
};

/** `error`'s causes, nearest first, at most `MAX_CAUSES`. */
const causesOf = (error: unknown) => {
  const causes: unknown[] = [];
  let cause = error instanceof Error ? error.cause : undefined;
  while (cause !== undefined && cause !== null && causes.length < MAX_CAUSES) {
    causes.push(cause);
    cause = cause instanceof Error ? cause.cause : undefined;
  }
  return causes;
};

/**
 * The log line for `error`: `[caretook] <event> code=… procedure=… actor=…`,
 * then causes and stack frames on the lines below. `event` must be a fixed
 * string (never built from values).
 */
export const formatErrorLog = (event: string, error: unknown, fields: LogFields = {}) => {
  const parts = [`[caretook] ${event}`, describeOne(error)];
  for (const [key, label] of Object.entries(FIELD_KEYS) as [keyof LogFields, string][]) {
    const value = fields[key];
    if (value !== undefined && value !== null && value !== "") parts.push(`${label}=${String(value)}`);
  }
  const lines = [parts.join(" "), ...framesOf(error)];
  for (const cause of causesOf(error)) lines.push(`  caused by ${describeOne(cause)}`, ...framesOf(cause));
  return lines.join("\n");
};

/** Log `error` to the server's log with codes and ids only (see above). */
export const logError = (event: string, error: unknown, fields?: LogFields) => {
  console.error(formatErrorLog(event, error, fields));
};

/**
 * Log a write the server dropped on purpose (no error, nothing for the device
 * to see): `[caretook] <event> actor=… group=… id=…`. `event` must be a fixed
 * string; the fields are ids only, as for `logError`.
 */
export const logSkip = (event: string, fields: LogFields = {}) => {
  const parts = [`[caretook] ${event}`];
  for (const [key, label] of Object.entries(FIELD_KEYS) as [keyof LogFields, string][]) {
    const value = fields[key];
    if (value !== undefined && value !== null && value !== "") parts.push(`${label}=${String(value)}`);
  }
  console.warn(parts.join(" "));
};

/**
 * Log a server setting that is missing or malformed: `[caretook] <event>`.
 * `event` must be a fixed string, never the setting's value.
 */
export const logConfigWarning = (event: string) => {
  console.warn(`[caretook] ${event}`);
};

/** A schema identifier (a constraint's or a table's name), never free text. */
const SAFE_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;

/** `describeOne`, with the constraint and table pg names. */
const describeWithNames = (error: unknown) => {
  const names = (["constraint", "table"] as const).flatMap((key) => {
    const value = (error as Partial<Record<typeof key, unknown>> | null)?.[key];
    return typeof value === "string" && SAFE_IDENTIFIER.test(value) ? [`${key}=${value}`] : [];
  });
  return [describeOne(error), ...names].join(" ");
};

/**
 * A CLI script's failure, for a terminal or a public Action log: an AppError's
 * code and message, anything else's class and code, then each cause's class,
 * code, constraint and table. No stack: a script's failure is named by its code.
 *
 * An AppError's message is fixed text, or one a caller of `newError` built; it
 * is never taken from its cause. Code a script runs must not build one from values.
 */
export const formatFailure = (name: string, error: unknown) => {
  const what = isError(error) ? `[${String(error.code)}] ${error.message}` : describeWithNames(error);
  const causes = causesOf(error).map((cause) => `  caused by ${describeWithNames(cause)}`);
  return [`❌ ${name} failed: ${what}`, ...causes].join("\n");
};
