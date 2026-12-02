import type { Named } from "../../entry/people/NewRole";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { NewRole } from "../../entry/people/NewRole";

/**
 * "+ New role" at the end of the Roles page, the People sheet's dashed pill:
 * it opens the same name form in its place, which hands the name to
 * `onName` and closes once it's added. Focus comes back to the pill.
 */
export function AddRole({ onName }: { onName: (name: string) => Promise<Named> }) {
  const t = useText(entryMembersText);
  const [naming, setNaming] = useState(false);
  const pill = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (naming || !refocus.current) return;
    refocus.current = false;
    pill.current?.focus();
  }, [naming]);
  const done = () => {
    refocus.current = true;
    setNaming(false);
  };

  if (naming)
    return (
      <NewRole
        onBack={done}
        onName={async (name) => {
          const named = await onName(name);
          if (typeof named === "string") done();
          return named;
        }}
      />
    );
  return (
    <Button
      ref={pill}
      variant="ghost"
      size="sm"
      shape="pill"
      icon={Plus}
      className="border-base-300 border border-dashed"
      onClick={() => setNaming(true)}
      data-new-role-button=""
    >
      {t("sheet.newRole.button")}
    </Button>
  );
}
