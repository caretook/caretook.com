import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { PlaceProvider } from "~/lib/appointments/entryPlace";
import type { RecipientDetailsRow } from "~/lib/profiles/recipientDetails";

import { useMemo } from "react";
import { entrySections as sectionText } from "@caretook/data/i18n";
import { placeSuggestions } from "~/lib/appointments/entryPlace";
import { useGroup } from "~/lib/app-shell/group";
import { memberDetailsQuery } from "~/lib/care-groups/members.sync";
import { useText } from "~/lib/i18n/useText";
import { memberShare } from "~/lib/profiles/memberContact";
import { useRecipientDetails } from "~/lib/profiles/recipientDetails.sync";
import { useLiveQuery } from "~/lib/sync";

const NO_DETAILS: RecipientDetailsRow[] = [];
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
  const { address } = useRecipientDetails(groupId, NO_DETAILS);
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
