import type { AmountRead, ScannedField, ScannedMedication, ScanRow } from "@caretook/data/domain";
import type { MedicationContentInput, MedicationForm } from "@caretook/data/schema";
import type { PickableProvider } from "../providers/providerPicker";
import type { ProviderRole } from "./medicationProviders";
import type { SuggestedProvider } from "./scanFill";
import type { ReviewRow } from "../scan/reviewRows";

import {
  amountsMended,
  fitsContact,
  guessMedicationType,
  pairedLines,
  PANEL_TYPES,
} from "@caretook/data/domain";
import {
  hasNamedLines,
  INGREDIENT_LIMITS,
  MEDICATION_FORMS,
  MEDICATION_LIMITS,
  namedLines,
  shownIngredients,
  strengthsTogether,
} from "@caretook/data/schema";
import { guessesOf, MOST_ANSWERS } from "../scan/guesses";
import { retakenRow } from "../scan/retaken";
import { contactMatch } from "./contactMatch";
import { fitsRole } from "./medicationProviders";
import { strengthKey } from "./scannedMedications";
import { isSamePerson, LONGEST, nameAsRead, scannedProvider } from "./scanFill";

// One scanned label on its way through its quick check (`MedicationLabelCheck`): the label's reading as the
// shared review's one row, what a typed value may be, and what the row is saved as or handed to the form as. Pure.

/**
 * The check's values, in their order: those to compare first, then what else was read. Never the directions: a
 * label wraps round the bottle, so they are often read in part, and are the full form's to check.
 */
export const CHECK_FIELDS = [
  "name",
  "strength",
  "refillsLeft",
  "form",
  "quantity",
  "rxNumber",
  "lastFilledOn",
  "prescriber",
  "pharmacy",
] as const;
type LabelField = (typeof CHECK_FIELDS)[number];
/** The amount of one of a box's ingredients, by its line's place in `ScannedMedication.ingredients`. */
export type AmountField = `amount-${number}`;
/** With a value, that ingredient isn't on the label: the person took its line off. */
type OffField = `off-${number}`;
/** Which medicine of the group's the label is a new strength of: asked, with its id or "" as `ReviewRow.picked`. */
export const NEW_STRENGTH = "newStrength";
export type CheckField = LabelField | AmountField | OffField | typeof NEW_STRENGTH;
export const isAmount = (key: string): key is AmountField => key.startsWith("amount-");
export const offOf = (key: AmountField): OffField => `off-${Number(key.slice("amount-".length))}`;
export const isOff = (key: string): key is OffField => key.startsWith("off-");
type Checked = Partial<Record<CheckField, string>>;

/** The longest a value may be, as the form takes it; a contact's name has no limit here. */
const longest = (key: CheckField) => (key in LONGEST ? LONGEST[key as keyof typeof LONGEST] : undefined);

/** The scan's own keys for the check's two contact lines. */
const SCANNED_KEY: Partial<Record<LabelField, ScannedField>> = {
  prescriber: "prescriberName",
  pharmacy: "pharmacyName",
};
/** A field of the check by the scan's own key. */
export const scannedKey = (key: LabelField): ScannedField => SCANNED_KEY[key] ?? (key as ScannedField);

/** The same of any of the check's values: none for one the scan has no field of its own for. */
export const scannedKeys = (key: CheckField): ScannedField[] =>
  isAmount(key) || isOff(key) || key === NEW_STRENGTH ? [] : [scannedKey(key)];

const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/** A value as the check keeps it: no longer than its field takes, a form, a count or a day only if it is one. */
export const acceptChecked = (key: CheckField, value: string): string => {
  if (key === "form") return (MEDICATION_FORMS as readonly string[]).includes(value) ? value : "";
  if (key === "refillsLeft")
    return /^\d{1,2}$/.test(value) && Number(value) <= MEDICATION_LIMITS.refillsMax
      ? String(Number(value))
      : "";
  if (isAmount(key)) return value.slice(0, INGREDIENT_LIMITS.strength);
  if (key === "lastFilledOn") return isDay(value) ? value : "";
  return value.slice(0, longest(key) ?? Infinity);
};

