import { useEffect } from "react";
import { useNavigate } from "react-router";
import { appLinkTarget } from "./appLinks";
import { handbackCodeOf, HANDBACK_REFUSED } from "./passkeyHandback";
import { onAppLink } from "./platform";
import { onPushTap } from "./push";

/**
 * In the app (the root's, native build only): each link the app is opened by.
 * The passkey handback's return signs in and goes on where sign-in was headed;
 * a refused one goes back to sign-in, which says so. An invite, an access code
 * or an `/app` link opens that screen, and so does a tapped reminder push.
 * Nothing on the web. The handback's
 * finish (with the auth client) loads only when its link comes: the root's
 * chunk stays small.
 */
export function useAppLinks() {
  const navigate = useNavigate();
  useEffect(
    () =>
      onAppLink((url) => {
        const target = appLinkTarget(url);
        if (target) return void navigate(target);
        if (!handbackCodeOf(url)) return;
        void import("./passkeySignIn").then(async ({ finishPasskeySignIn }) => {
          const finished = await finishPasskeySignIn(url);
          if (finished.ok) return navigate(finished.redirectTo, { replace: true });
          if (finished.refused) return navigate("/sign-in", { state: HANDBACK_REFUSED });
        });
      }),
    [navigate],
  );
  useEffect(() => onPushTap((path) => void navigate(path)), [navigate]);
}

/** `useAppLinks` as the root's component (loaded lazily there: root.tsx). */
export function AppLinks() {
  useAppLinks();
  return null;
}
