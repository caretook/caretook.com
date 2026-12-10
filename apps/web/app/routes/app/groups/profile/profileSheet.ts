import { useCallback, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { openedFromProfile } from "~/lib/profiles/profileSheetLink";

// The profile's edit sheets are child routes (`profile/basics`, and later
// slices' `profile/contact`, …): the profile stays mounted underneath. Every
// profile write is online only, through oRPC.

// The history state that lets a sheet go back where it was opened (lib, since the medication page uses it too).
export { openedFromProfile, PROFILE_SHEET_STATE } from "~/lib/profiles/profileSheetLink";

/**
 * Close the sheet by leaving its route: back, when the profile opened it;
 * otherwise (a bookmark, a reload) the profile replaces it, so Back never
 * reopens it. Only the first call counts.
 */
export function useCloseProfileSheet(groupId: string) {
  const navigate = useNavigate();
  const { state } = useLocation() as { state: unknown };
  const closed = useRef(false);
  return useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    if (openedFromProfile(state)) void navigate(-1);
    else void navigate(appUrls.profile(groupId), { replace: true, preventScrollReset: true });
  }, [navigate, state, groupId]);
}
