import type { Route } from "./+types/route";
import type { RolesPageRow } from "~/lib/timeline/rolesPage.sync";

import { groupSettings } from "@caretook/data/i18n";
import { SettingsList, SettingsPage } from "~/components/settings";
import { HelpPageLink } from "~/components/shell";
import { List } from "~/components/ui";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { rolesPageQuery, useRolesPage } from "~/lib/timeline/rolesPage.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { AddRole } from "./AddRole";
import { RoleSettingsRow } from "./RoleSettingsRow";
import { useRoleControls } from "./useRoleControls";

// `…/settings/roles`. Shared by web + native. The roles people take on an
// event, from the device's copy (live, so an archive, a rename or a new role
// arriving by sync moves its row): Going, Driver and Phone support, then the
// group's own A to Z, each saying whether it's built in or who added it,
// whether it's archived, and how many live events and notes use it. Owners and
// admins archive, unarchive and rename; writers add with + New role. These are local
// writes like the People sheet's, so they work offline (`useRoleControls`).

export const meta = () => {
  const t = textOf(groupSettings);
  return [{ title: pageTitle(t("roles.title"), t("roles.section")) }];
};

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { db } = context.get(sessionContext);
  return { rows: await readRows<RolesPageRow>(db, rolesPageQuery(params.groupId)) };
}

export default function GroupRoles({ loaderData }: Route.ComponentProps) {
  const t = useText(groupSettings);
  const group = useGroup();
  const rows = useRolesPage(group.id, loaderData.rows);
  const controls = useRoleControls();

  return (
    <SettingsPage tabbed title={t("roles.title")}>
      <SettingsList id="roles" help={t("roles.about")}>
        <List label={t("roles.list")} data-role-list="">
          {rows.map((row) => (
            <RoleSettingsRow key={row.id} row={row} controls={controls} />
          ))}
        </List>
        {controls.add && (
          <div>
            <AddRole onName={(name) => controls.addRole(name, rows)} />
          </div>
        )}
        <HelpPageLink page="eventRoles" />
      </SettingsList>
    </SettingsPage>
  );
}
