/**
 * A Better Auth call's `fetchOptions` naming nobody, as `forUser` names a
 * user: refused under any session (packages/auth namedUser.ts). Its own
 * module, not forUser.ts, which the app shell loads.
 */
export const FOR_NOBODY = { headers: { "x-caretook-user": "nobody" } };
