import type { EntryPeople } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { SyncDb } from "~/lib/sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { claimRole, releaseRole } from "~/lib/timeline/entryClaims.sync";
import { useClaimMoves } from "../claim";

/**
 * Taking an open role on an entry, and giving it back: each acts at once, with
 * a toast whose Undo does the other. Focus goes to what takes the pressed
 * control's place (`useClaimMoves`): the chip's ×, or "I'll take it", else
 * Add, else the `region` itself (a need unmarked meanwhile).
 */
export function useClaims({
  entryId,
  roles,
  meId,
  report,
}: {
  entryId: string;
  roles: readonly EntryPeople[];
  meId: string;
  report: (res: { ok: boolean; error?: string }) => void;
}) {
  const t = useText(entryMembersText);

  /** Whether the rendered rows have this user in the role, and by which links. */
  const mine = (role: EntryMemberRole) =>
    roles
      .find((r) => r.role === role)
      ?.people.find((person) => person.type === "member" && person.userId === meId);
  const { region, move } = useClaimMoves<EntryMemberRole>({
    shows: (role, claimed) => !!mine(role) === claimed,
    targets: (role) => [
      ...(mine(role)?.linkIds.map((id) => `[data-people-role=${role}] [data-chip="${id}"] button`) ?? []),
      `[data-open-need=${role}] [data-claim]`,
      "[data-add-person]",
    ],
  });

  const write = (db: SyncDb, role: EntryMemberRole, claimed: boolean) =>
    move(role, claimed, async () => {
      const res = await (claimed ? claimRole : releaseRole)(db, entryId, role);
      report(res);
      return res;
    });
  const run = async (role: EntryMemberRole, claimed: boolean) => {
    const db = getSync();
    if (!(await write(db, role, claimed))) return;
    toast({
      message: t(claimed ? "claim.claimed" : "claim.released", { role: t(`roles.${role}`) }),
      undo: () => void write(db, role, !claimed),
      data: { [claimed ? "data-role-claimed" : "data-role-released"]: role },
    });
  };
  return {
    region,
    claim: (role: EntryMemberRole) => void run(role, true),
    release: (role: EntryMemberRole) => void run(role, false),
  };
}
