import type { AmountRead, ScannedMedication } from "@caretook/data/domain";
import type { MedicationForm } from "@caretook/data/schema";
import type { ComponentProps } from "react";
import type { RecentAction } from "~/lib/app-shell/recentActions";
import type { PickableProvider } from "~/lib/medications/medicationProviders";
import type { AmountField, CheckField } from "~/lib/medications/labelCheck";
import type { RefillCurrent, RefillField, RefillUpdate } from "~/lib/medications/refillUpdate";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { ScanPicture } from "~/lib/scan/scanFound";

import { labelWords, medications, scan } from "@caretook/data/i18n";
import { medicationForm } from "@caretook/data/labels/medications";
import { medicationType } from "@caretook/data/labels/medicationTypes";
import { providerType } from "@caretook/data/labels/providers";
import {
  INGREDIENT_LIMITS,
  ingredientsAfter,
  ingredientsPerText,
  MEDICATION_FORMS,
  MEDICATION_LIMITS,
  medicationTitle,
  namedLines,
  PROVIDER_LIMITS,
} from "@caretook/data/schema";
import { type ReactNode, useRef, useState } from "react";
import {
  RetakePhoto,
  ScanReview,
  type ReviewOne,
  type ReviewSaved,
  type ReviewTable,
  type StripAsk,
} from "~/components/scan";
import { Chevron, toast } from "~/components/ui";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { recordAction } from "~/lib/app-shell/recentActions";
import { useGroup } from "~/lib/app-shell/group";
import { formatDate } from "~/lib/core/format";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { holds } from "~/lib/medications/addScannedMedications";
import { offerSchedules } from "~/lib/medications/scheduleOffer";
import {
  acceptChecked,
  amountsMeant,
  amountsRead,
  answerFrom,
  checkLines,
  linesOff,
  checkedInput,
  checkedMedication,
  contactAnswers,
  isAmount,
  isNamedByIngredients,
  labelRow,
  nameAnswers,
  NEW_STRENGTH,
  offersStrength,
  offOf,
  printedLines,
  ROLES,
  strengthAnswers,
  unlinked,
} from "~/lib/medications/labelCheck";
import { createMedication, liveMedication, updateMedication } from "~/lib/medications/medications.sync";
import { labelMatches, otherStrengths, refillUpdate } from "~/lib/medications/refillUpdate";
import {
  isMedicationHere,
  isOtherStrength,
  isSameName,
  strengthKey,
} from "~/lib/medications/scannedMedications";
import { nameAsRead } from "~/lib/medications/scanFill";
import { guessesOf } from "~/lib/scan/guesses";
import { undoNewMedication } from "~/lib/medications/undoNewMedication.sync";
import { useAllergyWarning } from "~/lib/medications/useAllergyWarning";
import { getSync } from "~/lib/sync";
import { isNativeApp } from "~/lib/native/platform";
import { offerUndoToast } from "./usePassLog";
import { IngredientTable } from "./IngredientTable";
import { LabelDose, LabelDosePrimary, doseLoggedHere, offerLoggedDose } from "./LabelDose";

type Review = ComponentProps<typeof ScanReview<CheckField>>;

/**
 * What is asked, in this order, where it isn't sure; the two contacts where one was read that is no one contact of
 * the group's. One that is stands answered, with a green check.
 */
const ASKED = ["name", "strength", "prescriber", "pharmacy"] as const;
const SCANNED = {
  name: "name",
  strength: "strength",
  prescriber: "prescriberName",
  pharmacy: "pharmacyName",
} as const;

/**
 * One scanned label's quick check, in place of the form: the shared review (`ScanReview`) with the label as
 * its one row. What isn't sure of its name and strength, and who prescribed it and which pharmacy, are asked, one at
 * a time, each with the printed row it was read from and a few answers; the rest stand on lines to fix with a tap, a "?" on
 * what the reading doubts. Add saves it, with a contact picked as a new one, and Undo.
 * The directions are never here, and a line says so: "Directions and schedule" hands the label, as it stands, to the full form
 * (`onMore`), and Add leaves them out. A label of the one current medication of that name and strength is a refill's
 * (`refillUpdate`): the check shows what of its fill would change, Update writes only that, with the edit
 * page's Undo, and "Add as a new one" still adds a second. At another strength than the group's one of that name it
 * asks "Update to the new dose?" first (`otherStrengths`), and which where there are several: said yes, it is that
 * one's Update, its strength too. Who may write is who may add. Wherever a label is scanned: Add medication, a setup step, Jot (whose walk of
 * several passes `step`, `kept`, `keep` and `onSkip` through).
 *
 * In the apps, a label of a medicine the group has also offers "Log a dose" with when the last one was, to who may
 * log (`LabelDose`). A scan logs nothing by itself. With an Update waiting the check stays open after it; with nothing
 * new on the label it is the primary, and closes the check.
 */