/**
 * A box's several ingredients, a line each with the check's key for its amount; none where there is only one, whose
 * amount is the medicine's own strength.
 */
const amountLines = (scanned: ScannedMedication) => {
  const { ingredients } = scanned;
  const lines = namedLines(ingredients);
  return lines.length > 1 && lines.length === ingredients!.lines.length
    ? lines.map(({ name, strength }, i) => ({
        key: `amount-${i}` as const,
        name,
        // With none agreed on, the one read most stands until it is answered.
        strength: strength ?? amountsRead(scanned, name)[0]?.amount,
      }))
    : [];
};
/** The one ingredient of a box that names just one. */
const onlyLine = (scanned: ScannedMedication) => {
  const [only, ...more] = scanned.ingredients?.lines ?? [];
  return only?.name && !more.length ? { ...only, name: only.name } : null;
};

/** One line of the check's table of ingredients: `key` is the value its amount is. */
export type CheckLine = { key: AmountField | "strength"; name: string; amount: string };

/** The table as the check stands; none for a medicine whose name and strength say it all. */
export function checkLines(scanned: ScannedMedication, values: Checked): CheckLine[] {
  const several = amountLines(scanned);
  if (several.length)
    return several
      .filter(({ key }) => !values[offOf(key)])
      .map(({ key, name }) => ({ key, name, amount: values[key]?.trim() ?? "" }));
  const [only] = shownIngredients({
    name: values.name ?? "",
    ingredients: checkedIngredients(scanned, values) ?? null,
  });
  return only?.name ? [{ key: "strength", name: only.name, amount: values.strength?.trim() ?? "" }] : [];
}

/** The table's lines the person took off. */
export const linesOff = (scanned: ScannedMedication, values: Checked) =>
  amountLines(scanned).filter(({ key }) => !!values[offOf(key)]);

/** What was read of the amount on one of the table's lines, the most often first. */
export const amountsRead = (scanned: ScannedMedication, name: string): readonly AmountRead[] =>
  scanned.lineReads?.[name]?.amounts ?? [];

/** Where no amount was read but its row was: what that may say, its unit mended. Only ever to pick. */
export const amountsMeant = (scanned: ScannedMedication, name: string): readonly string[] => {
  const read = scanned.lineReads?.[name];
  return read?.row && !read.amounts.length ? amountsMended(read.row) : [];
};

/** The printed row of each ingredient, by the check's key for its amount. */
export const printedLines = (
  scanned: ScannedMedication,
): { key: AmountField | "strength"; printed: string }[] => {
  const only = onlyLine(scanned);
  return [...amountLines(scanned), ...(only ? [{ key: "strength" as const, name: only.name }] : [])].flatMap(
    ({ key, name }) => {
      const printed = scanned.lineReads?.[name]?.row;
      return printed ? [{ key, printed }] : [];
    },
  );
};

/** The contacts a label may link. */
export const ROLES = ["prescriber", "pharmacy"] as const;

/** The strength as the check shows it: none of several ingredients, for each has its own amount on its line. */
const strengthOf = (scanned: ScannedMedication) => {
  if (amountLines(scanned).length) return "";
  const { name, strength, ingredients } = scanned;
  const said = ingredients?.lines.every((line) => line.strength)
    ? strengthsTogether({ name, ingredients })
    : (strength ?? amountsRead(scanned, onlyLine(scanned)?.name ?? "")[0]?.amount);
  return said && acceptChecked("strength", said.trim()) === said.trim() ? said.trim() : "";
};

/**
 * Whether the check has a strength of the whole medicine's: not beside several ingredients, for one typed there would
 * take all their lines away.
 */
export const offersStrength = (scanned: ScannedMedication) => !amountLines(scanned).length;

/**
 * Several ingredients' strengths as the one the saved medicine is known by; null unless each has one, for half of them
 * would be another strength, where it is too long to be one, and of a supplement, whose many are never said as one.
 */
