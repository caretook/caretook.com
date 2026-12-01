import { frame, setup } from "@caretook/data/i18n";
import { useEffect, useReducer } from "react";
import { useLocation, useParams } from "react-router";
import { installSteps } from "~/components/install/installCopy";
import { dismissToast, toast } from "~/components/ui";
import { exitingKey } from "~/components/ui/toastQueue";
import { appUrls } from "~/lib/app-shell/appUrls";
import { promptInstall, useInstallWay, usePromptAsked } from "~/lib/app-shell/install";
import { installTipDismissed, saveSettings, useCachedSettings, useSettingsKnown } from "~/lib/app-shell/me";
import { onSetupPage } from "~/lib/app-shell/setupNudges";
import { useText } from "~/lib/i18n/useText";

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

/**
 * The install tip: a toast, with no time limit, that says how to put the app
 * on this device's home screen (the browser's prompt behind Install, or the
 * browser's steps), until it's dismissed for this sign-in or never wanted again. Only
 * its x dismisses it, and opening the setup or welcome install page, which
 * says the same, or refusing the prompt its Install opened; closing because it no longer applies, or over a setup page,
 * doesn't. It stays away while the browser's prompt is up, unanswered. Never is the account's (`installTip`).
 */
export function useInstallTip(userId: string) {
  const t = useText(frame);
  const tSetup = useText(setup);
  const way = useInstallWay();
  const asked = usePromptAsked();
  const known = useSettingsKnown(userId);
  const never = useCachedSettings(userId).installTip === "never";
  const { groupId } = useParams();
  const { pathname } = useLocation();
  const [, bump] = useReducer((n: number) => n + 1, 0);

  const path = pathname.replace(/\/+$/, "");
  const onInstallPage =
    !!groupId && (path === appUrls.setupInstall(groupId) || path === appUrls.welcomeInstall(groupId));
  useEffect(() => {
    if (onInstallPage) keepDismissed(userId);
  }, [onInstallPage, userId]);

  // Read each render: another tab may have dismissed it since.
  const applies =
    known && !never && !(groupId && onSetupPage(pathname, groupId)) && !isDismissed(userId) ? way : null;
  const shown = applies === "prompt" && asked ? null : applies;

  useEffect(() => {
    if (!shown) return;
    // A close of ours or by an action: any other one is the x.
    let ours = false;
    const id = toast({
      message:
        shown === "prompt"
          ? t("install.prompt")
          : t("install.steps", { steps: installSteps(shown, tSetup).join(" ") }),
      action:
        shown === "prompt"
          ? {
              label: t("install.install"),
              onAction: () => {
                ours = true;
                promptInstall(() => keepDismissed(userId));
              },
            }
          : undefined,
      secondAction: {
        label: t("install.never"),
        onAction: () => {
          ours = true;
          void saveSettings(userId, { installTip: "never" }).catch(() => undefined);
        },
      },
      timeout: null,
      data: { "data-install-tip": shown },
      onClose: () => {
        if (ours) return;
        keepDismissed(userId);
        bump();
      },
    });
    // Still fading out after its x: that was a dismissal, whatever closes it now.
    const keepIfFading = () => {
      if (!ours && exitingKey() === id) keepDismissed(userId);
    };
    window.addEventListener("pagehide", keepIfFading);
    return () => {
      window.removeEventListener("pagehide", keepIfFading);
      keepIfFading();
      ours = true;
      // One fading out closes itself: closing it again would cut its fade.
      if (exitingKey() !== id) dismissToast(id);
    };
  }, [shown, userId, t, tSetup]);
}

/** Runs `useInstallTip`; draws nothing. A component, so the frame can load it off its first load. */
export function InstallTip({ userId }: { userId: string }) {
  useInstallTip(userId);
  return null;
}
