import type { MenuEntry } from "~/components/ui";

import { ListChecks } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { frame } from "@caretook/data/i18n";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useSetupFacts } from "~/lib/app-shell/gettingStarted.sync";
import { firstUnfinishedStep, setsUpGroup } from "~/lib/app-shell/groupSetup";
import { onSetupPage } from "~/lib/app-shell/setupNudges";
import { useText } from "~/lib/i18n/useText";

/** The group menu's "Finish setting up": its item, and what it opens as a destination from `pathname`; both empty without one. */
export type SetupMenu = {
  items: readonly MenuEntry[];
  destinations: (pathname: string) => readonly string[];
};

const NONE: SetupMenu = { items: [], destinations: () => [] };

/** The group menu's button while its menu is open. */
const OPEN_MENU = '[data-region="group"] [data-menu-trigger][aria-expanded="true"]';

/**
 * Tells the group menu its "Finish setting up", live: for the person who sets
 * the group up while a step is left, else none. A menu opened
 * before the first answer keeps its rows until it closes, so none moves under
 * a finger. Renders nothing. Its own chunk, off the /app shell.
 */
export function SetupMenuStep({
  groupId,
  userId,
  role,
  onMenu,
}: {
  groupId: string;
  userId: string;
  role: string | null;
  onMenu: (menu: SetupMenu) => void;
}) {
  const t = useText(frame);
  const facts = useSetupFacts(groupId, userId)?.setup;
  const step = facts && setsUpGroup({ userId, role, facts }) ? firstUnfinishedStep(facts) : null;
  const known = !!facts;
  const answered = useRef(false);

  useLayoutEffect(() => {
    if (!known) return;
    const tell = () => {
      answered.current = true;
      if (!step) return onMenu(NONE);
      const href = appUrls.setup(groupId, step);
      onMenu({
        items: [{ id: "finish-setup", label: t("group.finishSetup"), icon: ListChecks, href }],
        // Moves between the setup pages are theirs to show.
        destinations: (pathname) => (onSetupPage(pathname, groupId) ? [] : [href]),
      });
    };
    const trigger = answered.current ? null : document.querySelector(OPEN_MENU);
    if (!trigger) return tell();
    const observer = new MutationObserver(() => {
      if (trigger.matches(OPEN_MENU)) return;
      observer.disconnect();
      tell();
    });
    observer.observe(trigger, { attributes: true, attributeFilter: ["aria-expanded"] });
    return () => observer.disconnect();
  }, [known, step, groupId, t, onMenu]);

  // Another group, or no longer an owner: before paint, so the old item never shows.
  useLayoutEffect(() => () => onMenu(NONE), [onMenu]);

  return null;
}
