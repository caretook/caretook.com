import type { EntryPerson } from "@caretook/data/domain";
import type { ActionResult } from "~/lib/core/api";
import type { EntryMemberRow } from "~/lib/timeline/entryMembers.sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useLayoutEffect, useRef, useState } from "react";
import { isLost } from "~/components/members/people/isLost";
import { toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { linkProvider, unlinkProvider } from "~/lib/providers/providers.sync";
import { getSync } from "~/lib/sync";
import { restoreMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";

/** A draft's providers, not linked yet: their ids, and taking one off and putting it back. */
export type PendingProviders = {
  ids: readonly string[];
  onDrop: (providerId: string) => void;
  onRestore: (providerId: string) => Promise<ActionResult>;
};

/** Taking one row off: `undo` is null where it couldn't be put back, so it asks first. */
type Removal = {
  key: string;
  name: string;
  write: () => Promise<ActionResult>;
  undo: (() => Promise<ActionResult>) | null;
  data: `data-${string}`;
};

/**
 * Taking people and providers off an entry, from the People sheet's list: at
 * once, with "Removed <name>" and Undo. A person goes from every role in one
 * write, and one Undo puts every row back. A draft's provider is only dropped
 * from it. A former member, a blank name or a deleted provider asks first
 * (`confirming`) and has no Undo: the server wouldn't take them again.
 *
 * `keys` are the rows shown, in order, each a `data-sheet-row` in the
 * `region`: once the removed one is gone, focus goes to the next one's × (the
 * last one's, when it was last), else to the search's place.
 */
export function useSheetRemovals({
  entryId,
  rows,
  keys,
  pending,
}: {
  entryId: string;
  rows: readonly EntryMemberRow[];
  keys: readonly string[];
  pending: PendingProviders;
}) {
  const t = useText(entryMembersText);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Removal | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const region = useRef<HTMLDivElement>(null);
  // The row being taken off, and those after it, until it's gone from the list.
  const leaving = useRef<{ key: string; after: readonly string[] } | null>(null);

  useLayoutEffect(() => {
    const within = region.current;
    const left = leaving.current;
    if (!within || !left || keys.includes(left.key)) return;
    leaving.current = null;
    // Its × went with focus, so that fell back on the page (or the dialog). Anywhere else, the user moved it.
    const at = document.activeElement;
    if (at && !at.contains(within)) return;
    const next = left.after.find((key) => keys.includes(key)) ?? keys.at(-1);
    const row = [...within.querySelectorAll<HTMLElement>("[data-sheet-row]")].find(
      (el) => el.dataset.sheetRow === next,
    );
    const search = within.querySelector<HTMLElement>("[data-people-search]");
    const to =
      row?.querySelector<HTMLElement>("[data-sheet-remove]") ?? search?.querySelector("input") ?? search;
    to?.focus();
  });

  const report = (res: ActionResult) => setError(res.ok ? null : res.error);
  const run = async ({ key, name, write, undo, data }: Removal) => {
    const left = { key, after: keys.slice(keys.indexOf(key) + 1) };
    leaving.current = left;
    const res = await write();
    report(res);
    if (!res.ok) {
      if (leaving.current === left) leaving.current = null;
      return;
    }
    toast({
      message: t("remove.removed", { name }),
      ...(undo && {
        undo: () => {
          if (leaving.current === left) leaving.current = null;
          void undo().then(report);
        },
      }),
      data: { [data]: "" },
    });
  };
  const ask = (removal: Removal) => {
    if (removal.undo) return void run(removal);
    setConfirming(removal);
    setConfirmOpen(true);
  };

  return {
    region,
    error,
    confirming,
    confirmOpen,
    confirm: () => {
      setConfirmOpen(false);
      if (confirming) void run(confirming);
    },
    cancel: () => setConfirmOpen(false),
    removePerson: (key: string, name: string, person: EntryPerson) => {
      const theirs = rows.filter(({ id }) => person.linkIds.includes(id));
      ask({
        key,
        name,
        write: () => unlinkMember(getSync(), person.linkIds),
        undo: isLost(person) ? null : () => restoreMember(getSync(), entryId, theirs),
        data: "data-person-removed",
      });
    },
    removeProvider: (key: string, name: string, provider: { id: string; deletedAt: string | null }) => {
      const { id, deletedAt } = provider;
      const unlink = () => unlinkProvider(getSync(), entryId, id);
      const isPending = pending.ids.includes(id);
      const drop = () => {
        pending.onDrop(id);
        // Linked by a save the list doesn't show yet; on a draft this writes nothing.
        return unlink();
      };
      const relink = () => (isPending ? pending.onRestore(id) : linkProvider(getSync(), entryId, id));
      ask({
        key,
        name,
        write: isPending ? drop : unlink,
        undo: deletedAt ? null : relink,
        data: "data-provider-removed",
      });
    },
  };
}
