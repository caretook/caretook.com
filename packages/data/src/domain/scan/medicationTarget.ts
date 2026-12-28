import type {
  MedicationForm,
  MedicationSchedule,
  MedicationType,
} from "../../db/schema/medications/medication";
import { addsRelease, releasesIn } from "./drugMatch";
import type { SchedulePass } from "./directionsSchedule";
import type { LabelContact } from "./labelContacts";
import type { LabelField, LabelLists, LabelRules } from "./medicationRules";
import type { ScanBarcode, ScanText } from "./scanText";
import type { Reading, ScanField, ScanTarget } from "./target";
import type { ScanLanguage } from "./words";

import { proposedSchedule } from "./directionsSchedule";
import { panelParts } from "./factsPanel";
import { guessMedicationType } from "./guessMedicationType";
import { findPharmacy, findPrescriber, fitsContact } from "./labelContacts";
import { labelRules } from "./medicationRules";
import { FILL_FIRST, scanTokens } from "./scanText";

export type ScannedField = LabelField | "type";

/** A product a box's barcode names. */
export type ScannedProduct = {
  name: string;
  strength: string | null;
  form: MedicationForm | null;
  type: MedicationType | null;
};

/** What the Add medication form starts from after a scan. Lengths are the form's to clip. */
export type ScannedMedication = {
  name: string;
  /** The name as read when it wasn't sure, with the nearest listed ones to pick from. */
  nameRead: { text: string; nearest: string[] } | null;
  strength: string | null;
  form: MedicationForm | null;
  directions: string | null;
  /** What it is taken for: only a list says it. */
  reason?: string | null;
  quantity: string | null;
  refillsLeft: number | null;
  rxNumber: string | null;
  /** "YYYY-MM-DD". */
  lastFilledOn: string | null;
  type: MedicationType | null;
  /** The label's own words or its barcode say the type: no guess from the name and numbers, which may be corrected. */
  typeSaid?: true;
  /** Proposed from plain directions, for the person to confirm. */
  schedule: MedicationSchedule | null;
  /** The schedule is only as near as the directions could be told (`ProposedSchedule`): its own "?" in the form. */
  scheduleNear?: true;
  prescriberName: string | null;
  pharmacyName: string | null;
  /** The fields filled as read that may not be right: marked with a "?" for the person to check. */
  doubt?: readonly ScannedField[];
  /** The text shows too little to say it is a label (`maybeLabel`): a place that sorts what it is given asks. */
  maybe?: true;
  /**
   * The printed row(s) each value was read from, for the check to show beside the one in hand: the name's under
   * `name` whether it is listed or only read. A value no row plainly gives (a barcode's) has none.
   */
  from?: Partial<Record<ScannedField, readonly string[]>>;
  /** By field: what other looks at the label read there, most seen first, for the person to pick from. */
  others?: Partial<Record<ScannedField, readonly string[]>>;
  /** The printed row(s) each of those names and strengths was read from, for the check to show with it. */
  othersFrom?: Partial<Record<ScannedField, Readonly<Record<string, readonly string[]>>>>;
  /** The contact the person picked for the name beside it: its id, or "" for a new one of that name. */
  picked?: { prescriber?: string; pharmacy?: string };
};

/**
 * The heading of a facts panel. Only a product sold with no prescription has one, so a turn looks for no prescriber
 * or pharmacy with it in view, and for both on every other box and bottle (the user, 2026-12-28).
 */
const FACTS_PANEL = /\b(?:drug|supplement)\s+facts\b/i;
/** What only a package prints: its facts box. */
const PACKAGE = /\bdrug\s+facts\b|\bactive\s+ingredients?\b/i;
const isPackage = ({ lines }: Pick<ScanText, "lines">) => lines.some((line) => PACKAGE.test(line.text));
/** A patient's row, and the day to throw it out by: said by a label, though no field is read from them. */
const LABEL_ROW = [
  /^\W*(?:patient|paciente)\b/i,
  /\b(?:discard|use\s+by|do\s+not\s+use\s+after|desechar)\b/i,
];

