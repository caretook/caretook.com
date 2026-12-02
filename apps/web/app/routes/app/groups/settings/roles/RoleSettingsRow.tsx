import type { RolesPageRow } from "~/lib/timeline/rolesPage.sync";

import { groupSettings } from "@caretook/data/i18n";
import { ListRow } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { roleText } from "~/lib/timeline/entryMembersText";

/**
 * One role on the Roles page, laid out like a Symptoms page row: its name (a
 * built-in's in the reader's language, a group's own as named), then a muted
 * line: "Built in" or who added it, "Hidden" when it is, and how many live
 * events and notes use it.
 */
export function RoleSettingsRow({ row }: { row: RolesPageRow }) {
  const t = useText(groupSettings);
  const words = useWords();
  const name = row.name ?? roleText(row.role, undefined, words);
  const origin = row.builtin
    ? t("roles.builtIn")
    : row.creator
      ? t("roles.addedBy", { name: row.creator })
      : t("roles.addedByMember");
  const facts = [origin, row.hidden ? t("roles.hidden") : null, t("roles.used", { count: row.entries })];

  return (
    <ListRow data-role-row={row.id}>
      <div className="min-w-0">
        <span className="block truncate font-medium" data-role-name="">
          {name}
        </span>
        <span className="text-muted text-sm" data-role-facts="">
          {facts.filter(Boolean).join(" · ")}
        </span>
      </div>
    </ListRow>
  );
}
