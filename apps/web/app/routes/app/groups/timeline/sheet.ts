import type { UnitChoices } from "@caretook/data/schema";

import { useCallback } from "react";
import { useLocation, useNavigate, useOutletContext } from "react-router";
import { useCloseLatch } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { withoutSheetParams } from "~/lib/timeline/urls";
import { useGroup } from "~/lib/app-shell/group";
import { openedOverTimeline } from "~/lib/timeline/timelineSheet";

// Sheets over the timeline are child routes (`timeline/new/:kind`,
// `timeline/:entryId/edit`): the timeline stays mounted underneath, with its
// scroll position, loaded pages and filters, and serves its sheets what they
// share through the outlet.

/**
 * What the timeline gives the sheet routes rendered in its `Outlet`: the
 * user's units, and whether the timeline is in easy mode (the add sheet
 * then opens its easy variant).
 */
export type TimelineOutlet = { units: UnitChoices; easy?: boolean };

export const useTimelineOutlet = () => useOutletContext<TimelineOutlet>();

export { SHEET_LINK_STATE } from "~/lib/timeline/timelineSheet";

/**
 * Close the sheet by leaving its route; Back, Escape, Cancel and a save all
 * end up in the same place:
 *
 * - opened from the timeline: go back, so the history has no sheet left in
 *   it ahead of you (Back after a save doesn't reopen it, and doesn't stay
 *   on a second copy of the timeline either);
 * - opened from a link or a bookmark (the first page loaded): replace it
 *   with the timeline, keeping its filters, or with `home` (the page it
 *   sits over when that isn't the timeline: the Dose sheet over the
 *   Medications list).
 *
 * Only the first call counts, so a save and a dismissal together never go
 * back twice.
 */
export function useCloseSheet(home?: string) {
  const navigate = useNavigate();
  const location = useLocation();
  const state: unknown = location.state;
  const { search } = location;
  const { id } = useGroup();
  const isFirstClose = useCloseLatch();
  return useCallback(() => {
    if (!isFirstClose()) return;
    if (openedOverTimeline(state)) void navigate(-1);
    else
      void navigate(home ?? appUrls.timeline(id, withoutSheetParams(search)), {
        replace: true,
        preventScrollReset: true,
      });
  }, [isFirstClose, navigate, state, search, id, home]);
}
