import type { GroupRoleName } from "@caretook/data/permissions";

import { members } from "@caretook/data/i18n";
import { useState } from "react";
import { Field, useHelp } from "~/components/ui";
import { roleAbout } from "~/lib/care-groups/roleText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { RoleHelpButton, RoleHelpPanel } from "./RoleHelp";
import { RoleOptions } from "./RoleOptions";

/** The role an invite or a link gives (posted as `role`), with what it can do and the ? about every role. */
export function InviteRoleField({
  roles,
  initial,
  error,
}: {
  roles: readonly GroupRoleName[];
  initial: GroupRoleName;
  error?: string;
}) {
  const t = useText(members);
  const words = useWords();
  const [role, setRole] = useState<string>(initial);
  const help = useHelp();
  return (
    <>
      <Field
        kind="select"
        label={t("roleField")}
        labelAside={<RoleHelpButton help={help} />}
        help={roleAbout(role, words)}
        error={error}
      >
        {(control) => (
          <select {...control} name="role" value={role} onChange={(event) => setRole(event.target.value)}>
            <RoleOptions roles={roles} />
          </select>
        )}
      </Field>
      <RoleHelpPanel help={help} />
    </>
  );
}
