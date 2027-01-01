import { unreached } from "./authMessages";
import { withTimeout } from "./sessionRules";

/** How long the server has to answer a sign-in: longer than a session check, as a slow one that works is worth it. */
export const SIGN_IN_ANSWER_MS = 20_000;

/**
 * A sign-in request's answer, as one with no connection when it never reached the server or had no answer in time. At
 * the limit it is called off by its signal: an answer coming later signs nobody in on a page that has gone on. Where
 * the server had signed them in all the same, the next load finds that session.
 */
export const answerOf = <T>(ask: (fetchOptions: { signal: AbortSignal }) => Promise<T>) => {
  const late = new AbortController();
  return withTimeout(ask({ signal: late.signal }).catch(unreached), SIGN_IN_ANSWER_MS, () => {
    late.abort();
    return unreached(new TypeError("No answer in time"));
  });
};
