// The app's passkey sign-in through the system browser (./passkeyHandback.ts
// has the how and why). `startPasskeySignIn` is the sign-in page's button in
// the app; `finishPasskeySignIn` runs when the app is opened by the return link.

import { authClient } from "../auth/auth-client";
import { sessionChanged } from "../auth/sessionEpoch";
import { handbackCodeOf, handbackPageUrl, keepStarted, makeVerifier, takeStarted } from "./passkeyHandback";
import { isNativeApp, openExternal } from "./platform";

/** Open the handback page in the system browser, keeping the verifier for the return. */
export async function startPasskeySignIn(redirectTo: string, apiOrigin: string): Promise<void> {
  const { verifier, challenge } = await makeVerifier();
  keepStarted({ verifier, redirectTo, at: Date.now() });
  await openExternal(handbackPageUrl(apiOrigin, challenge));
}

/** What a return link came to: signed in (go to `redirectTo`), refused, or not the handback's link. */
export type Finished = { ok: true; redirectTo: string } | { ok: false; refused: boolean };

/**
 * The return link `url`: with a handback started on this device, its code and
 * the kept verifier for the session (the bearer token is kept by the auth
 * client). A link with no handback started here, an old one, or a code the
 * server refuses signs nobody in.
 */
export async function finishPasskeySignIn(url: URL): Promise<Finished> {
  const code = handbackCodeOf(url);
  if (!code) return { ok: false, refused: false };
  const started = takeStarted();
  void closeBrowser();
  if (!started) return { ok: false, refused: true };
  const { error } = await authClient.$fetch("/native-handback/redeem", {
    method: "POST",
    body: { code, verifier: started.verifier },
  });
  if (error) return { ok: false, refused: true };
  sessionChanged();
  return { ok: true, redirectTo: started.redirectTo };
}

/** Close the system browser the handback page was in (iOS; Android's closes as the app opens). */
async function closeBrowser() {
  if (!isNativeApp()) return;
  try {
    const { Browser } = await import("@capacitor/browser");
    await Browser.close();
  } catch (error) {
    // Already closed (the person closed it, or Android's went as the app opened) is the usual case.
    console.warn("Passkey sign-in: the system browser didn't close", error);
  }
}
