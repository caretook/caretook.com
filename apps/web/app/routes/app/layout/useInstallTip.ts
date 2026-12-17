import { frame } from "@caretook/data/i18n";
import { useEffect, useReducer, useState } from "react";
import { useLocation, useParams } from "react-router";
import { dismissToast, toast } from "~/components/ui";
import { isExiting } from "~/components/ui/toastQueue";
import { appUrls } from "~/lib/app-shell/appUrls";
import { promptInstall, useInstallWay, usePromptAsked } from "~/lib/app-shell/install";
import { installTipDismissed, saveSettings, useCachedSettings, useSettingsKnown } from "~/lib/app-shell/me";
import { useInSetupFlow } from "~/lib/app-shell/setupFlow";
import { useText } from "~/lib/i18n/useText";
import { onDemo } from "~/lib/marketing/noindex";

/** Under the settings cache's prefix, so signing out (`forgetSettings`) clears it. */
const dismissedKey = (userId: string) => `caretook:settings:${userId}:install-tip`;

const isDismissed = (userId: string) => {
  if (installTipDismissed.has(userId)) return true;
  try {
    return localStorage.getItem(dismissedKey(userId)) !== null;
  } catch {
    return false;
  }
};

const keepDismissed = (userId: string) => {
  try {
    localStorage.setItem(dismissedKey(userId), "1");
  } catch {
    installTipDismissed.add(userId);
  }
};

/** Where the tip shows: `/app`, a group's timeline, and a sheet over it. */
const onTipPage = (path: string, groupId: string | undefined) => {
  if (path === "/app") return true;
  if (!groupId) return false;
  const timeline = appUrls.timeline(groupId);
  return path === timeline || path.startsWith(`${timeline}/`);
};

/**
 * The install tip: a toast, with no time limit, one line that offers to put the app
 * on this device's home screen (the browser's prompt behind Install, or Show me how, which
 * opens the browser's steps in a sheet and counts as seen), until it's dismissed for this sign-in or never wanted again. Only
 * its x and Show me how dismiss it, and opening the setup install page or the welcome while this device can install, which
 * says the same, or refusing the prompt its Install opened; closing because it no longer applies, or over a setup page,
 * doesn't. It shows only on `/app` and the group's timeline (a sheet over it too). It stays away while the browser's prompt is up, unanswered. Never is the account's (`installTip`).
 * The demo (`onDemo`) never offers it: a visitor's copy is temporary.
 * Returns whether the steps' sheet is open (opening another page closes it), and how to close it.
 */
export function useInstallTip(userId: string) {
  const t = useText(frame);
  const way = useInstallWay();
  const asked = usePromptAsked();
  const known = useSettingsKnown(userId);
  const never = useCachedSettings(userId).installTip === "never";
  const { groupId } = useParams();
  const { pathname } = useLocation();
  const inFlow = useInSetupFlow(groupId);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [stepsOpen, setStepsOpen] = useState(false);

  const path = pathname.replace(/\/+$/, "");
  const onInstallPage =
    !!groupId &&
    (path === appUrls.setupInstall(groupId) || (path === appUrls.welcome(groupId) && way !== null));
  useEffect(() => {
    if (onInstallPage) keepDismissed(userId);
  }, [onInstallPage, userId]);

  // The frame, and so the tip, outlives the page: leaving it (Back included) closes the steps.
  useEffect(() => () => setStepsOpen(false), [pathname]);

  // Read each render: another tab may have dismissed it since.
  const wanted = known && !never && !onDemo() && !isDismissed(userId);
  const applies = wanted && !inFlow && onTipPage(path, groupId) ? way : null;
  const shown = applies === "prompt" && asked ? null : applies;

  useEffect(() => {
    if (!shown) return;
    // A close of ours or by an action: any other one is the x.
    let ours = false;
    const id = toast({
      message: t("install.prompt"),
      action:
        shown === "prompt"
          ? {
              label: t("install.install"),
              onAction: () => {
                ours = true;
                promptInstall(() => keepDismissed(userId));
              },
            }
          : {
              label: t("install.how"),
              onAction: () => {
                ours = true;
                keepDismissed(userId);
                setStepsOpen(true);
              },
            },
      secondAction: {
        label: t("install.never"),
        onAction: () => {
          ours = true;
          void saveSettings(userId, { installTip: "never" }).catch(() => undefined);
        },
      },
      timeout: null,
      nudge: true,
      data: { "data-install-tip": shown },
      onClose: () => {
        if (ours) return;
        keepDismissed(userId);
        bump();
      },
    });
    // Still fading out after its x: that was a dismissal, whatever closes it now.
    const keepIfFading = () => {
      if (!ours && isExiting(id)) keepDismissed(userId);
    };
    window.addEventListener("pagehide", keepIfFading);
    return () => {
      window.removeEventListener("pagehide", keepIfFading);
      keepIfFading();
      ours = true;
      dismissToast(id);
    };
  }, [shown, userId, t]);
  return { stepsOpen, closeSteps: () => setStepsOpen(false) };
}
