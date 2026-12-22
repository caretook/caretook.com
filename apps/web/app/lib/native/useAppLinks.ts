import { useEffect } from "react";
import { useNavigate } from "react-router";
import { appLinkTarget } from "./appLinks";
import { handbackCodeOf, HANDBACK_REFUSED } from "./passkeyHandback";
import { onAppLink } from "./platform";
import { keepPushToken, onPushTap } from "./push";

/**
 * In the app (the root's, native build only): each link the app is opened by.
 * The passkey handback's return (Android's; an iPhone's window answers itself) signs in and goes on where sign-in was headed;
 * a refused one goes back to sign-in, which says so. An invite, an access code
 * or an `/app` link opens that screen, and so does a tapped reminder push. A
 * phone with reminders on keeps its push token saved.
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
        const apiOrigin = import.meta.env.VITE_API_ORIGIN ?? "";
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
  // The API client loads only when there is a token to save.
  useEffect(
    () => keepPushToken((device) => import("../core/rpc").then(({ rpc }) => rpc.push.device.turnOn(device))),
    [],
  );
}

/** `useAppLinks` as the root's component (loaded lazily there: root.tsx). */
export function AppLinks() {
  useAppLinks();
  return null;
}