const togetherOf = (scanned: ScannedMedication, ingredients: ScannedMedication["ingredients"]) => {
  // By the panel's own rows where it was read: a photo of its lower half has no word that says the type.
  const kind = scanned.panel ? PANEL_TYPES[scanned.panel] : scanned.type;
  if (kind === "supplement" || !ingredients?.lines.every((line) => line.strength)) return null;
  const together = strengthsTogether({ name: scanned.name, ingredients });
  return together && together.length <= MEDICATION_LIMITS.strength ? together : null;
};

/**
 * What is in it as the check leaves it. The name is its own: any of its changes keeps the lines. Of several, each
 * has the amount its line shows; of one, its amount is the medicine's strength. Where the lines have no name, a
 * strength the person gave stands alone.
 */
const checkedIngredients = (scanned: ScannedMedication, values: Checked) => {
  const { ingredients } = scanned;
  if (!ingredients) return undefined;
  const several = amountLines(scanned);
  if (several.length) {
    const lines = checkLines(scanned, values).map(({ name, amount }) => ({
      name,
      ...(amount && { strength: amount }),
    }));
    return lines.length ? { ...ingredients, lines } : undefined;
  }
  const { strength = "" } = values;
  // However it is written: "100mg" is no other strength than "100 mg".
  const asRead = strengthKey(strength) === strengthKey(strengthOf(scanned));
  const only = onlyLine(scanned);
  // Read off the box where its panel gave no amount, or answered: it is the one ingredient's.
  if (strength && only && !(asRead && only.strength))
    return { ...ingredients, lines: [{ name: only.name, strength }] };
  if (asRead) return ingredients;
  if (strength || !hasNamedLines(ingredients)) return undefined;
  return { ...ingredients, lines: ingredients.lines.map(({ name }) => ({ name })) };
};

/**
 * The label's reading as the review's one row. A value longer than its field takes is left out, for one cut
 * short would say something else. `unsure`: the reading's own doubts, each with its value. The
 * label's printed lines stay out of `source`: they hold the patient's name and more, and the check never shows
 * them whole. `from`: the row(s) each value here was read from, shown one value at a time as it is fixed.
 * `picked`: the prescriber and the pharmacy that closely fit one contact (`contactMatch`) are that contact, by its
 * own name, with nothing to ask.
 */
export function labelRow(
  scanned: ScannedMedication,
  providers: readonly PickableProvider[],
): ScanRow<CheckField> {
  const read: Checked = {
    name: scanned.name || nameAsRead(scanned),
    strength: strengthOf(scanned),
    refillsLeft: scanned.refillsLeft === null ? "" : String(scanned.refillsLeft),
    form: scanned.form ?? "",
    quantity: scanned.quantity ?? "",
    rxNumber: scanned.rxNumber ?? "",
    lastFilledOn: scanned.lastFilledOn ?? "",
    prescriber: scanned.prescriberName ?? "",
    pharmacy: scanned.pharmacyName ?? "",
  };
  const values: Checked = {};
  for (const key of CHECK_FIELDS) {
    const value = acceptChecked(key, (read[key] ?? "").trim());
    // Cut to fit is another value: left out.
    if (value && value === (read[key] ?? "").trim()) values[key] = value;
  }
  const amounts = amountLines(scanned);
  for (const { key, strength } of amounts) if (strength) values[key] = strength;
  const picked: Partial<Record<CheckField, string>> = {};
  for (const role of ROLES) {
    const match = values[role] ? contactMatch(values[role], role, providers) : null;
    if (!match || !("one" in match)) continue;
    values[role] = match.one.name;
    picked[role] = match.one.id;
  }
  /** One named ingredient of a box with no amount read for it, nor a strength elsewhere. */
  const unread = hasNamedLines(scanned.ingredients) && offersStrength(scanned) && !values.strength;
  /** The one ingredient's amount, in doubt as a line's is; a strength printed elsewhere on the box has its own. */
  const only = onlyLine(scanned);
  const reads = only && scanned.lineReads?.[only.name];
  const twoWays =
    !!reads?.doubt && (only?.strength ? reads.amounts[0]?.amount === only.strength : !scanned.strength);
  const doubted = (key: LabelField) =>
    (key === "strength" && twoWays) ||
    !!scanned.doubt?.includes(scannedKey(key)) ||
    // Who prescribed it and which pharmacy filled it, where no one contact is close: the person's to say.
    key === "prescriber" ||
    key === "pharmacy" ||
    // A box known by its ingredients alone has no name yet.
    (key === "name" && (!!scanned.nameRead || (!scanned.name && hasNamedLines(scanned.ingredients))));
  const from: Checked = {};
  for (const key of CHECK_FIELDS) {
    const rows = scanned.from?.[scannedKey(key)];
    if ((values[key] || key === "name") && rows?.length) from[key] = rows.join("\n");
  }
  return {
    // A name read as no name of its own has no value, and is asked for all the same.
    reading: {
      values,
      unsure: [
        ...CHECK_FIELDS.filter(
          (key) =>
            (key === "strength" && unread) ||
            (!(key in picked) && (values[key] || key === "name") && doubted(key)),
        ),
        // None read, or read two ways: asked, whatever stands meanwhile.
        ...amounts
          .filter(({ name, strength }) => !strength || scanned.lineReads?.[name]?.doubt)
          .map(({ key }) => key),
      ],
    },
    source: "",
    ...(Object.keys(picked).length > 0 && { picked }),
    ...(Object.keys(from).length > 0 && { from }),
  };
}

