import type { ListChip } from "~/components/ui";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { Button, ChipList } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { sayRole } from "~/lib/timeline/entryMembersText";
import { useClaimLook } from "./useClaimLook";

/**
 * The one control by which a member takes something nobody has yet, and gives
 * it back: "I'll take it" while it's `open`, their chip with an × while it's
 * `mine`, and nothing when it's someone else's. It acts at once, and the
 * caller writes and shows the toast with Undo. "I'll take it" is the kit's
 * outlined button, never chip-like: the solid one is a page's main action. `compact` is a list row's size,
 * which the easy roles never get (`useClaimLook`). `text`
 * says more than "I'll take it" ("Driver needed · I'll take it"), and names
 * the button.
 * It knows nothing of what is taken but its name (`label`). A place that shows
 * everyone's chips together passes `mine` null and puts the × on theirs there.
 */
export function ClaimControl({
  label,
  open,
  mine,
  compact = false,
  text,
  onClaim,
  onRelease,
}: {
  /** What is taken ("Driver"), for the names of the controls; null for an event's no role. */
  label: string | null;
  open: boolean;
  /** The member's own chip, when they have it. */
  mine: Omit<ListChip, "removeLabel" | "onRemove"> | null;
  compact?: boolean;
  /** The button's words, when they name what it takes. */
  text?: string;
  onClaim: () => void;
  onRelease: () => void;
}) {
  const t = useText(entryMembersText);
  const look = useClaimLook(compact);
  if (mine) {
    const removeLabel = sayRole(t, "remove.label", label, { name: mine.label });
    return (
      <ChipList
        label={label ?? t("sections.assigned")}
        chips={[{ ...mine, removeLabel, onRemove: onRelease }]}
      />
    );
  }
  if (!open) return null;
  return (
    <Button
      variant="outlined"
      {...look}
      aria-label={text ? undefined : sayRole(t, "claim.label", label)}
      onClick={onClaim}
      data-claim=""
    >
      {text ?? t("claim.button")}
    </Button>
  );
}
