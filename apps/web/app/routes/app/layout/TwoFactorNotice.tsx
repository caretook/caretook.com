import type { TwoFactorNoticeView } from "./TwoFactorNoticeView";

import { useEffect, useState } from "react";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";

type Props = Parameters<typeof TwoFactorNoticeView>[0];

/**
 * The notice that two-factor sign-in is needed, its code and call kept out of
 * the first load (TwoFactorNoticeView.tsx). If its chunk can't load the page
 * goes on without it, trying again on navigation and back online, as its call does.
 */
export function TwoFactorNotice(props: Props) {
  const [View, setView] = useState<typeof TwoFactorNoticeView>();
  const { pathname } = props;
  useEffect(() => {
    if (View) return;
    const load = () =>
      void optionalChunk(() => import("./loadTwoFactorNotice").then((m) => m.default())).then(
        (m) => setView(() => m.TwoFactorNoticeView),
        () => {},
      );
    load();
    window.addEventListener("online", load);
    return () => window.removeEventListener("online", load);
  }, [View, pathname]);
  return View && <View {...props} />;
}