/** Whether the row's name is still only what was read, on no list: the nearest names are offered with it. */
export const namePicks = (scanned: ScannedMedication, values: Checked) =>
  scanned.nameRead && (!values.name || values.name === scanned.nameRead.text) ? scanned.nameRead : null;

/**
 * The type of the label as the check leaves it. What the label's words said stands (`typeSaid`, or a
 * type the values as scanned don't account for: a view gone by the end said it). Else it was a guess from the name
 * and numbers, made again from the values as they stand now: a misread one may have been corrected.
 */
function checkedType(scanned: ScannedMedication, values: Checked) {
  const { name, rxNumber, prescriberName, pharmacyName } = scanned;
  const fromValues = guessMedicationType({ name, rxNumber, prescriberName, pharmacyName });
  if (scanned.type && (scanned.typeSaid || scanned.type !== fromValues)) return scanned.type;
  return guessMedicationType({
    name: values.name,
    rxNumber: values.rxNumber,
    prescriberName: values.prescriber,
    pharmacyName: values.pharmacy,
  });
}

/**
 * The scan as the check leaves it, for the full form ("Directions and schedule"): each value as it stands now, the
 * doubts still open, the contacts picked, and the directions with the schedule they propose as they were scanned.
 */
export function checkedMedication(
  scanned: ScannedMedication,
  row: Pick<ReviewRow<CheckField>, "values" | "unsure" | "picked">,
): ScannedMedication {
  const { values, unsure } = row;
  const picks = namePicks(scanned, values);
  const ingredients = checkedIngredients(scanned, values);
  const { prescriber, pharmacy } = row.picked ?? {};
  const doubt = [
    ...unsure.flatMap(scannedKeys),
    ...(scanned.directions && scanned.doubt?.includes("directions") ? (["directions"] as const) : []),
  ];
  // An amount nobody answered is as unsure on the form.
  const open = amountLines(scanned).filter(({ key }) => unsure.includes(key) && !values[offOf(key)]);
  const lineReads = Object.fromEntries(
    open.map(({ name }) => [
      name,
      { ...(scanned.lineReads?.[name] ?? { amounts: [] }), doubt: true as const },
    ]),
  );
  return {
    name: picks ? "" : (values.name ?? ""),
    nameRead: picks,
    strength: offersStrength(scanned) ? (values.strength ?? null) : togetherOf(scanned, ingredients),
    ...(ingredients && { ingredients }),
    ...(open.length > 0 && { lineReads }),
    form: (values.form as MedicationForm | undefined) ?? null,
    directions: scanned.directions,
    quantity: values.quantity ?? null,
    refillsLeft: values.refillsLeft === undefined ? null : Number(values.refillsLeft),
    rxNumber: values.rxNumber ?? null,
    lastFilledOn: values.lastFilledOn ?? null,
    type: checkedType(scanned, values),
    schedule: scanned.schedule,
    ...(scanned.scheduleNear && { scheduleNear: true as const }),
    prescriberName: values.prescriber ?? null,
    pharmacyName: values.pharmacy ?? null,
    ...(doubt.length > 0 && { doubt }),
    ...((prescriber !== undefined || pharmacy !== undefined) && {
      picked: {
        ...(prescriber !== undefined && { prescriber }),
        ...(pharmacy !== undefined && { pharmacy }),
      },
    }),
  };
}

