import { appUrls } from "~/lib/app-shell/appUrls";
import { useInstallWay } from "~/lib/app-shell/install";

/**
 * Where the welcome's last page (Try Jot, or the welcome for a role that can't
 * log) goes on Next: the install page when this device can install the app,
 * else the Timeline.
 */
export const useAfterWelcome = (groupId: string): string =>
  useInstallWay() === null ? appUrls.timeline(groupId) : appUrls.welcomeInstall(groupId);
