import type { Named } from "../../entry/people/NewRole";
import type { RolesPageRow } from "~/lib/timeline/rolesPage.sync";

import { customRole } from "@caretook/data/domain";
import { groupSettings } from "@caretook/data/i18n";
import { isManagerRole } from "@caretook/data/permissions";
import { dropAction, recentActions, recordAction } from "~/lib/app-shell/recentActions";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { addGroupRole, groupRoleFor, renameGroupRole, setRoleHidden } from "~/lib/timeline/groupRoles.sync";
import { roleText } from "~/lib/timeline/entryMembersText";

/** What an archive's recent action holds: its role's row. */
type Archived = { archivedRole: string };

/** Forget the archives of role `id` still offering Undo, their toasts with them: the role is back. */
const dropArchives = (groupId: string, id: string) => {
  for (const action of recentActions(groupId))
    if ((action.data as Partial<Archived> | undefined)?.archivedRole === id) dropAction(action.id);
};

/**
 * What the Roles page may do, as local writes (offline too): owners and
 * admins (`manage`) archive a role (`hidden`; a toast with Undo), bring it back and rename
 * the group's own; writers (`add`) add one by name. A name refused comes back
 * as the reason the form shows. Each write checks the role again.
 */
export function useRoleControls() {
  const t = useText(groupSettings);
  const words = useWords();
  const group = useGroup();
  const labelOf = (role: Parameters<typeof roleText>[0]) => roleText(role, undefined, words);
  const nameOf = (row: RolesPageRow) => row.name ?? labelOf(row.role);

  return {
    manage: isManagerRole(group.role),
    add: group.canWrite,
    nameOf,
    /** Archive a role or bring it back; an archive's toast offers Undo, until the role is back. Resolves to a refusal's reason, or null. */
    setHidden: async (row: RolesPageRow, hidden: boolean): Promise<string | null> => {
      const db = getSync();
      const res = await setRoleHidden(db, group, row.role, hidden);
      if (!res.ok) return res.error;
      if (!hidden) dropArchives(group.id, row.id);
      else
        recordAction<Archived>({
          groupId: group.id,
          label: t("roles.archivedToast", { name: nameOf(row) }),
          data: { archivedRole: row.id },
          undo: () => setRoleHidden(db, group, row.role, false),
          toastData: { "data-role-hidden-toast": row.id },
        });
      return null;
    },
    /** Rename one of the group's own roles; the id stays. */
    rename: async (row: RolesPageRow, name: string): Promise<Named> => {
      const res = await renameGroupRole(getSync(), group, row.id, name, labelOf);
      return res.ok ? row.role : { refused: res.error };
    },
    /** Add a role by name: one the group has already changes nothing; a built-in's label is refused. */
    addRole: async (name: string, rows: readonly RolesPageRow[]): Promise<Named> => {
      const own = rows.flatMap((row) => (row.builtin || !row.name ? [] : [{ id: row.id, name: row.name }]));
      const found = groupRoleFor("event", name, own, labelOf, group.id);
      if (found.type === "builtIn" || found.type === "unfitting") return { refused: t("roles.builtInName") };
      if (found.type === "group") return customRole(found.row.id);
      const res = await addGroupRole(getSync(), { groupId: group.id, name: found.name });
      return res.ok ? customRole(res.id) : { refused: res.error };
    },
  };
}
