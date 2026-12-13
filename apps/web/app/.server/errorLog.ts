// What the server entry (entry.server.tsx) prints for an error: through
// `logError`, so a code or class and stack frames, never a message or value.
// No path, URL or params either: ids and tokens ride in them. Each error
// logged is also counted for the health check (`countServerError`).
import { waitUntil } from "@vercel/functions";
import { isRouteErrorResponse } from "react-router";

import { countServerError, logError } from "./data";

/**
 * React Router sets this only while its build prerenders pages (the native
 * shell, the marketing site) in the build's own process. Never on a server.
 */
const isBuildRequest = () => process.env.IS_RR_BUILD_REQUEST === "yes";

/** The error a React Router ErrorResponse wraps, when it has one. */
const causeOf = (error: unknown): unknown => {
  const wrapped = isRouteErrorResponse(error) ? (error as { error?: unknown }).error : undefined;
  return wrapped ?? error;
};

const log = (event: string, error: unknown, request: Request) => {
  // The client went away, so what fails is ours to ignore (React Router's default does too).
  if (request.signal.aborted) return;
  if (isBuildRequest()) {
    // Raw, unlike a server's log: it's the build's output, it says why the
    // prerender failed, and no request or care data exists at build.
    console.error(causeOf(error));
    return;
  }
  // A 4xx is the caller's and isn't logged, as in packages/api's `logFailures`.
  if (isRouteErrorResponse(error) && error.status < 500) return;
  logError(event, causeOf(error));
  // Never throws; on Vercel `waitUntil` keeps the function alive until it's written.
  const counted = countServerError();
  if (process.env.VERCEL) waitUntil(counted);
};

/** An error React met inside a boundary while rendering a document whose shell succeeded. */
export const logRenderError = (error: unknown, request: Request) => log("web: render failed", error, request);

/** An error React Router caught: a loader's, an action's or a document's. */
export const logRequestError = (error: unknown, request: Request) =>
  log("web: request failed", error, request);
