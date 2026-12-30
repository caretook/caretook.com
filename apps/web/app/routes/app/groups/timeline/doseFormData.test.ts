import { describe, expect, it } from "vitest";
import {
  asNeededDosesFromForm,
  asNeededOptionValue,
  doseFromForm,
  dosePatchFromForm,
  doseSheetOptions,
  doseSheetRounds,
  doseSheetWarnings,
  DOSE_STATUS_OPTIONS,
  NEW_MEDICATION_OPTION,
  parseDoseOption,
  quickAddFromForm,
  sheetDose,
} from "./doseFormData";
import type {
  AsNeededRound,
  DoseSlot,
  DueDose,
  DueDoses,
  DueMedication,
  DuePass,
  MedicationSchedule,
  PassLike,
  PassTiming,
} from "@caretook/data/schema";
import { dueDoses, isAsNeededRound, passKeyOf } from "@caretook/data/schema";

const M = "11111111-2222-4333-8444-555555555555";
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

describe("doseFromForm", () => {
  it("reads a new dose, with the time in UTC", () => {
    expect(
      doseFromForm(
        form({
          medicationId: M,
          status: "given",
          amount: " 1 tablet ",
          scheduledFor: "08:00",
          note: "",
          occurredAt: "2026-11-17T08:05:00-08:00[America/Los_Angeles]",
        }),
      ),
    ).toEqual({
      medicationId: M,
      status: "given",
      amount: "1 tablet",
      scheduledFor: "08:00",
      passId: null,
      note: null,
      occurredAt: "2026-11-17T16:05:00.000Z",
    });
  });

  it("reads a slot's pass with the slot only", () => {
    const PASS = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1001";
    expect(doseFromForm(form({ medicationId: `${M}@08:00`, status: "given", passId: PASS }))).toMatchObject({
      medicationId: M,
      scheduledFor: "08:00",
      passId: PASS,
    });
    expect(doseFromForm(form({ medicationId: M, status: "given", passId: PASS })).passId).toBeNull();
  });

  it("leaves blanks null and an unreadable time empty, for the write to refuse", () => {
    const dose = doseFromForm(form({ medicationId: M, status: "skipped", occurredAt: "soon" }));
    expect(dose).toMatchObject({ amount: null, scheduledFor: null, note: null, occurredAt: "" });
  });
});

describe("sheetDose", () => {
  // 00:45 on the 19th in UTC; a 20:00 medicine, tonight's chosen.
  const inputAt = (time: string, doses: DueDose[] = []) => ({
    medications: [
      {
        id: M,
        name: "Tylenol",
        strength: null,
        dose: "1 tablet",
        schedule: { type: "scheduled", slots: [{ time: "20:00" }] },
        status: "current",
        deletedAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
      } as DueMedication,
    ],
    passes: [],
    doses,
    lastAnswers: [],
    now: new Date(`2026-11-19T${time}:00.000Z`),
    timeZone: "UTC",
  });
  const chosen = (status: string, option = `${M}@20:00`) =>
    doseFromForm(
      form({
        medicationId: option,
        status,
        amount: "2 tablets",
        occurredAt: "2026-11-19T00:45:00+00:00[UTC]",
      }),
    );
  const answered = (status: "given" | "skipped"): DueDose => ({
    id: "d1",
    occurredAt: "2026-11-18T20:10:00.000Z",
    details: { medicationId: M, status, scheduledFor: "20:00" },
  });

  it("tonight's chosen after midnight is last night's, and says so", () => {
    for (const status of ["given", "skipped", "refused"])
      expect(sheetDose(chosen(status), inputAt("00:45"), [])).toMatchObject({
        ok: true,
        dose: { scheduledFor: "20:00", status, amount: "2 tablets" },
        other: { day: "2026-11-18", time: "20:00" },
      });
  });

  it("last night's answered: a given dose is still written, a skip or refusal isn't", () => {
    const input = inputAt("00:45", [answered("given")]);
    expect(sheetDose(chosen("given"), input, [])).toMatchObject({ ok: true, other: { day: "2026-11-18" } });
    for (const status of ["skipped", "refused"])
      expect(sheetDose(chosen(status), input, [])).toMatchObject({ ok: false, tap: { type: "answered" } });
    // Given after a skip replaces it.
    const skipped = inputAt("00:45", [answered("skipped")]);
    expect(sheetDose(chosen("given"), skipped, [])).toMatchObject({ ok: true, other: { day: "2026-11-18" } });
  });

  it("a skip or refusal of tonight's own dose given already writes nothing", () => {
    const input = inputAt("20:30", [
      {
        id: "d2",
        occurredAt: "2026-11-19T20:05:00.000Z",
        details: { medicationId: M, status: "given", scheduledFor: "20:00" },
      },
    ]);
    for (const status of ["skipped", "refused"])
      expect(sheetDose(chosen(status), input, [])).toMatchObject({
        ok: false,
        tap: { type: "answered", status: "given" },
      });
    expect(sheetDose(chosen("given"), input, [])).toMatchObject({ ok: true, other: null });
  });

  it("no slot last night (added since): a given dose is written as it came, a skip isn't", () => {
    const input = inputAt("00:45");
    const added = {
      ...input,
      medications: [{ ...input.medications[0]!, createdAt: "2026-11-19T00:10:00.000Z" }],
    };
    const given = chosen("given");
    expect(sheetDose(given, added, [])).toEqual({ ok: true, dose: given, other: null });
    expect(sheetDose(chosen("skipped"), added, [])).toMatchObject({ ok: false, tap: { type: "tooEarly" } });
  });

  it("its own day's slot, or none chosen, is as it came", () => {
    const evening = chosen("given");
    expect(sheetDose(evening, inputAt("20:05"), [])).toEqual({ ok: true, dose: evening, other: null });
    const plain = chosen("given", M);
    expect(sheetDose(plain, inputAt("00:45"), [])).toEqual({ ok: true, dose: plain, other: null });
  });
});

