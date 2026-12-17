import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { PlaceProvider } from "~/lib/appointments/entryPlace";
import type { HomeAddressRow } from "~/lib/profiles/homeAddress.sync";

import { useMemo } from "react";
import { entrySections as sectionText } from "@caretook/data/i18n";
import { placeSuggestions } from "~/lib/appointments/entryPlace";
import { useGroup } from "~/lib/app-shell/group";
import { memberDetailsQuery } from "~/lib/care-groups/members.sync";
import { useText } from "~/lib/i18n/useText";
import { memberShare } from "~/lib/profiles/memberContact";
import { useHomeAddress } from "~/lib/profiles/homeAddress.sync";
import { useLiveQuery } from "~/lib/sync";

const NO_ADDRESS: HomeAddressRow[] = [];
const NO_MEMBERS: MemberDetailRow[] = [];

/** The places to offer for an event, from the group's records on this device, narrowed by `typed`. */
export function usePlaceSuggestions({
  linked,
  groupProviders,
  typed,
}: {
  linked: readonly PlaceProvider[];
  groupProviders: readonly PlaceProvider[];
  typed: string;
}) {
  const t = useText(sectionText);
  const { id: groupId } = useGroup();
  const { street, text } = useHomeAddress(groupId, NO_ADDRESS);
  // "Springfield, OR" alone is no place to drive to: Home is offered with a street.
  const address = street ? text : null;
  const query = useMemo(() => memberDetailsQuery(groupId), [groupId]);
  const rows = useLiveQuery<MemberDetailRow>(query.sql, query.params, NO_MEMBERS);
  const members = useMemo(
    () =>
      rows.flatMap((row) =>
        row.name ? [{ userId: row.user_id, name: row.name, address: memberShare(row).address }] : [],
      ),
    [rows],
  );
  return placeSuggestions({
    linked,
    groupProviders,
    home: { name: t("place.home"), address },
    members,
    typed,
  });
}
