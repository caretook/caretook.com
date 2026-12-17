import { z } from "zod";

// A problem report, as a signed-in person sends it from inside the app. Pure
// and client-safe: the app builds one, the API takes it and the service
// stores it, all through these schemas.

/** Where staff are with a report. */
export const PROBLEM_REPORT_STATUSES = ["new", "looking", "done"] as const;
export type ProblemReportStatus = (typeof PROBLEM_REPORT_STATUSES)[number];

/** The longest message (characters). */
export const PROBLEM_MESSAGE_MAX = 5000;

/** The largest picture, in bytes of JPEG (its base64 is a third longer). */
export const PROBLEM_PICTURE_MAX_BYTES = 2 * 1024 * 1024;

/** How long a report is kept after staff mark it done. */
export const PROBLEM_REPORT_KEEP_DAYS = 90;

/** What an error code may be (letters, digits, dots, colons, hyphens, underscores; at most 80), never an error's message. */
export const PROBLEM_ERROR_CODE_PATTERN = /^[A-Za-z0-9.:_-]{1,80}$/;

/** How many recent error codes go with a report. */
export const PROBLEM_ERROR_CODES_MAX = 5;

/** A browser's or system's own name ("Samsung Internet"), never a whole user agent. */
const productNameZSchema = z
  .string()
  .regex(/^[A-Za-z][A-Za-z ]{0,39}$/)
  .nullable();

/**
 * The technical details that go with a report, and nothing else: strict, and
 * each value too narrow for an address or an error's message. Only `screen`
 * refuses an id: `appVersion` and `errorCodes` would take one, so whoever
 * fills them keeps ids out.
 */
export const problemReportDetailsZSchema = z.strictObject({
  /** The build's short commit id, or `dev`. */
  appVersion: z.string().regex(/^[A-Za-z0-9.-]{1,40}$/),
  /** The kind of screen: a route's name (`groups/timeline/new-dose`). No digits, so no id fits. */
  screen: z
    .string()
    .max(80)
    .regex(/^[a-z]+(?:[/-][a-z]+)*$/),
  browser: productNameZSchema,
  os: productNameZSchema,
  online: z.boolean(),
  /** The sync state, and how many changes wait to upload. */
  sync: z.strictObject({
    state: z.enum(["unknown", "offline", "ok", "failing"]),
    waiting: z.int().min(0),
  }),
  /** The last few errors' codes (`timelineEntryService:invalid`), never their messages. */
  errorCodes: z.array(z.string().regex(PROBLEM_ERROR_CODE_PATTERN)).max(PROBLEM_ERROR_CODES_MAX),
});
export type ProblemReportDetails = z.infer<typeof problemReportDetailsZSchema>;

/**
 * A report as sent. The device makes the id, so a repeat is the same report;
 * lower-cased, as Postgres keeps it. A NUL is dropped from the message
 * (Postgres refuses one). The picture is a JPEG's base64: the service checks
 * its size and that it is one.
 */
export const problemReportSendZSchema = z.strictObject({
  id: z.uuid().toLowerCase(),
  /**
   * Which try at sending this report it is, from 1: the device raises it each
   * time it sends, so the server keeps the latest try, not the last to arrive.
   */
  attempt: z.int32().min(1),
  message: z
    .string()
    .overwrite((text) => text.replaceAll("\u0000", ""))
    .trim()
    .min(1)
    .max(PROBLEM_MESSAGE_MAX),
  details: problemReportDetailsZSchema,
  picture: z.base64().optional(),
  /**
   * Whether the sender ticked "You can send me an email": optional, so a
   * report an older app kept on the device still sends, as a no.
   */
  mayEmail: z.boolean().optional(),
});
export type ProblemReportSendInput = z.input<typeof problemReportSendZSchema>;

/** Staff: one page of the reports at a status. */
export const problemReportListZSchema = z.object({
  status: z.enum(PROBLEM_REPORT_STATUSES),
  page: z.number().int().min(1).max(100_000).default(1),
});
export type ProblemReportListInput = z.input<typeof problemReportListZSchema>;

/** Staff: where they now are with a report. */
export const problemReportStatusZSchema = z.object({
  id: z.uuid(),
  status: z.enum(PROBLEM_REPORT_STATUSES),
});
export type ProblemReportStatusInput = z.input<typeof problemReportStatusZSchema>;

/** What stands for the hidden part of a masked address. */
const HIDDEN = "\u2022\u2022\u2022";

/** `part`'s first character, then the hidden mark (`m•••`). */
const masked = (part: string) => `${[...part][0] ?? ""}${HIDDEN}`;

/**
 * An address with only its first letters and top-level domain left
 * (`maria@gmail.com` is `m•••@g•••.com`): enough to recognise, not to write to.
 */
export const maskEmail = (email: string) => {
  const at = email.lastIndexOf("@");
  if (at < 0) return masked(email);
  const domain = email.slice(at + 1);
  const dot = domain.lastIndexOf(".");
  const host = dot < 0 ? masked(domain) : `${masked(domain.slice(0, dot))}${domain.slice(dot)}`;
  return `${masked(email.slice(0, at))}@${host}`;
};

/** Letters and digits only, lower-cased: how a name is compared with an address. */
const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/**
 * A sender's name as staff may see it beside a masked address: masked too
 * when it gives the address away (it holds an @, or it is the address's part
 * before the @, as a demo visitor's name is).
 */
export const maskName = (name: string, email: string) => {
  const local = bare(email.slice(0, Math.max(0, email.lastIndexOf("@"))));
  return name.includes("@") || (local !== "" && bare(name) === local) ? masked(name.trim()) : name;
};
