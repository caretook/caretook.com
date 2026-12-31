import { dropAction, recentActions } from "~/lib/app-shell/recentActions";

/**
 * Ends a medication's own Add's Undo (its action's `data.medicationId`), once
 * the medication has been changed: that Undo refuses one that was, so it isn't
 * offered.
 */
export const endAddUndo = (groupId: string, medicationId: string) => {
  const add = recentActions(groupId).find(
    ({ data }) =>
      typeof data === "object" &&
      data !== null &&
      "medicationId" in data &&
      data.medicationId === medicationId,
  );
  if (add) dropAction(add.id);
};
