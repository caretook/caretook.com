import { sessionChanged } from "./sessionEpoch";

/**
 * A Better Auth call's `fetchOptions`, naming the user it's for (fixed at
 * render), as `forUser` does on /rpc (lib/core/rpc.ts): the server refuses it
 * as signed out under anyone else's session (packages/auth namedUser.ts).
 */
export const forUser = (userId: string) => ({
  headers: { "x-caretook-user": userId },
  onError: ({ response }: { response: Response }) => {
    // The session may be someone else's: the next check asks the server, so sign-in isn't gone to and back.
    if (response.status === 401) sessionChanged();
  },
});
