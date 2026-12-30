// A sign-out tells this browser's other tabs, which share its cookies: a passkey
// sign-in on its way in one of them would sign the person in again with a late
// answer (signInWithPasskey.ts).

const CHANNEL = "caretook:signed-out";

/** Tell the other tabs that `userId` (null: nobody in particular) signs out. */
export const tellSignedOut = (userId: string | null) => {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({ userId });
  channel.close();
};

/**
 * Runs `fn` when another tab signs out, unless that was someone else than
 * `userId` (not given: any sign-out). Returns how to stop listening.
 */
export const onSignedOut = (userId: string | undefined, fn: () => void) => {
  if (typeof BroadcastChannel === "undefined") return () => undefined;
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = ({ data }: MessageEvent<{ userId: string | null }>) => {
    if (!userId || !data.userId || data.userId === userId) fn();
  };
  return () => channel.close();
};
