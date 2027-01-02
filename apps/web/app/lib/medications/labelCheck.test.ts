import type { ScannedMedication } from "@caretook/data/domain";
import type { PickableProvider } from "~/lib/providers/providerPicker";
import type { ReviewRow } from "~/lib/scan/reviewRows";
import type { CheckField } from "./labelCheck";

import { describe, expect, test } from "vitest";
import {
  amountsMeant,
  checkedInput,
  checkLines,
  checkedMedication,
  contactAnswers,
  isAmount,
  isNamedByIngredients,
  labelRow,
  answerFrom,
  nameAnswers,
  offersStrength,
  retakenLabel,
  strengthAnswers,
  unlinked,
} from "./labelCheck";

const contact = (id: string, name: string, type: PickableProvider["type"]) =>
  ({ id, name, type, deletedAt: null }) as PickableProvider;

const scanned: ScannedMedication = {
  name: "Lisinopril",
  nameRead: null,
  strength: "10 mg",
  form: null,
  directions: "TAKE 1 TABLET BY MOUTH ONCE DAILY",
  quantity: null,
  refillsLeft: null,
  rxNumber: null,
  lastFilledOn: null,
  type: null,
  schedule: null,
  prescriberName: "Dr. R. Placeholder",
  pharmacyName: null,
};

const ines = { ...scanned, prescriberName: "Dr. Ines Sample", pharmacyName: "Maple Example Pharmacy" };

describe("who prescribed it and which pharmacy", () => {
  const maple = contact("p1", "Maple Example Pharmacy", "pharmacy");
  const twin = contact("p2", "Maple Example Pharmacy", "pharmacy");
  const doctor = contact("d1", "Ines Sample", "clinician");

  test("one close to a contact stands as that contact, by its own name, and is saved with no answer", () => {
    const label = { ...ines, prescriberName: "DR I SAMPLE", doubt: ["prescriberName"] as const };
    const { reading, picked } = labelRow(label, [doctor, maple]);
    expect(reading).toMatchObject({
      values: { prescriber: "Ines Sample", pharmacy: "Maple Example Pharmacy" },
      unsure: [],
    });
    expect(picked).toEqual({ prescriber: "d1", pharmacy: "p1" });
    const { input, added } = checkedInput(checkedMedication(label, { ...reading, picked }), [doctor, maple]);
    expect([input.prescriberId, input.pharmacyId, added]).toEqual(["d1", "p1", {}]);
    // Two it may be: asked, with both.
    const ivan = contact("d2", "Ivan Sample", "clinician");
    expect(labelRow(label, [doctor, ivan]).reading.unsure).toEqual(["prescriber", "pharmacy"]);
    expect(contactAnswers(label, "prescriber", [doctor, ivan], true).map((one) => one.contact?.id)).toEqual([
      "d1",
      "d2",
      undefined,
    ]);
  });

  test("both are asked where the group has none close, however surely they were read", () => {
    expect(labelRow(ines, []).reading.unsure).toEqual(["prescriber", "pharmacy"]);
    expect(labelRow({ ...scanned, prescriberName: null }, []).reading.unsure).toEqual([]);
  });

  test("the answers are the group's own contacts of that name, then the name as a new one", () => {
    const said = (role: "prescriber" | "pharmacy", all: PickableProvider[], adds = true) =>
      contactAnswers(ines, role, all, adds).map(({ name, contact }) => [name, contact?.id ?? "new"]);
    expect(said("prescriber", [maple])).toEqual([["Dr. Ines Sample", "new"]]);
    // Of that name already: no second one is offered.
    expect(said("prescriber", [doctor, maple])).toEqual([["Ines Sample", "d1"]]);
    expect(said("pharmacy", [maple, twin])).toEqual([
      ["Maple Example Pharmacy", "p1"],
      ["Maple Example Pharmacy", "p2"],
    ]);
    // An update of a medicine the group has adds no contact.
    expect(said("prescriber", [maple], false)).toEqual([]);
    expect(said("prescriber", [{ ...doctor, deletedAt: "2026-01-01" }])).toEqual([
      ["Dr. Ines Sample", "new"],
    ]);
  });

  const { values } = labelRow(ines, []).reading;
  const saved = (row: Partial<Parameters<typeof checkedMedication>[1]>, all: PickableProvider[]) => {
    const { input, added } = checkedInput(checkedMedication(ines, { values, unsure: [], ...row }), all);
    return [input.prescriberId, input.pharmacyId, added];
  };

  test("nothing is linked or added for one nobody answered", () => {
    expect(saved({ unsure: ["prescriber", "pharmacy"] }, [doctor, maple])).toEqual([null, null, {}]);
  });

  test("the contact picked is the one saved, of two of a name too; a new one is added with the medicine", () => {
    expect(saved({ picked: { pharmacy: "p2", prescriber: "" } }, [maple, twin])).toEqual([
      null,
      "p2",
      { prescriber: "Dr. Ines Sample" },
    ]);
    // Typed: the one contact of that name, else a new one.
    expect(saved({}, [doctor])).toEqual(["d1", null, { pharmacy: "Maple Example Pharmacy" }]);
  });

  test("a typed name two contacts share is never one of them by chance: it is said, and the form's to pick", () => {
    const checked = checkedMedication(ines, { values, unsure: [] });
    expect(saved({}, [doctor, maple, twin])).toEqual(["d1", null, {}]);
    expect(unlinked(checked, [doctor, maple, twin], true)).toEqual(["Maple Example Pharmacy"]);
    expect(unlinked(checked, [maple], true)).toEqual([]);
    // An update can't add the doctor.
    expect(unlinked(checked, [maple], false)).toEqual(["Dr. Ines Sample"]);
  });
});

