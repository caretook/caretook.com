import type { ComponentProps } from "react";
import type { RecentAction } from "~/lib/app-shell/recentActions";
import type { ContactField, ContactKind, ScanRow } from "@caretook/data/domain";
import type { ContactHere } from "~/lib/providers/scannedContacts";
import type { ReviewRules } from "~/lib/scan/reviewRows";
import type { PagesRead, ScanPicture } from "~/lib/scan/scanFound";

import { isContactKind, isPlaceContact } from "@caretook/data/domain";
import { labelWords, providerParts, scan } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { PROVIDER_LIMITS } from "@caretook/data/schema";
import { ScanReview } from "~/components/scan";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { contactQuestions } from "~/lib/providers/contactQuestions";
import { addScannedContacts } from "~/lib/providers/addScannedContacts";
import { contactDraft } from "~/lib/providers/contactReader";
import { phoneLabelText } from "~/lib/providers/contactActions";
import { phoneLabelFrom } from "~/lib/providers/phoneLabels";
import { acceptContact, fitContacts, isContactHere, sameContact } from "~/lib/providers/scannedContacts";
import { getSync } from "~/lib/sync";

const KINDS: readonly ContactKind[] = ["clinician", "person", "practice", "pharmacy", "lab", "place"];

/** A scanned page's contacts as the review takes them. */
export type ListedContacts = {
  found: ScanRow<ContactField>[];
  pages?: PagesRead;
  /** The photos its rows were read from, for the check's questions. In memory only. */
  pictures?: readonly ScanPicture[];
};

/** A scanned page's rows, fitted to their fields. */
export const listedContacts = (
  found: readonly ScanRow[],
  { pages, pictures }: Pick<ListedContacts, "pages" | "pictures"> = {},
): ListedContacts => ({
  found: fitContacts(found as ScanRow<ContactField>[]),
  pages,
  pictures,
});

/**
 * A scanned page of contacts, checked row by row and saved together with the places they name, with one Undo
 * (`addScannedContacts`). Wherever a page is scanned from: the Add contact form, a setup step, Jot.
 */
export function ContactsReview({
  listed,
  providers,
  shown,
  onSaved,
  onCancel,
  ...walk
}: {
  listed: ListedContacts;
  /** The group's contacts: a row of the same name is here already, and a place of the same name is reused. */
  providers: readonly ContactHere[];
  /** The screen shows the save's Undo itself (a line in Jot), so there is no toast. */
  shown?: (action: RecentAction) => void;
  /** The ticked rows were added: how many. */
  onSaved: (count: number) => void;
  onCancel: () => void;
} & Pick<ComponentProps<typeof ScanReview<ContactField>>, "step" | "kept" | "keep" | "onSkip" | "readAs">) {
  const t = useText(providerParts);
  const said = useText(scan);
  const words = useWords();
  const { id: groupId } = useGroup();
  const kindWords = (kind: string) => labelWords({ providerType }, kind as ContactKind, words);
  const isPerson = (values: { kind?: string }) => !isContactKind(values.kind) || !isPlaceContact(values.kind);
  /** A number's field, with what the page calls the number: "Phone (Office)". */
  const phoneNamed = (field: string, printed?: string) => {
    const label = printed && phoneLabelText(phoneLabelFrom(printed), words);
    return label ? `${field} (${label})` : field;
  };
  const rules: ReviewRules<ContactField> = {
    name: "name",
    isHere: (values) => isContactHere(values, providers),
    same: sameContact,
  };
  return (
    <ScanReview
      {...walk}
      found={listed.found}
      pages={listed.pages}
      rules={rules}
      fields={[
        { key: "name", label: t("form.name"), maxLength: PROVIDER_LIMITS.name },
        {
          key: "kind",
          label: t("form.kind"),
          options: KINDS.map((value) => ({ value, label: kindWords(value) })),
        },
        {
          key: "specialty",
          label: (values) => t(`form.specialty.${isContactKind(values.kind) ? values.kind : "person"}`),
          maxLength: PROVIDER_LIMITS.specialty,
        },
        {
          key: "phone",
          label: ({ phoneLabel }) => phoneNamed(t("form.phone"), phoneLabel),
          maxLength: PROVIDER_LIMITS.phoneNumber,
        },
        {
          key: "phone2",
          label: ({ phone2Label }) => phoneNamed(said("contacts.phone2"), phone2Label),
          maxLength: PROVIDER_LIMITS.phoneNumber,
          // A second one is asked for only after a first.
          shows: ({ phone, phone2 }) => !!phone || !!phone2,
        },
        { key: "email", label: t("form.email"), maxLength: PROVIDER_LIMITS.email },
        { key: "address", label: t("form.address"), long: true, maxLength: PROVIDER_LIMITS.address },
        // Only a person works somewhere.
        { key: "placeName", label: t("form.worksAt"), maxLength: PROVIDER_LIMITS.name, shows: isPerson },
      ]}
      accept={acceptContact}
      rowQuestions={{
        of: (row) =>
          contactQuestions(row, {
            ask: (key) => said(`contacts.asks.${key}`),
            job: {
              ask: (title) => said("contacts.askJob", { title }),
              yes: said("contacts.jobYes"),
            },
            label: (key) =>
              key === "phone2"
                ? said("contacts.phone2")
                : key === "specialty"
                  ? t(`form.specialty.${isContactKind(row.values.kind) ? row.values.kind : "person"}`)
                  : t(`form.${key === "placeName" ? "worksAt" : key}`),
            kinds: KINDS.map((value) => ({ value, label: kindWords(value) })),
            leaveOut: said("contacts.leaveOut"),
          }),
        pictures: listed.pictures,
      }}
      words={{
        title: said("contacts.title"),
        add: (count) => said("contacts.add", { count }),
        summary: ({ name }) => name ?? "",
      }}
      save={async (rows, left) => {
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
