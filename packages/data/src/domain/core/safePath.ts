// Which address a sign-in may go on to. Pure: the pages that lead on and the
// sign-in email's link (`signInLinkPath`) read the same rule, so they agree.

const probeOrigin = "https://caretook.invalid";

/** Control characters (browsers drop tab, CR and LF from URLs, so `/\t/evil.com` is `//evil.com`) or a backslash. */
const hasUnsafeCharacter = (to: string) => {
  for (let i = 0; i < to.length; i++) {
    const code = to.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code === 0x5c) return true;
  }
  return false;
};

/** `to` when it is a same-site path, which then always parses as a URL; anything else gives `fallback`. */
export const safePath = (to: string | null | undefined, fallback: string) => {
  if (!to?.startsWith("/") || to.startsWith("//") || hasUnsafeCharacter(to)) return fallback;
  try {
    return new URL(to, probeOrigin).origin === probeOrigin ? to : fallback;
  } catch {
    return fallback;
  }
};