describe("the answers to a name or a strength in doubt", () => {
  test("as read, as other looks read it, the nearest listed, then the unlisted name itself, three at most", () => {
    const read = {
      ...scanned,
      name: "",
      nameRead: { text: "Lisinopral", nearest: ["Lisinopril", "Fosinopril", "Enalapril"] },
      others: { name: ["LISINOPRAL", "Lisinopril"], strength: ["10MG", "16 mg"] },
    };
    expect(nameAnswers(read)).toEqual(["Lisinopril", "Fosinopril", "Lisinopral"]);
    expect(strengthAnswers(read)).toEqual(["10 mg", "16 mg"]);
    // Each says where it comes from, but the one the label's own row gives.
    expect(nameAnswers(read).map((one) => answerFrom(read, "name", one))).toEqual(["look", "near", null]);
    // With nothing like it listed, it is still there to tap.
    expect(nameAnswers({ ...read, others: {}, nameRead: { text: "Lisinopral", nearest: [] } })).toEqual([
      "Lisinopral",
    ]);
    const rows = { ...read, othersFrom: { strength: { "16 mg": ["TAB 16 MG"] } } };
    expect(strengthAnswers(rows).map((one) => answerFrom(rows, "strength", one))).toEqual([
      null,
      { rows: ["TAB 16 MG"] },
    ]);
    // On no list, it is asked about whatever its reading was.
    expect(labelRow(read, []).reading.unsure).toContain("name");
  });
});