describe("dosePatchFromForm", () => {
  it("reads an edit, clearing a blank amount", () => {
    expect(
      dosePatchFromForm(
        form({
          status: "refused",
          amount: "",
          note: "Spat it out",
          occurredAt: "2026-11-17T20:00:00-08:00[America/Los_Angeles]",
        }),
      ),
    ).toEqual({
      status: "refused",
      amount: null,
      note: "Spat it out",
      occurredAt: "2026-11-18T04:00:00.000Z",
    });
  });
});

describe("DOSE_STATUS_OPTIONS", () => {
  it("offers given, skipped and refused, in that order", () => {
    expect(DOSE_STATUS_OPTIONS.map((o) => o.label)).toEqual(["Given", "Skipped", "Refused"]);
  });
});

describe("doseSheetOptions", () => {
  const A = "aaaaaaaa-2222-4333-8444-555555555555";
  const B = "bbbbbbbb-2222-4333-8444-555555555555";
  const choices = [
    {
      id: B,
      name: "Lisinopril",
      ingredients: { lines: [{ strength: "10 mg" }] },
      dose: "1 tablet",
      type: null,
    },
    {
      id: A,
      name: "Metformin",
      ingredients: { lines: [{ strength: "500 mg" }] },
      dose: "2 tablets",
      type: null,
    },
  ];
  const slot = (id: string, time: string, state: "due" | "overdue" | "upcoming" | "given") =>
    ({ medication: { id, schedule: { type: "scheduled", slots: [] } }, time, state }) as unknown as DoseSlot;

  it("lists due slots first, then every medication, then + New medication", () => {
    const { options, asked, initial } = doseSheetOptions(
      choices,
      { slots: [slot(A, "08:00", "overdue"), slot(B, "08:00", "given"), slot(A, "20:00", "due")] },
      { medicationId: null, slot: null },
    );
    expect(options.map((o) => [o.value, o.label, o.dose])).toEqual([
      [`${A}@08:00`, "Metformin 500 mg · 8:00 dose, overdue", "2 tablets"],
      [`${A}@20:00`, "Metformin 500 mg · 20:00 dose", "2 tablets"],
      [B, "Lisinopril 10 mg", "1 tablet"],
      [A, "Metformin 500 mg", "2 tablets"],
      [NEW_MEDICATION_OPTION, "+ New medication", null],
    ]);
    expect(initial).toBe(`${A}@08:00`);
    // Opened for nothing in particular.
    expect(asked).toBeNull();
    expect(parseDoseOption(`${A}@08:00`)).toEqual({ medicationId: A, slot: "08:00" });
    expect(parseDoseOption(B)).toEqual({ medicationId: B, slot: null });
  });

  it("starts on the slot it was opened for, even one that isn't due", () => {
    const { options, asked, initial } = doseSheetOptions(
      choices,
      { slots: [slot(A, "20:00", "upcoming")] },
      { medicationId: A, slot: "20:00" },
    );
    expect(options[0]).toMatchObject({ value: `${A}@20:00`, label: "Metformin 500 mg · 20:00 dose" });
    expect(initial).toBe(`${A}@20:00`);
    expect(asked).toBe(`${A}@20:00`);
    expect(doseSheetOptions(choices, { slots: [] }, { medicationId: B, slot: null })).toMatchObject({
      asked: B,
      initial: B,
    });
    // One that isn't a choice (any more) asks for nothing.
    expect(doseSheetOptions(choices, { slots: [] }, { medicationId: "gone", slot: null })).toMatchObject({
      asked: null,
      initial: B,
    });
  });

  it("leaves out due slots of the rounds shown above it, unless asked for", () => {
    const P = "cccccccc-2222-4333-8444-555555555555";
    const inPass = (id: string, time: string) => ({ ...slot(id, time, "due"), passId: P }) as DoseSlot;
    const due = { slots: [inPass(A, "08:00"), inPass(B, "08:00"), slot(A, "09:00", "due")] };
    const shown = new Set([passKeyOf(due.slots[0]!)]);
    expect(doseSheetOptions(choices, due, { medicationId: null, slot: null }, shown).options[0]?.value).toBe(
      `${A}@09:00`,
    );
    expect(
      doseSheetOptions(choices, due, { medicationId: B, slot: "08:00" }, shown).options.map((o) => o.value),
    ).toEqual([`${B}@08:00`, `${A}@09:00`, B, A, NEW_MEDICATION_OPTION]);
  });

  it("says what is in two medications of one name, and only of those", () => {
    const of = (id: string, name: string, ...lines: { name?: string; strength?: string }[]) => ({
      id,
      name,
      ingredients: { lines },
      dose: null,
      type: null,
    });
    const labels = (...medicines: ReturnType<typeof of>[]) =>
      doseSheetOptions(medicines, { slots: [] }, { medicationId: null, slot: null })
        .options.slice(0, medicines.length)
        .map((o) => o.label);
    const single = (id: string, strength: string) => of(id, "Example Thin", { name: "warfarin", strength });
    const mixed = (id: string, strength: string) =>
      of(
        id,
        "Example Cold",
        { name: "acetaminophen", strength },
        { name: "guaifenesin", strength: "200 mg" },
      );
    expect(
      labels(single("a", "2 mg"), single("b", "5 mg"), mixed("c", "325 mg"), mixed("d", "650 mg")),
    ).toEqual([
      "Example Thin (Warfarin 2 mg)",
      "Example Thin (Warfarin 5 mg)",
      "Example Cold (Acetaminophen 325 mg, Guaifenesin 200 mg)",
      "Example Cold (Acetaminophen 650 mg, Guaifenesin 200 mg)",
    ]);
    // A plain one's strength tells it apart already, and one alone of its name stays short.
    expect(
      labels(
        of("a", "Warfarin", { strength: "2 mg" }),
        of("b", "Warfarin", { strength: "5 mg" }),
        mixed("c", "1 mg"),
      ),
    ).toEqual(["Warfarin 2 mg", "Warfarin 5 mg", "Example Cold"]);
    // Due, it says so too: the choice someone is likeliest to tap.
    const slot = { time: "08:00", state: "due" as const };
    const due = [single("a", "2 mg"), single("b", "5 mg")].map((medication) => ({
      ...slot,
      medication: { ...medication, schedule: { type: "scheduled", slots: [] } },
    }));
    const { options } = doseSheetOptions(
      due.map((one) => one.medication),
      { slots: due as never },
      { medicationId: null, slot: null },
    );
    expect(options[0]!.label).toContain("Example Thin (Warfarin 2 mg)");
    expect(options[1]!.label).toContain("Example Thin (Warfarin 5 mg)");
  });

  it("with no current medications, + New medication is the only choice, and the one to start on", () => {
    expect(doseSheetOptions([], { slots: [] }, { medicationId: null, slot: null })).toMatchObject({
      options: [{ value: NEW_MEDICATION_OPTION, label: "+ New medication" }],
      asked: null,
      initial: NEW_MEDICATION_OPTION,
    });
  });
});

