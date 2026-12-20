import type { FieldIssue } from "~/lib/core/api";

import { providerParts } from "@caretook/data/i18n";
import { PROVIDER_LIMITS } from "@caretook/data/schema";
import { X } from "lucide-react";
import { useId, useState } from "react";
import { ADD_ROW_LOOK, AddRow, Button, Field, IconButton } from "~/components/ui";
import { PHONE_FIELD } from "~/lib/core/contactForm";
import { useMessageText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { PHONE_LABELS, phoneLabelText } from "~/lib/providers/contactActions";

type PhoneRow = { key: number; label: string; number: string };

let phoneKeys = 0;
/** A phone row, keyed so removing one keeps the others' typed values. */
const phoneRow = (label = "", number = ""): PhoneRow => ({ key: phoneKeys++, label, number });

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

/**
 * A form's phone numbers (a provider's, your own contact details): up to
 * `PROVIDER_LIMITS.phones` rows of a label and a number (posted as
 * `phoneLabel` and `phoneNumber`, in order; `phonesFromForm` reads them),
 * each removable, plus "Add a phone number". Each input is described by its
 * own message; the group by the message about the list (too many).
 * A label is any words; the box suggests the usual ones (a native `datalist`)
 * in the reader's language, and `phonesFromForm` saves those in English.
 */
export function PhoneFields({
  initial,
  issues,
}: {
  initial: readonly { label: string; number: string }[] | undefined;
  issues: FieldIssue[];
}) {
  const t = useText(providerParts);
  const words = useWords();
  const said = useMessageText();
  const id = useId();
  const labelsId = `${id}-phone-labels`;
  const [phones, setPhones] = useState<PhoneRow[]>(() =>
    initial ? initial.map((p) => phoneRow(p.label, p.number)) : [phoneRow()],
  );
  const full = phones.length >= PROVIDER_LIMITS.phones;

  const countError = issueFor(issues, "phones");
  const countErrorId = `${id}-phones-error`;

  return (
    <fieldset className="fieldset" aria-describedby={countError ? countErrorId : undefined}>
      <legend className="fieldset-legend">{t("phones.title")}</legend>
      <ul className="space-y-2" data-phones>
        {phones.map((phone, i) => {
          const n = i + 1;
          return (
            <li key={phone.key} className="flex items-start gap-2" data-phone-row>
              <Field
                label={t("phones.label", { number: n })}
                labelHidden
                kind="input"
                error={issueFor(issues, `phones.${i}.label`)}
                className="w-32 shrink-0"
              >
                {(control) => (
                  <input
                    {...control}
                    name={PHONE_FIELD.label}
                    maxLength={PROVIDER_LIMITS.phoneLabel}
                    defaultValue={phoneLabelText(phone.label, words)}
                    placeholder={t("phones.labelHint")}
                    list={labelsId}
                    autoComplete="off"
                  />
                )}
              </Field>
              <Field
                label={t("phones.number", { number: n })}
                labelHidden
                kind="input"
                error={issueFor(issues, `phones.${i}.number`)}
                className="min-w-0 flex-1"
              >
                {(control) => (
                  <input
                    {...control}
                    name={PHONE_FIELD.number}
                    type="tel"
                    maxLength={PROVIDER_LIMITS.phoneNumber}
                    defaultValue={phone.number}
                    placeholder={t("phones.numberHint")}
                    autoComplete="off"
                  />
                )}
              </Field>
              <IconButton
                label={t("phones.remove", { number: n })}
                icon={X}
                className="shrink-0"
                onPress={() => setPhones((rows) => rows.filter((r) => r.key !== phone.key))}
              />
            </li>
          );
        })}
      </ul>
      <datalist id={labelsId}>
        {PHONE_LABELS.map((label) => (
          <option key={label} value={phoneLabelText(label, words)} />
        ))}
      </datalist>
      <AddRow ruled={phones.length > 0}>
        <div className="flex items-center gap-2">
          <Button
            {...ADD_ROW_LOOK}
            disabled={full}
            onClick={() => setPhones((rows) => [...rows, phoneRow()])}
          >
            {t("phones.add")}
          </Button>
          {full && (
            <span className="text-muted text-sm">{t("phones.full", { number: PROVIDER_LIMITS.phones })}</span>
          )}
        </div>
      </AddRow>
      {countError && (
        <p id={countErrorId} className="text-error-ink text-sm">
          {said(countError)}
        </p>
      )}
    </fieldset>
  );
}
