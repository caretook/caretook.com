import type { AssignPick } from "~/lib/care-groups/assignOptions";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { MenuEntry } from "~/components/ui";

import { providers } from "@caretook/data/i18n";
import { isManagerRole } from "@caretook/data/permissions";
import { isPersonType } from "@caretook/data/schema";
import { Merge, Split } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { AssignBox } from "~/components/members/people/AssignBox";
import { dismissToast, Message, Sheet, toast } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { failedSaveText } from "~/lib/profiles/profileSave";
import { merge, separate } from "~/lib/providers/memberLink.sync";
import { useMemberRows } from "~/lib/providers/useGroupPeople";
import { getSync } from "~/lib/sync";
import { useOnline } from "~/lib/sync/useOnline";

const NO_MEMBERS: MemberDetailRow[] = [];

type Pair = { contactId: string; contactName: string; userId: string; memberName: string };

/** The last merge's or separation's toast: the next one takes its place, as its Undo no longer means anything. */
let lastToast: string | null = null;
const say = (options: Parameters<typeof toast>[0]) => {
  if (lastToast) dismissToast(lastToast);
  lastToast = toast(options);
};

/** Merging and separating, each at once and with Undo, which does the other. `may`: an owner or admin, online. */
const useLinking = () => {
  const t = useText(providers);
  const { id: groupId, role, userId } = useGroup();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const who = { groupId, forUser: userId };
  const failed = async (e: unknown) => void toast({ message: await failedSaveText(e, userId) });
  const run = async (act: () => Promise<void>, done: () => void) => {
    setBusy(true);
    try {
      await act();
      done();
    } catch (e) {
      await failed(e);
    } finally {
      setBusy(false);
    }
  };
  return {
    may: online && isManagerRole(role),
    busy,
    merge: (pair: Pair, then: () => void) =>
      run(
        () => merge(getSync(), who, pair),
        () => {
          then();
          say({
            message: t("member.merged", { name: pair.contactName, member: pair.memberName }),
            undo: () => void separate(getSync(), who, pair.contactId).catch(failed),
            data: { "data-merged": "" },
          });
        },
      ),
    separate: (pair: Omit<Pair, "memberName">) =>
      run(
        () => separate(getSync(), who, pair.contactId),
        () =>
          say({
            message: t("member.separated", { name: pair.contactName }),
            undo: () => void merge(getSync(), who, pair).catch(failed),
            data: { "data-separated": "" },
          }),
      ),
  };
};

/** Who one half of a merge is: a saved person, or a member. */
export type MergeSide = { contact: LocalProvider } | { member: { id: string; name: string } };

/**
 * The ⋯ menu's Merge, of a saved person who isn't a member with a member, or
 * the other way around, and its sheet: the people picker on the other kind. A
 * choice merges at once and opens the member's page, with Undo.
 */
export function useMergeItem(side: MergeSide): { item: MenuEntry; sheet: React.ReactNode } {
  const t = useText(providers);
  const linking = useLinking();
  const [open, setOpen] = useState(false);
  const contact = "contact" in side ? side.contact : null;
  if (!linking.may || (contact && (contact.memberId || !isPersonType(contact.type))))
    return { item: null, sheet: null };
  return {
    item: {
      id: "merge",
      label: t(contact ? "member.mergeWithMember" : "member.mergeWithSaved"),
      icon: Merge,
      isDisabled: linking.busy,
      onAction: () => setOpen(true),
    },
    sheet: open && <MergeSheet side={side} linking={linking} onClose={() => setOpen(false)} />,
  };
}

function MergeSheet({
  side,
  linking,
  onClose,
}: {
  side: MergeSide;
  linking: ReturnType<typeof useLinking>;
  onClose: () => void;
}) {
  const t = useText(providers);
  const { id: groupId } = useGroup();
  const navigate = useNavigate();
  const rows = useMemberRows(groupId, NO_MEMBERS);
  const contact = "contact" in side ? side.contact : null;
  const name = "contact" in side ? side.contact.name : side.member.name;
  const pairOf = (pick: AssignPick): Pair | null => {
    if ("contact" in side)
      return "userId" in pick
        ? {
            contactId: side.contact.id,
            contactName: side.contact.name,
            userId: pick.userId,
            memberName: rows.find((m) => m.user_id === pick.userId)?.name?.trim() || t("member.aMember"),
          }
        : null;
    return "contactId" in pick
      ? {
          contactId: pick.contactId,
          contactName: pick.name,
          userId: side.member.id,
          memberName: side.member.name,
        }
      : null;
  };
  const pick = (picked: AssignPick) => {
    const pair = pairOf(picked);
    if (!pair) return;
    void linking.merge(pair, () => {
      onClose();
      // The saved person's own page gives way to the member's.
      if (contact) void navigate(appUrls.memberPage(groupId, pair.userId), { replace: true });
    });
  };
  return (
    <Sheet isOpen onOpenChange={(next) => !next && onClose()} title={t("member.mergeTitle", { name })}>
      <div className="space-y-3" data-merge-sheet="" aria-busy={linking.busy || undefined}>
        <p className="text-muted text-sm">{t("member.mergeHint")}</p>
        <AssignBox
          label={t(contact ? "member.findMember" : "member.findSaved")}
          only={contact ? "members" : "people"}
          members={rows.map((m) => ({ userId: m.user_id, name: m.name, role: m.role, image: m.image }))}
          onPick={pick}
          focusOnMount
        />
        <Message>{linking.busy ? t("member.merging") : null}</Message>
      </div>
    </Sheet>
  );
}

/** The ⋯ menu's Separate, one for each contact the group saved that is merged with the member. */
export function useSeparateItems(userId: string, saved: readonly LocalProvider[]): MenuEntry[] {
  const t = useText(providers);
  const linking = useLinking();
  if (!linking.may) return [];
  return saved.map(({ id, name }) => ({
    id: `separate-${id}`,
    label: t("member.separate", { name }),
    icon: Split,
    isDisabled: linking.busy,
    onAction: () => void linking.separate({ contactId: id, contactName: name, userId }),
  }));
}
