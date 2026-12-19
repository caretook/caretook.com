import type { ApiOutputs } from "~/lib/core/rpc";

import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Badge, LINK, List, ListRow, Loading, Message } from "~/components/ui";
import { rpc } from "~/lib/core/rpc";
import { adminUrls } from "../adminUrls";
import { countText, personLabel } from "../groupDisplay";
import { NO_RECORDS, RECORDS_FAILED, recordsToDeleteText } from "./accountActions";

type Group = ApiOutputs["admin"]["users"]["recordsToDelete"][number];

/**
 * What each care group would lose with someone's records: counts, its other
 * members and the owners to contact, never a record's words. Asked for when
 * it's mounted, so mount it as the confirm opens. A failure only says so: the
 * confirm stays usable. `withAccount`: the account goes too, so a group they
 * left, or one only they are in, says so.
 */
export function RecordsToDelete({ userId, withAccount = false }: { userId: string; withAccount?: boolean }) {
  const [groups, setGroups] = useState<Group[] | "loading" | "failed">("loading");

  useEffect(() => {
    const asked = new AbortController();
    rpc.admin.users.recordsToDelete({ userId }, { signal: asked.signal }).then(
      (answer) => !asked.signal.aborted && setGroups(answer),
      () => !asked.signal.aborted && setGroups("failed"),
    );
    return () => asked.abort();
  }, [userId]);

  return (
    <div className="space-y-1 text-sm" data-records-to-delete="">
      <p className="font-medium">What each group would lose</p>
      {groups === "loading" ? (
        <Loading label="Counting their records…" />
      ) : groups === "failed" ? (
        <Message tone="warning">{RECORDS_FAILED}</Message>
      ) : groups.every((group) => !group.entries && !group.todos) ? (
        <p>{NO_RECORDS}</p>
      ) : (
        <List>
          {groups.map((group) => (
            <GroupLoss key={group.id} group={group} withAccount={withAccount} />
          ))}
        </List>
      )}
    </div>
  );
}

function GroupLoss({ group, withAccount }: { group: Group; withAccount: boolean }) {
  const { otherMembers, owners } = group;
  return (
    <ListRow className="space-y-1" data-group={group.id}>
      <p>
        <Link to={adminUrls.group(group.id)} className={`${LINK} font-medium`}>
          {group.displayName}
        </Link>
        {group.displayName !== group.groupName && <span className="text-muted"> · {group.groupName}</span>}
        {withAccount && !group.isMember && (
          <>
            {" "}
            <Badge data-left="">They left</Badge>
          </>
        )}
      </p>
      <p data-loses="">{recordsToDeleteText(group)}</p>
      {withAccount && group.goesWhole ? (
        <p data-goes-whole="">Only they are in it, so it goes whole with the account.</p>
      ) : (
        <p className="text-muted break-words" data-contacts="">
          {otherMembers ? countText(otherMembers, "other member", "other members") : "No other members"}
          {" · "}
          {owners.length === 0
            ? "No other owner"
            : `${owners.length === 1 ? "Owner" : "Owners"}: ${owners.map(personLabel).join(", ")}`}
        </p>
      )}
    </ListRow>
  );
}
