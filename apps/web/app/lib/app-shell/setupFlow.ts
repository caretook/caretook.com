import { useLocation, useParams } from "react-router";
import { groupHome } from "../core/urls";
import { PROFILE_SHEET_STATE } from "../profiles/profileSheetLink";
import { onSetupPage } from "./setupNudges";

// Whether the person is in a group's setup flow: on a setup or welcome page, or
// on a profile sheet or the Members page opened from one (its history state says so). Nothing pops up
// over the flow: no install tip, no nudge.

/** The bare mark: history state on a link that goes from inside the setup flow to a page that keeps it. */
export const SETUP_FLOW_MARK = { setupFlow: true } as const;

/** History state on a link that opens a profile sheet from inside the setup flow. */
export const SETUP_FLOW_STATE = { ...PROFILE_SHEET_STATE, ...SETUP_FLOW_MARK } as const;

const hasSetupFlowState = (state: unknown) =>
  typeof state === "object" && state !== null && (state as { setupFlow?: unknown }).setupFlow === true;

/** Whether this place is in the group's setup flow. */
export const inSetupFlow = (
  place: Readonly<{ pathname: string; state?: unknown }>,
  groupId: string | undefined,
) => {
  if (!groupId) return false;
  if (onSetupPage(place.pathname, groupId)) return true;
  if (!hasSetupFlowState(place.state)) return false;
  // The profile's sheets and the Members page (its invite form, opened from the welcome).
  const home = groupHome(groupId);
  return place.pathname.startsWith(`${home}/profile/`) || place.pathname === `${home}/settings/members`;
};

/** `inSetupFlow` for the current place. */
export function useInSetupFlow(groupId: string | undefined) {
  const location = useLocation();
  return inSetupFlow({ pathname: location.pathname, state: location.state as unknown }, groupId);
}

/** The history state for a link that opens a profile sheet: it keeps the flow when it's opened inside it. */
export function useProfileSheetState() {
  const { groupId } = useParams();
  return useInSetupFlow(groupId) ? SETUP_FLOW_STATE : PROFILE_SHEET_STATE;
}
