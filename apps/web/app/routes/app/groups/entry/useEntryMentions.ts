import type { EntryRole } from "@caretook/data/domain";
import type { MentionAddResult, MentionKind } from "~/components/notes/useMentionPopup";
import type { MentionFromGroup, MentionMember } from "~/lib/providers/mentionOptions";
import type { ImportSource } from "~/lib/providers/providerImport";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import type { SyncDb } from "~/lib/sync";
import type { DeviceRow, timelineEntryMembers } from "~/lib/sync/schema";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { readRole } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useMemo, useState } from "react";
import { useText } from "~/lib/i18n/useText";
import { useMentionProviders } from "~/lib/providers/mentionProviders.sync";
import { getSync, useLiveQuery } from "~/lib/sync";
import { linkMember } from "~/lib/timeline/entryMembers.sync";
import { membersQuery, readRows } from "~/lib/timeline/timeline.sync";
import { createAndLinkProvider, importAndLinkProvider, linkProvider } from "~/lib/providers/providers.sync";

const NOT_STORED = "Couldn't save this entry, so the provider wasn't linked.";
const WRITE_FAILED = "Couldn't link the provider. Try again.";

type Failed = { ok: false; error: string };

const NO_MEMBERS: MemberRow[] = [];

/** The role a mentioned member is added in: an event's Going, a note's With; elsewhere none. */
const mentionRole = (kind: string): EntryRole | null =>
  kind === "event" ? "going" : kind === "note" ? "with" : null;

/**
 * Adds a mentioned member to the entry in `role`, unless a row of theirs
 * already reads as that role (`readRole`: an event's stored With is Going,
 * a note's every role is With), so a second mention adds no second row.
 */
const addMentioned = async (
  db: SyncDb,
  entry: { id: string; kind: string },
  role: EntryRole,
  userId: string,
) => {
  const rows = await readRows<DeviceRow<typeof timelineEntryMembers, "role">>(db, {
    sql: "SELECT role FROM timeline_entry_member WHERE entry_id = ? AND user_id = ?",
    params: [entry.id, userId.toLowerCase()],
  });
  if (rows.some((row) => !!row.role && readRole(entry.kind, row.role) === role)) return { ok: true as const };
  return linkMember(db, entry.id, role, { userId });
};

/**
 * A link whose local write throws (the database closed under it at sign-out
 * or teardown, a disk error) is a failed result, logged, never a rejection
 * left unhandled (B-845): a mention's link runs on after the pick.
 */
async function caught<T extends { ok: boolean }>(
  write: () => Promise<T>,
  failed = WRITE_FAILED,
): Promise<T | Failed> {
  try {
    return await write();
  } catch (e) {
    console.error("Couldn't link the provider", e);
    return { ok: false, error: failed };
  }
}

/**
 * The entry page's mentions: the group's providers for the editor (live,
 * deleted ones included so their chips grey) and its current members, and
 * what a mention does here: it links the provider to the entry, as the With
 * row does (a draft is saved first; a provider already linked stays one
 * link). A member picked on an event or a note is added as Going (an
 * event's) or With, as the With picker does, unless already there in that
 * role; elsewhere a member's mention is a chip only. The popup's add row
 * creates a clinician and links it in one step, and a "From <group>" pick
 * copies that provider here and links the copy in one step. Deleting a
 * mention changes no link. A write that throws is reported as an error,
 * like a refusal. Returns data and callbacks only.
 */
export function useEntryMentions({
  groupId,
  entryId,
  kind,
  ensureStored,
}: {
  groupId: string;
  entryId: string;
  /** The entry's kind: which role a mentioned member is added in. */
  kind: string;
  /** Saves a draft; resolves true once the entry is stored. */
  ensureStored: () => Promise<boolean>;
}): {
  providers: readonly LocalProvider[];
  members: readonly MentionMember[];
  onMention: (id: string, kind: MentionKind) => void;
  onAdd: (name: string) => Promise<MentionAddResult>;
  onImport: (choice: MentionFromGroup, source: readonly ImportSource[]) => Promise<MentionAddResult>;
  error: string | null;
} {
  const t = useText(entryMembersText);
  const providers = useMentionProviders(groupId);
  const mq = membersQuery(groupId);
  const memberRows = useLiveQuery<MemberRow>(mq.sql, mq.params, NO_MEMBERS);
  const members = useMemo(
    () => memberRows.map(({ user_id: userId, name }) => ({ userId, name })),
    [memberRows],
  );
  const [error, setError] = useState<string | null>(null);

  const onMention = (id: string, picked: MentionKind) => {
    if (picked === "member") {
      const role = mentionRole(kind);
      if (!role) return;
      void caught(async (): Promise<{ ok: true } | Failed> => {
        if (!(await ensureStored())) return { ok: false, error: t("add.notSaved") };
        const res = await addMentioned(getSync(), { id: entryId, kind }, role, id);
        return res.ok ? res : { ok: false, error: t("add.failed") };
      }, t("add.failed")).then((res) => setError(res.ok ? null : res.error));
      return;
    }
    void caught(async (): Promise<{ ok: true } | Failed> => {
      if (!(await ensureStored())) return { ok: false, error: NOT_STORED };
      return linkProvider(getSync(), entryId, id);
    }).then((res) => setError(res.ok ? null : res.error));
  };

  const onAdd = (name: string): Promise<MentionAddResult> =>
    caught(async (): Promise<MentionAddResult> => {
      if (!(await ensureStored())) return { ok: false, error: NOT_STORED };
      return createAndLinkProvider(getSync(), entryId, { type: "clinician", name });
    });

  const onImport = (choice: MentionFromGroup, source: readonly ImportSource[]): Promise<MentionAddResult> =>
    caught(async (): Promise<MentionAddResult> => {
      if (!(await ensureStored())) return { ok: false, error: NOT_STORED };
      return importAndLinkProvider(getSync(), entryId, source, choice.id);
    });

  return { providers, members, onMention, onAdd, onImport, error };
}
