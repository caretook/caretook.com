import type { ReactNode } from "react";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { sayRole } from "~/lib/timeline/entryMembersText";

/**
 * The one control by which a writer puts someone in what nobody has: "Fill
 * it", which shows `children` (the person picker, `PersonPicker`) in its
 * place while `picking`. The caller holds `picking`, writes the pick and
 * moves focus after it. The People sheet's Roles needed, the entry page's
 * Needs someone and an open todo's claim (`TodoClaim`, beside "I'll take it")
 * show it. It carries no picker of its own, so a place may load one on tap.
 */
export function FillNeed({
  need,
  roleName,
  picking,
  className,
  onOpen,
  children,
}: {
  /** What is filled (an event's role, `todo`): the picker's `data-person-picker`. */
  need: string;
  /** Its name, for the button's ("Fill it: Driver"); null for no role. */
  roleName: string | null;
  picking: boolean;
  /** The button's place in its row. */
  className?: string;
  onOpen: () => void;
  /** The picker, shown in the button's place while `picking`, on a line of its own. */
  children: ReactNode;
}) {
  const t = useText(entryMembersText);
  if (picking)
    return (
      <div className="w-full" data-person-picker={need}>
        {children}
      </div>
    );
  return (
    <Button
      variant="ghost"
      size="sm"
      shape="pill"
      className={`border-base-300 border border-dashed ${className ?? ""}`}
      aria-label={sayRole(t, "sheet.needs.fillLabel", roleName)}
      onClick={onOpen}
      data-fill-need=""
    >
      {t("sheet.needs.fill")}
    </Button>
  );
}
