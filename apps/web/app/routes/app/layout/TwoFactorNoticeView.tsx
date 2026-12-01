import type { ApiOutputs } from "~/lib/core/rpc";
import type { SessionUser } from "~/lib/auth/session";

import { accountSettings } from "@caretook/data/i18n";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ShieldCheck } from "lucide-react";
import { Notice } from "~/components/ui";
import { ANNOUNCEMENT_REFETCH_MS } from "~/lib/admin/announcement";
import { appUrls } from "~/lib/app-shell/appUrls";
import { cachedSessionUser, onSessionUser } from "~/lib/auth/session";
import { formatDate, localTimeZone } from "~/lib/core/format";
import { rpc } from "~/lib/core/rpc";
import { useLanguage, useText } from "~/lib/i18n/useText";

type Asked = ApiOutputs["me"]["twoFactor"];

/**
 * What two-factor sign-in asks of `userId`, by the server's last answer; null
 * when it hasn't answered or couldn't be reached. Asked as `useAnnouncement`
 * asks: when /app mounts, when the browser comes back online, and on
 * navigation (`key`, the pathname) at most once a minute. Nothing is kept on
 * the device, and a call answered for someone else's session is refused.
 */
function useTwoFactorAsked(userId: string, key: string) {
  const [asked, setAsked] = useState<Asked | null>(null);
  const lastAsked = useRef(0);

  const ask = useCallback(
    (force: boolean) => {
      const at = Date.now();
      if (!force && at - lastAsked.current < ANNOUNCEMENT_REFETCH_MS) return;
      lastAsked.current = at;
      rpc.me.twoFactor(undefined, { context: { forUser: userId } }).then(setAsked, () => setAsked(null));
    },
    [userId],
  );

  useEffect(() => ask(false), [ask, key]);

  useEffect(() => {
    const online = () => ask(true);
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [ask]);

  return asked;
}

/** Whether two-factor is on for the session's user, as this page last learned; live. */
const useTwoFactorOn = (user: SessionUser) => {
  const loaded = user.twoFactorEnabled === true;
  return useSyncExternalStore(
    onSessionUser,
    () => {
      const cached = cachedSessionUser();
      return cached?.id === user.id ? cached.twoFactorEnabled === true : loaded;
    },
    () => loaded,
  );
};

/**
 * Tells an owner, admin or staff member without two-factor sign-in what will
 * wait from the date staff set, or waits already, with a link to where it's
 * turned on. Not dismissable; gone at once when they turn it on.
 */
export function TwoFactorNoticeView({ user, pathname }: { user: SessionUser; pathname: string }) {
  const t = useText(accountSettings);
  const language = useLanguage();
  const asked = useTwoFactorAsked(user.id, pathname);
  const on = useTwoFactorOn(user);
  const requirement = asked?.requirement;
  if (on || (requirement !== "grace" && requirement !== "required")) return null;
  const date = asked?.requiredFrom
    ? formatDate(asked.requiredFrom, "weekdayYear", localTimeZone(), language)
    : "";
  return (
    <div className="px-4 sm:px-6">
      <Notice
        tone="warning"
        icon={ShieldCheck}
        data-two-factor-notice={requirement}
        action={{ label: t("twoFactor.open"), to: appUrls.settings("account") }}
        className="mx-auto mt-2 max-w-2xl"
      >
        {requirement === "grace" ? t("twoFactor.grace", { date }) : t("twoFactor.required")}
      </Notice>
    </div>
  );
}
