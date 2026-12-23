import type { ContactValues, SharedField } from "@caretook/data/schema";
import type { SharingRow } from "~/lib/care-groups/sharing.sync";

import { labelWords, settings } from "@caretook/data/i18n";
import { sharedField } from "@caretook/data/labels/profiles";
import { accountDetails, SHARED_FIELDS } from "@caretook/data/domain";
import { useRef, useState } from "react";
import { useRevalidator } from "react-router";
import { SettingsCard } from "~/components/settings";
import { CheckField, Message } from "~/components/ui";
import { FIELD_LABEL } from "~/components/ui/styles";
import { sharingQuery, toSharedFields } from "~/lib/care-groups/sharing.sync";
import { toActionResult } from "~/lib/core/api";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";

/**
 * What each of your groups sees of your account's contact details: three
 * ticks per group, each saved as it's made. A detail your account lacks can be
 * ticked, and says there's none yet. Offline the ticks still read, disabled.
 */
export function GroupSharing({
  userId,
  contact,
  initial,
}: {
  userId: string;
  /** Your saved details; null when they couldn't be read (offline). */
  contact: ContactValues | null;
  initial: SharingRow[];
}) {
  const t = useText(settings);
  const query = sharingQuery(userId);
  const groups = useLiveQuery<SharingRow>(query.sql, query.params, initial);
  if (groups.length === 0) return null;
  return (
    <SettingsCard id="sharing" title={t("contact.groups.title")}>
      <p className="text-muted text-sm">{t("contact.groups.help")}</p>
      {groups.map((group) => (
        <GroupTicks
          key={group.id}
          userId={userId}
          groupId={group.id}
          name={group.name ?? ""}
          synced={toSharedFields(group.shared_fields)}
          contact={contact}
        />
      ))}
    </SettingsCard>
  );
}

const same = (a: readonly SharedField[], b: readonly SharedField[]) => a.join() === b.join();

function GroupTicks({
  userId,
  groupId,
  name,
  synced,
  contact,
}: {
  userId: string;
  groupId: string;
  name: string;
  /** What's ticked on this device's copy, which a save reaches only when it syncs back. */
  synced: SharedField[];
  contact: ContactValues | null;
}) {
  const t = useText(settings);
  const words = useWords();
  const { revalidate } = useRevalidator();
  // What was just chosen, shown until the device's copy has it.
  const [chosen, setChosen] = useState<SharedField[] | null>(null);
  const [status, setStatus] = useState<{ saved: true } | { error: string } | null>(null);
  // One save at a time, in the order made: each sends the whole choice.
  const queue = useRef(Promise.resolve());
  const latest = useRef(0);
  if (chosen && same(chosen, synced)) setChosen(null);
  const ticked = chosen ?? synced;
  const held = accountDetails(contact);

  const choose = (field: SharedField, on: boolean) => {
    const next = SHARED_FIELDS.filter((f) => (f === field ? on : ticked.includes(f)));
    const mine = ++latest.current;
    setChosen(next);
    setStatus(null);
    queue.current = queue.current.then(async () => {
      try {
        await rpc.careGroup.setSharedDetails({ groupId, fields: next }, { context: { forUser: userId } });
        if (mine === latest.current) setStatus({ saved: true });
      } catch (e) {
        if (mine !== latest.current) return;
        setChosen(null);
        const result = e instanceof TypeError ? null : toActionResult(e);
        setStatus({
          error: result && !result.ok ? result.error : textOf(settings)("contact.groups.offline"),
        });
        // Finds a lost connection or session, as opening the page does.
        void revalidate();
      }
    });
  };

  return (
    <fieldset className="flex flex-col gap-2" data-group-sharing={groupId}>
      <legend className={FIELD_LABEL}>{name}</legend>
      {SHARED_FIELDS.map((field) => (
        <CheckField
          key={field}
          label={labelWords({ sharedField }, field, words)}
          help={contact && !held[field] ? t("contact.groups.none") : undefined}
          checked={ticked.includes(field)}
          disabled={!contact}
          onChange={(event) => choose(field, event.target.checked)}
        />
      ))}
      <Message tone="success">{status && "saved" in status ? t("saved.done") : null}</Message>
      {status && "error" in status && <Message tone="error">{status.error}</Message>}
    </fieldset>
  );
}