export function MedicationLabelCheck({
  shown,
  undoStays,
  onDoseSheet,
  ...check
}: LabelCheckProps & {
  /**
   * On to the Dose sheet for a scheduled medication. `left`: the check as it stands, where an update or an add is
   * still to be done here; null where nothing is.
   */
  onDoseSheet: (medicationId: string, left: readonly ReviewRow<CheckField>[] | null) => void;
  /** Whether what `shown` shows is gone as the check closes: a dose's Undo then stays in the check, which stays. */
  undoStays?: () => boolean;
  /** The screen shows the save's Undo itself (a line in Jot), so there is no toast. */
  shown?: (action: RecentAction) => void;
}) {
  const said = useText(scan);
  const { id: groupId, canLog } = useGroup();
  const allergyTo = useAllergyWarning();
  const notLinked = (roles: readonly ContactRole[]) => roles.map((role) => said(`check.unlinked.${role}`));
  const writes: LabelWrites = {
    allergyTo,
    add: async (checked, unanswered) => {
      const { input, added } = checkedInput(checked, check.providers);
      const saved = await createMedication(getSync(), groupId, input, added);
      if (!saved.ok) return { failed: saved.error };
      const { id, entry, made } = saved;
      const action = recordAction({
        groupId,
        quiet: !!shown,
        label: [
          said("list.addedOne", { name: medicationTitle({ name: input.name, strength: input.strength }) }),
          ...notLinked(unanswered),
        ].join(" · "),
        toastData: { "data-medications-scanned": "1" },
        // Its schedule's strip ends this Undo at the first tap, and Jot's line finds the medication by it.
        data: { medicationId: id },
        undo: () =>
          undoNewMedication(
            getSync(),
            groupId,
            {
              id,
              entry,
              beside: {
                links: { tagIds: [], conditionIds: [] },
                made: { contacts: [], medTimes: [], ...made, tags: [] },
              },
            },
            (stays) => toast({ message: stays }),
          ),
      });
      if (shown) shown(action);
      // The page under the check opens the new row's schedule strip; Jot's line has its own.
      else offerSchedules({ groupId, medicationIds: [id] });
      return { ok: true };
    },
    update: async (refill, { name, strength }, unanswered) => {
      const db = getSync();
      // Written only over what the check showed as the old values: one changed since is left alone.
      const live = await liveMedication(db, refill.id);
      // Nor one stopped or renamed since: it may be another medicine now.
      if (
        !live ||
        live.status !== "current" ||
        live.name !== refill.name ||
        (live.strength ?? null) !== strength ||
        !holds(live, refill.before)
      )
        return { failed: said("check.changedSince") };
      const written = await updateMedication(db, refill.id, refill.patch);
      if (!written.ok) return { failed: written.error };
      const { strength: newStrength, ...patch } = refill.patch;
      const { strength: _was, ...before } = refill.before;
      // A strength goes back as the ingredients it was made from: its text alone would lose what the amounts are for.
      const made = newStrength != null && {
        after: { ingredients: ingredientsAfter(live.ingredients, { strength: newStrength }) },
        before: { ingredients: live.ingredients },
      };
      // The edit page's Undo: the same columns, back to what they were.
      const action = recordEdit({
        groupId,
        name,
        key: `medication:${refill.id}`,
        before: { ...before, ...(made && made.before) },
        after: { ...patch, ...(made && made.after) },
        note: notLinked(unanswered).join(" · "),
        write: (prior) => updateMedication(db, refill.id, prior, {}, !written.tookRefillBack),
        quiet: !!shown,
      });
      if (action) shown?.(action);
      return { ok: true };
    },
  };
  /** The medication whose dose was logged by the check's own button, and when: the check stayed for its Undo. */
  const [stayed, setStayed] = useState<{ id: string; at: number } | null>(null);
  /** The label's row as the check is left: `keep` gets it just before `onCancel` (`ScanReview`). */
  const left = useRef<ReviewRow<string>>(undefined);
  const onCancel: LabelCheckProps["onCancel"] = (worked) => {
    // Its dose stands, and nothing was corrected in this look or an earlier one, nor a new entry chosen: the label
    // has nothing left to do, and its line is done as after any save. One with that waits with it.
    const toDo = !!left.current && (left.current.edited || left.current.as === "new");
    const logged = stayed && !toDo && doseLoggedHere(groupId, stayed.id, stayed.at);
    if (logged) shown?.(logged);
    check.onCancel(worked);
  };
  const doses: LabelDoses = {
    block: (ids, is, primary) => (
      <LabelDose
        ids={ids}
        is={is}
        primary={primary && !stayed}
        onSheet={(id, rows) => onDoseSheet(id, rows as readonly ReviewRow<CheckField>[])}
      />
    ),
    primary: (id, is) =>
      !stayed && (
        <LabelDosePrimary
          id={id}
          is={is}
          onSheet={() => onDoseSheet(id, null)}
          onLogged={(doseId, label, offerHere) => {
            const at = Date.now();
            if (undoStays?.()) return void offerHere().then(() => setStayed({ id, at }));
            if (shown) shown(offerLoggedDose(groupId, label, doseId));
            else offerUndoToast(groupId, label, [doseId]);
            check.onSaved();
          }}
        />
      ),
  };
  return (
    <LabelCheck
      {...check}
      keep={
        check.keep &&
        ((rows, day) => {
          left.current = rows[0];
          check.keep?.(rows, day);
        })
      }
      onCancel={onCancel}
      writes={writes}
      doses={isNativeApp() && canLog ? doses : undefined}
    />
  );
}

