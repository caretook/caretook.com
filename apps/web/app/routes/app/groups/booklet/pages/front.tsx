import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { AllergyRows } from "~/lib/medications/allergies.sync";
import type { ConditionRows } from "~/lib/profiles/conditions.sync";
import type { RecipientProfile, RecipientProfileRow } from "~/lib/profiles/profile.sync";

import type { Words } from "@caretook/data/i18n";

import { booklet, medicationPrint, profilePages } from "@caretook/data/i18n";
import { useId } from "react";
import { PrintAllergies, PrintConditions } from "~/components/medications";
import { sheetType } from "~/components/print/sheetType";
import { describedPage } from "~/lib/booklet/booklet";
import { COLUMN_GAP_MM, headingOf, itemOf, lineOf, SHEET_MM, typeStep } from "~/lib/booklet/typeStep";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { loadAllergies, useAllergies } from "~/lib/medications/allergies.sync";
import { allergyText } from "~/lib/medications/allergies";
import { conditionText } from "~/lib/profiles/conditions";
import { loadConditions, useConditions } from "~/lib/profiles/conditions.sync";
import { loadRecipientProfileRows, useRecipientProfile } from "~/lib/profiles/profile.sync";
import { ageText, basicLines, birthdayText } from "~/lib/profiles/recipientDisplay";
import { BookletArticle } from "../BookletArticle";
import { BookletPageHeader } from "../BookletPageHeader";

// The booklet's front page: the recipient's profile in print. Their name and
// preferred name, birthday and age, the medical basics, the allergies (most
// severe first) and active conditions in the printed sheets' blocks, then
// the note for helpers. Every member reads all of it; a field left empty is
// left out. From the device's copy, live.

type FrontRows = { profileRows: RecipientProfileRow[]; allergies: AllergyRows; conditions: ConditionRows };

/** One of the page's three columns. */
const COLUMN = (SHEET_MM.width - 2 * COLUMN_GAP_MM) / 3;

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
  const lines = frontLines(recipient, now, words, locale);
  const box = (texts: string[]) => [itemOf([lineOf("-", 10.5), ...texts.map((text) => lineOf(text))], 8)];
  const step = typeStep([
    [
      { width: COLUMN, items: lines.map((line) => itemOf([lineOf(line.label, 9), lineOf(line.value)], 1.6)) },
      {
        // Inside the boxes, past the bullets.
        width: COLUMN - 10,
        items: [
          ...box(
            allergies.kind === "recorded" ? allergies.allergies.map((a) => allergyText(a, words)) : ["-"],
          ),
          ...box(
            conditions.kind === "recorded" ? conditions.active.map((c) => conditionText(c, words)) : ["-"],
          ),
        ],
      },
      { width: COLUMN, items: note ? [headingOf(t("sections.note")), itemOf([lineOf(note)], 0)] : [] },
    ],
  ]);

  return (
    <BookletArticle
      headingId={headingId}
      step={step}
      className="space-y-4 print:space-y-[4mm]"
      data-booklet-front=""
    >
      <BookletPageHeader title={t("title")} headingId={headingId} now={now} />
      <div className="space-y-4 print:grid print:grid-cols-3 print:gap-x-[8mm] print:space-y-0">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 print:block">
          {lines.map((line) => (
            <div
              key={line.id}
              className="contents print:mb-[1.6mm] print:block print:break-inside-avoid"
              data-front-line={line.id}
            >
              <dt className={`text-base-content/70 ${sheetType.small}`}>{line.label}</dt>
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
          <div className="space-y-4 print:space-y-[3mm]">
            <PrintAllergies state={allergies} />
            <PrintConditions state={conditions} />
          </div>
        )}
        {note && (
          <section aria-labelledby={`${headingId}-note`} className="space-y-1" data-front-note="">
            <h3 id={`${headingId}-note`} className={`text-base font-semibold ${sheetType.heading}`}>
              {t("sections.note")}
            </h3>
            <p className="whitespace-pre-line">{note}</p>
          </section>
        )}
      </div>
    </BookletArticle>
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