describe("a box's ingredients", () => {
  const lines = [
    { name: "aspirin", strength: "500 mg" },
    { name: "caffeine", strength: "65 mg" },
  ];
  const box: ScannedMedication = {
    ...scanned,
    name: "Aspirin-caffeine",
    strength: "500 mg-65 mg",
    ingredients: { lines },
  };
  const { values } = labelRow(box, []).reading;
  const kept = (changed: Record<string, string | undefined>) =>
    checkedInput(checkedMedication(box, { values: { ...values, ...changed }, unsure: [] }), []).input;

  test("are saved a line each, whatever the name is made, and known again by their strengths together", () => {
    expect(values).toMatchObject({ "amount-0": "500 mg", "amount-1": "65 mg" });
    expect(values.strength).toBeUndefined();
    expect(kept({})).toMatchObject({ strength: "500-65 mg", ingredients: { lines } });
    expect(kept({ name: "Example Head Relief" })).toMatchObject({
      name: "Example Head Relief",
      ingredients: { lines },
    });
  });

  test("have each the amount given for it, and no strength together where one has none", () => {
    expect(kept({ "amount-1": "60 mg" })).toMatchObject({ strength: "500-60 mg" });
    expect(kept({ "amount-1": undefined })).toMatchObject({
      strength: null,
      ingredients: { lines: [lines[0], { name: "caffeine" }] },
    });
  });

  test("are asked about where no amount was read or it is in doubt, whatever stands meanwhile", () => {
    const part: ScannedMedication = {
      ...box,
      ingredients: { lines: [...lines, { name: "zinc" }] },
      lineReads: {
        aspirin: { amounts: [{ amount: "500 mg", looks: 4 }] },
        caffeine: {
          amounts: [
            { amount: "65 mg", looks: 3 },
            { amount: "6 mg", looks: 2 },
          ],
          doubt: true,
        },
        zinc: { amounts: [] },
      },
    };
    const { reading } = labelRow(part, []);
    expect(reading.unsure.filter(isAmount)).toEqual(["amount-1", "amount-2"]);
    expect(reading.values["amount-1"]).toBe("65 mg");
    expect(checkLines(part, reading.values).map((line) => line.amount)).toEqual(["500 mg", "65 mg", ""]);
  });

  test("with an amount missing give no strength as a whole, and are kept as they are", () => {
    const part = { ...box, strength: null, ingredients: { lines: [lines[0]!, { name: "caffeine" }] } };
    const row = labelRow(part, []).reading;
    expect(checkedMedication(part, row).strength).toBeNull();
    expect(checkedMedication(part, row).ingredients).toEqual(part.ingredients);
  });

  test("read with no amount are kept, and one alone has the strength read elsewhere", () => {
    const unread = (...names: string[]) => {
      const box = { ...scanned, name: "Example Relief", strength: "70 mg" };
      const read = { ...box, ingredients: { lines: names.map((name) => ({ name })) } };
      return checkedInput(checkedMedication(read, labelRow(read, []).reading), []).input;
    };
    expect(unread("aspirin").ingredients).toEqual({ lines: [{ name: "aspirin", strength: "70 mg" }] });
    expect(unread("aspirin", "caffeine").ingredients?.lines).toHaveLength(2);
  });

  test("of one alone, its amount read two ways is asked as the strength, with both to pick", () => {
    const amounts = [
      { amount: "500 mg", looks: 3 },
      { amount: "50 mg", looks: 2 },
    ];
    const one: ScannedMedication = {
      ...box,
      strength: "500 mg",
      ingredients: { lines: [lines[0]!] },
      lineReads: { aspirin: { amounts, doubt: true } },
    };
    expect(labelRow(one, []).reading.unsure).toContain("strength");
    expect(strengthAnswers(one)).toEqual(["500 mg", "50 mg"]);
    const sure = { ...one, lineReads: { aspirin: { amounts } } };
    expect(labelRow(sure, []).reading.unsure).not.toContain("strength");
  });

  test.each([
    ["Aspirin 500 rng", ["500 mg"]],
    ["Aspirin 70 meg 90%", ["70 mg", "70 mcg"]],
    ["Aspirin 500 mg", []],
    ["Aspirin 5 mL", []],
    ["Aspirin 90%", []],
  ])("of one whose unit was misread is offered with it mended: %s", (row, meant) => {
    const one: ScannedMedication = {
      ...box,
      strength: null,
      ingredients: { lines: [{ name: "aspirin" }] },
      lineReads: { aspirin: { amounts: [], row } },
    };
    expect(amountsMeant(one, "aspirin")).toEqual(meant);
    expect(strengthAnswers(one)).toEqual(meant);
    expect(checkedMedication(one, labelRow(one, []).reading).strength).toBeNull();
  });

  test("of one alone keep its name with the amount given for it", () => {
    const one: ScannedMedication = {
      ...box,
      strength: null,
      ingredients: { per: "1 tablet", lines: [{ name: "iron" }] },
    };
    const { values: read, unsure } = labelRow(one, []).reading;
    expect(unsure).toContain("strength");
    const answered = { values: { ...read, strength: "65 mg" }, unsure: [] };
    expect(checkedMedication(one, answered).ingredients).toEqual({
      per: "1 tablet",
      lines: [{ name: "iron", strength: "65 mg" }],
    });
    expect(checkLines(one, answered.values)).toHaveLength(1);
  });

  test("whose amount no reading leads are asked, and saved with the first of them unanswered", () => {
    const amounts = [
      { amount: "11 mg", looks: 3 },
      { amount: "1 mg", looks: 3 },
    ];
    const tied: ScannedMedication = {
      ...box,
      ingredients: { lines: [lines[0]!, { name: "zinc" }] },
      lineReads: { zinc: { amounts, doubt: true } },
    };
    const { reading } = labelRow(tied, []);
    expect(reading.unsure).toContain("amount-1");
    expect(checkedMedication(tied, reading).ingredients?.lines[1]).toEqual({
      name: "zinc",
      strength: "11 mg",
    });
  });

  test("give no strength together that is longer than a medicine's may be", () => {
    const many = ["a", "b", "c", "d", "e"].map((name) => ({
      name: `examplin ${name}`,
      strength: "325 mg/15 mL",
    }));
    const syrup: ScannedMedication = { ...box, ingredients: { lines: many } };
    const { strength } = checkedMedication(syrup, labelRow(syrup, []).reading);
    expect((strength ?? "").length).toBeLessThanOrEqual(60);
  });

  test("of a supplement ask for no strength as a whole", () => {
    const mixed: ScannedMedication = { ...box, doubt: ["strength"] };
    const row = labelRow(mixed, []).reading;
    expect([row.values.strength, row.unsure.includes("strength")]).toEqual([undefined, false]);
    expect(checkedMedication(mixed, row).ingredients).toEqual({ lines });
  });

  test("with no name of the box's own have it asked, and leave no room to type their amounts away", () => {
    const list: ScannedMedication = {
      ...box,
      name: "",
      strength: null,
      type: "supplement",
      doubt: ["strength"],
    };
    expect(labelRow(list, []).reading.unsure).toContain("name");
    expect(nameAnswers(list)).toEqual([]);
    expect(offersStrength(list)).toBe(false);
    expect(offersStrength({ ...box, ingredients: { lines: [lines[0]!] } })).toBe(true);
    expect(offersStrength(scanned)).toBe(true);
  });

  test("are kept with their serving by an answer, as they were where it only writes the same strength another way", () => {
    const one = { per: "2 capsules", lines: [{ name: "Magnesium", strength: "100 mg" }] };
    const photo: ScannedMedication = { ...box, name: "Magnesium", strength: "100 mg", ingredients: one };
    const { values } = labelRow(photo, []).reading;
    const answered = (strength: string) =>
      checkedMedication(photo, { values: { ...values, strength }, unsure: [] }).ingredients;
    expect(values.strength).toBeTruthy();
    expect(answered(values.strength!.replace("100 mg", "100mg"))).toEqual(one);
    // Another amount is that ingredient's too.
    expect(answered("250 mg")).toEqual({ ...one, lines: [{ name: "Magnesium", strength: "250 mg" }] });
  });

  test("of a supplement are no strength together, in doubt or not", () => {
    const many = { lines: ["A", "B", "C", "D"].map((name) => ({ name, strength: "10 mg" })) };
    const read: ScannedMedication = { ...box, strength: null, ingredients: many, type: "supplement" };
    const together = (one: ScannedMedication) => checkedMedication(one, labelRow(one, []).reading).strength;
    expect(together(read)).toBeNull();
    // By the panel's rows, whatever the words around them made of its type.
    for (const type of [null, "otc"] as const) {
      const cropped: ScannedMedication = { ...read, type, panel: "supplement" };
      expect(together(cropped)).toBeNull();
    }
    expect(together({ ...read, type: null, panel: "drug" })).toBeTruthy();
  });

  test("give a name of their own where the box has another, one alone too", () => {
    const one = { lines: [{ name: "Magnesium", strength: "100 mg" }] };
    const read: ScannedMedication = { ...box, name: "Example Calm", ingredients: one };
    expect(isNamedByIngredients(read, "Magnesium")).toBe(true);
    expect(isNamedByIngredients(read)).toBe(false);
    expect(isNamedByIngredients({ ...read, name: "Magnesium" })).toBe(false);
  });

  test("are told apart as the name's source from a name the box printed", () => {
    expect(isNamedByIngredients(box)).toBe(true);
    expect(isNamedByIngredients({ ...box, name: "Aspirin" })).toBe(true);
    expect(isNamedByIngredients({ ...box, name: "Example Relief" })).toBe(false);
    expect(isNamedByIngredients({ ...box, name: "Aspirin-caffeine PM" })).toBe(false);
    expect(isNamedByIngredients(scanned)).toBe(false);
  });
});

