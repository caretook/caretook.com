import type { SessionUser } from "~/lib/auth/session";

import { refusal } from "../../../../../test/api";
import { TEST_USER } from "../../../../../test/fixtures";

// A tab still showing the test user while the cookie is already someone
// else's: they signed in from another tab, and nothing here has checked yet.

export const OTHER_USER: SessionUser = {
  id: "00000000-0000-4000-8000-0000000000b2",
  name: "Kemi Okafor",
  email: "kemi.okafor@example.com",
};

/** Better Auth's answer to who is signed in. */
export const sessionOf = ({ id, name, email }: SessionUser) => ({
  session: { id: "session-fictional", userId: id },
  user: { id, name, email, emailVerified: true },
});

/**
 * Sign the other person in, for every request from now on: a call that names
 * the test user is refused as the API does, and one that names nobody reaches
 * the test's `api` handlers, as the other person's. Only the first `answered`
 * questions about the session get an answer: the app's own check, answered,
 * reloads the page. Returns the procedures (and Better Auth paths) refused, and how often it was asked.
 */
export const switchSession = ({ answered = Infinity } = {}) => {
  const refused: string[] = [];
  let asked = 0;
  const answer = window.fetch.bind(window);
  window.fetch = (input, init) => {
    // Read as it is: a Request made from another takes its body.
    const request = input instanceof Request ? input : new Request(input, init);
    const { pathname } = new URL(request.url);
    if (pathname === "/api/auth/get-session")
      return asked++ < answered
        ? Promise.resolve(Response.json(sessionOf(OTHER_USER)))
        : Promise.reject(new TypeError("Failed to fetch"));
    const named = request.headers.get("x-caretook-user");
    if (named === null || named === OTHER_USER.id) return answer(input, init);
    if (pathname.startsWith("/api/auth/")) {
      refused.push(pathname);
      const unauthorized = { code: "UNAUTHORIZED", message: "Unauthorized" };
      return Promise.resolve(Response.json(unauthorized, { status: 401 }));
    }
    refused.push(pathname.slice("/rpc/".length).replaceAll("/", "."));
    return Promise.resolve(refusal("permissions:unauthenticated"));
  };
  return { refused, asked: () => asked };
};

/** A device's signed-in user that a later load finds to be the other person (a session check learned of them). */
export const switchableUser = () => {
  const user: SessionUser = { ...TEST_USER };
  return { user, learn: () => void Object.assign(user, OTHER_USER) };
};