/** The contact a checked label's prescriber or pharmacy is saved with: none while nobody has said yes to it. */
const linkedAs = (checked: ScannedMedication, role: ProviderRole, providers: readonly PickableProvider[]) =>
  checked.doubt?.includes(SCANNED_KEY[role]!)
    ? { id: null, newName: "" }
    : scannedProvider(providers, role, checked);

/**
 * The names the person gave that link to no contact: two contacts share one. `adds`: whether saving adds a new
 * contact (an update of a medicine the group has adds none).
 */
export const unlinked = (
  checked: ScannedMedication,
  providers: readonly PickableProvider[],
  adds: boolean,
): string[] =>
  ROLES.flatMap((role) => {
    const name = checked[SCANNED_KEY[role] as "prescriberName" | "pharmacyName"];
    if (!name || checked.doubt?.includes(SCANNED_KEY[role]!)) return [];
    const { id, newName } = linkedAs(checked, role, providers);
    return id || (newName && adds) ? [] : [name];
  });

/**
 * The names the label may say: as read, as other looks read it, the nearest on the list, and last a name on no list as
 * it was read, which may be a misreading.
 */
export const nameAnswers = (scanned: ScannedMedication): string[] =>
  guessesOf(
    fitting("name", [
      scanned.nameRead ? "" : (scanned.name ?? ""),
      ...(scanned.others?.name ?? []).filter(
        (one) => one.toLowerCase() !== scanned.nameRead?.text.toLowerCase(),
      ),
      ...(scanned.nameRead?.nearest ?? []),
    ]),
    fitting("name", [nameAsRead(scanned)]),
  );
export const strengthAnswers = (scanned: ScannedMedication): string[] =>
  guessesOf(
    fitting("strength", [
      strengthOf(scanned),
      ...(scanned.others?.strength ?? []),
      // Of one ingredient, its line's amounts are the medicine's strength.
      ...amountsRead(scanned, onlyLine(scanned)?.name ?? "").map(({ amount }) => amount),
      ...amountsMeant(scanned, onlyLine(scanned)?.name ?? ""),
    ]),
  );

/**
 * Whether a name is only its ingredients', joined: nothing on the box was read as its name. One ingredient's is the
 * medicine's own, unless the box has another.
 */
export const isNamedByIngredients = (scanned: ScannedMedication, name = scanned.name) => {
  const lines = namedLines(scanned.ingredients);
  if (lines.length < (name === scanned.name ? 2 : 1)) return false;
  let rest = name.toLowerCase();
  for (const one of lines.map((line) => line.name.toLowerCase()).sort((a, b) => b.length - a.length))
    rest = rest.replace(one, "");
  return name !== "" && !/[\p{L}\p{N}]/u.test(rest);
};

/** Where an answer comes from that the row its value was read from doesn't show. */
export type AnswerFrom = { rows: readonly string[] } | "look" | "near" | null;
/**
 * Where a name or a strength to tap comes from: another look, with its printed row(s) where they are known, or only
 * the list's nearest names. Null for the one the label's own row gives.
 */
export function answerFrom(scanned: ScannedMedication, key: "name" | "strength", value: string): AnswerFrom {
  const same = (one: string) =>
    one.trim().toLowerCase().replace(/\s+/g, "") === value.toLowerCase().replace(/\s+/g, "");
  const own = key === "name" ? scanned.name || nameAsRead(scanned) : strengthOf(scanned);
  if (same(own)) return null;
  const other = scanned.others?.[key]?.find(same);
  if (other === undefined) return key === "name" ? "near" : null;
  const rows = scanned.othersFrom?.[key]?.[other];
  return rows?.length ? { rows } : "look";
}
/** Those the field takes whole: one cut short would say something else. */
const fitting = (key: CheckField, said: readonly string[]) =>
  said.map((one) => one.trim()).filter((one) => acceptChecked(key, one) === one);

