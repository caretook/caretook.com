import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { AllergyRows } from "~/lib/medications/allergies.sync";
import type { ConditionRows } from "~/lib/profiles/conditions.sync";
import type { RecipientProfile, RecipientProfileRow } from "~/lib/profiles/profile.sync";

import type { Words } from "@caretook/data/i18n";

import { booklet, medicationPrint, profilePages } from "@caretook/data/i18n";
import { useId } from "react";
import { PrintAllergies, PrintConditions } from "~/components/medications";
import { describedPage } from "~/lib/booklet/booklet";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { loadAllergies, useAllergies } from "~/lib/medications/allergies.sync";
import { loadConditions, useConditions } from "~/lib/profiles/conditions.sync";
import { loadRecipientProfileRows, useRecipientProfile } from "~/lib/profiles/profile.sync";
import { ageText, basicLines, birthdayText } from "~/lib/profiles/recipientDisplay";
import { BookletPageHeader } from "../BookletPageHeader";

// The booklet's front page: the recipient's profile in print. Their name and
// preferred name, birthday and age, the medical basics, the allergies (most
// severe first) and active conditions in the printed sheets' blocks, then
// the note for helpers. Every member reads all of it; a field left empty is
// left out. From the device's copy, live.

type FrontRows = { profileRows: RecipientProfileRow[]; allergies: AllergyRows; conditions: ConditionRows };

type Line = { id: string; label: string; value: string; spoken?: string };

/** The lines under the header, each only when set. */
const frontLines = (recipient: RecipientProfile | null, now: Date, words: Words, locale: string): Line[] => {
  const t = words.of(booklet);
  const form = words.of(profilePages);
  const notRecorded = words.of(medicationPrint)("sheet.notRecorded");
  if (!recipient) return [{ id: "name", label: form("basicsForm.name"), value: notRecorded }];
  const lines: Line[] = [
    { id: "name", label: form("basicsForm.name"), value: recipient.name || notRecorded },
  ];
  if (recipient.preferredName && recipient.preferredName !== recipient.name)
    lines.push({
      id: "preferredName",
      label: form("basicsForm.preferredName"),
      value: recipient.preferredName,
    });
  if (recipient.dateOfBirth) {
    const age = ageText(recipient.dateOfBirth, recipient.timeZone, now, words);
    const born = birthdayText(recipient.dateOfBirth, locale, words.language);
    lines.push({
      id: "birthday",
      label: form("basicsForm.birthday"),
      value: age ? t("front.birthdayAge", { born, age }) : born,
    });
  }
  return [...lines, ...basicLines(recipient, words)];
};

function FrontSheet({ groupId, initial, now }: BookletSheetProps<FrontRows>) {
  const headingId = useId();
  const t = useText(profilePages);
  const words = useWords();
  const { locale } = useFormat();
  const recipient = useRecipientProfile(groupId, initial.profileRows);
  const { state: allergies } = useAllergies(groupId, initial.allergies);
  const { state: conditions } = useConditions(groupId, initial.conditions);
  const note = recipient?.notes?.trim();

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-4 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-front=""
    >
      <BookletPageHeader title={t("title")} headingId={headingId} now={now} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {frontLines(recipient, now, words, locale).map((line) => (
          <div key={line.id} className="contents" data-front-line={line.id}>
            <dt className="text-base-content/70">{line.label}</dt>
            <dd className="font-semibold">
              {line.spoken ? (
                <>
                  <span aria-hidden="true">{line.value}</span>
                  <span className="sr-only">{line.spoken}</span>
                </>
              ) : (
                line.value
              )}
            </dd>
          </div>
        ))}
      </dl>
      {recipient && (
        <>
          <PrintAllergies state={allergies} />
          <PrintConditions state={conditions} />
        </>
      )}
      {note && (
        <section aria-labelledby={`${headingId}-note`} className="space-y-1" data-front-note="">
          <h2 id={`${headingId}-note`} className="text-base font-semibold">
            {t("sections.note")}
          </h2>
          <p className="whitespace-pre-line">{note}</p>
        </section>
      )}
    </article>
  );
}

export const page: BookletPage<FrontRows> = {
  id: "front",
  order: 10,
  ...describedPage((words) => {
    return {
      title: words.of(profilePages)("title"),
      purpose: words.of(booklet)("pages.front.purpose"),
      marks: null,
    };
  }),
  orientation: "portrait",
  visible: () => true,
  load: async (db, groupId) => {
    const [profileRows, allergies, conditions] = await Promise.all([
      loadRecipientProfileRows(db, groupId),
      loadAllergies(db, groupId),
      loadConditions(db, groupId),
    ]);
    return { profileRows, allergies, conditions };
  },
  Sheet: FrontSheet,
};
