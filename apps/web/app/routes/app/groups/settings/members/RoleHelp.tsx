import type { Help } from "~/components/ui";

import { members } from "@caretook/data/i18n";
import { GROUP_ROLES } from "@caretook/data/permissions";
import { HelpPageLink } from "~/components/shell";
import { HelpButton, HelpPanel, TITLE_SUB } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { roleAbout, roleChanging, roleGroupName, roleName, roleSeeing } from "~/lib/care-groups/roleText";

/** The picker's groups, in order. */
const ROLE_GROUPS = ["regular", "easier"] as const;

/** The ? named "What can each role do?"; its help is `RoleHelpPanel`, sharing one `useHelp()`. */
export function RoleHelpButton({ help }: { help: Help }) {
  const t = useText(members);
  return <HelpButton label={t("roleHelp.link")} help={help} data-role-help="" />;
}

/**
 * Every role (`GROUP_ROLES`), grouped as the picker groups them, with what
 * each can see and change. It lists them all for understanding; the picker
 * still offers only the roles you may give.
 */
export function RoleHelpPanel({ help }: { help: Help }) {
  const t = useText(members);
  const words = useWords();
  return (
    <HelpPanel help={help} title={t("roleHelp.link")} data-role-guide="">
      {ROLE_GROUPS.map((group) => (
        <section key={group} className="mt-4" data-role-guide-group={group}>
          <h3 className={TITLE_SUB}>{roleGroupName(group, words)}</h3>
          <dl className="mt-2 space-y-3">
            {GROUP_ROLES.filter((role) => role.group === group).map((role) => (
              <div key={role.name} data-role-guide-role={role.name}>
                <dt className="font-semibold">{roleName(role.name, words)}</dt>
                <dd className="space-y-1 text-sm">
                  <p>{roleAbout(role.name, words)}</p>
                  <p>
                    <span className="font-medium">{t("roleHelp.sees")}</span>
                    {roleSeeing(role.name, words)}
                  </p>
                  <p>
                    <span className="font-medium">{t("roleHelp.changes")}</span>
                    {roleChanging(role.name, words)}
                  </p>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <HelpPageLink page="invite" className="mt-4" onPress={help.close} />
    </HelpPanel>
  );
}
