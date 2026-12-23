import { useWords } from "~/lib/i18n/useWords";
import { roleGroups } from "../groupSettings";
import { roleGroupName, roleName } from "~/lib/care-groups/roleText";

/**
 * A role `<select>`'s options, grouped: the regular roles, then the easy
 * roles under "Easier to use" (`roleGroups`). What each role may do is in
 * `RoleHelp` beside the picker's label (an option can't hold a second line).
 */
export function RoleOptions({ roles }: { roles: readonly string[] }) {
  const words = useWords();
  return (
    <>
      {roleGroups(roles).map((group) => (
        <optgroup key={group.id} label={roleGroupName(group.id, words)} data-role-group={group.id}>
          {group.roles.map((role) => (
            <option key={role} value={role}>
              {roleName(role, words)}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
