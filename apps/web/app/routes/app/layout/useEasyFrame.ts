import type { GroupContext } from "~/lib/app-shell/groupContext";
import type { EasyMembership, EasyModeState } from "~/lib/assistant/useEasyMode";

import type { GroupRow } from "~/lib/timeline/timeline.sync";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useRouteLoaderData } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useCachedSettings } from "~/lib/app-shell/me";
import { useLiveMembership, useEasyMode } from "~/lib/assistant/useEasyMode";

const NO_MEMBERSHIP: EasyMembership = { role: null };

/**
 * Whether the /app header is easy mode's reduced one: on a group's
 * timeline (its sheets included) while the timeline shows its easy view,
 * and on every page of a group where your role is an easy one (it keeps you
 * to the pages in `lib/assistant/easyModeLock.ts`).
 * The same inputs as the timeline's (`useEasyMode`): the membership live
 * from the device (until the watch answers, the group route's loader data or,
 * outside it, the group's row in `rows`, so an easy role never sees the full
 * header first),
 * your own setting as this device knows it (live from the settings store, as
 * the timeline's `useMySettings` is, so a change from another device that a
 * refresh brings switches both at once), and the device's toggle.
 * Null for the full header. The same object while what it says holds (its
 * `toggle` always the current one), so the memoized user menu it goes to
 * doesn't render again with every frame render.
 */
export function useEasyFrame(
  userId: string,
  groupId: string | undefined,
  pathname: string,
  rows: readonly GroupRow[],
): EasyModeState | null {
  const loaded = useRouteLoaderData<GroupContext>("group");
  const row = rows.find((g) => g.id === groupId) as EasyMembership | undefined;
  const membership = useLiveMembership(userId, groupId ?? "", loaded ?? row);
  const { easyMode } = useCachedSettings(userId);
  const mode = useEasyMode(userId, groupId ?? "", membership ?? NO_MEMBERSHIP, easyMode);
  const toggle = useRef(mode.toggle);
  useLayoutEffect(() => {
    toggle.current = mode.toggle;
  });
  const { easy, canToggle, easyRole, inputs } = mode;
  const stable = useMemo(
    (): EasyModeState => ({ easy, canToggle, easyRole, inputs, toggle: () => toggle.current() }),
    [easy, canToggle, easyRole, inputs],
  );
  const onTimeline = !!groupId && pathname.startsWith(appUrls.timeline(groupId));
  return membership && (easyRole || (onTimeline && easy)) ? stable : null;
}
