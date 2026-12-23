import type { ContactField, ContactKind, ScanRow } from "@caretook/data/domain";
import type { ReviewRules } from "~/lib/scan/reviewRows";
import type { ContactHere } from "~/lib/providers/scannedContacts";

import { isContactKind, isPlaceContact } from "@caretook/data/domain";
import { labelWords, providerParts, scan } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { PROVIDER_LIMITS } from "@caretook/data/schema";
import { useState } from "react";
import { ScanReview, ScanScreen } from "~/components/scan";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { addScannedContacts } from "~/lib/providers/addScannedContacts";
import { contactDraft, contactReader } from "~/lib/providers/contactReader";
import { acceptContact, fitContacts, isContactHere, sameContact } from "~/lib/providers/scannedContacts";
import { getSync } from "~/lib/sync";

const KINDS: readonly ContactKind[] = ["clinician", "person", "practice", "pharmacy", "lab", "place"];
type Found = { found: ScanRow<ContactField>[]; pages?: { read: number; pages: number } };

/**
 * The scan of a page of contacts (a care team page, a staff list, a discharge sheet, a card), for Add contact.
 * One contact or many, they are checked row by row here, saved together, and then `onScanned`. A page is read
 * from a photo or a file, so there is no moving camera. Loaded only when it opens.
 */
export default function ContactScan({
  providers,
  onScanned,
  onCancel,
}: {
  /** The group's contacts: a row of the same name is here already, and a place of the same name is reused. */
  providers: readonly ContactHere[];
  onScanned: (count: number) => void;
  onCancel: () => void;
}) {
  const t = useText(providerParts);
  const said = useText(scan);
  const words = useWords();
  const { id: groupId } = useGroup();
  const [listed, setListed] = useState<Found | null>(null);

  if (!listed)
    return (
      <ScanScreen
        readers={[contactReader]}
        words={{ title: said("contact.title"), how: said("contact.how"), nothing: said("contact.nothing") }}
        onDone={({ readings, pages }) => {
          const first = readings[0];
          if (first?.rows !== "many") return onCancel();
          setListed({ found: fitContacts(first.found as ScanRow<ContactField>[]), pages });
        }}
        onCancel={onCancel}
      />
    );

  const kindWords = (kind: string) => labelWords({ providerType }, kind as ContactKind, words);
  const isPerson = (values: { kind?: string }) => !isContactKind(values.kind) || !isPlaceContact(values.kind);
  const rules: ReviewRules<ContactField> = {
    name: "name",
    isHere: (values) => isContactHere(values, providers),
    same: sameContact,
  };
  return (
    <ScanReview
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
        { key: "phone", label: t("form.phone"), maxLength: PROVIDER_LIMITS.phoneNumber },
        { key: "address", label: t("form.address"), long: true, maxLength: PROVIDER_LIMITS.address },
        // Only a person works somewhere.
        { key: "placeName", label: t("form.worksAt"), maxLength: PROVIDER_LIMITS.name, shows: isPerson },
      ]}
      accept={acceptContact}
      words={{
        title: said("contacts.title"),
        summary: ({ name }) => name ?? "",
        detail: (values) =>
          [
            values.kind && kindWords(values.kind),
            values.specialty,
            values.phone,
            isPerson(values) && values.placeName && said("contacts.at", { place: values.placeName }),
            values.address?.replace(/\n/g, ", "),
          ]
            .filter(Boolean)
            .join(" · ") || null,
      }}
      save={async (rows) => {
        const saved = await addScannedContacts(
          getSync(),
          groupId,
          rows.map((row) => contactDraft({ values: row.values, unsure: [] })),
          providers,
        );
        return saved.ok ? { ok: true } : { failed: saved.error, row: saved.row };
      }}
      onSaved={onScanned}
      onCancel={onCancel}
    />
  );
}
