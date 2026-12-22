import type { useRoleControls } from "./useRoleControls";
import type { RolesPageRow } from "~/lib/timeline/rolesPage.sync";

import { groupSettings } from "@caretook/data/i18n";
import { Archive, ArchiveRestore, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IconButton, ListRow, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { NewRole } from "../../entry/people/NewRole";

/**
 * One role on the Roles page, laid out like a Symptoms page row: its name (a
 * built-in's in the reader's language, a group's own as named), then a muted
 * line: "Built in" or who added it, "Archived" when it is, and how many live
 * events and notes use it. Owners and admins get Archive (Undo in its
 * toast) or Unarchive, and on the group's own roles Rename: the New role form in the row's
 * place, filled in, saying why a name is refused. Anyone else sees the row only.
 */
export function RoleSettingsRow({
  row,
  controls,
}: {
  row: RolesPageRow;
  controls: ReturnType<typeof useRoleControls>;
}) {
  const t = useText(groupSettings);
  const [renaming, setRenaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = controls.nameOf(row);
  const origin = row.builtin
    ? t("roles.builtIn")
    : row.creator
      ? t("roles.addedBy", { name: row.creator })
      : t("roles.addedByMember");
  const facts = [origin, row.hidden ? t("roles.archived") : null, t("roles.used", { count: row.entries })];
  // Back from the form, focus returns to Rename.
  const renameButton = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (renaming || !refocus.current) return;
    refocus.current = false;
    renameButton.current?.focus();
  }, [renaming]);
  const done = () => {
    refocus.current = true;
    setRenaming(false);
  };
  const toggle = async () => setError(await controls.setHidden(row, !row.hidden));

  if (renaming)
    return (
      <ListRow data-role-row={row.id}>
        <NewRole
          name={name}
          title={t("roles.renameTitle")}
          submitLabel={t("roles.save")}
          onBack={done}
          onName={async (typed) => {
            const named = await controls.rename(row, typed);
            if (typeof named === "string") done();
            return named;
          }}
        />
      </ListRow>
    );

  return (
    <ListRow className="space-y-2" data-role-row={row.id}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <span className="block truncate font-medium" data-role-name="">
            {name}
          </span>
          <span className="text-muted text-sm" data-role-facts="">
            {facts.filter(Boolean).join(" · ")}
          </span>
        </div>
        {controls.manage && (
          <div className="flex shrink-0 items-center gap-2">
            {!row.builtin && (
              <IconButton
                ref={renameButton}
                label={t("roles.rename", { name })}
                icon={Pencil}
                onPress={() => setRenaming(true)}
                data-role-rename={row.id}
              />
            )}
            {/* One button, so focus stays on it from Archive to Unarchive. */}
            <IconButton
              label={t(row.hidden ? "roles.unarchive" : "roles.archive", { name })}
              icon={row.hidden ? ArchiveRestore : Archive}
              onPress={() => void toggle()}
              data-role-hide={row.hidden ? undefined : row.id}
              data-role-show={row.hidden ? row.id : undefined}
            />
          </div>
        )}
      </div>
      {error && <Message tone="error">{error}</Message>}
    </ListRow>
  );
}