/** An answer to who prescribed it or which pharmacy filled it: a contact of the group's, or a new one of the name read. */
export type ContactAnswer = { name: string; contact: PickableProvider | null };

/**
 * The group's contacts the name read may be, those it closely fits first (`contactMatch`), then those of exactly
 * that name, then the rest, then that name as a new contact
 * (`adds`) unless a contact has it already.
 */
export function contactAnswers(
  scanned: ScannedMedication,
  role: ProviderRole,
  providers: readonly PickableProvider[],
  adds: boolean,
): ContactAnswer[] {
  const read = scanned[SCANNED_KEY[role] as "prescriberName" | "pharmacyName"]?.trim();
  if (!read) return [];
  const exact = (one: PickableProvider) => isSamePerson(one.name, read);
  const fit = providers.filter(
    (one) =>
      !one.deletedAt &&
      fitsRole(role, one.type) &&
      (exact(one) || fitsContact(read, { name: one.name, pharmacy: role === "pharmacy" })),
  );
  const match = contactMatch(read, role, providers);
  const close = !match ? [] : "one" in match ? [match.one] : match.several;
  // Within each of these the group's own order stands.
  const ordered = [...new Set([...close, ...fit.filter(exact), ...fit])];
  const isNew = adds && !fit.some(exact);
  return [
    ...ordered.slice(0, MOST_ANSWERS - (isNew ? 1 : 0)).map((contact) => ({ name: contact.name, contact })),
    ...(isNew ? [{ name: read, contact: null }] : []),
  ];
}

/**
 * What the checked row is saved as, and the contacts to add with it. The directions and the schedule are left out:
 * the check never showed them, so nobody said they are right. A prescriber or pharmacy still asked about is left
 * out too. The type is the scan's guess, else none, which the full form starts the same label on (B-3654).
 */
export function checkedInput(
  checked: ScannedMedication,
  providers: readonly PickableProvider[],
): { input: MedicationContentInput; added: { prescriber?: string; pharmacy?: string } } {
  const [prescriber, pharmacy] = ROLES.map((role) => linkedAs(checked, role, providers)) as [
    SuggestedProvider,
    SuggestedProvider,
  ];
  return {
    input: {
      name: checked.name || (checked.nameRead?.text ?? ""),
      strength: checked.strength,
      ...(checked.ingredients && { ingredients: checked.ingredients }),
      form: checked.form,
      directions: null,
      type: checked.type,
      schedule: { type: "unknown" },
      quantity: checked.quantity,
      refillsLeft: checked.refillsLeft,
      rxNumber: checked.rxNumber,
      lastFilledOn: checked.lastFilledOn,
      prescriberId: prescriber.id,
      pharmacyId: pharmacy.id,
    },
    added: {
      ...(prescriber.newName && { prescriber: prescriber.newName }),
      ...(pharmacy.newName && { pharmacy: pharmacy.newName }),
    },
  };
}

/**
 * A label's check once its panel was photographed again: the new photo's rows in place of the old one's, and the
 * check's row as the person left it, each answer with its own line (`retakenRow`). Every other value stays the
 * scan's. A line the new photo lacks stays only where the person answered it; one it shows no amount of keeps the
 * amount read before.
 */
