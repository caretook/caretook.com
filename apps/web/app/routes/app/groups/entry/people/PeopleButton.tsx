import type { ComponentProps } from "react";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { UserPlus } from "lucide-react";
import { lazy, Suspense, useCallback, useState } from "react";
import { Button, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { ENTRY_OUTLINE } from "../entryPage";

// The sheet and its search load only when it opens.
const PeopleSheet = lazy(() => import("./PeopleSheet").then((m) => ({ default: m.PeopleSheet })));

export type PeopleButtonProps = Pick<
  ComponentProps<typeof PeopleSheet>,
  "entry" | "pending" | "ensureStored" | "needs"
>;

/**
 * The one control for who is on a note or event (writers only): a "People"
 * pill above the entry page's sections (Providers, Caretakers, Needs someone)
 * that opens the People sheet, where providers, caretakers and roles are
 * added and taken off. An Undo refused once the sheet has closed is said
 * beside it, until the sheet opens again.
 */
export function PeopleButton(props: PeopleButtonProps) {
  const t = useText(entryMembersText);
  const [isOpen, setOpen] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const close = useCallback(() => setOpen(false), []);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button
        variant="ghost"
        size="sm"
        shape="pill"
        icon={UserPlus}
        className={ENTRY_OUTLINE}
        onClick={() => {
          setRefused(null);
          setOpen(true);
        }}
        data-people-button=""
      >
        {t("sheet.list.title")}
      </Button>
      {refused && (
        <Message tone="error" className="w-full">
          {refused}
        </Message>
      )}
      {isOpen && (
        <Suspense fallback={null}>
          <PeopleSheet {...props} isOpen onClose={close} onUndoRefused={setRefused} />
        </Suspense>
      )}
    </div>
  );
}
