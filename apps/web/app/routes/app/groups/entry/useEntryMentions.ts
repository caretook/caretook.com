import type { MentionAddResult, MentionKind } from "~/components/notes/useMentionPopup";
import type { MentionFromGroup, MentionMember } from "~/lib/providers/mentionOptions";
import type { ImportSource } from "~/lib/providers/providerImport";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { entryMembers as entryMembersText, entryPage } from "@caretook/data/i18n";
import { useState } from "react";
import { useText } from "~/lib/i18n/useText";
import { useMentionProviders } from "~/lib/providers/mentionProviders.sync";
import { getSync } from "~/lib/sync";
import { addMentionedMember, mentionRole, useMentionMembers } from "~/lib/timeline/mentionMembers.sync";
import { createAndLinkProvider, importAndLinkProvider, linkProvider } from "~/lib/providers/providers.sync";

type Failed = { ok: false; error: string };

/** What the console logs when a mention's write throws, by what it was writing. */
export const MENTION_WRITE_FAILED = {
  member: "Couldn't add the member",
  provider: "Couldn't link the provider",
} as const;

/**
 * A link whose local write throws (the database closed under it at sign-out
 * or teardown, a disk error) is a failed result, logged with what it was
 * writing, never a rejection left unhandled (B-845): a mention's link runs
 * on after the pick.
 */
async function caught<T extends { ok: boolean }>(
  write: () => Promise<T>,
  failed: string,
  what: MentionKind,
): Promise<T | Failed> {
  try {
    return await write();
  } catch (e) {
    console.error(MENTION_WRITE_FAILED[what], e);
    return { ok: false, error: failed };
  }
}

/**
 * The entry page's mentions: the group's providers for the editor (live,
 * deleted ones included so their chips grey) and its current members, and
 * what a mention does here: it links the provider to the entry, as the With
 * row does (a draft is saved first; a provider already linked stays one
 * link). A member picked is added with no role (an
 * event's) or With (a note's or lab results'), as the With picker does, unless already there in that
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
  const page = useText(entryPage);
  const providers = useMentionProviders(groupId);
  const members = useMentionMembers(groupId);
  const [error, setError] = useState<string | null>(null);

  const onMention = (id: string, picked: MentionKind) => {
    if (picked === "member") {
      const role = mentionRole(kind);
      if (!role) return;
      void caught(
        async (): Promise<{ ok: true } | Failed> => {
          if (!(await ensureStored())) return { ok: false, error: t("add.notSaved") };
          const res = await addMentionedMember(getSync(), { id: entryId, kind }, role, id);
          return res.ok ? res : { ok: false, error: t("add.failed") };
        },
        t("add.failed"),
        "member",
      ).then((res) => setError(res.ok ? null : res.error));
      return;
    }
    void caught(
      async (): Promise<{ ok: true } | Failed> => {
        if (!(await ensureStored())) return { ok: false, error: page("mention.notStored") };
        return linkProvider(getSync(), entryId, id);
      },
      page("mention.failed"),
      "provider",
    ).then((res) => setError(res.ok ? null : res.error));
  };

  const onAdd = (name: string): Promise<MentionAddResult> =>
    caught(
      async (): Promise<MentionAddResult> => {
        if (!(await ensureStored())) return { ok: false, error: page("mention.notStored") };
        return createAndLinkProvider(getSync(), entryId, { type: "clinician", name });
      },
      page("mention.failed"),
      "provider",
    );

  const onImport = (choice: MentionFromGroup, source: readonly ImportSource[]): Promise<MentionAddResult> =>
    caught(
      async (): Promise<MentionAddResult> => {
        if (!(await ensureStored())) return { ok: false, error: page("mention.notStored") };
        return importAndLinkProvider(getSync(), entryId, source, choice.id);
      },
      page("mention.failed"),
      "provider",
    );

  return { providers, members, onMention, onAdd, onImport, error };
}