describe("quickAddFromForm", () => {
  it("reads the new medication's name, dose and type, and its dose without a medication", () => {
    expect(
      quickAddFromForm(
        form({
          medicationId: NEW_MEDICATION_OPTION,
          name: " Ibuprofen ",
          dose: " 2 tablets ",
          type: "otc",
          status: "given",
          amount: "2 tablets",
          note: "",
          occurredAt: "2026-11-17T08:05:00-08:00[America/Los_Angeles]",
        }),
      ),
    ).toEqual({
      medication: { name: " Ibuprofen ", dose: "2 tablets", type: "otc" },
      dose: {
        status: "given",
        amount: "2 tablets",
        scheduledFor: null,
        passId: null,
        note: null,
        occurredAt: "2026-11-17T16:05:00.000Z",
      },
    });
  });

  it("leaves a blank dose and type null, for the write to refuse the type", () => {
    expect(
      quickAddFromForm(form({ medicationId: NEW_MEDICATION_OPTION, status: "given" }))?.medication,
    ).toEqual({
      name: "",
      dose: null,
      type: null,
    });
  });

  it("is null for a medication on the list", () => {
    expect(quickAddFromForm(form({ medicationId: M, status: "given", name: "Stray" }))).toBeNull();
  });
});

describe("an interval slot's moment", () => {
  const A = "aaaaaaaa-2222-4333-8444-555555555555";
  const AT = "2026-11-18T16:00:00.000Z";
  const interval = { type: "interval", everyMinutes: 360, from: "given", startsAt: AT };
  const choices = [{ id: A, name: "Fictional A", ingredients: null, dose: "1 tablet", type: null }];
  const overdue = { medication: { id: A, schedule: interval }, time: "08:00", state: "overdue", at: AT };

  it("goes with its choice, and back from the form, so the dose keys by it", () => {
    const { options } = doseSheetOptions(
      choices,
      { slots: [overdue as unknown as DoseSlot] },
      {
        medicationId: A,
        slot: "08:00",
      },
    );
    expect(options[0]).toMatchObject({ value: `${A}@08:00@${AT}`, slotAt: AT });
    expect(options[1]).toMatchObject({ value: A, slotAt: null });
    expect(parseDoseOption(options[0]!.value)).toEqual({ medicationId: A, slot: "08:00" });
    const posted = form({ medicationId: options[0]!.value, status: "given", slotAt: AT });
    expect(doseFromForm(posted)).toMatchObject({ medicationId: A, scheduledFor: "08:00", slotAt: AT });
    // Without a slot, no moment.
    expect(doseFromForm(form({ medicationId: A, status: "given", slotAt: AT }))).not.toHaveProperty("slotAt");
  });

  // Every 24 hours from due: at 9:00, yesterday's 10:00 is overdue and today's is still to come.
  const daily = { type: "interval", everyMinutes: 1440, from: "due", startsAt: "2026-11-16T10:00:00.000Z" };
  const at10 = (day: string, state: DoseSlot["state"]) =>
    ({
      medication: { id: A, schedule: daily },
      time: "10:00",
      passId: null,
      amount: null,
      state,
      at: `2026-11-${day}T10:00:00.000Z`,
    }) as unknown as DoseSlot;
  const asked = (slots: DoseSlot[], shown?: ReadonlySet<string>) => {
    const { options, initial } = doseSheetOptions(
      choices,
      { slots },
      { medicationId: A, slot: "10:00" },
      shown,
    );
    return { values: options.filter((o) => o.slot).map((o) => [o.value, o.slotAt]), initial };
  };
  const option = (day: string) => {
    const at = `2026-11-${day}T10:00:00.000Z`;
    return [`${A}@10:00@${at}`, at];
  };

  it("makes two open slots at one clock time two choices, starting on the overdue one", () => {
    const both = [at10("17", "overdue"), at10("18", "upcoming")];
    expect(asked(both)).toEqual({ values: [option("17"), option("18")], initial: option("17")[0] });
    // Whichever comes first, and though its round is shown above.
    const swapped = [...both].reverse();
    expect(asked(swapped, new Set(both.map((s) => passKeyOf(s))))).toEqual({
      values: [option("18"), option("17")],
      initial: option("17")[0],
    });
  });

  it("starts on the first when none is due, and offers the answered one only when none is open", () => {
    const given = at10("17", "given");
    expect(asked([given, at10("18", "upcoming")])).toEqual({
      values: [option("18")],
      initial: option("18")[0],
    });
    expect(asked([given])).toEqual({ values: [option("17")], initial: option("17")[0] });
    expect(asked([])).toEqual({ values: [[`${A}@10:00`, null]], initial: `${A}@10:00` });
  });

  it("is left out for a clock slot", () => {
    const clock = { ...overdue, medication: { id: A, schedule: { type: "scheduled", slots: [] } } };
    const { options } = doseSheetOptions(
      choices,
      { slots: [clock as unknown as DoseSlot] },
      {
        medicationId: null,
        slot: null,
      },
    );
    expect(options[0]).toMatchObject({ value: `${A}@08:00`, slotAt: null });
  });
});