describe("the printed row beside a value in hand", () => {
  test("a label with no word on its type is saved with none, as the form would start it; a said type stands", () => {
    expect(checkedInput(scanned, []).input.type).toBeNull();
    expect(checkedInput({ ...scanned, type: "otc" }, []).input.type).toBe("otc");
  });

  test("the directions are no line of the check, are not saved from it, and go on to the form as scanned", () => {
    const schedule = {
      type: "interval",
      everyMinutes: 240,
      from: "due",
      startsAt: "2026-12-27T08:00:00.000Z",
    } as const;
    const read: ScannedMedication = { ...scanned, schedule, scheduleNear: true, doubt: ["directions"] };
    const { values, unsure } = labelRow(read, []).reading;
    expect([Object.keys(values), unsure]).toEqual([["name", "strength", "prescriber"], ["prescriber"]]);
    const form = checkedMedication(read, { values, unsure: [] });
    expect(form).toMatchObject({
      directions: scanned.directions,
      schedule,
      scheduleNear: true,
      doubt: ["directions"],
    });
    expect(checkedInput(form, []).input).toMatchObject({ directions: null, schedule: { type: "unknown" } });
  });

  test("the checked label's type is what the label said, else a guess from the values as the check leaves them", () => {
    const checked = (values: Record<string, string>, type: "otc" | null = null) =>
      checkedMedication({ ...scanned, type }, { values, unsure: [] }).type;
    // A name sold both ways, and nothing else: none.
    expect(checked({ name: "Aspirin" })).toBeNull();
    // A prescription's number typed in the check.
    expect(checked({ name: "Aspirin", rxNumber: "6104427" })).toBe("prescription");
    expect(
      checked({ name: "Aspirin", prescriber: "Dr. R. Placeholder", pharmacy: "Maple Example Pharmacy" }),
    ).toBe("prescription");
    // What the label itself said stands over a guess.
    expect(checked({ name: "Aspirin", rxNumber: "6104427" }, "otc")).toBe("otc");
  });

  test("a type guessed from a misread name or number is guessed again once it is corrected (B-4023)", () => {
    const checked = (read: { name: string }, values: Record<string, string>) =>
      checkedMedication({ ...scanned, ...read, type: "prescription" }, { values, unsure: [] }).type;
    expect(checked({ name: "Metformin" }, { name: "Metformin" })).toBe("prescription");
    expect(checked({ name: "Metformin" }, { name: "Melatonin" })).toBe("supplement");
    const numbered = { ...scanned, name: "Aspirin", rxNumber: "6104427", type: "prescription" as const };
    expect(checkedMedication(numbered, { values: { name: "Aspirin" }, unsure: [] }).type).toBeNull();
    // "Rx only" beside the number: the words said it too.
    const said = { ...numbered, typeSaid: true as const };
    expect(checkedMedication(said, { values: { name: "Melatonin" }, unsure: [] }).type).toBe("prescription");
    // Said by words in a view gone since: nothing in the values accounts for it, so it stands.
    expect(checked({ name: "Aspirin" }, { name: "Melatonin" })).toBe("prescription");
  });

  test("each value has the row(s) it was read from, a contact's under the check's own key", () => {
    const row = labelRow(
      {
        ...scanned,
        from: {
          strength: ["LISINOPRIL 10 MG TABLET"],
          directions: ["TAKE 1 TABLET BY MOUTH", "ONCE DAILY"],
          prescriberName: ["Prescriber: DR. R. PLACEHOLDER"],
          // A value the check doesn't hold has no row either.
          quantity: ["QTY: 30"],
        },
      },
      [],
    );
    expect(row.source).toBe("");
    expect(row.from).toEqual({
      strength: "LISINOPRIL 10 MG TABLET",
      prescriber: "Prescriber: DR. R. PLACEHOLDER",
    });
  });

  test("a label whose reader said no rows has none", () => {
    expect(labelRow(scanned, []).from).toBeUndefined();
  });
});