/**
 * Whether a text shows too little to say it is a label: fewer than two of the things only a label has (its
 * number, pharmacy, prescriber, quantity, refills, the patient's row, a discard date), and no package's facts.
 * A medicine's name, strength and directions are in a note, a message and a shopping list too.
 */
export const maybeLabel = (values: Partial<Record<ScannedField, string>>, text: Pick<ScanText, "lines">) =>
  !isPackage(text) &&
  (["rxNumber", "pharmacyName", "prescriberName", "quantity", "refillsLeft"] as const).filter(
    (key) => values[key] !== undefined,
  ).length +
    LABEL_ROW.filter((row) => text.lines.some((line) => row.test(line.text))).length <
    2;

/**
 * How much a text is one medicine's label: a medicine's name, and each of its strength, number, refills,
 * quantity and directions. A name alone is only a mention, and without a name it takes two of the others, for
 * one alone is in many a text. `listed`: how many medicines the text holds read as a list (`weighList`): with
 * two it is no label, whatever else it says.
 */
export const weighLabel = (
  { values, unsure }: Reading<ScannedField>,
  listed: number,
  text?: Pick<ScanText, "lines">,
) => {
  // A package's box is one medicine's, though it names every active ingredient: over any list read in it.
  if (text && isPackage(text)) return listed + 2;
  if (listed >= 2) return 0;
  const told = (["strength", "rxNumber", "refillsLeft", "quantity", "directions"] as const).filter(
    // A number per litre or decilitre is a lab's result, which a results page prints beside a name.
    (key) => values[key] !== undefined && !(key === "strength" && /\/\s*d?l$/i.test(values[key])),
  ).length;
  // A name seen two ways (a box's brand over its generic) still says a medicine is named.
  const named = values.name !== undefined || unsure.includes("name");
  return named && told ? 1 + told : !named && told >= 2 ? told : 0;
};

/** A count and nothing else. */
const asCount = (value: string) => (/^\d{1,4}$/.test(value) ? String(Number(value)) : null);

const fieldsFor = (
  {
    asDirections,
    asForm,
    asPharmacy,
    asRxNumber,
    asStrength,
    printedDay,
    saysDirections,
    saysForm,
    saysPrescriber,
    saysRefills,
    saysStrength,
  }: LabelRules,
  matchName: LabelLists["matchName"],
  today: () => string,
): readonly ScanField<ScannedField>[] => [
  {
    key: "name",
    hint: "The medicine's name as printed, with its salt and release letters, without its strength or form. Not the brand after 'generic for'.",
    unsureShows: "nameRead",
    needed: true,
    marks: true,
    keeps: { words: releasesIn, more: addsRelease },
    // A model would name the known part of a longer name, or a medicine a warning names.
    rulesOnly: true,
  },
  {
    key: "strength",
    hint: "The strength with its unit, such as 20 mg",
    accept: asStrength,
    prove: saysStrength,
    needed: true,
    marks: true,
  },
  { key: "form", hint: "The form, such as tablet, capsule or cream", accept: asForm, prove: saysForm },
  {
    key: "directions",
    views: "once",
    hint: "The full directions for taking or using it, word for word, and nothing after them",
    accept: asDirections,
    prove: saysDirections(matchName),
    needed: true,
  },
  { key: "quantity", hint: "The quantity dispensed, the number only", accept: asCount },
  {
    key: "refillsLeft",
    hint: "The refills left, the number only",
    accept: asCount,
    prove: saysRefills,
    wanted: true,
    // On a real bottle one misread was held for 15 seconds, against 25 readings of the right number after it.
    views: "mostly",
  },
  { key: "rxNumber", hint: "The prescription (Rx) number", accept: asRxNumber, wanted: true, tells: true },
  {
    key: "lastFilledOn",
    hint: "The date it was filled, as printed",
    accept: (value) => ((printedDay(value) ?? "9") <= today() ? value : null),
  },
  {
    key: "prescriberName",
    hint: "The name of the doctor who prescribed it",
    prove: saysPrescriber,
  },
  { key: "pharmacyName", hint: "The name of the pharmacy", accept: asPharmacy, views: "mostly" },
  { key: "nameRead", hint: "The medicine's name as read", quiet: true },
  { key: "type", hint: "Prescription or over the counter", quiet: true },
];

