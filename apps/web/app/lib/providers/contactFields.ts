import type { ContactField, ContactKind } from "@caretook/data/domain";
import type { ReviewField } from "~/components/scan/ScanReview";
import type { ContactQuestionWords } from "./contactQuestions";

import { isContactKind, isPlaceContact } from "@caretook/data/domain";
import { labelWords, providerParts, scan } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { PROVIDER_LIMITS } from "@caretook/data/schema";
import { useText } from "../i18n/useText";
import { useWords } from "../i18n/useWords";
import { phoneLabelText } from "./contactActions";
import { phoneLabelFrom } from "./phoneLabels";

const KINDS: readonly ContactKind[] = ["clinician", "person", "practice", "pharmacy", "lab", "place"];

const isPerson = (values: { kind?: string }) => !isContactKind(values.kind) || !isPlaceContact(values.kind);

/**
 * A read contact's fields, and the words its questions are asked in, as every check that holds contacts shows
 * them: a page of contacts, and a paper that names some.
 */
export function useContactFields() {
  const t = useText(providerParts);
  const said = useText(scan);
  const words = useWords();
  const kindWords = (kind: string) => labelWords({ providerType }, kind as ContactKind, words);
  const kinds = KINDS.map((value) => ({ value, label: kindWords(value) }));
  const specialty = ({ kind }: { kind?: string }) =>
    t(`form.specialty.${isContactKind(kind) ? kind : "person"}`);
  /** A number's field, with what the page calls the number: "Phone (Office)". */
  const phoneNamed = (field: string, printed?: string) => {
    const label = printed && phoneLabelText(phoneLabelFrom(printed), words);
    return label ? `${field} (${label})` : field;
  };
  const fields: ReviewField<ContactField>[] = [
    { key: "name", label: t("form.name"), maxLength: PROVIDER_LIMITS.name },
    { key: "kind", label: t("form.kind"), options: kinds },
    { key: "specialty", label: specialty, maxLength: PROVIDER_LIMITS.specialty },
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
  ];
  /** The words of a contact's questions, by its values as they stand. */
  const questionWords = (values: { kind?: string }): ContactQuestionWords => ({
    ask: (key) => said(`contacts.asks.${key}`),
    job: { ask: (title) => said("contacts.askJob", { title }), yes: said("contacts.jobYes") },
    label: (key) =>
      key === "phone2"
        ? said("contacts.phone2")
        : key === "specialty"
          ? specialty(values)
          : t(`form.${key === "placeName" ? "worksAt" : key}`),
    kinds,
    leaveOut: said("contacts.leaveOut"),
  });
  return { fields, questionWords, kindWords };
}