describe("a panel photographed again from its check", () => {
  const box = (
    lines: Record<string, string | null>,
    doubt: readonly string[] = [],
    unlisted: readonly string[] = [],
  ): ScannedMedication => ({
    ...scanned,
    name: "Example Daily",
    strength: null,
    directions: null,
    type: "supplement",
    panel: "supplement",
    ingredients: {
      lines: Object.entries(lines).map(([name, strength]) => ({ name, ...(strength && { strength }) })),
    },
    lineReads: Object.fromEntries(
      Object.entries(lines).map(([name, strength]) => [
        name,
        {
          amounts: strength ? [{ amount: strength }] : [],
          ...(doubt.includes(name) && { doubt: true as const }),
          ...(unlisted.includes(name) && { unlisted: true as const }),
        },
      ]),
    ),
  });
  const rowOf = (label: ScannedMedication, more: Partial<ReviewRow<CheckField>> = {}) => {
    const { reading } = labelRow(label, []);
    return {
      id: 0,
      source: "",
      doubt: null,
      here: false,
      twice: false,
      ticked: true,
      edited: false,
      values: { ...reading.values, ...more.values },
      unsure: more.unsure ?? reading.unsure,
      ...(more.byHand && { byHand: more.byHand }),
    } as ReviewRow<CheckField>;
  };

  test("its rows replace the old photo's, and only what is new to it may ask", () => {
    const was = box({ Biotin: "30 mcg", Iron: "18 mg", Zinc: "1 mg" });
    const photo = box({ Copper: "2 mg", Iron: "18 mg", Zinc: "11 mg" }, ["Copper", "Zinc"]);
    const { scanned: now, row } = retakenLabel(was, photo, rowOf(was), []);
    expect(checkLines(now, row.values).map(({ name, amount }) => [name, amount])).toEqual([
      ["Copper", "2 mg"],
      ["Iron", "18 mg"],
      ["Zinc", "11 mg"],
    ]);
    expect(row.unsure.filter(isAmount)).toEqual(["amount-0"]);
    expect(row.values.name).toBe("Example Daily");
  });

  test("what the person typed stands on its own line, one this photo lacks too; a line taken off stays off", () => {
    const was = box({ Biotin: "30 mcg", Iron: "18 mg", Zinc: "1 mg" });
    const photo = box({ Copper: "2 mg", Iron: "19 mg", Zinc: "11 mg" });
    const typed = rowOf(was, {
      values: { "amount-0": "35 mcg", "amount-2": "12 mg", "off-1": "1" },
      byHand: ["amount-0", "amount-2", "off-1"],
    });
    const { scanned: now, row } = retakenLabel(was, photo, typed, []);
    expect(checkLines(now, row.values).map(({ name, amount }) => [name, amount])).toEqual([
      ["Copper", "2 mg"],
      ["Zinc", "12 mg"],
      ["Biotin", "35 mcg"],
    ]);
  });

  test("what was typed of one line never goes to another spelled much like it", () => {
    const unlisted = ["Made-up blend A", "Madeup root", "Madeup rood"];
    const was = box({ "Made-up blend A": "20 mg", "Madeup root": "30 mg" }, [], unlisted);
    const photo = box({ "Madeup rood": "40 mg", "Madeup root": "30 mg" }, [], unlisted);
    const typed = rowOf(was, { values: { "amount-1": "250 mg" }, byHand: ["amount-1"] });
    const { scanned: now, row } = retakenLabel(was, photo, typed, []);
    expect(checkLines(now, row.values).map(({ name, amount }) => [name, amount])).toEqual([
      ["Madeup rood", "40 mg"],
      ["Madeup root", "250 mg"],
    ]);
    // Misread in the new photo, and alone there, it is that line still.
    const alone = box({ "Madeup rood": "40 mg", Zinc: "11 mg" }, [], unlisted);
    const again = retakenLabel(was, alone, typed, []);
    expect(checkLines(again.scanned, again.row.values).map(({ name, amount }) => [name, amount])).toEqual([
      ["Madeup rood", "250 mg"],
      ["Zinc", "11 mg"],
    ]);
  });

  test("what was typed stays on its own line where the new photo's is another listed name, or could be either of two", () => {
    const was = box({ Carnitine: "20 mg", Zinc: "11 mg" });
    const typed = rowOf(was, { values: { "amount-0": "250 mg" }, byHand: ["amount-0"] });
    const listed = retakenLabel(was, box({ Carnosine: "40 mg", Zinc: "11 mg" }), typed, []);
    expect(checkLines(listed.scanned, listed.row.values).map(({ name, amount }) => [name, amount])).toEqual([
      ["Carnosine", "40 mg"],
      ["Zinc", "11 mg"],
      ["Carnitine", "250 mg"],
    ]);
    const grape = box({ Grape: "20 mg", Zinc: "11 mg" });
    const longer = retakenLabel(grape, box({ "Grape seed": "40 mg", Zinc: "11 mg" }), typed, []);
    expect(checkLines(longer.scanned, longer.row.values).map(({ name, amount }) => [name, amount])).toEqual([
      ["Grape seed", "40 mg"],
      ["Zinc", "11 mg"],
      ["Grape", "250 mg"],
    ]);
    const two = box({ "Carnitime X": "40 mg", "Carnitino X": "50 mg" }, [], ["Carnitime X", "Carnitino X"]);
    const root = box({ "Carnitine X": "20 mg", Zinc: "11 mg" });
    const either = retakenLabel(root, two, typed, []);
    expect(checkLines(either.scanned, either.row.values).map(({ name, amount }) => [name, amount])).toEqual([
      ["Carnitime X", "40 mg"],
      ["Carnitino X", "50 mg"],
      ["Carnitine X", "250 mg"],
    ]);
  });
});
