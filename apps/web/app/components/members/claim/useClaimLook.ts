import type { ButtonSize } from "~/components/ui";

import { useGroupIfAny } from "~/lib/app-shell/group";

/** An easy role's: 44px tall, and a long name wraps inside the button instead of running past a narrow card. */
const EASY_CLASS = "h-auto min-h-11 max-w-full py-1.5 whitespace-normal";

/**
 * The size of "I'll take it" and of what stands in for it (a card's "2
 * needed"), so the button looks the same wherever someone meets it. The easy
 * roles (Easy helper, Easy viewer) get normal text and a 44px tap height
 * everywhere, `compact` or not; anyone else a list row's small one when
 * `compact`. It follows the role, not easy mode: a full role in easy mode
 * opens the full Planner. Outside a group nobody is an easy role.
 */
export function useClaimLook(compact: boolean): { size: ButtonSize; className?: string } {
  const easyRole = useGroupIfAny()?.easyRole ?? false;
  if (easyRole) return { size: "md", className: EASY_CLASS };
  return { size: compact ? "xs" : "sm" };
}
