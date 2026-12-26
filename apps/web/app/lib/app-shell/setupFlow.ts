import { useLocation } from "react-router";
import { onSetupPage } from "./setupNudges";

// Whether the person is in a group's setup flow: on one of its setup pages.
// Nothing pops up over the flow: no install tip, no nudge, no tab bar, no corner Jot.

/** Whether this place is in the group's setup flow. */
export const inSetupFlow = (place: Readonly<{ pathname: string }>, groupId: string | undefined) =>
  !!groupId && onSetupPage(place.pathname, groupId);

/** `inSetupFlow` for the current place. */
export function useInSetupFlow(groupId: string | undefined) {
  return inSetupFlow(useLocation(), groupId);
}