export function retakenLabel(
  was: ScannedMedication,
  photo: ScannedMedication,
  row: ReviewRow<CheckField>,
  providers: readonly PickableProvider[],
): { scanned: ScannedMedication; row: ReviewRow<CheckField> } {
  const linesOf = ({ name, strength, ingredients, panel }: ScannedMedication) =>
    namedLines(ingredients ?? (panel && name ? { lines: [{ name, ...(strength && { strength }) }] } : null));
  const [old, seen] = [linesOf(was), linesOf(photo)];
  if (!seen.length) return { scanned: was, row };
  const keyOf = (i: number, of: readonly unknown[]): CheckField =>
    of.length > 1 ? `amount-${i}` : "strength";
  // Each new row's old one, paired as a photo is with the live scan, but for two listed names of which one starts with
  // the other ("Grape", "Grape seed"): what was answered of one ingredient is never another's.
  const sameAs = (name: string) => old.findIndex((one) => one.name.toLowerCase() === name.toLowerCase());
  const isUnlisted = ({ name }: { name: string }) =>
    !!was.lineReads?.[name]?.unlisted || !!photo.lineReads?.[name]?.unlisted;
  const pairs = pairedLines(old, seen, isUnlisted);
  const olds = new Map(
    seen.map((line) => {
      const one = pairs.get(line);
      const isIts = one && (isUnlisted(one) || isUnlisted(line));
      return [line.name, isIts ? old.indexOf(one) : sameAs(line.name)];
    }),
  );
  const before = (name: string) => olds.get(name) ?? sameAs(name);
  const answered = [...(row.byHand ?? []), ...(row.settled ?? [])];
  const found = new Set(seen.map(({ name }) => before(name)));
  const kept = old.filter(
    (_, i) =>
      !found.has(i) && answered.includes(keyOf(i, old)) && !(old.length > 1 && row.values[`off-${i}`]),
  );
  const reads = { ...was.lineReads };
  for (const { name } of old) if (!kept.some((one) => one.name === name)) delete reads[name];
  const lines = [...seen, ...kept].map(({ name, strength }) => {
    const had = old[before(name)];
    const read = photo.lineReads?.[name];
    // It shows the row, and not how much: what was read of that before stands.
    const takes = !strength && !read?.amounts.length && had?.strength;
    if (read && !takes) reads[name] = read;
    const amount = strength ?? (takes ? had.strength : undefined);
    return { name, ...(amount && { strength: amount }) };
  });
  const per = photo.ingredients?.per ?? was.ingredients?.per;
  const panel = photo.panel ?? was.panel;
  const scanned: ScannedMedication = {
    ...was,
    ...(panel && { panel }),
    strength: lines.length === 1 ? (lines[0]!.strength ?? null) : was.strength,
    ingredients: { ...(per && { per }), lines: lines.slice(0, INGREDIENT_LIMITS.lines) },
    lineReads: reads,
  };
  const { reading } = labelRow(scanned, providers);
  const isPanels = (key: CheckField) =>
    isAmount(key) || isOff(key) || (key === "strength" && lines.length === 1);
  const wasOf = (key: CheckField) => {
    if (!isPanels(key)) return key;
    const at = before(lines[isAmount(key) ? Number(key.slice("amount-".length)) : 0]!.name);
    return at < 0 ? null : keyOf(at, old);
  };
  const next = retakenRow(row, reading, wasOf);
  const values = { ...next.values };
  // The rest is no photo's of the panel: as the person left it.
  for (const key of CHECK_FIELDS)
    if (!isPanels(key)) {
      delete values[key];
      if (row.values[key] !== undefined) values[key] = row.values[key];
    }
  const taken = lines.flatMap(({ name }, i): [CheckField, string][] => {
    const off = old.length > 1 ? row.values[`off-${before(name)}`] : undefined;
    return off && lines.length > 1 ? [[`off-${i}`, off]] : [];
  });
  const own = (list: readonly CheckField[] = []) =>
    list.filter((key) => !isAmount(key) && !isOff(key) && !(key === "strength" && isPanels(key)));
  const both = (list: readonly CheckField[] | undefined, of: readonly CheckField[] | undefined) => [
    ...new Set([...own(of), ...(list ?? []).filter(isPanels)]),
  ];
  return {
    scanned,
    row: {
      ...next,
      values: { ...values, ...Object.fromEntries(taken) },
      unsure: both(next.unsure, row.unsure),
      asked: both(next.asked, row.asked),
      ...(row.byHand && { byHand: both(next.byHand, row.byHand) }),
      ...(row.settled && { settled: both(next.settled, row.settled) }),
      ...(row.order && { order: both(next.order, row.order) }),
    },
  };
}