describe("doseFromForm with a slot choice", () => {
  it("reads the medication and the slot from one choice", () => {
    const data = new FormData();
    data.set("medicationId", `${M}@20:00`);
    data.set("status", "given");
    data.set("occurredAt", "2026-11-17T20:05:00-08:00[America/Los_Angeles]");
    expect(doseFromForm(data)).toMatchObject({ medicationId: M, scheduledFor: "20:00" });
  });
});

describe("the rounds of a Med time", () => {
  const A = "aaaaaaaa-2222-4333-8444-555555555555";
  const B = "bbbbbbbb-2222-4333-8444-555555555555";
  const COMFORT = "cccccccc-2222-4333-8444-555555555555";
  const MORNING = "dddddddd-2222-4333-8444-555555555555";
  const PASSES = [
    { id: COMFORT, name: "Comfort" },
    { id: MORNING, name: "Morning" },
  ];
  const interval: MedicationSchedule = {
    type: "interval",
    everyMinutes: 240,
    from: "due",
    startsAt: "2026-11-18T14:00:00.000Z",
    passId: COMFORT,
  };
  const clock: MedicationSchedule = { type: "scheduled", slots: [{ passId: MORNING }] };
  /** A fictional slot at a UTC hour of the day (the recipient's zone is UTC here). */
  const slot = (
    id: string,
    passId: string,
    hour: number,
    state: DoseSlot["state"],
    schedule: MedicationSchedule = interval,
  ) => {
    const time = `${String(hour).padStart(2, "0")}:00`;
    const name = id === A ? "Fictional A" : "Fictional B";
    const at = `2026-11-18T${time}:00.000Z`;
    const dose = state === "given" ? { details: {}, occurredAt: at, createdBy: null } : null;
    const medication = { id, name, strength: null, dose: null, schedule };
    return {
      medication,
      passId,
      day: "2026-11-18",
      time,
      at,
      state,
      amount: null,
      dose,
    } as unknown as DoseSlot;
  };
  const key = (hour: number) => `pass:${COMFORT}@2026-11-18T${String(hour).padStart(2, "0")}:00:00.000Z`;
  const comfort = (hour: number, state: DoseSlot["state"]) =>
    [A, B].map((id) => slot(id, COMFORT, hour, state));
  /** Only the slots (and tomorrow's): no as-needed medications. */
  const dueOf = (slots: DoseSlot[], tomorrow: DoseSlot[] = []) =>
    ({ slots, tomorrow, asNeeded: [], timeZone: "UTC" }) as unknown as DueDoses;
  const keysOf = (rounds: ReturnType<typeof doseSheetRounds>) =>
    rounds.map((p) => (isAsNeededRound(p) ? p.passId : p.key));
  const shownKeys = (slots: DoseSlot[], passId: string | null) =>
    keysOf(doseSheetRounds(dueOf(slots), PASSES, passId));

  describe("doseSheetRounds", () => {
    it("shows the asked Med time's due round first, over its done and upcoming ones", () => {
      const morning = slot(A, MORNING, 8, "due", clock);
      const slots = [morning, ...comfort(6, "given"), ...comfort(10, "due"), ...comfort(14, "upcoming")];
      expect(shownKeys(slots, COMFORT)).toEqual([key(10), `pass:${MORNING}`]);
    });

    it("shows the asked Med time's other rounds only when they're due", () => {
      const slots = [...comfort(6, "overdue"), ...comfort(10, "due"), ...comfort(14, "upcoming")];
      expect(shownKeys(slots, COMFORT)).toEqual([key(6), key(10)]);
    });

    it("shows the asked Med time's next round when none is due, else its last", () => {
      expect(shownKeys([...comfort(6, "given"), ...comfort(10, "upcoming")], COMFORT)).toEqual([key(10)]);
      expect(shownKeys([...comfort(6, "given"), ...comfort(10, "given")], COMFORT)).toEqual([key(10)]);
    });

    it("never shows tomorrow's round", () => {
      const tomorrow = comfort(2, "upcoming");
      expect(keysOf(doseSheetRounds(dueOf(comfort(22, "given"), tomorrow), PASSES, COMFORT))).toEqual([
        key(22),
      ]);
      expect(doseSheetRounds(dueOf([], tomorrow), PASSES, COMFORT)).toEqual([]);
    });

    it("shows a clock Med time asked for whatever its state, and one not asked for only when due", () => {
      const upcoming = [slot(A, MORNING, 8, "upcoming", clock)];
      expect(shownKeys(upcoming, MORNING)).toEqual([`pass:${MORNING}`]);
      expect(shownKeys(upcoming, null)).toEqual([]);
      expect(shownKeys([slot(A, MORNING, 8, "due", clock)], null)).toEqual([`pass:${MORNING}`]);
    });

    it("keeps a clock Med time's one round when its medication's own schedule is now an interval", () => {
      const own = { ...interval, passId: undefined };
      const slots = [slot(A, MORNING, 8, "due", own), slot(B, MORNING, 8, "due", clock)];
      expect(shownKeys(slots, MORNING)).toEqual([`pass:${MORNING}`]);
    });

    it("shows no doses at a time of their own", () => {
      const own = { ...slot(A, MORNING, 9, "due", clock), passId: null };
      expect(shownKeys([own], null)).toEqual([]);
    });
  });

  describe("doseSheetOptions", () => {
    const choices = [A, B].map((id) => ({
      id,
      name: id === A ? "Fictional A" : "Fictional B",
      ingredients: null,
      dose: "1 tablet",
      type: null,
    }));
    const none = { medicationId: null, slot: null };
    const dueOptions = (slots: DoseSlot[], shown: string[]) =>
      doseSheetOptions(choices, { slots }, none, new Set(shown)).options.filter((o) => o.slot);

    it("leaves out a shown round's due slots and keeps another round's of the same Med time", () => {
      const slots = [...comfort(6, "overdue"), ...comfort(10, "due")];
      expect(dueOptions(slots, [key(6)])).toMatchObject([
        { value: `${A}@10:00@2026-11-18T10:00:00.000Z`, passId: COMFORT, slotAt: "2026-11-18T10:00:00.000Z" },
        { value: `${B}@10:00@2026-11-18T10:00:00.000Z`, passId: COMFORT, slotAt: "2026-11-18T10:00:00.000Z" },
      ]);
      expect(dueOptions(slots, [key(6), key(10)])).toEqual([]);
    });

    it("leaves out a clock Med time's due slots by its one round", () => {
      const slots = [slot(A, MORNING, 8, "due", clock), slot(B, MORNING, 8, "due", clock)];
      expect(dueOptions(slots, [`pass:${MORNING}`])).toEqual([]);
      expect(dueOptions(slots, []).map((o) => [o.value, o.slotAt])).toEqual([
        [`${A}@08:00`, null],
        [`${B}@08:00`, null],
      ]);
    });
  });
});

