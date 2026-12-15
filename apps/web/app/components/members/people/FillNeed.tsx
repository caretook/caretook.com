import type { EntryPerson, EntryRole } from "@caretook/data/domain";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { PersonPicker } from "./PersonPicker";

/**
 * The one control by which a writer puts someone in a role nobody fills:
 * "Fill it", which opens the person picker in its place while `picking`.
 * The caller holds `picking`, writes the pick and moves focus after it.
 * The People sheet's Roles needed and the entry page's Needs someone show it.
 */
export function FillNeed({
  role,
  roleName,
  picking,
  className,
  onOpen,
  ...picker
}: {
  role: EntryRole;
  roleName: string;
  picking: boolean;
  /** The button's place in its row. */
  className?: string;
  onOpen: () => void;
  members: readonly MemberRow[];
  meId: string;
  /** Who holds the role already. */
  there: readonly EntryPerson[];
  nameOfMember: (userId: string) => string;
  onPick: (person: { userId: string } | { name: string }) => void;
  onClose: (reason: "blur" | "escape") => void;
}) {
  const t = useText(entryMembersText);
  if (picking)
    return (
      <div className="min-w-40 flex-1" data-person-picker={role}>
        <PersonPicker roleName={roleName} {...picker} />
      </div>
    );
  return (
    <Button
      variant="ghost"
      size="sm"
      shape="pill"
      className={`border-base-300 border border-dashed ${className ?? ""}`}
      aria-label={t("sheet.needs.fillLabel", { role: roleName })}
      onClick={onOpen}
      data-fill-need=""
    >
      {t("sheet.needs.fill")}
    </Button>
  );
}
