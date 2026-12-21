import { useEffect } from "react";
import { useNavigate } from "react-router";
import { appLinkTarget } from "./appLinks";
import { HANDBACK_REFUSED } from "./passkeyHandback";
import { finishPasskeySignIn } from "./passkeySignIn";
import { onAppLink } from "./platform";

/**
 * In the app (the root's, native build only): each link the app is opened by.
 * The passkey handback's return signs in and goes on where sign-in was headed;
 * a refused one goes back to sign-in, which says so. An invite, an access code
 * or an `/app` link opens that screen. Nothing on the web.
 */
export function useAppLinks() {
  const navigate = useNavigate();
  useEffect(
    () =>
      onAppLink((url) => {
        const target = appLinkTarget(url);
        if (target) return void navigate(target);
        void finishPasskeySignIn(url).then((finished) => {
          if (finished.ok) return navigate(finished.redirectTo, { replace: true });
          if (finished.refused) return navigate("/sign-in", { state: HANDBACK_REFUSED });
        });
      }),
    [navigate],
  );
}
