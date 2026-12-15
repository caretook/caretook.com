import { useEffect } from "react";
import { toast } from "~/components/ui";
import { onTaken } from "~/lib/sync/takenNotice";

/**
 * "Alex Doe already has this": a toast for each change refused because someone
 * else got there first. Its words load with the first one, off the layout; if
 * they can't, the line on "Changes not saved" still says it.
 */
export function TakenToast() {
  useEffect(
    () =>
      onTaken((issues) => {
        import("~/lib/app-shell/unsavedChanges").then(
          ({ takenReason }) => toast({ message: takenReason(issues), data: { "data-taken": "" } }),
          () => undefined,
        );
      }),
    [],
  );
  return null;
}
