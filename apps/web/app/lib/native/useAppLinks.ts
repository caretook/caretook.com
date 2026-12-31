import type { SignedIn } from "./push";

import { useEffect } from "react";
import { useNavigate } from "react-router";
import { appLinkTarget } from "./appLinks";
import { useBackButton } from "./backButton";
import { handbackCodeOf, HANDBACK_REFUSED } from "./passkeyHandback";
import { isNativeApp, onAppLink, onResume, tidySharedFiles } from "./platform";
import { keepPushToken, onPushTap } from "./push";
import { followPageTheme } from "./systemBars";

/**
 * In the app (the root's, native build only): each link the app is opened by.
 * The passkey handback's return (Android's; an iPhone's window answers itself) signs in and goes on where sign-in was headed;
 * a refused one goes back to sign-in, which says so. An invite, an access code,
 * an `/app` link or an emailed sign-in or reset link opens that screen, and so does a tapped reminder push. A
 * phone with reminders on keeps its push token saved, and old shared files are
 * deleted as the app starts and comes back.
 * Nothing on the web. The handback's
 * finish (with the auth client) loads only when its link comes: the root's
 * chunk stays small.
 */
export function useAppLinks() {
  const navigate = useNavigate();
  useEffect(
    () =>
      onAppLink((url) => {
        const apiOrigin = import.meta.env.VITE_API_ORIGIN ?? "";
        const target = appLinkTarget(url, apiOrigin);
        if (target) return void navigate(target);
        if (!handbackCodeOf(url, apiOrigin)) return;
        void import("./passkeySignIn").then(async ({ finishPasskeySignIn }) => {
          const finished = await finishPasskeySignIn(url, apiOrigin);
          if (finished.ok) return navigate(finished.redirectTo, { replace: true });
          if (finished.refused) return navigate("/sign-in", { state: HANDBACK_REFUSED });
        });
      }),
    [navigate],
  );
  useEffect(() => onPushTap((path) => void navigate(path)), [navigate]);
  // Shared files past their day go without waiting for another share.
  useEffect(() => {
    if (!isNativeApp()) return;
    void tidySharedFiles();
    return onResume(() => void tidySharedFiles());
  }, []);
  // The API client loads only when there is a token to save.
  useEffect(
    () =>
      keepPushToken(
        (device, signal) => import("../core/rpc").then(({ rpc }) => rpc.push.device.keep(device, { signal })),
        whoSignsIn,
      ),
    [],
  );
}

/** Who is signed in now and at each session check. The session's code, which /app loads anyway, isn't the root's. */
const whoSignsIn: SignedIn = (fn) => {
  let stopped = false;
  let stop = () => {};
  import("../auth/session").then(
    ({ cachedSessionUser, onSessionUser }) => {
      if (stopped) return;
      const tell = () => {
        const user = cachedSessionUser();
        if (user) fn(user.id);
      };
      stop = onSessionUser(tell);
      tell();
    },
    (e: unknown) => console.error("Couldn't follow who signs in", e),
  );
  return () => {
    stopped = true;
    stop();
  };
};

/** `useAppLinks`, Android's Back and the marks over the page, as the root's component (loaded lazily there: root.tsx). */
export function AppLinks() {
  useAppLinks();
  useBackButton();
  useEffect(followPageTheme, []);
  return null;
}