/** "MAPLE EXAMPLE PHARMACY" → "Maple Example Pharmacy", as a contact is written; mixed case stays. */
const nameCase = (text: string | undefined) =>
  !text
    ? null
    : text !== text.toUpperCase()
      ? text
      : text
          .toLowerCase()
          .replace(
            /(^|[^\p{L}'’])(\p{L})/gu,
            (_, before: string, letter: string) => before + letter.toUpperCase(),
          )
          .replace(/\b(?:Md|Do|Np)\b/g, (letters) => letters.toUpperCase());

/** A medicine's label as a scan's target, one medication a scan. */
/**
 * Fill first: a listed name the camera broke with a hyphen ("LISINO-PRIL", on a bottle's curve) is that name. Never
 * two names joined by one, nor a part that is a name itself.
 */
const unbroken = (lines: ScanText["lines"], matchName: LabelLists["matchName"]): ScanText["lines"] =>
  lines.map((line) => {
    const text = line.text.replace(
      /(?<![\p{L}-])(\p{L}{3,})-(\p{L}{2,})(?![\p{L}-])/gu,
      (all, a: string, b: string) =>
        matchName(a + b) !== null && matchName(a) === null && matchName(b) === null ? a + b : all,
    );
    return text === line.text ? line : { ...line, text };
  });

export function medicationTarget({
  matchName,
  nearestNames,
  nearName,
  lookUpBarcode,
  passes,
  now,
  fillFirst = FILL_FIRST,
  languages,
  turn,
}: LabelLists & {
  /**
   * The languages whose words the label is read by: the person's setting's (`scanLanguagesFor`). With none, every
   * language's.
   */
  languages?: readonly ScanLanguage[];
  /** The one product a barcode names, or null: for none, or more than one. */
  lookUpBarcode: (barcode: ScanBarcode) => ScannedProduct | null;
  /** The group's med times, for the proposed schedule. */
  passes: readonly SchedulePass[];
  now: () => Date;
  /** What is read fills its field whatever is in doubt (`FILL_FIRST`); `false` is the careful way. */
  fillFirst?: boolean;
  /**
   * A live scan counts its looks over one turn and decides once (`turnStep`). The directions are then read for the
   * draft alone, shown nowhere in the scan. `contacts`: the group's own, which a prescriber or pharmacy may be.
   */
  turn?: { contacts: readonly LabelContact[] };
}): ScanTarget<ScannedField, ScannedMedication> {
  // Today where the phone is: a fill date can't be later.
  const today = () => {
    const at = now();
    return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  };
  const rules = labelRules(languages);
  const { knowsLabelWord, labelLines, printedDay, readLabel } = rules;
  const fields = fieldsFor(rules, matchName, today);
  const rowsOf = (text: ScanText, values: Reading<ScannedField>["values"]) =>
    labelLines(text.lines, { matchName, nearestNames, nearName }, today(), values, fillFirst);
  /** A value read by the label's rules, only when it is one of the group's: they take a warning's words for a name. */
  const known = (value: string | undefined, pharmacy: boolean) =>
    value !== undefined &&
    !!turn?.contacts.some((one) => one.pharmacy === pharmacy && fitsContact(value, one, languages))
      ? value
      : undefined;
  return {
    fields: turn
      ? fields.map((field) => (field.key === "directions" ? { ...field, quiet: true as const } : field))
      : fields,
    ...(turn && {
      turn: {
        vital: ["name", "strength"],
        links: ["prescriberName", "pharmacyName"],
        filled: ["form", "quantity", "refillsLeft", "rxNumber", "lastFilledOn"],
        safe: [],
        signs: ["rxNumber", "refillsLeft", "lastFilledOn", "prescriberName"],
        look(text, reading) {
          const { nameRead: _, ...from } = rowsOf(text, reading.values);
          const values = { ...reading.values };
          for (const [key, found, pharmacy] of [
            ["prescriberName", findPrescriber(text.lines, turn.contacts, languages), false],
            ["pharmacyName", findPharmacy(text.lines, turn.contacts, languages), true],
          ] as const) {
            const value = found?.value ?? known(values[key], pharmacy);
            if (value === undefined) delete values[key];
            else values[key] = value;
            if (found) from[key] = [...found.from];
          }
          const parts = panelParts(text.lines, { matchName, nearName });
          const products = text.barcodes.flatMap((code) => lookUpBarcode(code) ?? []);
          const coded = (["name", "strength", "form"] as const).filter((key) =>
            products.some((product) => product.name === values.name && product[key] === values[key]),
          );
          return {
            reading: { ...reading, values },
            from,
            ...(coded.length && { coded }),
            ...(text.lines.some((line) => FACTS_PANEL.test(line.text)) && { panel: true as const }),
            ...(parts.length && { parts }),
          };
        },
      },
    }),
    rows: "one",
    knowsWord: (word, at, beside) => knowsLabelWord(word, at, matchName, beside),
    read({ lines, barcodes }: ScanText): Reading<ScannedField> {
      const values: Reading<ScannedField>["values"] = {};
      const unsure = new Set<ScannedField>();
      let doubt: ScannedField[] = [];
      let cut: ScannedField[] = [];
      const guessed: ScannedField[] = [];
      const asking: ScannedField[] = [];
      let edge: ScannedField[] = [];
      for (const [key, answer] of Object.entries(
        readLabel(
          fillFirst ? unbroken(lines, matchName) : lines,
          { matchName, nearestNames, nearName },
          today(),
          fillFirst,
        ),
      ) as [
        LabelField,
        { value?: string; unsure?: true; doubt?: true; cut?: true; guess?: true; edge?: true; asks?: true },
      ][])
        if (answer.unsure) unsure.add(key);
        else if (answer.value) {
          values[key] = answer.value;
          if (answer.doubt) doubt.push(key);
          if (answer.doubt && answer.cut) cut.push(key);
          if (answer.doubt && answer.asks) asking.push(key);
          if (answer.doubt && answer.guess) guessed.push(key);
          // Off the edge and in no other doubt: asked about, as a row cut there, and named as the edge's alone.
          if (answer.edge && !answer.doubt) {
            doubt.push(key);
            cut.push(key);
            edge.push(key);
          }
        }

      const products = new Map(
        barcodes.flatMap((code) => {
          const product = lookUpBarcode(code);
          return product ? [[scanTokens(Object.values(product).join(" ")).join(" "), product]] : [];
        }),
      );
      const product = [...products.values()][0];
      // The words name another medicine than the one code's product: a code held from the bottle before, or one
      // of two things in view (B-3671). The printed name is the label's own, so the product fills nothing.
      const named = (name: string | undefined) => new Set(scanTokens(name ?? ""));
      const [printed, coded] = [named(values.name), named(product?.name)];
      const within = (few: Set<string>, many: Set<string>) => [...few].every((word) => many.has(word));
      const another =
        products.size === 1 &&
        printed.size > 0 &&
        coded.size > 0 &&
        !within(printed, coded) &&
        !within(coded, printed);
      if (another)
        for (const key of ["name", "strength", "form"] as const) {
          delete values[key];
          unsure.add(key);
        }
      else if (products.size === 1 && product) {
        for (const key of ["name", "strength", "form"] as const) {
          const value = product[key];
          if (value) {
            values[key] = value;
            unsure.delete(key);
          }
        }
        delete values.nameRead;
        unsure.delete("nameRead");
        // A barcode's value is sure, whatever the words' was.
        doubt = doubt.filter((key) => !product[key as "strength"]);
        edge = edge.filter((key) => !product[key as "strength"]);
      } else if (products.size > 1)
        // Two boxes in view: the words are of both as well.
        for (const key of ["name", "strength", "form"] as const) {
          delete values[key];
          unsure.add(key);
        }
      // The type is a guess from all that was read, the one code's product included; none when nothing says.
      const type = guessMedicationType({
        words: lines.map((line) => line.text),
        rxNumber: values.rxNumber,
        pharmacyName: values.pharmacyName,
        prescriberName: values.prescriberName,
        productType: products.size === 1 && !another ? product?.type : null,
        name: values.name,
      });
      if (type) values.type = type;
      doubt = doubt.filter((key) => values[key] !== undefined);
      cut = cut.filter((key) => doubt.includes(key));
      const guesses = guessed.filter((key) => doubt.includes(key));
      edge = edge.filter((key) => doubt.includes(key));
      const asks = asking.filter((key) => doubt.includes(key));
      return {
        values,
        unsure: [...unsure],
        ...(doubt.length && { doubt }),
        ...(cut.length && { cut }),
        ...(guesses.length && { guessed: guesses }),
        ...(asks.length && { asks }),
        ...(edge.length && { edge }),
        // A box's own facts say it is sold over the counter: it is turned for no refills and no number.
        ...(isPackage({ lines }) &&
          // Unless a pharmacy's label stands on it: a store's own box names the shop too, in doubt.
          !(
            values.rxNumber ??
            values.refillsLeft ??
            (doubt.includes("pharmacyName") ? undefined : values.pharmacyName)
          ) && {
            absent: ["refillsLeft", "rxNumber"] as const,
          }),
      };
    },
    toDraft({ values, found, doubt }, text, turned) {
      const { name, nameRead, directions } = values;
      const { nameRead: readFrom, ...rows } = text ? rowsOf(text, values) : {};
      const from: Partial<Record<ScannedField, readonly string[]>> = {
        ...rows,
        ...(!name && readFrom && { name: readFrom }),
        ...turned?.from,
      };
      const others = Object.fromEntries(
        Object.entries(turned?.others ?? {}).map(([key, said]) => [
          key,
          key === "prescriberName" || key === "pharmacyName" ? said.map((one) => nameCase(one)!) : said,
        ]),
      );
      // What a phone's model found is held to less than a row's own reading: no row is claimed for it.
      for (const key of found ?? []) delete from[key];
      // Not from what a model found: a part left out ("for 5 days") would change it.
      const proposed =
        directions && !found?.includes("directions") ? proposedSchedule(directions, passes, now()) : null;
      const doubts = (doubt ?? []).filter((key) => values[key] !== undefined);
      const typeSaid =
        !!values.type &&
        !!text &&
        (guessMedicationType({ words: text.lines.map((line) => line.text) }) === values.type ||
          text.barcodes.some((code) => lookUpBarcode(code)?.type === values.type));
      return {
        name: name ?? "",
        nameRead: !name && nameRead ? { text: nameRead, nearest: nearestNames(nameRead) } : null,
        strength: values.strength ?? null,
        form: (values.form as MedicationForm | undefined) ?? null,
        directions: directions ?? null,
        quantity: values.quantity ?? null,
        refillsLeft: values.refillsLeft === undefined ? null : Number(values.refillsLeft),
        rxNumber: values.rxNumber ?? null,
        lastFilledOn: values.lastFilledOn ? printedDay(values.lastFilledOn) : null,
        type: (values.type as MedicationType | undefined) ?? null,
        ...(typeSaid && { typeSaid }),
        schedule: proposed?.schedule ?? null,
        ...(proposed?.near && { scheduleNear: true as const }),
        prescriberName: nameCase(values.prescriberName),
        pharmacyName: nameCase(values.pharmacyName),
        ...(doubts.length > 0 && { doubt: doubts }),
        ...(Object.keys(from).length > 0 && { from }),
        ...(Object.keys(others).length > 0 && { others }),
        ...(Object.keys(turned?.othersFrom ?? {}).length > 0 && { othersFrom: turned!.othersFrom }),
        ...(text && maybeLabel(values, text) && { maybe: true as const }),
      };
    },
  };
}
