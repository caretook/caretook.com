import { appUrls } from "~/lib/app-shell/appUrls";
import { useCloseSheet } from "~/lib/app-shell/useCloseSheet";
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
export const useCloseProfileSheet = (groupId: string) =>
  useCloseSheet(openedFromProfile, appUrls.profile(groupId));