type ContactRole = (typeof ROLES)[number];

/** Old → new as it is drawn: no amount parts from its unit, nor the new value from its arrow. */
const keepWhole = (change: string) => keepUnits(change).replaceAll("→ ", "→\u00a0");
type LabelCheckProps = {
  scanned: ScannedMedication;
  /** The photo it was read from, where there is one: an ingredient's question shows its row. */
  pictures?: readonly ScanPicture[];
  /** The group's current medications, for "Already here", each with its fill, which a refill's label updates. */
  current: readonly RefillCurrent[];
  providers: readonly PickableProvider[];
  onSaved: () => void;
  /** On to the full form, with the label as the check leaves it. */
  onMore: (checked: ScannedMedication) => void;
  /** `worked`: something was typed or picked in it. */
  onCancel: (worked?: boolean) => void;
  /** Its panel is photographed again: the check as it stands, for `retakenLabel`. Left out where no camera is. */
  onRetake?: (row: ReviewRow<CheckField>) => void;
} & Pick<Review, "step" | "kept" | "held" | "keep" | "onSkip" | "readAs">;

/** The doses of the medicines a label is of; none where they aren't offered. */
type LabelDoses = {
  /** `primary`: the button is the check's own, so the block has none. */
  block: (ids: readonly string[], is: IsOfLabel, primary: boolean) => ReactNode;
  primary: (id: string, is: IsOfLabel) => ReactNode;
};
/** Whether a medication, as it stands now, is still one the label is of. */
type IsOfLabel = (medication: RefillCurrent) => boolean;

/** What the check does with the group: its allergies, and each way it writes. */
type LabelWrites = {
  allergyTo: (name: string | undefined, ingredientNames?: readonly string[]) => string | null;
  /** `unanswered`: the contacts asked about that nobody answered, which it is saved without. */
  add: (checked: ScannedMedication, unanswered: readonly ContactRole[]) => Promise<ReviewSaved>;
  /** `was`: the medication as the check showed it, its name as it is said once saved. */
  update: (
    refill: RefillUpdate,
    was: { name: string; strength: string | null },
    unanswered: readonly ContactRole[],
  ) => Promise<ReviewSaved>;
};

/**
 * The check as it is drawn, for no group: `writes` does the rest. On its own it is the label check's
 * (routes/dev/scan-check), which shows it and saves no medicine; `onRows` tells it each change.
 */