describe("an as-needed Med time on the Dose sheet", () => {
  const A = "aaaaaaaa-2222-4333-8444-555555555555";
  const B = "bbbbbbbb-2222-4333-8444-555555555555";
  const C = "cccccccc-2222-4333-8444-555555555555";
  const KIT = "eeeeeeee-2222-4333-8444-555555555555";
  const MORNING = "dddddddd-2222-4333-8444-555555555555";
  type Pass = PassLike & { timing: PassTiming };
  const kit: Pass = {
    id: KIT,
    name: "Comfort kit",
    time: "12:00",
    timing: { type: "asNeeded", maxPerDay: 4, minMinutes: 240 },
    sortOrder: 1,
  };
  const morning: Pass = { id: MORNING, name: "Morning", time: "08:00", timing: null, sortOrder: 0 };
  const med = (id: string, name: string, schedule: MedicationSchedule): DueMedication => ({
    id,
    name,
    strength: null,
    dose: "1 tablet",
    schedule,
    status: "current",
    deletedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  });
  const MEDS = [
    med(A, "Fictional A", { type: "scheduled", slots: [{ passId: KIT, amount: "5 ml" }] }),
    med(B, "Fictional B", { type: "scheduled", slots: [{ passId: KIT }] }),
    med(C, "Fictional C", { type: "scheduled", slots: [{ passId: MORNING }] }),
  ];
  const choices = MEDS.map(({ id, name }) => ({ id, name, ingredients: null, dose: "1 tablet", type: null }));
  /** A UTC moment on 2026-11-18 (the recipient's zone is UTC here). */
  const at = (hhmm: string) => new Date(`2026-11-18T${hhmm}:00.000Z`);
  let n = 0;
  const given = (medicationId: string, hhmm: string): DueDose => ({
    id: `d${++n}`,
    occurredAt: at(hhmm).toISOString(),
    details: { medicationId, status: "given", scheduledFor: null, passId: KIT },
    createdBy: null,
  });
  const dueAt = (now: Date, doses: DueDose[] = [], medications = MEDS, passes = [morning, kit]) =>
    dueDoses({ medications, passes, doses, lastAnswers: [], now, timeZone: "UTC" });
  const sheet = (now: Date, passId: string | null = null, doses: DueDose[] = []) => {
    const due = dueAt(now, doses);
    const rounds = doseSheetRounds(due, [morning, kit], passId);
    const shown = rounds.filter((r): r is DuePass => !isAsNeededRound(r));
    const asNeeded = rounds.filter((r): r is AsNeededRound => isAsNeededRound(r));
    return { due, rounds, shown, asNeeded };
  };
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return data;
  };

  it("comes after a due clock round, and its medications are in no slot pass's round", () => {
    const { rounds, shown } = sheet(at("08:10"));
    expect(rounds.map((r) => (isAsNeededRound(r) ? r.passId : r.key))).toEqual([`pass:${MORNING}`, KIT]);
    expect(shown.flatMap((p) => p.slots.map((s) => s.medication.id))).toEqual([C]);
    const round = rounds[1] as AsNeededRound;
    expect(round.medications.map((a) => a.medication.id)).toEqual([A, B]);
  });

  it("is a choice in the form after the due slots, with the Med time in its value", () => {
    const { due, shown, asNeeded } = sheet(at("08:10"));
    const none = { medicationId: null, slot: null };
    const { options, initial } = doseSheetOptions(choices, due, none, new Set(), asNeeded);
    expect(options.map((o) => o.value)).toEqual([`${C}@08:00`, `pass:${KIT}`, A, B, C, "new"]);
    expect(options[1]).toMatchObject({
      value: asNeededOptionValue(KIT),
      label: "Comfort kit · Fictional A, Fictional B",
      passId: KIT,
      slot: null,
    });
    expect(initial).toBe(`${C}@08:00`);
    // The clock round shown above leaves its slot out.
    const keys = new Set(shown.map((p) => p.key));
    expect(doseSheetOptions(choices, due, none, keys, asNeeded).options[0]?.value).toBe(`pass:${KIT}`);
  });

  it("comes first when ?pass= names it, and the form starts on it", () => {
    const { due, rounds, asNeeded } = sheet(at("08:10"), KIT);
    expect(rounds.map((r) => (isAsNeededRound(r) ? r.passId : r.key))).toEqual([KIT, `pass:${MORNING}`]);
    const requested = { medicationId: null, slot: null, passId: KIT };
    const { options, asked, initial } = doseSheetOptions(choices, due, requested, new Set(), asNeeded);
    expect(options[0]?.value).toBe(`pass:${KIT}`);
    expect(asked).toBe(`pass:${KIT}`);
    expect(initial).toBe(`pass:${KIT}`);
  });

  it("logs one dose of each of its medications at the typed time, as one round", () => {
    const { asNeeded } = sheet(at("08:10"));
    const posted = form({
      medicationId: asNeededOptionValue(KIT),
      status: "given",
      note: " With food ",
      occurredAt: "2026-11-18T07:30:00-08:00[America/Los_Angeles]",
    });
    const writes = asNeededDosesFromForm(posted, asNeeded)!;
    expect(writes).toMatchObject([
      { medicationId: A, status: "given", amount: "5 ml", passId: KIT, note: "With food" },
      { medicationId: B, status: "given", passId: KIT, note: "With food" },
    ]);
    expect(new Set(writes.map((w) => w.occurredAt))).toEqual(new Set(["2026-11-18T15:30:00.000Z"]));
    expect(new Set(writes.map((w) => w.passLogId)).size).toBe(1);
    expect(writes[0]!.passLogId).toBeTruthy();
    expect(writes.every((w) => w.scheduledFor === null && !("slotAt" in w))).toBe(true);
    // Any other choice isn't a round's; a Med time no longer offered gives nothing.
    expect(asNeededDosesFromForm(form({ medicationId: A, status: "given" }), asNeeded)).toBeNull();
    expect(asNeededDosesFromForm(posted, [])).toEqual([]);
  });

  it("warns inside the gap, once for its medications, and not after it", () => {
    const doses = [given(A, "06:00"), given(B, "06:00")];
    const { due, asNeeded } = sheet(at("08:10"), null, doses);
    const planned = (hhmm: string) => ({
      medicationId: asNeededOptionValue(KIT),
      status: "given" as const,
      passId: KIT,
      occurredAt: at(hhmm).toISOString(),
    });
    const soon = doseSheetWarnings(due, asNeeded, planned("08:10"), at("08:10"));
    expect(soon).toHaveLength(1);
    expect(doseSheetWarnings(due, asNeeded, planned("10:30"), at("08:10"))).toEqual([]);
    expect(doseSheetWarnings(due, asNeeded, { ...planned("08:10"), status: "skipped" }, at("08:10"))).toEqual(
      [],
    );
    // One of its medications on its own warns as an as-needed medication does.
    const alone = {
      medicationId: A,
      status: "given" as const,
      passId: KIT,
      occurredAt: at("08:10").toISOString(),
    };
    expect(doseSheetWarnings(due, asNeeded, alone, at("08:10"))).toEqual(soon);
  });

  it("says nothing of yesterday's given slot once the schedule is unknown", () => {
    const now = at("10:00");
    const occurredAt = "2026-11-17T08:30:00.000Z";
    const before: MedicationSchedule = { type: "scheduled", slots: [{ time: "08:00" }] };
    const warnings = (schedule: MedicationSchedule) => {
      const due = dueDoses({
        medications: [med(A, "Fictional A", schedule)],
        doses: [{ ...given(A, "08:05"), occurredAt: "2026-11-17T08:05:00.000Z" }],
        changes: [
          {
            id: "changed",
            occurredAt: at("09:00").toISOString(),
            details: {
              medicationId: A,
              change: "changed",
              before: { schedule: before },
              after: { schedule },
            },
          },
        ],
        lastAnswers: [],
        now,
        timeZone: "UTC",
      });
      return doseSheetWarnings(due, [], { medicationId: A, status: "given", occurredAt }, now);
    };
    expect(warnings(before)).toHaveLength(1);
    expect(warnings({ type: "unknown" })).toEqual([]);
  });

  it("leaves the rounds as they were with no as-needed Med time", () => {
    const due = dueAt(at("08:10"), [], [MEDS[2]!], [morning]);
    const rounds = doseSheetRounds(due, [morning], null);
    expect(rounds.map((r) => (isAsNeededRound(r) ? r.passId : r.key))).toEqual([`pass:${MORNING}`]);
    expect(doseSheetRounds(due, [morning], KIT)).toEqual(rounds);
  });
});
