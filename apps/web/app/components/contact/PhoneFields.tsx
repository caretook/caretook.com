import type { FieldControl } from "~/components/ui";
import type { FieldIssue } from "~/lib/core/api";

import { providerParts } from "@caretook/data/i18n";
import { PROVIDER_LIMITS } from "@caretook/data/schema";
import { X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { ADD_ROW_LOOK, AddRow, Button, Field, IconButton } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { PHONE_FIELD } from "~/lib/core/contactForm";
import { useMessageText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { phoneLabelText } from "~/lib/providers/contactActions";
import { phoneLabelSuggestions } from "~/lib/providers/phoneLabels";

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
 * A label is any words; the box (`PhoneLabelBox`) suggests the usual ones in
 * the reader's language, and `phonesFromForm` saves those in English.
 * `after`: the rows the form already shows above these, which count and number on.
 */
export function PhoneFields({
  initial,
  issues,
  after = 0,
  enterSubmits = true,
}: {
  initial: readonly { label: string; number: string }[] | undefined;
  issues: FieldIssue[];
  after?: number;
  /** Enter in a label box submits the form; false where the caller handles Enter itself (`MemberPhoneAdd`). */
  enterSubmits?: boolean;
}) {
  const t = useText(providerParts);
  const words = useWords();
  const said = useMessageText();
  const id = useId();
  const [phones, setPhones] = useState<PhoneRow[]>(
    () => initial?.map((p) => phoneRow(p.label, p.number)) ?? (after ? [] : [phoneRow()]),
  );
  const full = phones.length + after >= PROVIDER_LIMITS.phones;

  const countError = issueFor(issues, "phones");
  const countErrorId = `${id}-phones-error`;

  return (
    <fieldset className="fieldset" aria-describedby={countError ? countErrorId : undefined}>
      <legend className={after ? "sr-only" : "fieldset-legend"}>{t("phones.title")}</legend>
      <ul className="space-y-2" data-phones>
        {phones.map((phone, i) => {
          const row = i + after;
          const n = row + 1;
          return (
            <li key={phone.key} className="flex items-start gap-2" data-phone-row>
              <Field
                label={t("phones.label", { number: n })}
                labelHidden
                kind="input"
                error={issueFor(issues, `phones.${row}.label`)}
                className="w-32 shrink-0"
              >
                {(control) => (
                  <PhoneLabelBox
                    submits={enterSubmits}
                    label={t("phones.label", { number: n })}
                    initial={phoneLabelText(phone.label, words)}
                    control={control}
                  />
                )}
              </Field>
              <Field
                label={t("phones.number", { number: n })}
                labelHidden
                kind="input"
                error={issueFor(issues, `phones.${row}.number`)}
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

/**
 * A phone's label box: our combo box, open on focus with the usual labels,
 * narrowed as you type, by their names or other common words ("cell" finds
 * Mobile; `phoneLabelSuggestions`, B-3076): every one until it's typed in,
 * whatever it holds. A pick fills in the usual label;
 * any other text is kept as typed. Enter with nothing highlighted submits
 * the form, as the plain input it replaced did (B-3122), unless `submits` is false. Posts `phoneLabel`.
 */
function PhoneLabelBox({
  submits,
  label,
  initial,
  control,
}: {
  submits: boolean;
  label: string;
  initial: string;
  control: FieldControl;
}) {
  const t = useText(providerParts);
  const words = useWords();
  const [text, setText] = useState(initial);
  // Until typed in, the list offers every usual label, whatever the box holds (a saved or picked one).
  const [typed, setTyped] = useState(false);
  const options = useMemo(
    () =>
      phoneLabelSuggestions(typed ? text : "", words).map((key) => {
        const shown = phoneLabelText(key, words);
        return { id: shown, label: shown };
      }),
    [text, typed, words],
  );
  return (
    <ComboBox
      label={label}
      placeholder={t("phones.labelHint")}
      options={options}
      inputValue={text}
      onInputChange={(next) => {
        setText(next);
        setTyped(true);
      }}
      onSelect={(picked) => {
        setText(picked);
        setTyped(false);
      }}
      emptyText={t("phones.labelAsTyped")}
      submitsOnEnter={submits}
      control={{ ...control, name: PHONE_FIELD.label, maxLength: PROVIDER_LIMITS.phoneLabel }}
    />
  );
}
