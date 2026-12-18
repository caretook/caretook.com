import type { AppCaller, AppError } from "@caretook/data";
import type { APP_API_SCOPE } from "@caretook/auth";
import type { z } from "zod";
import type { UserLimitName } from "../../rateLimit";

// What a row of the apps' API table is (endpoints.ts has the table).

/** The API's version prefix, under our origin. */
export const APP_API_BASE = "/api/v1";

/**
 * What a call needs: `public`, nothing (the description); `token`, any valid
 * app token for the API; `app_groups`, a token holding that scope.
 */
export type AppEndpointAccess = "public" | "token" | typeof APP_API_SCOPE;

/** A row's `userLimit` used up: the handler returns it, and the call is a 429 with `retry-after`. */
export class UserLimitReached {
  constructor(readonly retryAfter: number) {}
}

/**
 * What a handler gets: the caller (null only for `public` rows), the path's
 * ids, the table served, our origin, and `countUserLimit`, which counts the
 * call against its row's `userLimit` (null while within it; nothing to count
 * for a row without one).
 */
export type AppCallContext = {
  caller: AppCaller | null;
  params: Readonly<Record<string, string>>;
  endpoints: readonly AppEndpoint[];
  origin: string;
  countUserLimit: () => Promise<UserLimitReached | null>;
};

/** One row of the table. Path ids are written `{name}` and are always UUIDs. */
export type AppEndpoint<I extends z.ZodType = z.ZodType, O extends z.ZodType = z.ZodType> = {
  /** A stable name: the OpenAPI `operationId`, and the endpoint in logs. */
  id: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  summary: string;
  description?: string;
  access: AppEndpointAccess;
  /** The JSON body's schema; none: the body is ignored. */
  input?: I;
  /** The answer's schema (unknown fields are dropped); null with a 204. */
  output: O | null;
  status: 200 | 201 | 204;
  /**
   * A per-person count (rateLimit.ts's USER_LIMITS) the call also counts
   * against, shared with Caretook's own calls of its kind; past it, a 429.
   * The handler counts it (`ctx.countUserLimit()`) once the call has passed
   * its checks, just before it acts, so a refused call uses none of it.
   */
  userLimit?: Exclude<UserLimitName, "default">;
  /** `Cache-Control` on a success; else `no-store`. */
  cacheControl?: string;
  handler: (
    input: z.output<I>,
    ctx: AppCallContext,
  ) => Promise<z.input<O> | AppError | UserLimitReached | null>;
};

/** Keeps a row's input and output types through to its handler. */
export const defineEndpoint = <I extends z.ZodType = z.ZodUndefined, O extends z.ZodType = z.ZodType>(
  endpoint: AppEndpoint<I, O>,
) => endpoint as unknown as AppEndpoint;

/** The caller of a row that needs a token (the handler never runs one without it). */
export const callerOf = (ctx: AppCallContext) => {
  if (!ctx.caller) throw new Error("app API: a token row ran without a caller");
  return ctx.caller;
};
