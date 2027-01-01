import type { ComponentProps } from "react";
import type { RecentAction } from "~/lib/app-shell/recentActions";
import type { ContactField, ScanRow } from "@caretook/data/domain";
import type { ContactHere } from "~/lib/providers/scannedContacts";
import type { ReviewRules } from "~/lib/scan/reviewRows";
import type { OnGrown, Read } from "~/components/scan";
import type { ScanFrom } from "~/lib/scan/scanFound";

import { scan } from "@caretook/data/i18n";
import { ReadOn, ScanReview } from "~/components/scan";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useContactFields } from "~/lib/providers/contactFields";
import { contactQuestions } from "~/lib/providers/contactQuestions";
import { addScannedContacts } from "~/lib/providers/addScannedContacts";
import { contactDraft } from "~/lib/providers/contactReader";
import { acceptContact, fitContacts, isContactHere, sameContact } from "~/lib/providers/scannedContacts";
import { getSync } from "~/lib/sync";

/** A scanned page's contacts as the review takes them. */
export type ListedContacts = ScanFrom & { found: ScanRow<ContactField>[] };

const fit = (found: readonly ScanRow[]) => fitContacts(found as ScanRow<ContactField>[]);

/** A scanned page's rows, fitted to their fields. */
export const listedContacts = (
  found: readonly ScanRow[],
  { pages, pictures, files }: ScanFrom = {},
): ListedContacts => ({ found: fit(found), pages, pictures, files });

/**
 * A scanned page of contacts, checked row by row and saved together with the places they name, with one Undo
 * (`addScannedContacts`). Wherever a page is scanned from: the Add contact form, a setup step, Jot.
 */
export function ContactsReview({ kept, keep, onGrown, ...check }: Props) {
  const { found, pages, files } = check.listed;
  return (
    <ReadOn<ContactField>
      kind="contacts"
      name="name"
      fit={fit}
      found={found}
      pages={pages}
      files={files}
      kept={kept}
      keep={keep}
      onGrown={onGrown}
    >
      {(read) => <ContactsCheck {...check} read={read} />}
    </ReadOn>
  );
}

type Props = {
  listed: ListedContacts;
  /** The group's contacts: a row of the same name is here already, and a place of the same name is reused. */
  providers: readonly ContactHere[];
  /** The screen shows the save's Undo itself (a line in Jot), so there is no toast. */
  shown?: (action: RecentAction) => void;
  /** The ticked rows were added: how many. */
  onSaved: (count: number) => void;
  onCancel: () => void;
  onGrown?: OnGrown;
} & Pick<ComponentProps<typeof ScanReview<ContactField>>, "step" | "kept" | "keep" | "onSkip" | "readAs">;

function ContactsCheck({
  listed,
  read: now,
  providers,
  shown,
  onSaved,
  onCancel,
  ...walk
}: Omit<Props, "kept" | "keep" | "onGrown"> & { read: Read<ContactField> }) {
  const said = useText(scan);
  const { id: groupId } = useGroup();
  const { fields, questionWords } = useContactFields();
  const rules: ReviewRules<ContactField> = {
    name: "name",
    isHere: (values) => isContactHere(values, providers),
    same: sameContact,
  };
  return (
    <ScanReview
      {...walk}
      {...now.walk}
      found={now.found}
      rules={rules}
      fields={fields}
      accept={acceptContact}
      rowQuestions={{
        of: (row) => contactQuestions(row, questionWords(row.values)),
        pictures: listed.pictures,
      }}
      words={{
        title: said("contacts.title"),
        lead: (rows) =>
          said("contacts.lead", { count: rows.filter(({ doubt }) => doubt !== "missed").length }),
        add: (count) => said("contacts.add", { count }),
        summary: ({ name }) => name ?? "",
      }}
      save={async (rows, left) => {
        if (now.waits) return { failed: now.waits };
        const saved = await addScannedContacts(
          getSync(),
          groupId,
          rows.map((row) => contactDraft({ values: row.values, unsure: [] })),
          providers,
          shown,
          left,
        );
        return saved.ok ? { ok: true } : { failed: saved.error, row: saved.row };
      }}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  );
}