export function LabelCheck({
  scanned,
  pictures,
  current,
  providers,
  writes,
  doses,
  onSaved,
  onMore,
  onCancel,
  onRetake,
  ...walk
}: LabelCheckProps & { writes: LabelWrites; doses?: LabelDoses } & Pick<Review, "onRows">) {
  const t = useText(medications);
  const said = useText(scan);
  const words = useWords();
  /** The medicines the label may be a new strength of, by its values as they stand. */
  const othersOf = (values: ReviewRow<CheckField>["values"], picked?: ReviewRow<CheckField>["picked"]) =>
    otherStrengths(checkedMedication(scanned, { values, unsure: [], picked }), current);
  /** The row asking about that, where there are any; a kept one is weighed again by what the group has now. */
  const askedAnew = <Row extends Pick<ReviewRow<CheckField>, "values" | "unsure" | "picked">>(
    row: Row,
  ): Row => {
    const { [NEW_STRENGTH]: said, ...values } = row.values;
    const others = othersOf(values);
    const of = row.picked?.[NEW_STRENGTH];
    // Said of a medicine that is stopped or gone since, it is no answer any more.
    const stands = !!said && others.length > 0 && (!of || others.some(({ id }) => id === of));
    const unsure = row.unsure.filter((key) => key !== NEW_STRENGTH);
    return {
      ...row,
      values: stands ? row.values : values,
      unsure: others.length && !stands ? [...unsure, NEW_STRENGTH] : unsure,
    };
  };
  const [found] = useState(() => {
    const row = labelRow(scanned, providers);
    return [{ ...row, reading: askedAnew(row.reading) }];
  });
  const [kept] = useState(() => walk.kept?.map(askedAnew));
  const checked = (row: Pick<ReviewRow<CheckField>, "values" | "unsure" | "picked">) =>
    checkedMedication(scanned, row);
  /** The refill the label is, while the person hasn't said to add it as a new one. */
  const refillOf = (row: ReviewRow<CheckField>) =>
    row.as === "new"
      ? null
      : refillUpdate(
          checked(row),
          current,
          providers,
          !!row.picked?.pharmacy && !row.matched?.includes("pharmacy"),
          row.values[NEW_STRENGTH] ? row.picked?.[NEW_STRENGTH] : undefined,
        );
  /**
   * The medicines a dose can be logged of: those the label may be of, once its name and strength are settled. One
   * whose strength the label didn't say is looked at first, as before an Update.
   */
  const dosesOf = (row: ReviewRow<CheckField>, asking: CheckField | null) => {
    const open = (key: CheckField) => row.unsure.includes(key) || asking === key;
    if (!doses || row.as === "new" || open("name") || open("strength")) return [];
    const same = labelMatches(checked(row), current);
    const unread = offersStrength(scanned) && !row.values.strength?.trim() && !row.checked;
    return same.length === 1 && same[0]?.strength && unread ? [] : same.map(({ id }) => id);
  };
  const isOf = (row: ReviewRow<CheckField>) => (medication: RefillCurrent) =>
    labelMatches(checked(row), [medication]).length > 0;
  const formWords = (form: string) => labelWords({ medicationForm }, form as MedicationForm, words);
  const sayDay = (day: string) => formatDate(`${day}T00:00:00.000Z`, "monthDayYear", "UTC");
  const changeLabel: Record<RefillField, string> = {
    strength: t("form.strength"),
    refillsLeft: t("form.refillsLeft"),
    lastFilledOn: t("form.lastFilled"),
    rxNumber: t("form.rxNumber"),
    quantity: t("form.quantity"),
    pharmacy: t("providers.pharmacy.title"),
  };
  /** What is asked of the label: a refill's Update links no prescriber and adds no contact, so neither is asked. */
  const questions: NonNullable<ReviewOne<CheckField>["questions"]> = (row) => {
    const refill = refillOf(row) !== null;
    const contacts = (role: "prescriber" | "pharmacy") =>
      contactAnswers(scanned, role, providers, !refill).map(({ name, contact }) => ({
        value: name,
        pick: contact?.id ?? "",
        under: contact
          ? said("check.inContacts", {
              kind: contact.specialty ?? labelWords({ providerType }, contact.type, words),
            })
          : said("check.newContact"),
      }));
    // The printed rows shown give each answer, or it says under it where it comes from.
    const plain = (key: "name" | "strength", all: readonly string[]) =>
      all.map((value) => {
        const from = answerFrom(scanned, key, value);
        return {
          value,
          // Nothing on the box said this name: it is told apart from one that was read.
          ...(key === "name" && isNamedByIngredients(scanned, value)
            ? { under: said("check.byIngredients") }
            : from === "near"
              ? { under: said("review.nearName") }
              : from === "look" && { under: said("check.otherLook") }),
        };
      });
    /** The rows the label's own reading came from, then each other answer's, whole. */
    const rowsOf = (key: (typeof ASKED)[number], answers: readonly { value: string }[]) => {
      const all = [scanned.from?.[SCANNED[key]]?.join("\n") ?? ""];
      if (key === "name" || key === "strength")
        for (const { value } of answers) {
          const from = answerFrom(scanned, key, value);
          if (from && typeof from === "object") all.push(from.rows.join("\n"));
        }
      return [...new Set(all.filter(Boolean))];
    };
    /** The amounts of a box's ingredients, each by its own line: an Update writes none, so it asks none. */
    const amounts = refill
      ? []
      : linesOf(row).flatMap(({ key, name }) => (isAmount(key) ? [{ key, ...amountAsk(key, name) }] : []));
    const plainly = ASKED.filter((key) => !(refill && key === "prescriber")).flatMap((key) => {
      const answers =
        key === "name"
          ? plain("name", nameAnswers(scanned))
          : key === "strength"
            ? plain("strength", strengthAnswers(scanned))
            : contacts(key);
      // A pharmacy the group doesn't have is nothing an Update can write.
      if (refill && key === "pharmacy" && !answers.length) return [];
      const inIt = namedLines(scanned.ingredients).length;
      // With no name read, an empty box alone would look as if nothing was.
      const [printed, ...printedToo] =
        key === "name" && !scanned.name && !scanned.nameRead && inIt
          ? [said("check.noNameRead", { count: inIt })]
          : rowsOf(key, answers);
      return [
        {
          key: key as CheckField,
          ask: said(`check.ask.${key}`),
          label: key === "prescriber" || key === "pharmacy" ? t(`providers.${key}.title`) : t(`form.${key}`),
          answers,
          from: said("check.from"),
          ...(!answers.length && { typed: true as const }),
          ...(printed && { printed }),
          ...(printedToo.length > 0 && { printedToo }),
          ...(key === "name"
            ? scanned.nameRead && { read: nameAsRead(scanned) }
            : { none: said("check.none") }),
          maxLength: key === "name" || key === "strength" ? MEDICATION_LIMITS[key] : PROVIDER_LIMITS.name,
          // With none read, none is an answer: the box holds nothing back.
          ...((key === "name" || (key === "strength" && scanned.strength)) && { needed: true as const }),
        },
      ];
    });
    const after = plainly.findIndex(({ key }) => key === "prescriber" || key === "pharmacy");
    const at = after < 0 ? plainly.length : after;
    return [...plainly.slice(0, at), ...newStrength(row), ...amounts, ...plainly.slice(at)];
  };
  /**
   * Whether the label is a new strength of a medicine the group has, and of which. Asked once its name and strength are
   * settled: a misread digit would raise it for nothing.
   */
  const newStrength = (row: ReviewRow<CheckField>) => {
    const others = othersOf(row.values, row.picked);
    if (row.as === "new" || !others.length || row.unsure.includes("name") || row.unsure.includes("strength"))
      return [];
    const to = row.values.strength?.trim() ?? "";
    const [only, ...more] = others;
    const changeOf = ({ name, strength }: RefillCurrent) =>
      keepWhole(said("check.newStrength.change", { name, from: strength ?? "", to }));
    return [
      {
        key: NEW_STRENGTH as CheckField,
        ask: said(more.length ? "check.newStrength.askWhich" : "check.newStrength.ask"),
        label: said("check.newStrength.label"),
        says: more.length ? keepUnits(said("check.newStrength.read", { strength: to })) : changeOf(only!),
        answers: [
          ...others.map((one) => ({
            value: changeOf(one),
            pick: one.id,
            label: more.length ? keepUnits(medicationTitle(one)) : said("review.updateYes"),
            ...(more.length && one.directions && { under: one.directions }),
          })),
          { value: said("check.addNew"), pick: "" },
        ],
        only: true as const,
        needed: true as const,
      },
    ];
  };
  const linesOf = (row: Pick<ReviewRow<CheckField>, "values">) => checkLines(scanned, row.values);
  /** What is asked of one ingredient's amount: what was read of it and how often, or that nothing was. */
  const amountAsk = (key: AmountField, name: string): StripAsk => {
    const read = amountsRead(scanned, name);
    const [most, next, third] = read;
    const ask = {
      ask: said("check.ask.amount", { name }),
      label: name,
      none: said("check.none"),
      empty: said("check.table.left"),
      leaveOut: said("check.notThere"),
      maxLength: INGREDIENT_LIMITS.strength,
    };
    const as = scanned.ingredients?.lines[Number(key.slice("amount-".length))]?.strength;
    const meant = most || as ? [] : guessesOf(amountsMeant(scanned, name));
    if (meant.length)
      return {
        ...ask,
        says: said("check.amount.unsure"),
        answers: meant.map((value) => ({ value })),
      };
    if (!most && !as)
      return {
        ...ask,
        says: said("check.amount.notRead"),
        typeIt: said("check.amount.type"),
        answers: [{ value: "", label: said("check.amount.leave") }],
        beside: true,
      };
    const inDoubt = scanned.lineReads?.[name]?.doubt;
    return {
      ...ask,
      ...(inDoubt && {
        says: said(
          third
            ? "check.amount.several"
            : next
              ? "check.amount.two"
              : most?.looks === 1
                ? "check.amount.once"
                : "check.amount.unsure",
        ),
      }),
      answers: (most ? read.slice(0, 3) : [{ amount: as! } as AmountRead]).map(({ amount, looks, by }) => ({
        value: amount,
        ...(by
          ? { under: said(`check.amount.${by}`) }
          : looks && { under: said("check.amount.times", { count: looks }) }),
      })),
      beside: true,
    };
  };
  /** The box's ingredients in their table, folded under how many there are and what is left to look at. */
  const table = (row: ReviewRow<CheckField>, at: ReviewTable<CheckField>) => {
    const lines = linesOf(row);
    if (!lines.length) return null;
    const refill = refillOf(row) !== null;
    const readOnly = refill && lines.some(({ key }) => isAmount(key));
    const opened = found[0]!.reading.values;
    const isChanged = ({ key, amount }: (typeof lines)[number]) => amount !== (opened[key] ?? "");
    const isOpen = (key: CheckField) => !refill && row.unsure.includes(key);
    const left = lines.filter(({ key }) => isOpen(key)).length;
    const without = lines.filter(({ amount }) => !amount).length;
    const asked = lines.some(({ key }) => row.asked?.includes(key));
    const state = left
      ? said("review.toCheck", { count: left })
      : asked && !refill
        ? said("check.table.allChecked")
        : without > 0 && said("check.table.without", { count: without });
    /** What is said of an amount under its ingredient: nothing where the scan was sure and nobody changed it. */
    const underOf = ({ key, name, amount }: (typeof lines)[number]) => {
      if (row.unsure.includes(key)) return said(amount ? "check.table.notSure" : "check.table.notRead");
      if (!row.asked?.includes(key) && amount === (opened[key] ?? ""))
        return amount || readOnly ? undefined : said("check.table.notRead");
      if (!amount) return said("check.table.left");
      const isRead =
        key === "strength"
          ? strengthAnswers(scanned)
          : [...amountsRead(scanned, name).map((one) => one.amount), ...amountsMeant(scanned, name)];
      return said(isRead.includes(amount) ? "check.table.picked" : "check.table.typed");
    };
    return (
      <>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="motion-colors hover:bg-base-200 rounded-field flex min-h-12 min-w-0 grow items-center gap-2 text-start"
            aria-expanded={at.open}
            disabled={at.disabled}
            data-scan-table-fold=""
            onClick={at.onToggle}
          >
            <span className="min-w-0 grow">
              {said("check.table.count", { count: lines.length })}
              {state && <span className="text-muted">{` · ${state}`}</span>}
            </span>
            <Chevron open={at.open} closed="down" />
          </button>
          {onRetake && scanned.panel && (
            <RetakePhoto first={!pictures?.length} disabled={at.disabled} onPress={() => onRetake(row)} />
          )}
        </div>
        {at.open && (
          <IngredientTable
            className="pb-2"
            disabled={at.disabled}
            // An Update writes no ingredient's amount: there they are only to read, but for one the person changed,
            // which may be what made it an Update.
            onTap={readOnly && !lines.some(isChanged) ? undefined : (key) => at.onAsk(key as CheckField)}
            lines={lines.map((line) => ({
              ...line,
              thing: `value-${line.key}`,
              under: underOf(line),
              look: isOpen(line.key),
              still: readOnly && !isChanged(line),
              ...(at.asking?.key === line.key && { open: at.asking.card }),
            }))}
          />
        )}
      </>
    );
  };
  /** The contacts asked about that nobody answered. */
  const unansweredOf = (row: Parameters<typeof questions>[0]) =>
    ROLES.filter((role) => row.unsure.includes(role) && questions(row).some(({ key }) => key === role));
  const rules: ReviewRules<CheckField> = {
    name: "name",
    isHere: (values) => {
      const { strength, ingredients } = checked({ values, unsure: [] });
      return isMedicationHere({ ...values, strength: strength ?? undefined }, current, ingredients);
    },
    same: () => "",
    // Only an answer settles what is asked: a look at the other values doesn't.
    holds: (key) => key === NEW_STRENGTH || (ASKED as readonly CheckField[]).includes(key),
    // Another name or strength may be another medicine's new one: what was answered of it is asked again.
    edited: (values, key) => {
      if (key !== "name" && key !== "strength") return { values, unsure: [] };
      const { [NEW_STRENGTH]: _said, ...rest } = values;
      return {
        values: rest,
        unsure: othersOf(rest).length ? [NEW_STRENGTH] : [],
        settles: [NEW_STRENGTH],
      };
    },
  };
  return (
    <ScanReview
      {...walk}
      kept={kept}
      found={found}
      rules={rules}
      one={{
        also: (fields) => said("check.also", { fields }),
        here: (values, here) => {
          const { name = "" } = values;
          const strength = checked({ values, unsure: [] }).strength ?? undefined;
          // Asked about, that says it.
          if (here === "other" && !values[NEW_STRENGTH] && othersOf(values).length) return null;
          return here === "other"
            ? said("check.hereOther", { name })
            : said("check.here", {
                // The strength is said only where the group's own entry says it too.
                name: current.some(
                  (one) =>
                    isSameName(one.name, name) &&
                    !!strengthKey(one.strength) === !!strengthKey(strength) &&
                    !isOtherStrength(strength, one),
                )
                  ? medicationTitle({ name, strength })
                  : name,
              });
        },
        beside: (row, asking) => {
          const ids = dosesOf(row, asking);
          const primary = refillOf(row)?.changes.length === 0;
          return ids.length ? doses?.block(ids, isOf(row), primary) : null;
        },
        doubt: said("check.doubt"),
        from: said("check.from"),
        questions,
        later: [NEW_STRENGTH],
        more: {
          label: said("check.more"),
          line: (count) => said("check.onForm", { count }),
          ...(scanned.directions && { also: said("check.noDirections") }),
          onPress: (row) => onMore(checked(row)),
        },
        table: {
          holds: (row, key) => linesOf(row).some((one) => one.key === key),
          ask: (row, key) => {
            const line = linesOf(row).find((one) => one.key === key);
            return line && isAmount(key)
              ? amountAsk(key, line.name)
              : (questions(row).find((one) => one.key === key) ?? null);
          },
          show: table,
          pictures,
          printed: printedLines(scanned),
          off: {
            by: (key) => (isAmount(key) ? offOf(key) : null),
            gone: ({ values }) =>
              linesOff(scanned, values).map(({ key, name }) => ({
                key,
                said: said("check.table.takenOff", { name }),
              })),
          },
        },
        // Worked out from the values as they stand in the check, so a value fixed here counts.
        update: (row) => {
          const refill = refillOf(row);
          if (!refill) return null;
          const its = current.find((one) => one.id === refill.id);
          const strength = its?.strength ?? null;
          const name = medicationTitle({ ...its, name: refill.name });
          const to = refill.patch.strength;
          const say = (field: RefillField, value: string) =>
            field === "lastFilledOn" ? sayDay(value) : value;
          return {
            note: said(refill.changes.length ? "check.refill" : "check.refillNone", { name }),
            changes: refill.changes.map(({ field, from, to }) => {
              const label = changeLabel[field];
              const [was, now] = [from === null ? null : say(field, from), say(field, to)];
              return {
                key: field,
                label,
                text: keepWhole(was === null ? now : said("check.change", { from: was, to: now })),
                heard:
                  was === null
                    ? said("check.changeNewHeard", { label, to: now })
                    : said("check.changeHeard", { label, from: was, to: now }),
              };
            }),
            stays: to && its?.directions ? said("check.newStrength.stays") : null,
            by: ["strength"],
            // A label with no strength read, for a medicine that has one: looked at before it updates.
            needs: strength && offersStrength(scanned) ? ["strength"] : [],
            ...(!refill.changes.length && {
              line: null,
              instead: (asking) =>
                dosesOf(row, asking).includes(refill.id) && doses?.primary(refill.id, isOf(row)),
            }),
            label: said("check.update"),
            // "Update to the new dose?" offered it: Change on its line goes back there.
            addNew: row.values[NEW_STRENGTH] ? null : said("check.addNew"),
            save: () =>
              writes.update(
                refill,
                { name: to ? medicationTitle({ name: refill.name, strength: to }) : name, strength },
                unansweredOf(row),
              ),
          };
        },
      }}
      fields={[
        { key: "name", label: t("form.name"), maxLength: MEDICATION_LIMITS.name },
        ...(offersStrength(scanned)
          ? [
              {
                key: "strength" as const,
                label: t("form.strength"),
                maxLength: MEDICATION_LIMITS.strength,
                // In the table it is its ingredient's amount.
                shows: (values: ReviewRow<CheckField>["values"]) => !checkLines(scanned, values).length,
              },
            ]
          : []),
        { key: "prescriber", label: t("providers.prescriber.title"), folded: true },
        { key: "pharmacy", label: t("providers.pharmacy.title"), folded: true },
        {
          key: "refillsLeft",
          label: t("form.refillsLeft"),
          input: "number",
          maxLength: 2,
          // Only what is prescribed has refills: a supplement or a box from the shelf is asked for none.
          shows: ({ refillsLeft }) => !!refillsLeft || !(scanned.panel || scanned.type === "supplement"),
        },
        {
          key: "form",
          label: t("form.form"),
          options: MEDICATION_FORMS.map((value) => ({ value, label: formWords(value) })),
          folded: true,
        },
        { key: "quantity", label: t("form.quantity"), maxLength: MEDICATION_LIMITS.quantity, folded: true },
        { key: "rxNumber", label: t("form.rxNumber"), maxLength: MEDICATION_LIMITS.rxNumber, folded: true },
        {
          key: "lastFilledOn",
          label: t("form.lastFilled"),
          input: "date",
          // "2026-12-04" is said as the reader's own order of day and month.
          say: sayDay,
          folded: true,
        },
      ]}
      accept={acceptChecked}
      words={{
        title: said("check.title"),
        add: () => said("check.add"),
        summary: ({ name, strength }) => (name ? medicationTitle({ name, strength }) : (strength ?? "")),
        under: (key, values) => {
          // The type it would be saved with, a guess from what was read: said under the name, to be seen first.
          if (key !== "name") return null;
          const { type, ingredients = null } = checked({ values, unsure: [] });
          const per = ingredientsPerText(ingredients, words);
          return (
            [type && t("form.typeRead", { type: labelWords({ medicationType }, type, words) }), per]
              .filter(Boolean)
              .join(" · ") || null
          );
        },
        warn: (values) =>
          writes.allergyTo(
            values.name,
            namedLines(checked({ values, unsure: [] }).ingredients).map((line) => line.name),
          ),
        // A name two contacts share, or one an Update would have to add: the full form's to pick.
        note: (row) => {
          const label = checked(row);
          const names = unlinked(label, providers, refillOf(row) === null);
          return names.length ? said("check.noContact", { names: names.join(", ") }) : null;
        },
      }}
      save={async (rows) => {
        const [row] = rows;
        if (!row) return { failed: said("review.refused") };
        return writes.add(checked(row), unansweredOf(row));
      }}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  );
}
